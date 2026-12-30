/** 「搬」：選到的板子或機構先亮起來（用中心對齊；點它自己的邊就改用那條邊），再點要對齊的邊線或另一個實體。
 *  這裡只有點選、亮線與預覽；能不能放、放到哪裡由 align.js 算，和按鈕、數字欄位是同一套。 */
import { S } from './state.js';
import { el, button } from './my-robot-ui.js';
import { owners, groupsOf } from './my-robot.js';
import { seatFrame } from './module-card.js';
import { deckFrame } from '../blocks3d/mecanum-solids.js';
import { alignLine, axesOf, canAlign, goalsOf, linesOf, rectsOf, sideName, tellLine } from './align.js';

const NS = 'http://www.w3.org/2000/svg';
const CSS = '#pickLines{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden}#pickBar{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:10px;max-width:min(560px,calc(100% - 340px));padding:6px 6px 6px 14px;background:var(--s2);border:1px solid var(--ac);border-radius:var(--r);color:var(--t1);font-size:15px;line-height:1.45}#pickBar[hidden]{display:none}#pickBar.bad{border-color:var(--bd)}#pickBar button{min-height:44px;padding:0 14px;font:inherit;border:1px solid var(--l2);border-radius:var(--r);background:var(--s1);color:var(--t1);cursor:pointer;flex:none}@media(max-width:640px){#pickBar{top:auto;bottom:8px;left:8px;right:8px;transform:none;max-width:none;font-size:14px}}';
/** hooks：{ on() 正在搬, done() 搬完或取消, plan() 排好的配置（還沒算好回 null）, deck() 承接板的零件 id, busy(), move(key, patch, text), ink() 顏色 } */
export function createPickAlign(api, hooks) {
  let svg, bar, text, first = null, over = null, wait = null, viewer = null, off = null, raf = 0, mouse = null, last = '', memo = new Map(), memoPlan = null;
  function build() {
    if (svg) return; document.head.append(Object.assign(el('style', '', CSS), { id: 'pickCss' })); const host = document.getElementById('view3d');
    svg = document.createElementNS(NS, 'svg'); svg.id = 'pickLines'; svg.setAttribute('aria-hidden', 'true'); bar = Object.assign(el('div'), { id: 'pickBar', hidden: true }); text = el('span'); text.setAttribute('role', 'status'); bar.append(text, button('取消', () => reset())); host.append(svg, bar);
    host.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || !hooks.on()) return; mouse = [e.clientX, e.clientY]; raf ||= requestAnimationFrame(() => { raf = 0; hover(); }); });
    host.addEventListener('pointerleave', () => { mouse = null; over = null; draw(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && (first || wait)) { e.stopImmediatePropagation(); reset(); } }, true);
  }
  const tell = (t, bad = false) => { last = t; bar.hidden = !t; bar.classList.toggle('bad', bad); text.textContent = t; bar.lastChild.hidden = !first; };
  function reset(say = '', bad = false) { const was = first || wait; first = over = wait = null; if (svg) { tell(say, bad); draw(); } if (was) hooks.done(); }
  // ---- 座標：車體座標 → 世界 → 畫面 ----
  function frame(plan) {
    const ch = plan.ch, deck = hooks.deck(), part = api.model()?.materialParts?.find(p => p.partId === deck), comp = S.comps.find(c => c.id === deck); if (!part || !comp) return null;
    const f = ch.decks ? deckFrame(part) : seatFrame(part, comp, S.topo.params), ground = (ch.decks ? 2 : 3) - ch.deckZ;
    return p => { const [x, y, z] = f.o.map((o, i) => o + f.x[i] * p.x + f.y[i] * p.y + f.z[i] * (p.z + ground)); return { x, y, z }; };
  }
  const at = (rect, plan, u) => { const p = { x: 0, y: 0, z: 0, ...u, [rect.flat[0]]: rect.flat[1] }; if ('z' in rect.range) p.z += plan.ch.cabin.z0; return p; };   // 立板的高低和存檔一樣從車體底面算
  const ends = (rect, axis, value) => { const o = Object.keys(rect.range).find(a => a !== axis); return rect.range[o].map(v => ({ [axis]: value, [o]: v })); };
  const ring = r => { const [a, b] = Object.keys(r.range); return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => ({ [a]: r.range[a][i], [b]: r.range[b][j] })); };
  const toScreen = (plan, rect, list) => { const f = frame(plan); if (!f) return null; const q = api.viewer().projectPoints(list.map(u => f(at(rect, plan, u)))); return q.every(Boolean) ? q : null; };
  const gap = ([x, y], [a, b]) => { const ux = b.x - a.x, uy = b.y - a.y, k = Math.max(0, Math.min(1, ((x - a.x) * ux + (y - a.y) * uy) / (ux * ux + uy * uy || 1))); return Math.hypot(a.x + ux * k - x, a.y + uy * k - y); };
  const inside = ([x, y], q) => { let ok = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i].y > y !== q[j].y > y && x < (q[j].x - q[i].x) * (y - q[i].y) / (q[j].y - q[i].y) + q[i].x) ok = !ok; return ok; };
  const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p.x * n.y - n.x * p.y; }, 0));
  /** 這一點由前到後看得到的實體：第一個能移的板子或機構；車殼是透明的，跳過。 */
  function keyAt([x, y], rects) {
    const robot = S.topo.robot, own = owners(S.modules, robot), ok = k => rects.some(r => r.item && r.key === k);
    for (const k of api.viewer().partsAt?.(x, y) || []) {
      const n = /bracket:(\d+)$/.exec(k)?.[1], b = n && api.model()?.brackets?.[n]?.board; if (b && ok(`board-${b}`)) return `board-${b}`;
      const id = /Mod\d+/.exec(k)?.[0], fn = id && own.get(id), g = fn && fn !== 'chassis' && groupsOf(S.modules, robot, fn).find(q => q.ids.includes(id)); if (g && ok(g.root)) return g.root;
    }
    return null;
  }
  /** 點到什麼：近的線優先，其次是蓋住這一點的最小實體。reachPx：線要多近才算。 */
  function find(plan, p, reachPx) {
    const rects = first ? goalsOf(plan, first.key) : rectsOf(plan), me = first && plan.items.find(i => i.key === first.key), want = first?.axis ? [first.axis] : me ? axesOf(me) : null, front = keyAt(p, rects); let best = null;
    for (const rect of rects) {
      if (!first && (!rect.item || front && rect.key !== front)) continue;   // 選第一塊時，被前面那塊擋住的邊不算
      const q4 = rect.item && toScreen(plan, rect, ring(rect)), near = q4 ? Math.min(reachPx, Math.max(4, .22 * Math.min(Math.hypot(q4[0].x - q4[1].x, q4[0].y - q4[1].y), Math.hypot(q4[1].x - q4[2].x, q4[1].y - q4[2].y)))) : reachPx;   // 畫面上很小的板子，邊的感應範圍跟著縮小，中間才點得到
      for (const l of linesOf(rect)) { if (want && !want.includes(l.axis) || l.side === 'mid' && (!first || rect.item)) continue; const q = toScreen(plan, rect, ends(rect, l.axis, l.value)); if (!q || Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) < 12) continue; const d = gap(p, q) + (l.side === 'mid' ? 2 : 0) + (rect.item ? 0 : 1); if (d <= near && (!best || d < best.d)) best = { ...l, d }; }
    }
    if (best && (best.d < 4 || !front || best.rect.key === front)) return best;   // 正好點在線上就用線；落在別塊板身上時，以那塊板為準
    const solid = rects.find(r => front && r.key === front) || rects.filter(r => r.item).map(rect => ({ rect, q: toScreen(plan, rect, ring(rect)) })).filter(r => r.q && inside(p, r.q)).sort((a, b) => area(a.q) - area(b.q))[0]?.rect; if (!solid) return best;   // 蓋在實體上時，實體優先於車體的線
    if (!first) return { rect: solid, axis: null, side: null };
    const mids = linesOf(solid).filter(l => l.side === 'mid' && want.includes(l.axis)); if (mids.length < 2) return mids[0] || null;
    return mids.sort((a, b) => { const d = l => { const v = Math.abs(l.value - me[l.axis]); return v < 0.6 ? 1e6 : v; }; return d(a) - d(b); })[0];   // 兩個方向都行：先對差得較少、還沒對齊的那個
  }
  const result = (plan, line) => { if (memoPlan !== plan) { memo = new Map(); memoPlan = plan; } const k = `${first.key}|${first.side}|${line.rect.key}|${line.axis}|${line.side}`; if (!memo.has(k)) memo.set(k, alignLine(plan, first.key, first.side, line)); return memo.get(k); };
  function hover() {
    const plan = !hooks.busy() && hooks.on() && hooks.ready(); over = plan && mouse ? find(plan, mouse, 10) : null; document.getElementById('view3d').style.cursor = over ? 'pointer' : ''; draw();
  }
  // ---- 畫線與預覽 ----
  function draw() {
    if (!svg) return; svg.replaceChildren(); const plan = hooks.on() && hooks.ready(); if (!plan || hooks.busy()) return;
    const host = svg.getBoundingClientRect(), ink = hooks.ink(), path = (rect, list, attrs, close) => { const q = toScreen(plan, rect, list); if (!q) return; const n = document.createElementNS(NS, 'path'); n.setAttribute('d', `M${q.map(p => `${p.x - host.left} ${p.y - host.top}`).join('L')}${close ? 'Z' : ''}`); for (const [k, v] of Object.entries({ fill: 'none', 'stroke-linecap': 'round', ...attrs })) n.setAttribute(k, v); svg.append(n); };
    const line = (l, attrs) => path(l.rect, ends(l.rect, l.axis, l.value), attrs), rects = rectsOf(plan), me = first && rects.find(r => r.key === first.key);
    if (me) {
      const axes = first.axis ? [first.axis] : Object.keys(me.range);
      for (const r of goalsOf(plan, me.key)) for (const l of linesOf(r)) if (axes.includes(l.axis) && (l.side !== 'mid' || !r.item)) line(l, { stroke: ink.guide, 'stroke-width': 2, 'stroke-dasharray': l.side === 'mid' ? '3 6' : '9 5', opacity: .75, 'data-line': `${r.key}|${l.axis}|${l.side}` });
      path(me, ring(me), { stroke: ink.pick, 'stroke-width': 3, fill: ink.pick, 'fill-opacity': .14, 'data-own': '' }, true); if (first.side) line(linesOf(me).find(l => l.axis === first.axis && l.side === first.side), { stroke: ink.pick, 'stroke-width': 7, 'data-first': '' });
    }
    if (!over) return;
    if (over.side === null) path(over.rect, ring(over.rect), { stroke: ink.pick, 'stroke-width': 3, 'data-over': '' }, true); else line(over, { stroke: first ? ink.target : ink.pick, 'stroke-width': 6, 'data-over': '' });
    if (first && me) { const r = result(plan, over); if (r.patch) { const i = plan.items.find(q => q.key === first.key), move = { ...me, range: Object.fromEntries(Object.entries(me.range).map(([a, v]) => [a, v.map(k => k + r.patch[a] - i[a])])) }; path(move, ring(move), { stroke: ink.target, 'stroke-width': 2.5, 'stroke-dasharray': '7 5', fill: ink.target, 'fill-opacity': .18, 'data-ghost': '' }, true); } }
  }
  // ---- 點 ----
  const ask = me => tell(first.side ? `「${me.label}」的${sideName(first.axis, first.side)}要對齊哪裡？點一條虛線或另一塊板。` : `「${me.label}」要搬到哪裡？點一條虛線，或點另一塊板對齊中心。`);
  /** 開始搬 key；還沒量好位置就先等。 */
  function begin(key) {
    build(); const plan = hooks.plan(); if (!plan) { if (plan === false) { reset(); hooks.done(); return; } wait = key; first = over = null; tell('正在量位置…'); bar.lastChild.hidden = false; return; }
    wait = null; const me = rectsOf(plan).find(r => r.item && r.key === key), item = plan.items.find(i => i.key === key); if (!me || !item || !canAlign(item)) { first = { key }; reset(item?.on ? '它鎖在手臂末端，跟著手臂走；要換位置請用「精確調整」。' : item?.fitted ? '它貼著車頭，位置跟著車體算，不能另外搬。' : '它現在沒有別的位置可以對齊；要換位置請用「精確調整」。', true); return; }
    first = { key, axis: null, side: null }; ask(me); draw();
  }
  function tap(x, y, kind) {
    if (!hooks.on() || hooks.busy()) return false; const plan = hooks.ready(); if (!plan || !first) return true;
    const p = [x, y], reach = kind === 'mouse' ? 10 : 18, me = rectsOf(plan).find(r => r.key === first.key), own = linesOf(me).filter(l => l.side !== 'mid').map(l => { const q = toScreen(plan, me, ends(me, l.axis, l.value)); return q && { ...l, d: gap(p, q) }; }).filter(l => l && l.d <= reach / 2).sort((a, b) => a.d - b.d)[0];
    const hit = find(plan, p, reach); if (own && !(own.axis === first.axis && own.side === first.side) && !(hit?.d <= own.d)) { first = { ...first, axis: own.axis, side: own.side }; over = null; ask(me); draw(); return true; }
    if (!hit) { reset(); return true; }
    const r = result(plan, hit), said = tellLine(r, hit), key = first.key; if (r.why) { tell(`${said}可以點別的地方。`, true); over = null; draw(); return true; }
    reset(said); if (r.moved) hooks.move(key, r.patch, said); return true;
  }
  return {
    /** 每次畫面更新後呼叫：接上目前的 3D、該收的收起來。 */
    sync() {
      const v = api.viewer(); if (v && v !== viewer) { build(); off?.(); viewer = v; off = v.subscribeProjection(() => { if (first || over) draw(); }); }
      if (!svg) return; const on = hooks.on(); svg.style.display = on ? '' : 'none'; if (!on) { if (first || wait) reset(); return; }
      if (wait && !hooks.busy() && hooks.ready()) { begin(wait); return; }
      if (first && hooks.ready() && !hooks.ready().items.some(i => i.key === first.key)) reset(); if (!hooks.busy()) draw();
    },
    begin, tap, clear() { if (last && !first && !wait) tell(''); },
    reset
  };
}

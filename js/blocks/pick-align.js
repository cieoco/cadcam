/** 「搬」：選到的板子或機構先亮起來，能放的面跟著亮。點一個面＝貼上去並對到最近的孔；點虛線或另一塊板＝對齊（點它自己的邊就改用那條邊）。
 *  滑鼠滑過先看到放好的樣子，點下去才放；手指點一下先看，再按「放這裡」。
 *  這裡只有點選、亮線與預覽；能不能放、放到哪裡由 align.js（對齊）與 places.js（貼面）算，和按鈕、數字欄位是同一套。 */
import { S } from './state.js';
import { el, button } from './my-robot-ui.js';
import { owners, groupsOf } from './my-robot.js';
import { forwardOf, postureFor, seatFrame } from './module-card.js';
import { basePlate } from './seat-rule.js';
import { deckFrame } from '../blocks3d/mecanum-solids.js';
import { alignLine, axesOf, canAlign, goalsOf, linesOf, gapTo, rectsOf, sideName, tellLine } from './align.js';
import { facesOf, homeFace, itemOf, landOn, tellLand, WAYS } from './places.js';

const NS = 'http://www.w3.org/2000/svg';
const CSS = '#pickLines{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden}#pickBar{position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:10px;max-width:min(560px,calc(100% - 340px));padding:6px 6px 6px 14px;background:var(--s2);border:1px solid var(--ac);border-radius:var(--r);color:var(--t1);font-size:15px;line-height:1.45}#pickBar[hidden]{display:none}#pickBar.bad{border-color:var(--bd)}#pickBar .go{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:700}#pickBar button[hidden]{display:none}#pickBar button{min-height:44px;padding:0 14px;font:inherit;border:1px solid var(--l2);border-radius:var(--r);background:var(--s1);color:var(--t1);cursor:pointer;flex:none}@media(max-width:640px){#pickBar{top:auto;bottom:8px;left:8px;right:8px;transform:none;max-width:none;font-size:14px}}';
/** hooks：{ on() 正在搬, done() 搬完或取消, plan() 排好的配置（還沒算好回 null）, deck() 承接板的零件 id, busy(), move(key, patch, text, hold) 換位置, hold(key, hold, text) 只記關係, carry(key, spot, text) 裝到機構上, replan(places) 換位置後重算, ink() 顏色 } */
export function createPickAlign(api, hooks) {
  let svg, bar, text, goBtn, spinBtn, stopBtn, faces = [], open = new Map(), timer = 0, first = null, over = null, wait = null, waitAsk = false, viewer = null, off = null, raf = 0, mouse = null, last = '', memo = new Map(), memoPlan = null, shift = null;
  function build() {
    if (svg) return; document.head.append(Object.assign(el('style', '', CSS), { id: 'pickCss' })); const host = document.getElementById('view3d');
    svg = document.createElementNS(NS, 'svg'); svg.id = 'pickLines'; svg.setAttribute('aria-hidden', 'true'); bar = Object.assign(el('div'), { id: 'pickBar', hidden: true }); text = el('span'); text.setAttribute('role', 'status'); goBtn = button('放這裡', () => confirm(), 'go'); spinBtn = button('轉 90°', () => spin()); spinBtn.className = 'spin'; stopBtn = button('取消', () => reset(), 'stop'); bar.append(text, goBtn, spinBtn, stopBtn); host.append(svg, bar);
    host.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || e.buttons || !hooks.on()) return; mouse = bar.contains(e.target) ? null : [e.clientX, e.clientY]; raf ||= requestAnimationFrame(() => { raf = 0; hover(); }); });
    host.addEventListener('pointerleave', () => { mouse = null; if (over && !over.held) { over = first?.base || null; if (first) speak(hooks.ready()); draw(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && (first || wait)) { e.stopImmediatePropagation(); reset(); } }, true);
  }
  const tell = (t, bad = false) => { last = t; bar.hidden = !t; bar.classList.toggle('bad', bad); text.textContent = t; stopBtn.hidden = !first; goBtn.hidden = !(first && (over?.held ? !bad : canBase())); spinBtn.hidden = !first || !canSpin(); stopBtn.textContent = first?.base ? '先放旁邊' : '取消'; };
  /** 建議的位置放得下：滑鼠滑到別處先看時，「放這裡」仍留著，指的是建議的位置。 */
  const canBase = () => { const plan = first?.base && hooks.ready(); return !!plan && !result(plan, first.base).why; };
  const canSpin = () => { const plan = hooks.ready(), i = plan && itemOf(plan, first.key); return !!i && !i.fitted && !i.alone && i.zone !== 'on' && !i.on && !/^side/.test(i.zone) && faces.length > 0; };
  function reset(say = '', bad = false) { const was = first || wait; first = over = wait = null; faces = []; open.clear(); clearTimeout(timer); api.viewer()?.glow?.ghost(null); if (svg) { tell(say, bad); draw(); } if (was) hooks.done(); }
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
  const remember = (plan, k, run) => { if (memoPlan !== plan) { memo = new Map(); memoPlan = plan; } if (!memo.has(k)) memo.set(k, run()); return memo.get(k); };
  /** 對齊一條線，或貼到一個面上：{ patch } 或 { spot } 或 { why }，加上要說的話。 */
  function result(plan, hit) {
    if (hit.home && !Number.isInteger(first.turn)) return remember(plan, `home|${first.key}`, () => suggest(plan));
    if (!hit.face) return remember(plan, `${first.key}|${first.side}|${hit.rect.key}|${hit.axis}|${hit.side}`, () => { const r = alignLine(plan, first.key, first.side, hit); return { ...r, say: tellLine(r, hit).replace(/已對齊。$/, '對齊。'), done: tellLine(r, hit) }; });
    const f = hit.face, step = v => Math.round(v / 4) * 4, u = hit.u && Object.fromEntries(Object.entries(hit.u).map(([a, v]) => [a, step(v)])), at = u ? Object.values(u).join() : hit.p ? hit.p.map(v => Math.round(v / 12)).join() : '';
    return remember(plan, `${first.key}>${f.id}|${first.turn ?? ''}|${f.host && !f.wrist && open.get(f.id) === false ? '' : at}`, () => { const r = landOn(plan, first.key, f, u || (hit.p ? { screen: b => { const q = toFlat(plan, [mid(b)]); return q ? Math.hypot(q[0].x - hit.p[0], q[0].y - hit.p[1]) : 1e6; } } : null), hooks.replan, first.turn); return { ...r, say: tellLand(r, f), done: tellLand(r, f, true) }; });
  }
  /** 程式建議的位置：排空間算出來的那一格。照建議放的記 auto：之後真的放不下別的東西時還能挪，並會告訴使用者。 */
  function suggest(plan) {
    const i = itemOf(plan, first.key), bad = plan.issues.find(q => q.level === 'error' && q.kind !== 'limit' && q.keys.includes(i.key)), f = homeFace(plan, i.key), more = hooks.grown(); if (bad) return { why: bad.text, say: `建議的位置放不下：${bad.text}` };
    const at = i.fitted ? '車頭兩片側板之間' : i.on ? '手臂末端' : f?.label || '車上', way = i.fitted || i.on ? '' : `，朝${WAYS[i.turn || 0]}`, say = `建議放在${at}${way}。${more}`, box = i.fitted || i.on ? union(plan.at.get(i.key).rest) : null;
    return { patch: { zone: i.zone, ...(i.fitted || i.on ? {} : { x: i.x, y: i.y, ...(i.turn ? { turn: i.turn } : {}), auto: true }) }, at: i, off: 0, ...(box ? { box } : {}), say, done: `已放在${at}${way}。${more}` };
  }
  const union = list => ({ lo: [0, 1, 2].map(k => Math.min(...list.map(b => b.lo[k]))), hi: [0, 1, 2].map(k => Math.max(...list.map(b => b.hi[k]))) });
  /** 轉 90°：停在原來那一面，重新找孔位；先看，再按「放這裡」。 */
  function spin() {
    const plan = hooks.ready(), i = plan && first && itemOf(plan, first.key); if (!i) return; first.turn = ((first.turn ?? i.turn ?? 0) + 1) % 4; open.clear();
    const was = over?.face && over.u ? over : null, face = was?.face || homeFace(plan, i.key); over = { face, u: was?.u || { x: i.x, y: i.y }, held: true }; if (first.base) first.base = over; speak(plan); draw(); scan();
  }
  function confirm() { const hit = over?.held ? over : first?.base || over; if (hit) commit(hit); }
  const mid = b => ({ x: (b.lo[0] + b.hi[0]) / 2, y: (b.lo[1] + b.hi[1]) / 2, z: (b.lo[2] + b.hi[2]) / 2 });
  /** 車體座標的點直接投影。 */
  const toFlat = (plan, list) => { const f = frame(plan), q = f && api.viewer().projectPoints(list.map(f)); return q?.every(Boolean) ? q : null; };
  /** 游標落在哪個面、面上的哪裡；好幾個面疊在一起時用離鏡頭最近、而且放得下的那個。 */
  function faceAt(plan, p) {
    const eye = api.viewer().getCameraPose?.().position, f = frame(plan), list = []; if (!eye || !f) return null;
    for (const face of faces) {
      if (!face.rect) continue; const q = toScreen(plan, face.rect, ring(face.rect)); if (!q || !inside(p, q)) continue;
      const [a, b] = Object.keys(face.rect.range), k = unproject(q, p); if (!k) continue;
      const u = { [a]: face.rect.range[a][0] + k[0] * (face.rect.range[a][1] - face.rect.range[a][0]), [b]: face.rect.range[b][0] + k[1] * (face.rect.range[b][1] - face.rect.range[b][0]) }, w = f(at(face.rect, plan, u)); list.push({ face, u, d: Math.hypot(w.x - eye[0], w.y - eye[1], w.z - eye[2]) });
    }
    list.sort((m, n) => m.d - n.d); return list.find(l => open.get(l.face.id)) || list[0] || null;
  }
  /** 畫面上的一點在四邊形（由正方形投影而成）裡的位置 [0–1, 0–1]。 */
  function unproject(q, [x, y]) {
    const [a, b, c, d] = q, dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, sx = a.x - b.x + c.x - d.x, sy = a.y - b.y + c.y - d.y, det = dx1 * dy2 - dx2 * dy1; if (Math.abs(det) < 1e-6) return null;
    const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det, m = [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y], A = m[0] - g * x, B = m[1] - h * x, C = m[3] - g * y, D = m[4] - h * y, n = A * D - B * C; if (Math.abs(n) < 1e-6) return null;
    const ex = x - m[2], ey = y - m[5]; return [(ex * D - B * ey) / n, (A * ey - ex * C) / n];
  }
  /** 這一點指到什麼：近的線、能帶板子的機構、另一塊板，最後才是面。 */
  function aim(plan, p, reachPx) {
    const front = keyAt(p, [...rectsOf(plan), ...faces.filter(f => f.host).map(f => ({ key: f.host.key, item: true }))]), host = faces.find(f => f.host && f.host.key === front), lines = canAlign(plan.items.find(i => i.key === first.key)) && !Number.isInteger(first.turn), hit = lines ? find(plan, p, reachPx) : null;
    if (hit && hit.d <= reachPx) {   // 線要點得準；離線遠一點，或那條線對不過去、本來就對齊了，就當作貼到面上
      const f = (!front || front === first.key) && (hit.d > Math.min(6, reachPx * .6) || !result(plan, hit).moved) && faceAt(plan, p); return f && open.get(f.face.id) ? f : hit;
    }
    if (host && front !== first.key) return { face: host, p }; if (hit) return hit; return faceAt(plan, p);
  }
  const speak = plan => { if (!over) { ask(); return; } const r = result(plan, over); tell(r.why ? `${r.say}${/。$/.test(r.say) ? '' : '。'}` : r.say, !!r.why); };
  function hover() {
    const plan = !hooks.busy() && hooks.on() && hooks.ready(); if (over?.held && over !== first?.base || !first) return; const was = over; over = plan && mouse && aim(plan, mouse, 10) || first.base || null; document.getElementById('view3d').style.cursor = over ? 'pointer' : ''; if (plan && (over || was)) speak(plan); draw();
  }
  /** 先畫面、再一面一面算放不放得下，畫面才不會卡住。 */
  function scan() { clearTimeout(timer); timer = setTimeout(() => { const plan = first && hooks.ready(), f = plan && !hooks.busy() && faces.find(q => !open.has(q.id)); if (!f) return; const c = f.rect && Object.fromEntries(Object.entries(f.rect.range).map(([a, [lo, hi]]) => [a, (lo + hi) / 2])); open.set(f.id, !landOn(plan, first.key, f, c, hooks.replan, first.turn).why); draw(); hooks.lit(); scan(); }, 16); }
  // ---- 畫線與預覽 ----
  /** 沒在搬的時候：畫出選到的項目離基準多遠。 */
  function dims() {
    const key = !hooks.on() && !hooks.busy() && hooks.dims(), plan = key && hooks.ready(), i = plan && plan.items.find(q => q.key === key); if (!i?.hold) return; const host = svg.getBoundingClientRect(), ink = hooks.ink();
    const put = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text) n.textContent = text; svg.append(n); }, draw1 = (q, attrs) => q && put('path', { d: `M${q.map(p => `${p.x - host.left} ${p.y - host.top}`).join('L')}`, fill: 'none', 'stroke-linecap': 'round', ...attrs });
    for (const [axis, t] of Object.entries(i.hold)) {
      const g = gapTo(plan, key, axis, t); if (!g) continue; const { line, own } = g, other = Object.keys(own.rect.range).find(a => a !== axis), mid = (own.rect.range[other][0] + own.rect.range[other][1]) / 2;
      draw1(toScreen(plan, line.rect, ends(line.rect, axis, line.value)), { stroke: ink.guide, 'stroke-width': 3, 'stroke-dasharray': '9 5', 'data-base': axis }); draw1(toScreen(plan, own.rect, ends(own.rect, axis, own.value)), { stroke: ink.pick, 'stroke-width': 4 });
      const q = toScreen(plan, own.rect, [{ [axis]: own.value, [other]: mid }, { [axis]: line.value, [other]: mid }]); if (!q) continue; draw1(q, { stroke: ink.target, 'stroke-width': 2 });
      put('text', { x: (q[0].x + q[1].x) / 2 - host.left + 8, y: (q[0].y + q[1].y) / 2 - host.top - 8, fill: ink.target, stroke: ink.halo, 'stroke-width': 4, 'paint-order': 'stroke', 'font-size': 15, 'font-weight': 700, 'data-gap': axis }, `${Math.abs(g.shown)} mm`);
    }
  }
  function draw() {
    shift = null; if (!svg) return; svg.replaceChildren(); if (!first && !hooks.on()) { dims(); return; } const plan = hooks.on() && hooks.ready(); if (!plan || hooks.busy()) return;
    const host = svg.getBoundingClientRect(), ink = hooks.ink(), path = (rect, list, attrs, close) => { const q = toScreen(plan, rect, list); if (!q) return; const n = document.createElementNS(NS, 'path'); n.setAttribute('d', `M${q.map(p => `${p.x - host.left} ${p.y - host.top}`).join('L')}${close ? 'Z' : ''}`); for (const [k, v] of Object.entries({ fill: 'none', 'stroke-linecap': 'round', ...attrs })) n.setAttribute(k, v); svg.append(n); };
    const line = (l, attrs) => path(l.rect, ends(l.rect, l.axis, l.value), attrs), rects = rectsOf(plan), me = first && rects.find(r => r.key === first.key); api.viewer()?.glow?.ghost?.(null);
    for (const f of faces) if (f.rect && open.get(f.id)) path(f.rect, ring(f.rect), { stroke: ink.pick, 'stroke-width': 1.5, 'stroke-opacity': .8, fill: ink.pick, 'fill-opacity': over?.face === f ? .26 : .15, 'data-face': f.id }, true);
    if (me) {
      if (!Number.isInteger(first.turn)) { const axes = first.axis ? [first.axis] : Object.keys(me.range);
      for (const r of goalsOf(plan, me.key)) for (const l of linesOf(r)) if (axes.includes(l.axis) && (l.side !== 'mid' || !r.item)) line(l, { stroke: ink.guide, 'stroke-width': 2, 'stroke-dasharray': l.side === 'mid' ? '3 6' : '9 5', opacity: .75, 'data-line': `${r.key}|${l.axis}|${l.side}` }); }
      if (!first.base) path(me, ring(me), { stroke: ink.pick, 'stroke-width': 3, fill: ink.pick, 'fill-opacity': .14, 'data-own': '' }, true); if (first.side && !first.base) line(linesOf(me).find(l => l.axis === first.axis && l.side === first.side), { stroke: ink.pick, 'stroke-width': 7, 'data-first': '' });
    }
    if (!over) return;
    const r = first && result(plan, over), bad = r?.why ? ink.bad : null;
    if (over.home && bad) return; if (over.face?.rect && bad) path(over.face.rect, ring(over.face.rect), { stroke: bad, 'stroke-width': 2, fill: bad, 'fill-opacity': .1, 'data-refused': over.face.id }, true);
    if (!over.face && !over.home) line(over, { stroke: bad || ink.target, 'stroke-width': 6, 'data-over': '' });
    if (!r || bad) return; const ghost = { stroke: ink.target, 'stroke-width': 2.5, 'stroke-dasharray': '7 5', fill: ink.target, 'fill-opacity': .18, 'data-ghost': '' };
    if (r.box) { const { lo, hi } = r.box; for (const z of [lo[2], hi[2]]) { const q = toFlat(plan, [[lo[0], lo[1]], [hi[0], lo[1]], [hi[0], hi[1]], [lo[0], hi[1]]].map(([x, y]) => ({ x, y, z }))); if (q) { const n = document.createElementNS(NS, 'path'); n.setAttribute('d', `M${q.map(p => `${p.x - host.left} ${p.y - host.top}`).join('L')}Z`); for (const [k, v] of Object.entries(ghost)) n.setAttribute(k, v); svg.append(n); } } return; }
    const seat = r.at || r.patch && !over.face && !over.home && { ...plan.items.find(q => q.key === first.key), ...r.patch, uno: false }, to = seat && rectsOf({ ...plan, items: [...plan.items.filter(q => q.key !== first.key), seat] }).find(q => q.key === first.key); if (to) path(to, ring(to), ghost, true); if (seat?.card) solid(plan, seat, ink.target);
  }
  /** 機構放好的樣子：把 3D 裡那一組照新的座標多畫一份半透明的。 */
  function solid(plan, i, color) {
    const ids = new Set(i.ids), comps = S.comps.filter(c => ids.has(c.moduleId)), plate = basePlate(comps, S.modules.filter(m => ids.has(m.id))), part = plate && api.model()?.materialParts?.find(p => p.partId === plate.id), f = frame(plan); if (!part || !f || !api.viewer().glow?.ghost) return;
    const a = seatFrame(part, plate, S.topo.params, { posture: i.seated ? 'flat' : postureFor(i.moduleId, i.zone), forward: i.seated ? { a: 1, b: 0 } : forwardOf(i.moduleId) }), arr = p => [p.x, p.y, p.z], o = arr(f({ x: i.x, y: i.y, z: plan.ch.deckZ + (i.lift || i.card.gapMm || 0) })), ray = (x, y, z) => arr(f({ x: i.x + x, y: i.y + y, z: plan.ch.deckZ + (i.lift || i.card.gapMm || 0) + z })).map((v, k) => v - o[k]), q = (i.turn || 0) * Math.PI / 2, X = ray(Math.cos(q), Math.sin(q), 0), Y = ray(-Math.sin(q), Math.cos(q), 0), Z = ray(0, 0, 1);
    const R = [0, 1, 2].map(r => [0, 1, 2].map(c => X[r] * a.x[c] + Y[r] * a.y[c] + Z[r] * a.z[c])), t = o.map((v, r) => v - R[r][0] * a.o[0] - R[r][1] * a.o[1] - R[r][2] * a.o[2]);
    shift = [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, ...t, 1];
    const of = new Map(comps.map(c => [c.id, 1])); api.viewer().glow.ghost((k, id) => of.has(id) || of.has(String(id || '').split('/')[0]) || ids.has(/Mod\d+/.exec(k)?.[0]), [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, ...t, 1], color);
  }
  // ---- 點 ----
  const nameNow = plan => (itemOf(plan, first.key)?.label || '').replace(/（.*）/, '');
  const ask = () => { const plan = hooks.ready(); if (plan) tell(first.side ? `「${nameNow(plan)}」的${sideName(first.axis, first.side)}要對齊哪裡？點一條虛線或另一塊板。` : `「${nameNow(plan)}」要搬到哪裡？點亮起來的面，或點虛線、另一塊板對齊。`); };
  /** 開始搬 key；還沒量好位置就先等。 */
  function begin(key, propose = false) {
    build(); const plan = hooks.plan(); if (!plan) { if (plan === false) { reset(); hooks.done(); return; } wait = key; waitAsk = propose; first = over = null; tell('正在量位置…'); stopBtn.hidden = false; return; }
    wait = null; const item = itemOf(plan, key); faces = item ? facesOf(plan, key) : []; open.clear();
    if (propose && item && !item.alone) { first = { key, axis: null, side: null }; first.base = over = { home: true, face: null, held: true }; speak(plan); draw(); scan(); hooks.lit(); return; }
    if (!faces.length && !canAlign(item)) { first = { key }; reset(item?.alone ? `「${item.label}」${item.alone}。先放在旁邊。` : item?.fitted ? '它貼著車頭，位置跟著車體算，不能另外搬。' : '它現在沒有別的位置可以放；要換位置請用「更多調整」。', true); return; }
    first = { key, axis: null, side: null }; ask(); draw(); scan();
  }
  function commit(hit) {
    const plan = hooks.ready(); if (!plan || !first) return; const r = result(plan, hit), key = first.key, said = r.done || r.say; if (r.why) { over = null; tell(`${r.say}可以點別的地方。`, true); draw(); return; }
    const hold = hit.face || hit.home ? null : { axis: hit.axis, side: r.side, to: hit.rect.key, at: hit.side };
    if (r.spot) hooks.carry(key, r.spot, said); else if (r.moved !== false) hooks.move(key, r.patch, said, hit.home ? null : hold); else hooks.hold(key, hold, said);
    reset(said);   // 先送出再收：收起來之後，排好的配置就不在了
  }
  function tap(x, y, kind) {
    if (!hooks.on() || hooks.busy()) return false; const plan = hooks.ready(); if (!plan || !first) return true;
    const p = [x, y], reach = kind === 'mouse' ? 10 : 15, me = rectsOf(plan).find(r => r.key === first.key), own = (me && !first.base && !Number.isInteger(first.turn) ? linesOf(me) : []).filter(l => l.side !== 'mid').map(l => { const q = toScreen(plan, me, ends(me, l.axis, l.value)); return q && { ...l, d: gap(p, q) }; }).filter(l => l && l.d <= reach / 2).sort((a, b) => a.d - b.d)[0];
    const hit = aim(plan, p, reach); if (own && !(own.axis === first.axis && own.side === first.side) && !(hit?.d <= own.d)) { first = { ...first, axis: own.axis, side: own.side }; over = mouse = null; ask(); draw(); return true; }
    if (!hit) { if (first.base) { over = first.base; speak(plan); draw(); } else reset(); return true; } if (kind === 'mouse') { commit(hit); return true; }
    over = { ...hit, held: true }; speak(plan); draw(); return true;   // 手指沒有「滑過」：先看，再按「放這裡」
  }
  return {
    /** 每次畫面更新後呼叫：接上目前的 3D、該收的收起來。 */
    sync() {
      const v = api.viewer(); if (v && v !== viewer) { build(); off?.(); viewer = v; off = v.subscribeProjection(() => { if (first || over || svg?.childElementCount) draw(); }); }
      if (!svg) return; const on = hooks.on(); svg.style.display = on || hooks.dims() ? '' : 'none'; if (!on) { if (first || wait) reset(); else draw(); return; }
      if ((wait || first) && !hooks.busy() && !hooks.ready()) hooks.plan();   // 量到一半作品又變了：重新量，不然會一直等
      if (wait && !hooks.busy() && hooks.ready()) { begin(wait, waitAsk); return; }
      if (first && hooks.ready() && !itemOf(hooks.ready(), first.key)) reset(); if (!hooks.busy()) draw();
    },
    /** 車體座標的點 → 畫面座標。 */ flat: (plan, list) => toFlat(plan, list),
    begin, tap, confirm, /** 正在看的位置：把零件從現在的地方搬過去的矩陣；沒有就是 null。 */ shift: () => shift, /** 有東西可以按「放這裡」。 */ ready: () => !!first && (over?.held ? !bar.classList.contains('bad') : canBase()), /** 能帶板子的機構：搬的時候也亮起來。 */ hosts: () => first ? faces.filter(f => f.host && open.get(f.id)).map(f => f.host.key) : [], clear() { if (last && !first && !wait) tell(''); },
    reset
  };
}

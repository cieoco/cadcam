/** 排空間的視窗：上視圖、側視圖、每個模組的區域與位置、電控與底盤尺寸。拖曳與欄位改的是同一份候選，確認才寫入作品。用到才載入。 */
import { S } from './state.js';
import { dimensionHandle } from './dimension-handle.js';
import { shell, el, button, save, runAssembly } from './my-robot-ui.js';
import { ZONES, sizeOf, wheelMotors } from './module-card.js';
import { groupsOf, FUNCTIONS } from './my-robot.js';
import { KITS, boardById } from './board-specs.js';
import { BATTERIES, DECK_KIT, ELECTRONICS_DEFAULTS, blocklyCount, blocklyMax, boardInfo, boardsFor, checkOutputs, powerNotes, unmeasured, wiringNotes } from './electronics.js';
import { boxChassis, checkSpace, balance, placeItem, CHASSIS_RANGE, DOUBLE_RANGE, doubleProblem, STEP_MM } from './space.js';
import { planRobot, readSpace, placeOf } from './robot-space.js';
import { AXES, alignTo, axesOf, canAlign, snapPoint, tellAlign, keptHold } from './align.js';

const CSS = `.my-robot.space{width:min(1080px,calc(100vw - 16px))}.space .sp-main{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,360px);gap:16px}.space svg{display:block;width:100%;background:var(--s1);border:1px solid var(--l1);border-radius:var(--r);touch-action:none}.space figure{margin:0 0 10px}.space figcaption{font-size:13px;color:var(--t2);margin:4px 0}
.space .sp-issues{margin:0 0 10px;padding:0;display:block}.space .sp-issues li{list-style:none;font-size:14px;line-height:1.5;padding:6px 10px;border-radius:var(--r);margin-bottom:6px;background:var(--bdb);color:var(--bd)}.space .sp-issues li.warn{background:var(--wnb);color:var(--wn)}.space .sp-issues li.ok{background:var(--okb);color:var(--ok)}.space .sp-issues li.tip{background:var(--s2);color:var(--a2)}
.space .sp-align{margin-top:6px}.space fieldset{border:1px solid var(--l1);border-radius:var(--r);margin:0 0 10px;padding:6px 10px 10px;min-width:0}.space legend{font-size:14px;font-weight:700;padding:0 4px}.space .sp-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.space label{display:block;font-size:13px;color:var(--t2);min-width:0}.space select,.my-robot.space input:not([type=checkbox]){box-sizing:border-box;width:100%;min-height:44px;font-size:16px;border:1px solid var(--l2);border-radius:var(--r);padding:4px 6px;background:var(--s1);color:var(--t1)}
.space .sp-item{padding:8px 0;border-top:1px solid var(--l1)}.space .sp-item:first-of-type{border-top:0}.space .sp-item.bad>b{color:var(--bd)}.space .sp-item>b{display:block;font-size:14px;margin-bottom:4px}.space .sp-check{display:flex;align-items:center;gap:8px;min-height:44px}.space .sp-check input{width:22px;height:22px;flex:none}.space details summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:14px}.space .sp-note{font-size:13px;line-height:1.5;margin:6px 0 0;color:var(--t2)}
@media(max-width:760px){.space .sp-main{grid-template-columns:minmax(0,1fr)}.space footer{flex-wrap:wrap}.space footer .mr-status{flex:1 0 100%}}`;
const NS = 'http://www.w3.org/2000/svg', COLORS = ['#2c6fbb', '#b45f06', '#5b3f9e', '#1f7a5c', '#a23b72', '#4d6470', '#8a6d1a'], f1 = v => Number(v.toFixed(1)), clone = v => structuredClone(v);
const signed = (v, a, b) => Math.abs(v) < 0.05 ? '正中' : `偏${v > 0 ? a : b} ${f1(Math.abs(v))} mm`;

const workNow = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, counter: S.counter, sizeLimit: S.topo.sizeLimit, assemblyMembers: S.topo.assemblyMembers });

/** add＝這次要新增電控；取消就不會留下。 */
export async function openSpace(api, add = false) {
  if (!document.getElementById('spaceCss')) document.head.append(Object.assign(el('style', '', CSS), { id: 'spaceCss' }));
  const { dialog, body, foot, close } = shell('排空間'); dialog.classList.add('space');
  const wait = el('p', '', '正在量每個機構占多大…'); body.append(wait); foot.append(button('取消', close)); await new Promise(r => setTimeout(r, 30));
  const work = workNow(), robot = clone(S.topo.robot); robot.space ||= {}; robot.space.place ||= {}; if (add) robot.slots.electronics ||= [];
  if ('electronics' in robot.slots && !robot.electronics) robot.electronics = { ...clone(ELECTRONICS_DEFAULTS), ...(wheelMotors(S.comps) ? DECK_KIT : {}) };
  for (const f of FUNCTIONS) for (const g of groupsOf(work.modules, robot, f.id)) { try { readSpace({ ...work }, { ...robot, slots: { [f.id]: g.ids } }); } catch (e) { console.error(e); } await new Promise(r => setTimeout(r)); if (!dialog.open) return; }   // 先逐個量好，畫面不會卡住
  let state = planRobot(work, robot);
  if (!state.plan) { wait.textContent = state.chassis ? '目前的底盤沒有水平的標準板可以承接，請換一個底盤。' : '先選車體，才能排空間。'; return; }
  wait.remove();
  const main = el('div', 'sp-main'), left = el('section'), right = el('section'), figure = (label, height) => { const fig = el('figure'), svg = document.createElementNS(NS, 'svg'); svg.style.height = height; svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', label); fig.append(svg, el('figcaption', '', label)); left.append(fig); return svg; };
  const topSvg = figure('上視・頂板：右邊是車頭。實線＝靜止，虛線＝活動範圍。拖圓點移動。', 'min(34vh,380px)'), cabinSvg = figure('上視・艙內：控制板與電池。實線框是可用範圍。', 'min(24vh,220px)'), sideSvg = figure('側視：右邊是車頭。', 'min(22vh,170px)'), issues = el('ul', 'sp-issues'), form = el('div');
  left.append(el('p', 'sp-note', '用方塊估算，孔位與真正的互撞在組立時才算。')); left.prepend(issues); right.append(form); main.append(left, right); body.append(main);
  const colorOf = new Map(); const color = k => colorOf.get(k) || colorOf.set(k, COLORS[colorOf.size % COLORS.length]).get(k);

  const redo = () => { state = planRobot(work, robot); paint(); };
  const place = (key, patch) => { const now = state.plan.items.find(i => i.key === key), next = { zone: now.zone, x: now.x, y: now.y, ...(Number.isFinite(now.turn) ? { turn: now.turn } : {}), ...keptHold(now, patch), ...patch }; robot.space.place[key] = next; redo(); };
  const resizeDeck = (k, mm) => {
    const count = (mm - 5) / STEP_MM, [lo, hi] = DOUBLE_RANGE[k];
    const lock = { ...state.plan.spec, [k]: count < lo || count > hi ? count : Math.round(count) };
    const problem = doubleProblem(lock);
    if (problem) { api.notify(problem); paint(); return; }
    robot.space.lock = lock;
    redo();
  };
  function paint() { const active = document.activeElement?.dataset?.sp; draw(state.plan); list(); fields(); if (active) form.querySelector(`[data-sp="${CSS_escape(active)}"]`)?.focus(); }
  function draw(plan) {
    const { ch, items } = plan, whole = plan.active, lim = work.sizeLimit, half = i => Math.max(Math.abs(whole.lo[i]), whole.hi[i], (i ? lim?.widthMm : lim?.lengthMm) / 2 || 0) + 14, w = half(0), h = half(1);
    const bad = new Set(plan.issues.filter(i => i.level === 'error').flatMap(i => i.keys)), warn = new Set(plan.issues.filter(i => i.level === 'warn').flatMap(i => i.keys));
    const view = (svg, box, y) => {
      svg.setAttribute('viewBox', box.join(' ')); svg.replaceChildren(); const u = Math.max(box[2] / (svg.clientWidth || 500), box[3] / (svg.clientHeight || 300));
      const rect = (b, more) => { const n = document.createElementNS(NS, 'rect'), [y0, y1] = y(b); for (const [k, v] of Object.entries({ x: b.lo[0], y: y0, width: b.hi[0] - b.lo[0], height: y1 - y0, fill: 'none', 'stroke-width': 1.6 * u, ...more })) n.setAttribute(k, v); svg.append(n); return n; };
      const text = (x, yy, t, more = {}) => { const n = document.createElementNS(NS, 'text'); for (const [k, v] of Object.entries({ x, y: yy, 'font-size': 12 * u, 'text-anchor': 'middle', fill: '#24496e', 'pointer-events': 'none', ...more })) n.setAttribute(k, v); n.textContent = t; svg.append(n); };
      return { rect, text, u };
    };
    const top = view(topSvg, [-w, -h, 2 * w, 2 * h], b => [-b.hi[1], -b.lo[1]]), side = view(sideSvg, [-w, -whole.hi[2] - 16, 2 * w, whole.hi[2] + 30], b => [-b.hi[2], -b.lo[2]]);
    const deck = { lo: [-ch.A / 2, -ch.B / 2, ch.deckZ - 3], hi: [ch.A / 2, ch.B / 2, ch.deckZ] }, plates = ch.decks ? ch.decks.map(d => ({ lo: [d.x - 43, d.y - 104.1, ch.deckZ - 2], hi: [d.x + 43, d.y + 104.1, ch.deckZ] })) : [deck], floor = { lo: [-ch.A / 2, 0, ch.cabin.z0 - 3], hi: [ch.A / 2, 0, ch.cabin.z0] };
    const cabin = items.filter(i => i.board && i.zone === 'cabin'), low = view(cabinSvg, [-ch.A / 2 - 24, -ch.B / 2 - 6, ch.A + 48, ch.B + 12], b => [-b.hi[1], -b.lo[1]]); cabinSvg.parentNode.hidden = !cabin.length;
    low.rect(deck, { fill: '#e6ecf1', stroke: '#7b8fa3' }); low.rect({ lo: [-ch.A / 2, -ch.cabin.width / 2], hi: [ch.A / 2, ch.cabin.width / 2] }, { fill: '#fff', stroke: '#7b8fa3' });
    top.rect(ch.box, { fill: '#e6ecf1', stroke: '#b9c6d1' }); for (const d of plates) top.rect(d, { fill: '#fff', stroke: '#7b8fa3' }); side.rect(ch.box, { fill: '#e6ecf1', stroke: '#b9c6d1' }); for (const b of [...plates, floor]) side.rect(b, { fill: '#9fb0bf', stroke: '#7b8fa3' });
    if (lim) { const b = { lo: [-(lim.lengthMm || 2 * w) / 2, -(lim.widthMm || 2 * h) / 2, 0], hi: [(lim.lengthMm || 2 * w) / 2, (lim.widthMm || 2 * h) / 2, lim.heightMm || whole.hi[2]] }, dx = (plan.rest.lo[0] + plan.rest.hi[0]) / 2, dy = (plan.rest.lo[1] + plan.rest.hi[1]) / 2, at = { lo: [b.lo[0] + dx, b.lo[1] + dy, 0], hi: [b.hi[0] + dx, b.hi[1] + dy, b.hi[2]] }, over = plan.issues.some(i => i.kind === 'limit' && i.level === 'error'); for (const v of [top, side]) v.rect(at, { stroke: over ? '#c62f2f' : '#2a8a57', 'stroke-width': 1.2 * v.u, 'stroke-dasharray': `${8 * v.u} ${3 * v.u} ${2 * v.u} ${3 * v.u}` }); }
    for (const i of items) {
      if (i.alone) continue;
      const p = placeItem(i, ch, items), c = bad.has(i.key) ? '#c62f2f' : color(i.key);
      for (const v of cabin.includes(i) ? [low, side] : [top, side]) { if (p.active !== p.rest && !i.board) for (const b of p.active) v.rect(b, { stroke: bad.has(i.key) || warn.has(i.key) ? '#c62f2f' : c, 'stroke-dasharray': `${5 * v.u} ${4 * v.u}` }); for (const b of p.rest) { const shown = i.board && p.unknownHeight ? { lo: b.lo, hi: [b.hi[0], b.hi[1], b.lo[2] + 8] } : b, n = v.rect(shown, { fill: c, 'fill-opacity': .16, stroke: c }); n.dataset.item = i.key; } }
    }
    for (const v of [top, side]) v.text(ch.box.hi[0] - 4 * v.u, v === top ? -h + 16 * v.u : 12 * v.u, '車頭 →', { 'text-anchor': 'end', 'font-weight': 700 });
    const cg = balance(ch, items, state.chassisCard).cg; if (cg) for (const [v, y] of [[top, -cg[1]], [side, -cg[2]]]) { const n = document.createElementNS(NS, 'circle'); for (const [k, q] of Object.entries({ cx: cg[0], cy: y, r: 4 * v.u, fill: '#d6453d', stroke: '#fff', 'stroke-width': v.u, 'pointer-events': 'none' })) n.setAttribute(k, q); v.rect({ lo: [0, 0, 0], hi: [0, 0, 0] }, {}).replaceWith(n); }
    if (ch.spec?.kind === 'double') {
      for (const [key, label, value, point, direction] of [
        ['cols', '長', ch.A, { x: ch.A / 2, y: 0 }, { x: 0.5, y: 0 }],
        ['rows', '寬', ch.B, { x: 0, y: ch.B / 2 }, { x: 0, y: 0.5 }]
      ]) {
        const [min, max] = DOUBLE_RANGE[key].map(n => n * STEP_MM + 5);
        dimensionHandle(topSvg, { key: 'chassis/' + key, label, value, point, direction, min, max,
          quantize: v => Math.round((v - 5) / STEP_MM) * STEP_MM + 5, commit: v => resizeDeck(key, v) });
      }
    }
    for (const i of items) if (!i.fitted && !i.on && !i.alone) dimensionHandle(cabin.includes(i) ? cabinSvg : topSvg, { key: i.key, label: i.label.replace(/（.*）/, ''), point: { x: i.x, y: -i.y }, direction: { x: 1, y: 0 }, value: 0, step: STEP_MM, color: bad.has(i.key) ? '#c62f2f' : color(i.key), plane: { value: { x: i.x, y: i.y }, fromScreen: q => ({ x: q.x, y: -q.y }), project: q => ({ x: q.x, y: -q.y }), constrain: q => { const s = snapPoint(state.plan, i.key, { x: q.x, y: q.y }), on = a => s.lines.some(l => l.axis === a), step = a => i[a] + Math.round((q[a] - i[a]) / STEP_MM) * STEP_MM; return { x: on('x') ? s.x : step('x'), y: on('y') ? s.y : step('y') }; }, preview: q => { hint(i, q); guides(cabin.includes(i) ? cabinSvg : topSvg, i, q); }, commit: q => place(i.key, q) }, cancel: list });
  }
  // 拖曳途中只重算檢查，不改底盤，也不重畫把手。
  const hint = (i, q) => list(checkSpace(state.plan.ch, state.plan.items.map(k => k.key === i.key ? { ...k, ...q } : k), work.sizeLimit));
  /** 拖到邊緣、正中或別人的中心時，畫一條線並寫出對到什麼。 */
  function guides(svg, i, q) {
    svg.querySelectorAll('.sp-guide').forEach(n => n.remove()); const [x0, y0, w, h] = svg.getAttribute('viewBox').split(' ').map(Number), u = Math.max(w / (svg.clientWidth || 500), h / (svg.clientHeight || 300));
    for (const l of snapPoint(state.plan, i.key, { x: q.x, y: q.y }, 0.05).lines) {
      const add = (t, a, text) => { const n = document.createElementNS(NS, t); n.setAttribute('class', 'sp-guide'); for (const [k, v] of Object.entries({ 'pointer-events': 'none', ...a })) n.setAttribute(k, v); if (text) n.textContent = text; svg.append(n); }, up = l.axis === 'x';
      add('line', { x1: up ? l.at : x0, x2: up ? l.at : x0 + w, y1: up ? y0 : -l.at, y2: up ? y0 + h : -l.at, stroke: '#d6453d', 'stroke-width': 1.4 * u, 'stroke-dasharray': `${6 * u} ${4 * u}` });
      add('text', { x: up ? l.at + 5 * u : x0 + 6 * u, y: up ? y0 + h - 6 * u : -l.at - 5 * u, 'font-size': 12 * u, 'font-weight': 700, fill: '#d6453d' }, l.text);
    }
  }
  function list(live) {
    const r = live?.issues ? live : state.plan, out = [], add = (cls, text) => { const li = el('li', cls, text); out.push(li); };
    for (const i of r.issues) add(i.level === 'warn' ? 'warn' : '', i.text + (i.level === 'warn' && i.kind === 'motion' ? '組立時會再精算。' : ''));
    if (!r.issues.length) add('ok', '每個模組都放得下，動作時也不重疊。');
    if (!live?.issues) {
      if (state.least) { const m = state.least, c = m.ch, n = m.items.filter(i => !i.board).length; add('tip', `${n ? `放這 ${n} 個機構` : '只放底盤'}${m.items.some(i => i.board) ? '和電控' : ''}，車體至少要長 ${c.A + 20} × 寬 ${f1(c.box.hi[1] - c.box.lo[1])} × 高 ${f1(c.box.hi[2])} mm（頂板 ${c.A} × ${c.B}）${m.ok ? '' : '，這樣仍有放不下的'}。`); }
      if (state.resize) { const a = boxChassis(state.resize.from), b = boxChassis(state.resize.to); add('tip', `底盤要跟著改：長 ${a.A}→${b.A}、寬 ${a.B}→${b.B}、艙內淨高 ${a.cabin.height}→${b.cabin.height} mm。按「組立」才會改。`); }
      if (r.fixes?.length) add('tip', `可以這樣改：${r.fixes.join('；')}。`);
      const e = robot.electronics; if (e && 'electronics' in robot.slots) { for (const t of checkOutputs(e, state.need).lines) add('', t); for (const t of powerNotes(e, state.need, wheelMotors(S.comps))) add('warn', t); }
      for (const n of state.skipped) add('warn', `「${n}」沒有標準座板，不能排進空間。`);
    }
    issues.replaceChildren(...out);
  }
  const number = (label, key, value, commit, more = {}) => { const l = el('label', '', label), i = Object.assign(el('input'), { type: 'number', step: 'any', inputMode: 'decimal', value: value ?? '', ...more }); i.dataset.sp = key; i.onchange = () => { const v = Number(i.value); if (i.value.trim() === '' ? !more.blank : !Number.isFinite(v) || !i.checkValidity()) { i.value = value ?? ''; return; } commit(i.value.trim() === '' ? null : v); }; l.append(i); return l; };
  const choose = (label, key, options, value, commit) => { const l = el('label', '', label), s = el('select'); s.dataset.sp = key; s.append(...options.map(([v, t]) => new Option(t, v, false, v === value))); s.onchange = () => commit(s.value); l.append(s); return l; };
  const box = title => { const f = el('fieldset'); f.append(el('legend', '', title)); return f; }, check = (label, key, on, commit) => { const l = el('label', 'sp-check'), i = Object.assign(el('input'), { type: 'checkbox', checked: on }); i.dataset.sp = key; i.onchange = () => commit(i.checked); l.append(i, document.createTextNode(label)); return l; };
  let openSizes = false, said = null;
  function fields() {
    const { plan } = state, bad = new Set(plan.issues.filter(i => i.level === 'error').flatMap(i => i.keys)), out = [], mods = box('模組位置（mm，離底盤中心，一格 8 mm）');
    for (const i of plan.items) {
      const row = el('div', `sp-item${bad.has(i.key) ? ' bad' : ''}`), line = el('div', 'sp-row'); row.dataset.item = i.key; row.append(el('b', '', i.label), line);
      const zones = i.board ? plan.ch.decks ? ['sideL', 'sideR', 'cabin', 'deck'] : ['cabin', 'rear', 'deck'] : i.fn === 'gripper' && state.items.some(k => k.fn === 'arm') ? ['wrist', 'front', 'deck'] : ['front', 'deck', 'rear'];
      line.append(choose('區域', `${i.key}/zone`, zones.map(z => [z, ZONES.find(q => q.id === z).label]), i.zone, zone => { robot.space.place[i.key] = { zone }; redo(); }));
      if (i.alone) row.append(el('p', 'sp-note', '不裝在底盤上。')); else if (i.fitted) row.append(el('p', 'sp-note', '貼著車頭，座板寬度跟著底盤算。')); else if (i.on) row.append(el('p', 'sp-note', '裝在手臂末端，跟著手臂移動。')); else if (/^side/.test(i.zone)) row.append(el('p', 'sp-note', '鎖在立板外側，位置照能鑽孔的地方決定；鑽孔尺寸寫在製作包。'));
      else line.append(number('前後（＋車頭）', `${i.key}/x`, f1(i.x), x => place(i.key, { x })), number('左右（＋左）', `${i.key}/y`, f1(i.y), y => place(i.key, { y })));
      if (canAlign(i)) for (const axis of axesOf(i)) { const r = el('div', 'sp-row sp-align'); for (const how of ['lo', 'mid', 'hi']) { const b = button(how === 'mid' ? `${AXES[axis].name}置中` : AXES[axis][how], () => { const a = alignTo(plan, i.key, axis, how); said = { key: i.key, text: tellAlign(a, axis, how), bad: !!a.why }; if (a.patch && a.moved) place(i.key, a.patch); else paint(); }); b.dataset.sp = `${i.key}/${axis}/${how}`; r.append(b); } row.append(r); }
      if (said?.key === i.key) row.append(el('p', 'sp-note', said.text));
      if (i.board && !/^side/.test(i.zone)) { const t = button('轉 90°', () => place(i.key, { turn: ((i.turn || 0) + 1) % 4 })); row.append(t, el('p', 'sp-note', `待量：${unmeasured(i.board).join('、') || '無'}`)); }
      else if (!i.fitted) { const [l, w, h] = sizeOf(i.card.active); row.append(el('p', 'sp-note', `動作時占 ${f1(l)} × ${f1(w)} × ${f1(h)} mm，約 ${i.card.massG} g`)); }
      mods.append(row);
    }
    for (const i of plan.carried || []) { const row = el('div', 'sp-item'); row.dataset.item = i.key; row.append(el('b', '', i.label), el('p', 'sp-note', `裝在「${i.hostName}」的${i.name}（${i.face}），跟著它一起移動。要改位置請到「機構 → 電控」。`)); mods.append(row); }
    mods.append(button('全部自動排', () => { robot.space.place = Object.fromEntries([...(plan.carried || []).map(i => [i.key, { zone: 'on', host: i.host, auto: true }]), ...plan.items.map(i => [i.key, { zone: i.zone }])]); redo(); })); out.push(mods);

    const c = box('底盤'), spec = plan.spec, lock = robot.space.lock; if (state.ch.resizable) {
      const line = el('div', 'sp-row'), field = (k, label, value, toMm, unit) => number(label, `chassis/${k}`, value, v => { if (spec.kind === 'double') return resizeDeck(k, v); const [lo, hi] = CHASSIS_RANGE[k]; robot.space.lock = { ...spec, [k]: Math.max(lo, Math.min(hi, Math.round((v - toMm) / unit))) }; redo(); });
      line.append(field('cols', '頂板長', plan.ch.A, 5, 8), field('rows', '頂板寬', plan.ch.B, 5, 8));
      if (spec.kind === 'double') c.append(el('p', 'sp-note', '拖上視圖的長、寬把手或輸入尺寸，每格 8 mm。艙內淨高固定 45 mm。'));
      else line.append(field('wall', '艙內淨高', plan.ch.cabin.height, -17, 8));
      c.append(line, check('鎖定底盤尺寸', 'chassis/lock', !!lock, on => { robot.space.lock = on ? { ...spec } : undefined; redo(); }));
      if (spec.kind !== 'double') c.append(number('板子需要的艙內高度（量到再填，留白＝自動：疊馬達盾板的用 59）', 'chassis/layer', robot.space.layerMm || '', v => { robot.space.layerMm = v || undefined; redo(); }, { min: 1, max: 111, blank: true }));
      c.append(button('照最小尺寸', () => { robot.space.lock = undefined; robot.space.built = false; robot.space.place = Object.fromEntries([...(plan.carried || []).map(i => [i.key, { zone: 'on', host: i.host, auto: true }]), ...plan.items.map(i => [i.key, { zone: i.zone }])]); redo(); }));
    } else c.append(el('p', 'sp-note', plan.ch.decks ? '前、後兩片橫板各 86 × 208 mm，用原有的 16 mm 孔距。這個底盤的尺寸固定。' : `頂板 ${f1(plan.ch.A)} × ${f1(plan.ch.B)} mm。這個底盤的尺寸固定。`)); out.push(c);

    if ('electronics' in robot.slots) {
      const e = robot.electronics, b = box('電控'), set = p => { Object.assign(e, p); redo(); }, ids = boardsFor(e, state.need), line = el('div', 'sp-row'); line.style.gridTemplateColumns = 'repeat(2,minmax(0,1fr))';
      line.append(choose('控制器', 'el/kit', KITS.map(k => [k.id, `${k.name}（${k.boards.length} 塊）`]), e.kit, kit => set({ kit })), choose('電源板', 'el/battery', BATTERIES.map(k => [k.id, k.name]), e.battery, battery => set({ battery })), choose('TT 馬達電壓', 'el/tt', [['6-12', '6～12 V'], ['3-6', '3～6 V']], e.ttVolts, ttVolts => set({ ttVolts }))); b.append(line);
      const drives = (e.extra || []).filter(k => k === 'drive').length; line.append(number('Blockly 板（塊）', 'el/blockly', blocklyCount(e, state.need), n => set({ blockly: Math.round(n) }), { min: 0, max: blocklyMax(e), step: 1 })); if (e.kit !== 'three') line.append(number('加裝 DRIVE 板（塊）', 'el/extra', drives, n => set({ extra: Array(n).fill('drive').slice(0, 1) }), { min: 0, max: 1, step: 1 }));
      if (e.kit === 'three') b.append(check('主控有開低電壓保護', 'el/cutoff', e.cutoff, cutoff => set({ cutoff })));
      const out2 = checkOutputs(e, state.need); b.append(el('p', 'sp-note', `需要馬達 ${out2.need.motors} 路、舵機 ${out2.need.servos} 路；有 ${out2.have.motors} 路、${out2.have.servos} 路。${wiringNotes(ids).join('')}`));
      for (const u of state.unplaced) b.append(el('p', 'sp-note', `「${u.name}」外形待量，還沒排進空間。`));
      const d = el('details'), sum = el('summary', '', '填入量到的板子尺寸'); d.open = openSizes; d.ontoggle = () => { openSizes = d.open; }; d.append(sum);
      for (const id of ids) { const info = boardInfo(id, e), raw = boardById(id), own = e.sizes?.[id] || {}, r = el('div', 'sp-row'), size = (k, t) => number(t, `size/${id}/${k}`, own[k] ?? raw?.[k] ?? '', v => { const next = { ...own }; if (v) next[k] = v; else delete next[k]; set({ sizes: { ...e.sizes, [id]: next } }); }, { min: 1, max: 999, blank: true }); r.style.gridTemplateColumns = 'repeat(2,minmax(0,1fr))'; if (raw?.w === null) r.append(size('w', '長 mm'), size('h', '寬 mm')); r.append(size('heightMm', '總高 mm'), size('massG', '重量 g')); d.append(el('b', '', info.name), r); }
      b.append(d); out.push(b);
    }
    const g = balance(plan.ch, plan.items, state.chassisCard), sum = box('整車估計'); sum.append(el('p', 'sp-note', `靜止 ${f1(plan.size.lengthMm)} × ${f1(plan.size.widthMm)} × ${f1(plan.size.heightMm)} mm；${g.missing.length ? '至少' : '約'} ${g.massG} g。重心${signed(g.cg[0], '車頭', '車尾')}、${signed(g.cg[1], '左', '右')}，離地 ${f1(g.cg[2])} mm。`)); if (g.missing.length) sum.append(el('p', 'sp-note', `沒有重量資料：${g.missing.join('、')}。`)); out.push(sum);
    form.replaceChildren(...out);
  }
  const result = () => ({ ...robot, space: JSON.parse(JSON.stringify({ ...robot.space, place: placeOf(state.plan, robot.space.place) })) });
  const buttons = () => foot.replaceChildren(button('取消', close), button('儲存配置', () => { const next = result(); close(); save(next); api.notify('配置已儲存，還沒接合。'); }), button('組立', async () => { if (!state.plan.ok && state.ch.spec?.kind === 'double') { api.notify('請先處理紅字標示的問題，原車沒有改動。'); return; } if (!state.plan.ok && !confirmBad) { confirmBad = true; api.notify('還有放不下的地方（紅字）。再按一次「組立」會先裝得上的，其餘放旁邊。'); return; } await runAssembly({ dialog, foot, close }, api, result()); if (dialog.open) buttons(); }, 'mr-go'));
  let confirmBad = false; buttons(); paint();
}
const CSS_escape = s => s.replace(/["\\]/g, '\\$&');

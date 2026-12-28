/** 空間配置（docs/SDD-ROBOT-MODULE-SPACE.md 第 4 節）：用方塊排模組，檢查重疊、活動範圍與最大外形，並由需要的空間推算底盤。純資料，無 DOM。
 *  座標 mm：x 朝車頭、y 朝左、z 從地面往上；原點在底盤中心。項目的 x、y 是座板（或板子）中心。
 *  只排方塊、不算孔；孔位、固定件與真正的互撞在「組立」時才算。 */
import { overLimit } from './machine-summary.js';
import { seatBoard, turned } from './electronics.js';

const P = 8, EDGE = 6.5, SIDE = 16, KEEP = 61, GAP = 8, WALL = 3;   // SIDE：側板內 TT 馬達深度；KEEP：車頭外伸時至少留在頂板上的長度（48 mm 孔距加兩邊）；WALL：側板立在頂板兩側占去的厚度
const mm = holes => (holes - 1) * P + 2 * EDGE, r1 = v => Math.round(v * 10) / 10, up = v => Math.ceil(v * 10 - 1e-6) / 10;
export const CHASSIS_RANGE = Object.freeze({ cols: [18, 40], rows: [16, 30], wall: [7, 16] });
/** 外包側板底盤：孔數 → 空間。與 ball-car.js 的 chassisRecipe 同一套尺寸，test/space.mjs 用立體模型核對。 */
export function boxChassis({ cols = 25, rows = 18, wall = 7 } = {}) {
  const more = (wall - 7) * P, A = mm(cols), B = mm(rows), deckZ = 55 + more;
  return { spec: { cols, rows, wall }, resizable: true, A, B, deckZ, wallMm: WALL, cabin: { width: B - 2 * SIDE, z0: 13, height: 39 + more }, box: { lo: [-A / 2 - 10, -B / 2 - 32, 0], hi: [A / 2 + 10, B / 2 + 32, deckZ + Math.max(8, 10 - more)] } };
}
// ---- 可調的車頭進料：座板夾在兩側板之間，滾輪垂在頂板前方（尺寸同撿球車） ----
export const FITTED = 'dual-roller-intake';
const tip = c => c * P / 2 + 4, reach = c => Math.ceil((tip(c) + 3 + EDGE) / P);
/** 頂板寬度方向 rows 孔時，最寬可用的滾輪軸距（孔格數）；都不行回 null。與 ball-car.js 的 cellsProblem 同一規則，test/space.mjs 核對。 */
export function intakeCells(rows, ballMm = 42) {
  for (let c = 16; c >= 11; c--) if (c * P - ballMm - 1 >= 41.2 && 16 * c + 8 <= mm(rows) + 64 && rows >= c + 5 && (rows - c) % 2) return c;
  return null;
}
const intakeBoxes = (ch, c) => { const a = ch.A / 2, axis = a - EDGE + reach(c) * P, w = c * P + 4, z = ch.deckZ; return [{ lo: [a - 37, -(c + 2) * 4 - EDGE, z], hi: [a, (c + 2) * 4 + EDGE, z + 19] }, { lo: [axis - tip(c), -w, z - 40.5], hi: [axis + tip(c), w, z + 19] }]; };

/** 一個項目放到底盤上之後的方塊。item：{ key, label, zone, x, y, turn?, card? 或 board?, fitted?, on? } */
export function placeItem(item, ch, all = []) {
  const { x = 0, y = 0 } = item, move = (b, z) => ({ lo: [b.lo[0] + x, b.lo[1] + y, b.lo[2] + z], hi: [b.hi[0] + x, b.hi[1] + y, b.hi[2] + z] });
  if (item.fitted) { const c = intakeCells(ch.spec?.rows ?? 0, item.ballMm); if (!c) return { rest: [], active: [], seat: null }; const b = intakeBoxes(ch, c); return { rest: b, active: b, seat: null, cells: c }; }
  if (item.board) {
    const t = turned(item.board, item.turn), h = item.board.heightMm, cabin = item.zone === 'cabin', z = cabin ? ch.cabin.z0 : ch.deckZ, tall = h > 0 ? h : cabin ? ch.cabin.height : 1000;
    const b = { lo: [x - t.w / 2, y - t.h / 2, z], hi: [x + t.w / 2, y + t.h / 2, z + tall] }; return { rest: [b], active: [b], seat: { lo: b.lo, hi: b.hi }, unknownHeight: !(h > 0) };
  }
  if (item.on) { const host = all.find(i => i.key === item.on), at = host && { ...item, x: host.x, y: host.y }; return at ? { ...placeItem({ ...at, on: null }, ch), seat: null } : { rest: [], active: [], seat: null }; }
  const { card } = item, flat = card.posture === 'flat', [w, d] = flat && card.forward.b ? [card.seatMm[1], card.seatMm[0]] : card.seatMm, half = [w / 2, flat ? d / 2 : 1.5];
  return { rest: [move(card.rest, ch.deckZ)], active: [move(card.active, ch.deckZ)], seat: { lo: [x - half[0], y - half[1]], hi: [x + half[0], y + half[1]] } };
}
/** 兩組方塊的重疊；回傳差最少的水平方向與毫米數，沒有重疊回 null。 */
function clash(a, b) {
  let worst = null;
  for (const p of a) for (const q of b) {
    const over = [0, 1, 2].map(i => Math.min(p.hi[i], q.hi[i]) - Math.max(p.lo[i], q.lo[i])); if (over.some(v => v <= 0.05)) continue;
    // 要拉開的距離：移到對方外側，取前後、左右較短的一邊。
    const out = [0, 1].map(i => Math.min(p.hi[i] - q.lo[i], q.hi[i] - p.lo[i])), axis = out[0] <= out[1] ? 0 : 1;
    if (!worst || out[axis] > worst.mm) worst = { axis, mm: out[axis] };
  }
  return worst;
}
const AXIS = ['前後', '左右'], union = list => list.reduce((s, b) => ({ lo: s.lo.map((v, i) => Math.min(v, b.lo[i])), hi: s.hi.map((v, i) => Math.max(v, b.hi[i])) }), { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
const size = b => ({ lengthMm: b.hi[0] - b.lo[0], widthMm: b.hi[1] - b.lo[1], heightMm: b.hi[2] - b.lo[2] });

/** 檢查整台。issues：{ level:'error'|'warn', kind, keys, text }；error＝靜止就放不下，warn＝動作時會碰到，組立時再精算。 */
export function checkSpace(ch, items, limit) {
  const issues = [], say = (level, kind, keys, text) => issues.push({ level, kind, keys, text }), at = new Map(items.map(i => [i.key, placeItem(i, ch, items)]));
  for (const i of items) {
    const p = at.get(i.key), n = `「${i.label}」`;
    if (i.fitted) { if (!ch.resizable) say('error', 'seat', [i.key], `${n}要裝在可改尺寸的外包側板底盤上。`); else if (!p.cells) say('error', 'seat', [i.key], `${n}放不進兩側板之間，請改車寬。`); else if (ch.spec.wall > 7) say('error', 'height', [i.key], `${n}要貼近地面才夾得到球，艙內淨高只能是 39 mm，現在多了 ${(ch.spec.wall - 7) * P} mm。`); continue; }
    if (i.on || !p.seat) continue;
    if (i.board && i.zone === 'cabin') {
      const { width, height } = ch.cabin, long = Math.max(p.seat.hi[0] - ch.A / 2, -ch.A / 2 - p.seat.lo[0]), wide = Math.max(p.seat.hi[1] - width / 2, -width / 2 - p.seat.lo[1]);
      if (long > 0.05) say('error', 'cabin', [i.key], `${n}超出艙內${p.seat.hi[0] > ch.A / 2 ? '前' : '後'}緣 ${up(long)} mm。`);
      if (wide > 0.05) say('error', 'cabin', [i.key], `${n}在左右方向碰到側板的馬達，差 ${up(wide)} mm。`);
      if (i.board.heightMm + GAP > height + 0.05) say('error', 'height', [i.key], `${n}高 ${r1(i.board.heightMm)} mm，加 ${GAP} mm 墊高，艙內淨高 ${height} mm，差 ${up(i.board.heightMm + GAP - height)} mm。`);
      continue;
    }
    const side = ch.B / 2 - (ch.wallMm || 0), front = i.zone === 'front' && !i.board ? Math.max(0, ch.A / 2 - p.seat.lo[0] < KEEP ? KEEP - (ch.A / 2 - p.seat.lo[0]) : 0) : Math.max(0, p.seat.hi[0] - ch.A / 2), back = -ch.A / 2 - p.seat.lo[0], wide = Math.max(p.seat.hi[1] - side, -side - p.seat.lo[1]);
    if (front > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板前緣，差 ${up(front)} mm。`);
    if (back > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板後緣 ${up(back)} mm。`);
    if (wide > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板${p.seat.hi[1] - side > -side - p.seat.lo[1] ? '左' : '右'}側 ${up(wide)} mm，會碰到側板。`);
    if (i.card && i.card.rest.lo[2] < -0.5 && i.zone !== 'front') say('error', 'below', [i.key], `${n}底下凸出 ${up(-i.card.rest.lo[2])} mm，會碰到頂板。`);
  }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const [i, j] = [items[a], items[b]]; if (i.on === j.key || j.on === i.key) continue;
    const p = at.get(i.key), q = at.get(j.key), rest = clash(p.rest, q.rest), move = rest || clash(p.active, q.active); if (!move) continue;
    const text = `「${i.label}」與「${j.label}」${rest ? '' : '動作時'}在${AXIS[move.axis]}方向重疊 ${up(move.mm)} mm。`;
    say(rest ? 'error' : 'warn', rest ? 'overlap' : 'motion', [i.key, j.key], text);
  }
  const boxes = k => [ch.box, ...items.flatMap(i => (i.board && at.get(i.key).unknownHeight ? [] : at.get(i.key)[k]))], rest = union(boxes('rest')), active = union(boxes('active'));
  const over = overLimit(size(rest), limit), moving = overLimit(size(active), limit).filter(t => !over.includes(t));
  if (over.length) say('error', 'limit', [], `靜止時整台${over.join('、')}。`); if (moving.length) say('warn', 'limit', [], `動作時整台${moving.join('、')}。`);
  return { issues, ok: !issues.some(i => i.level === 'error'), at, rest, active, size: size(rest), activeSize: size(active) };
}
/** 重量與重心。沒量過重量的板子不當成 0：標明「至少」，重心只含已知的部分。 */
export function balance(ch, items, chassisCard) {
  const parts = [], missing = []; if (chassisCard) { parts.push([chassisCard.massG, [chassisCard.cg?.[0] || 0, chassisCard.cg?.[1] || 0, ch.deckZ * 0.6]]); if (chassisCard.massAtLeast) missing.push('底盤部分零件'); }
  for (const i of items) {
    if (i.board) { if (i.board.massG > 0) parts.push([i.board.massG, [i.x, i.y, (i.zone === 'cabin' ? ch.cabin.z0 : ch.deckZ) + (i.board.heightMm || 0) / 2]]); else missing.push(i.label); continue; }
    if (i.card.massAtLeast) missing.push(`${i.label}部分零件`);
    if (i.fitted) { const b = union(placeItem(i, ch).rest); parts.push([i.card.massG, [0, 1, 2].map(k => (b.lo[k] + b.hi[k]) / 2)]); continue; }
    const host = i.on ? items.find(h => h.key === i.on) : i; parts.push([i.card.massG, [(i.card.cg?.[0] || 0) + (host?.x || 0), (i.card.cg?.[1] || 0) + (host?.y || 0), (i.card.cg?.[2] || 0) + ch.deckZ]]);
  }
  const massG = parts.reduce((s, p) => s + p[0], 0); return { massG: Math.round(massG), cg: massG ? [0, 1, 2].map(k => r1(parts.reduce((s, p) => s + p[0] * p[1][k], 0) / massG)) : null, missing };
}

/** 板子以固定孔對準孔格後的中心；from 給定時，後緣不超過它。孔位待量的板子原樣傳回。 */
function snapBoard(i, ch, from = null) {
  const host = { cols: 999, rows: 999 }, ox = ch.A / 2 - EDGE + 400 * P, oy = ch.B / 2 - EDGE + 400 * P, at = (x, y) => { const s = seatBoard(i.board, host, { x: x + ox, y: y + oy }, i.turn); return s && { x: r1(s.x + s.w / 2 - ox), y: r1(s.y + s.h / 2 - oy), w: s.w }; };
  const s = at(i.x, i.y); if (!s) return; i.x = s.x; i.y = s.y; if (from !== null && s.x - s.w / 2 < from - 0.05) i.x = r1(i.x + P);
}
const snap = v => Math.round(v / P) * P;
/** 沒有指定位置的項目依區域排好；指定過的不動。車尾由後往前，車頭貼前緣，頂板接著往前排；電控在艙內由後往前。 */
export function autoPlace(ch, items) {
  const out = items.map(i => ({ ...i })), fixed = i => Number.isFinite(i.x) && Number.isFinite(i.y), done = [];
  const seatLen = i => { const p = placeItem({ ...i, x: 0, y: 0 }, ch); return p.seat ? [p.seat.lo[0], p.seat.hi[0]] : [0, 0]; }, open = i => { const p = placeItem(i, ch, out); return !done.some(d => { const q = placeItem(d, ch, out); return clash(p.active, q.active); }); };
  for (const i of out) if (i.fitted || i.on) { i.x = 0; i.y = 0; if (i.fitted) done.push(i); } else if (fixed(i)) { if (i.board) snapBoard(i, ch); done.push(i); }
  const walk = (i, from, to, step) => { i.y = 0; for (let x = from; step > 0 ? x <= to : x >= to; x += step) { i.x = x; if (open(i)) return; } i.x = from; };
  const todo = z => out.filter(i => !done.includes(i) && !i.fitted && !i.on && i.zone === z), a = ch.A / 2;
  for (const i of todo('cabin')) {   // 用最省長度的方向：轉到寬度放得下、長度最短
    if (!Number.isFinite(i.turn)) i.turn = i.board.h <= ch.cabin.width && i.board.w <= ch.cabin.width ? (i.board.w <= i.board.h ? 0 : 1) : i.board.h <= ch.cabin.width ? 0 : 1;
    i.y = 0; const w = turned(i.board, i.turn).w, rear = Math.max(-a, ...done.filter(d => d.board && d.zone === 'cabin').map(d => d.x + turned(d.board, d.turn).w / 2 + GAP)); i.x = r1(rear + w / 2); snapBoard(i, ch, rear); done.push(i);
  }
  for (const i of todo('front')) { const [lo, hi] = seatLen(i); walk(i, Math.floor((a - hi) / P) * P, Math.ceil((-a - lo) / P) * P, -P); done.push(i); }
  for (const z of ['rear', 'deck']) for (const i of todo(z)) {
    const [lo, hi] = seatLen(i), from = Math.ceil((-a - lo) / P) * P, to = Math.floor((a - hi) / P) * P;
    if (z === 'deck' && todo('deck').length === 1 && !done.some(d => d.zone !== 'cabin')) { i.y = 0; i.x = snap((from + to) / 2); } else walk(i, from, Math.max(from, to), P);
    if (i.board) snapBoard(i, ch); done.push(i);
  }
  return out;
}
/** 由空間推算底盤：先求排得下，再取最小；超出最大外形就說明差多少與可以怎麼改，不硬做。
 *  lock：使用者鎖定的 { cols, rows, wall }；layerMm：使用者填的艙內淨高。fixed：不能改尺寸的底盤（直接用它的空間）。 */
export function planSpace(items, { limit = null, lock = null, layerMm = 0, fixed = null } = {}) {
  const tryOne = ch => { const placed = autoPlace(ch, items); return { ch, items: placed, ...checkSpace(ch, placed, limit) }; };
  if (fixed || lock) { const r = tryOne(fixed || boxChassis(lock)); return { ...r, spec: r.ch.spec || null, fixes: r.ok ? [] : fixesFor(r, items, !!lock) }; }
  const tall = Math.max(39, layerMm || 0, ...items.filter(i => i.board && i.zone === 'cabin' && i.board.heightMm > 0).map(i => i.board.heightMm + GAP)), wall = Math.min(CHASSIS_RANGE.wall[1], Math.max(7, 7 + Math.ceil((tall - 39) / P - 1e-9)));
  const span = ([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i), all = span(CHASSIS_RANGE.cols).flatMap(cols => span(CHASSIS_RANGE.rows).map(rows => [cols, rows])).sort((p, q) => mm(p[0]) * mm(p[1]) - mm(q[0]) * mm(q[1]) || p[0] - q[0]);
  const sized = r => r.issues.filter(i => i.level === 'error' && i.kind !== 'limit').length, calm = r => r.issues.every(i => i.kind === 'limit');
  let roomy = null, best = null, least = null;   // 完全不碰的／只有動作時會碰的／都不行時問題最少的
  for (const [cols, rows] of all) {
    const r = tryOne(boxChassis({ cols, rows, wall })), bad = sized(r), over = r.issues.some(i => i.kind === 'limit' && i.level === 'error');
    if (!bad && calm(r) && !over) return { ...r, spec: r.ch.spec, fixes: [] };
    if (!bad && !over) best ||= r; if (!bad && calm(r)) roomy ||= r;
    if (!least || bad < sized(least)) least = r;
  }
  const r = best || roomy || least; return { ...r, spec: r.ch.spec, fixes: r.ok ? [] : fixesFor(r, items, false) };
}
function fixesFor(r, items, locked) {
  const out = [], limit = r.issues.find(i => i.kind === 'limit' && i.level === 'error'), kinds = new Set(r.issues.filter(i => i.level === 'error').map(i => i.kind));
  if (locked) out.push('解除鎖定底盤尺寸，讓程式重算');
  if (limit) out.push(`放寬最大外形：${limit.text.replace(/^靜止時整台|。$/g, '').replaceAll('超出', '至少加')}`);
  const big = items.filter(i => i.card && !i.fitted && !i.on).sort((a, b) => b.card.seatMm[0] * b.card.seatMm[1] - a.card.seatMm[0] * a.card.seatMm[1])[0];
  if (big && (limit || kinds.has('seat') || kinds.has('overlap'))) out.push(`把「${big.label}」換成較小的機構，或改放別的區域`);
  if (items.some(i => i.board && i.zone === 'cabin') && (limit || kinds.has('cabin') || kinds.has('height'))) out.push('把控制板改放頂板後段');
  return out;
}
/** 作品裡的一組夾爪換算到手臂座標：沿手臂全行程掃過的方塊。夾爪座板前緣對齊末端座板可鎖的最前位置。 */
export function wristBoxes(arm, grip) {
  const tip = arm.tips?.[0]; if (!tip) return null;
  const reachOut = tip.cols * P / 2 - 48 - EDGE + grip.seatMm[grip.posture === 'flat' && grip.forward.b ? 1 : 0] / 2, off = Math.max(0, reachOut);
  const sweep = (at, b) => { const [o, u, v] = [at.slice(0, 3), at.slice(3, 6), at.slice(6, 9)], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], pts = []; for (const x of [b.lo[0], b.hi[0]]) for (const y of [b.lo[1], b.hi[1]]) for (const z of [b.lo[2] + 3, b.hi[2] + 3]) pts.push([0, 1, 2].map(i => o[i] + u[i] * (x + off) + v[i] * y + n[i] * z)); return union(pts.map(p => ({ lo: p, hi: p }))); };
  return { rest: sweep(tip.at[0], grip.rest), active: union(tip.at.map(a => sweep(a, grip.active))) };
}
export { P as STEP_MM };

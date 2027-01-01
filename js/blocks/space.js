/** 空間配置（docs/SDD-ROBOT-MODULE-SPACE.md 第 4 節）：用方塊排模組，檢查重疊、活動範圍與最大外形，並由需要的空間推算底盤。純資料，無 DOM。
 *  座標 mm：x 朝車頭、y 朝左、z 從地面往上；原點在底盤中心。項目的 x、y 是座板（或板子）中心。
 *  只排方塊、不算孔；孔位、固定件與真正的互撞在「組立」時才算。 */
import { wallSeat, UNO_SEATS, UNO_STACK_MM, STACK_LIFT_MM } from '../blocks3d/mecanum-solids.js';
import { overLimit } from './machine-summary.js';
import { seatBoard, turned } from './electronics.js';

const P = 8, EDGE = 6.5, SIDE = 16, KEEP = 61, GAP = 8, WALL = 3;   // SIDE：側板內 TT 馬達深度；KEEP：車頭外伸時至少留在頂板上的長度（48 mm 孔距加兩邊）；WALL：側板立在頂板兩側占去的厚度
const mm = holes => (holes - 1) * P + 2 * EDGE, r1 = v => Math.round(v * 10) / 10, up = v => Math.ceil(v * 10 - 1e-6) / 10;
export const CHASSIS_RANGE = Object.freeze({ cols: [18, 60], rows: [16, 44], wall: [7, 16] });
/** 雙層底盤保留原車 120 mm 軸距下限與三組榫槽，最大孔數沿用現有底盤規劃上限。 */
export const DOUBLE_RANGE = Object.freeze({ cols: [20, 60], rows: [12, 44] });
export function doubleProblem(spec) {
  for (const [k, [lo, hi]] of Object.entries(DOUBLE_RANGE)) {
    if (!Number.isInteger(spec[k]) || spec[k] < lo || spec[k] > hi)
      return `頂板${k === 'cols' ? '長' : '寬'}須為 ${mm(lo)}～${mm(hi)} mm，每格 8 mm。留出 TT 馬達與三組榫槽的位置，並限制全孔板加工範圍。`;
  }
  return '';
}
/** 依底盤結構把孔數換成空間。雙層底盤兩側各占艙內 29 mm，輪外緣各超出板邊 19 mm。 */
export function boxChassis({ kind, cols = kind === 'double' ? 20 : 25, rows = kind === 'double' ? 16 : 18, wall = 7 } = {}) {
  if (kind === 'double') {
    const A = mm(cols), B = mm(rows);
    return { spec: { kind, cols, rows, wall: 5 }, resizable: true, A, B, deckZ: 58, wallMm: 0,
      cabin: { width: B - 58, z0: 10, height: 45 },
      box: { lo: [-A / 2 - 10, -B / 2 - 19, 0], hi: [A / 2 + 10, B / 2 + 19, 65] } };
  }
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

/** 固定底盤的前、後橫板：座板要在同一片上蓋到至少兩行兩列原有的孔（16 mm 孔距），最寬一邊 48 mm。 */
export function onDeck(ch, s) {
  const hit = (list, k) => list.filter(v => v - 4.7 >= s.lo[k] && v + 4.7 <= s.hi[k]);
  return ch.decks.some(d => { const u = hit([-24, -8, 8, 24].map(v => d.x + v), 0), v = hit([-56, -40, -24, -8, 8, 24, 40, 56].map(q => d.y + q), 1); return u.length > 1 && v.length > 1 && Math.max(u.at(-1) - u[0], v.at(-1) - v[0]) >= 48; });
}
const onWall = i => i.board && (i.zone === 'sideL' || i.zone === 'sideR');
/** 麥輪底盤中間那片板原有的 4 孔（車體中心座標，底盤 2026 STEP）。 */
export const UNO_HOLES = Object.freeze([[27.13, -49.03], [-21.13, -47.76], [22.05, 3.04], [-5.89, 3.04]]);
/** 板子在艙內要的淨高：量過總高就用總高加墊高，沒量過用整疊的要求；都沒有就是 0。 */
const needOf = b => b.heightMm > 0 ? b.heightMm + (b.standMm || GAP) : b.clearMm || 0;
/** 一個項目放到底盤上之後的方塊。item：{ key, label, zone, x, y, turn?, card? 或 board?, fitted?, on? } */
export function placeItem(item, ch, all = []) {
  const { x = 0, y = 0 } = item, move = (b, z) => ({ lo: [b.lo[0] + x, b.lo[1] + y, b.lo[2] + z], hi: [b.hi[0] + x, b.hi[1] + y, b.hi[2] + z] });
  if (item.fitted) { const c = intakeCells(ch.spec?.rows ?? 0, item.ballMm); if (!c) return { rest: [], active: [], seat: null }; const b = intakeBoxes(ch, c); return { rest: b, active: b, seat: null, cells: c }; }
  if (onWall(item)) {   // 立板外側：板子立著，寬沿車長
    const s = item.zone === 'sideL' ? 1 : -1, t = turned(item.board, item.turn), z = (item.z ?? 63) + ch.cabin.z0, y0 = 107.5, y1 = y0 + (item.board.standMm || GAP) + (item.board.heightMm || 20), b = { lo: [x - t.w / 2, s > 0 ? y0 : -y1, z - t.h / 2], hi: [x + t.w / 2, s > 0 ? y1 : -y0, z + t.h / 2] };
    return { rest: [b], active: [b], seat: null, unknownHeight: false };
  }
  if (item.board) {
    const t = turned(item.board, item.turn), h = item.board.heightMm, cabin = item.zone === 'cabin', z = cabin ? ch.cabin.z0 : ch.deckZ, tall = cabin && ch.decks ? h > 0 ? h + 15 : UNO_STACK_MM : h > 0 ? h : cabin ? ch.cabin.height : 1000;   // 麥輪底盤中間沒有蓋，整疊會往上凸
    const b = { lo: [x - t.w / 2, y - t.h / 2, z], hi: [x + t.w / 2, y + t.h / 2, z + tall] }; return { rest: [b], active: [b], seat: { lo: b.lo, hi: b.hi }, unknownHeight: !(h > 0) };
  }
  if (item.on) { const host = all.find(i => i.key === item.on), at = host && { ...item, x: host.x, y: host.y }; return at ? { ...placeItem({ ...at, on: null }, ch), seat: null } : { rest: [], active: [], seat: null }; }
  const { card } = item, flat = card.posture === 'flat', [w, d] = flat && card.forward.b ? [card.seatMm[1], card.seatMm[0]] : card.seatMm, half = !flat && ch.decks ? [w / 2 + 8, 38.5] : [w / 2, flat ? d / 2 : 1.5]; if (card.turned % 2) half.reverse();   // 固定橫板上直立的機構會配 77 mm 寬的小底座
  const base = ch.deckZ + (item.lift ? item.lift - (card.gapMm || 0) : 0); const more = (card.extra || []).map(b => move(b, base));   // extra：裝在這個機構上的 Blockly 板
  return { rest: [move(card.rest, base), ...more], active: [...(card.sweep || [card.active]).map(b => move(b, base)), ...more], seat: { lo: [x - half[0], y - half[1]], hi: [x + half[0], y + half[1]] } };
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
  const issues = [], say = (level, kind, keys, text) => issues.push({ level, kind, keys, text });
  for (const i of items) if (i.alone) say('error', 'alone', [i.key], `「${i.label}」${i.alone}。`);
  items = items.filter(i => !i.alone); const at = new Map(items.map(i => [i.key, placeItem(i, ch, items)]));
  for (const i of items) {
    const p = at.get(i.key), n = `「${i.label}」`;
    if (i.fitted) { if (!ch.resizable) say('error', 'seat', [i.key], `${n}要裝在可改尺寸的外包側板底盤上。`); else if (!p.cells) say('error', 'seat', [i.key], `${n}放不進兩側板之間，請改車寬。`); else if (ch.spec.wall > 7) say('error', 'height', [i.key], `${n}要貼近地面才夾得到球，艙內淨高只能是 39 mm，現在多了 ${(ch.spec.wall - 7) * P} mm。`); continue; }
    if (onWall(i) && i.noWall) say('error', 'seat', [i.key], `${n}在立板上找不到能鑽孔的位置，請改放別處。`);
    if (i.on || !p.seat) continue;
    if (i.uno) continue;   // 用原有的 UNO 孔定位，一定放得下
    if (i.board && i.zone === 'cabin') {
      const { width, height } = ch.cabin, half = (ch.cabin.length || ch.A) / 2, long = Math.max(p.seat.hi[0] - half, -half - p.seat.lo[0]), wide = Math.max(p.seat.hi[1] - width / 2, -width / 2 - p.seat.lo[1]);
      if (long > 0.05) say('error', 'cabin', [i.key], `${n}超出艙內${p.seat.hi[0] > half ? '前' : '後'}緣 ${up(long)} mm。`);
      if (wide > 0.05) say('error', 'cabin', [i.key], `${n}在左右方向碰到側板的馬達，差 ${up(wide)} mm。`);
      // 車體中間那片板已經有 4 個孔：新鑽的孔中心要離它們 6 mm 以上（完全重合可以共用）。
      if (ch.decks && i.board.holes) { const t = turned(i.board, i.turn), near = Math.min(...t.holes.flatMap(h => UNO_HOLES.map(q => Math.hypot(i.x - t.w / 2 + h.x - q[0], i.y - t.h / 2 + h.y - q[1]))).filter(d => d > 0.1)); if (near < 6) say('error', 'seat', [i.key], `${n}的新孔離車體原有的孔只有 ${r1(near)} mm，要再移開一點。`); }
      const stand = i.board.standMm || GAP, need = needOf(i.board);
      if (need > height + 0.05 && !(ch.decks && !(i.board.heightMm > 0))) say('error', 'height', [i.key], i.board.heightMm > 0 ? `${n}高 ${r1(i.board.heightMm)} mm，加 ${stand} mm 墊高，艙內淨高 ${height} mm，差 ${up(need - height)} mm。` : `${n}連 D1 R32 與馬達盾板整疊要 ${r1(need)} mm，艙內淨高 ${height} mm，差 ${up(need - height)} mm。`);
      continue;
    }
    const side = ch.B / 2 - (ch.wallMm || 0), front = i.zone === 'front' && !i.board ? Math.max(0, ch.A / 2 - p.seat.lo[0] < KEEP ? KEEP - (ch.A / 2 - p.seat.lo[0]) : 0) : Math.max(0, p.seat.hi[0] - ch.A / 2), back = -ch.A / 2 - p.seat.lo[0], wide = Math.max(p.seat.hi[1] - side, -side - p.seat.lo[1]);
    if (ch.decks) { if (!onDeck(ch, p.seat)) say('error', 'seat', [i.key], `${n}沒有蓋到前橫板或後橫板的四個孔，請往前或往後移。`); }
    else if (front > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板前緣，差 ${up(front)} mm。`);
    if (!ch.decks && back > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板後緣 ${up(back)} mm。`);
    if (wide > 0.05) say('error', 'seat', [i.key], `${n}的座板超出頂板${p.seat.hi[1] - side > -side - p.seat.lo[1] ? '左' : '右'}側 ${up(wide)} mm，會碰到側板。`);
    if (i.card && i.card.rest.lo[2] < -0.5 && i.zone !== 'front' && !(i.zone === 'rear' && i.turn === 2)) say('error', 'below', [i.key], `${n}底下凸出 ${up(-i.card.rest.lo[2])} mm，會碰到頂板。`);
  }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const [i, j] = [items[a], items[b]]; if (i.on === j.key || j.on === i.key) continue;
    if (!ch.decks && [[i, j], [j, i]].some(([p, q]) => p.board && p.zone === 'cabin' && !q.board && !q.fitted)) continue;   // 中間隔著頂板；底下凸出的另外檢查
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
    if (i.alone) continue;
    if (i.board) { if (i.board.massG > 0) parts.push([i.board.massG, [i.x, i.y, (i.zone === 'cabin' ? ch.cabin.z0 : ch.deckZ) + (i.board.heightMm || 0) / 2]]); else missing.push(i.label); continue; }
    if (i.card.massAtLeast) missing.push(`${i.label}部分零件`);
    if (i.fitted) { const b = union(placeItem(i, ch).rest); parts.push([i.card.massG, [0, 1, 2].map(k => (b.lo[k] + b.hi[k]) / 2)]); continue; }
    const host = i.on ? items.find(h => h.key === i.on) : i; parts.push([i.card.massG, [(i.card.cg?.[0] || 0) + (host?.x || 0), (i.card.cg?.[1] || 0) + (host?.y || 0), (i.card.cg?.[2] || 0) + ch.deckZ]]);
  }
  const massG = parts.reduce((s, p) => s + p[0], 0); return { massG: Math.round(massG), cg: massG ? [0, 1, 2].map(k => r1(parts.reduce((s, p) => s + p[0] * p[1][k], 0) / massG)) : null, missing };
}

/** 板子以固定孔對準孔格後的中心；from 給定時，後緣不超過它。孔位待量的板子原樣傳回。 */
function snapBoard(i, ch, from = null) {
  if (i.board.tray || ch.decks) return;
  const host = { cols: 999, rows: 999 }, ox = ch.A / 2 - EDGE + 400 * P, oy = ch.B / 2 - EDGE + 400 * P, at = (x, y) => { const s = seatBoard(i.board, host, { x: x + ox, y: y + oy }, i.turn); return s && { x: r1(s.x + s.w / 2 - ox), y: r1(s.y + s.h / 2 - oy), w: s.w }; };
  const s = at(i.x, i.y); if (!s) return; i.x = s.x; i.y = s.y; if (from !== null && s.x - s.w / 2 < from - 0.05) i.x = r1(i.x + P);
}
const snap = v => Math.round(v / P) * P;
const orders = n => n <= 1 ? [[...Array(n).keys()]] : orders(n - 1).flatMap(o => Array.from({ length: n }, (_, k) => [...o.slice(0, k), n - 1, ...o.slice(k)]));
const hit = (a, b) => a.some(p => b.some(q => p.lo[0] < q.hi[0] - 0.05 && q.lo[0] < p.hi[0] - 0.05 && p.lo[1] < q.hi[1] - 0.05 && q.lo[1] < p.hi[1] - 0.05 && p.lo[2] < q.hi[2] - 0.05 && q.lo[2] < p.hi[2] - 0.05));
/** 把頂板上的機構排進去：前後、左右都可以並排，試不同先後順序。k 選靜止或活動方塊；排不下回 null。 */
function packDeck(ch, list, solid, k, fore = 0, low = []) {   // low：車體中間往上凸的電路板，只擋板子；機構可以墊高跨過去
  const a = ch.A / 2 + (ch.decks ? 24 : 0), side = ch.B / 2 - (ch.wallMm || 0), at0 = list.map(i => placeItem({ ...i, x: 0, y: 0 }, ch)), range = at0.map((p, n) => { const s = p.seat; return { x: [Math.ceil((-a - s.lo[0]) / P - 1e-9) * P, Math.floor((a - s.hi[0]) / P + 1e-9) * P], y: [Math.ceil((-side - s.lo[1]) / P - 1e-9) * P, Math.floor((side - s.hi[1]) / P + 1e-9) * P], zone: list[n].zone }; });
  if (range.some(r => r.x[0] > r.x[1] || r.y[0] > r.y[1])) return null;
  const shift = (b, x, y) => b.map(q => ({ lo: [q.lo[0] + x, q.lo[1] + y, q.lo[2]], hi: [q.hi[0] + x, q.hi[1] + y, q.hi[2]] })), rank = { front: 0, rear: 1, deck: 2 };
  if (!ch.decks && list.length === 1 && list[0].zone === 'deck' && !solid.length) return [[snap((range[0].x[0] + range[0].x[1]) / 2), range[0].y[0] <= 0 && range[0].y[1] >= 0 ? 0 : range[0].y[0]]];
  for (const order of list.length <= 4 ? orders(list.length).sort((p, q) => p.reduce((s, n, i) => s + (rank[list[n].zone] || 0) * (9 - i), 0) - q.reduce((s, n, i) => s + (rank[list[n].zone] || 0) * (9 - i), 0)) : [[...list.keys()]]) {
    const done = [...solid], spot = [];
    for (const n of order) {
      const own = ch.decks && list[n].board ? at0[n][k].map(b => ({ lo: [b.lo[0] - 2, b.lo[1] - 2, b.lo[2]], hi: [b.hi[0] + 2, b.hi[1] + 2, b.hi[2]] })) : at0[n][k], r = range[n], front = r.zone === 'front', inX = v => v >= r.x[0] && v <= r.x[1], inY = v => v >= r.y[0] && v <= r.y[1];
      // 候選位置：靠邊、置中，或緊貼已放好的方塊。
      if (ch.decks) {   // 橫板：機構先靠前橫板的前緣，板子先靠後橫板的後緣；放不下再往中間找
        const grid = ([p, q]) => Array.from({ length: Math.max(0, (q - p) / P + 1) }, (_, m) => p + m * P), s = at0[n].seat, want = list[n].board || r.zone === 'rear' ? -ch.A / 2 - s.lo[0] : ch.A / 2 - s.hi[0];
        const xs = grid(r.x).sort((p, q) => Math.abs(p - want) - Math.abs(q - want)), ys = grid(r.y).sort((p, q) => (fore & (list[n].board ? 1 : 2) ? -1 : 1) * (Math.abs(p) - Math.abs(q)));   // fore：1＝板子靠側邊，2＝機構靠側邊
        const found = xs.flatMap(x => ys.map(y => [x, y])).find(([x, y]) => onDeck(ch, { lo: [s.lo[0] + x, s.lo[1] + y], hi: [s.hi[0] + x, s.hi[1] + y] }) && ![...done, ...(list[n].board ? low : [])].some(d => hit(shift(own, x, y), d))); if (!found) break;
        spot[n] = found; done.push(shift(own, ...found)); continue;
      }
      const xs = [...new Set([r.x[0], r.x[1], ...done.flat().flatMap(d => own.flatMap(o => [Math.ceil((d.hi[0] - o.lo[0]) / P - 1e-6) * P, Math.floor((d.lo[0] - o.hi[0]) / P + 1e-6) * P]))])].filter(inX).sort((p, q) => front ? q - p : p - q);
      const ys = [...new Set([0, r.y[0], r.y[1], ...done.flat().flatMap(d => own.flatMap(o => [Math.ceil((d.hi[1] - o.lo[1]) / P - 1e-6) * P, Math.floor((d.lo[1] - o.hi[1]) / P + 1e-6) * P]))])].filter(inY).sort((p, q) => Math.abs(p) - Math.abs(q));
      const found = (front || r.zone === 'rear' ? xs.slice(0, 1).concat(xs.slice(1)) : xs).flatMap(x => ys.map(y => [x, y])).find(([x, y]) => !done.some(d => hit(shift(own, x, y), d))); if (!found) break;
      spot[n] = found; done.push(shift(own, ...found));
    }
    if (order.every(n => spot[n])) return spot;
  }
  return null;
}
/** 沒有指定位置的項目依區域排好；指定過的不動。車頭貼前緣、車尾貼後緣，頂板可以前後或左右並排；電控在艙內由後往前。 */
export function autoPlace(ch, items) {
  const out = items.map(i => ({ ...i })), fixed = i => Number.isFinite(i.x) && Number.isFinite(i.y), done = [];
  if (ch.decks) for (const i of out) if (onWall(i)) {   // 立板：預設放正中間能鑽孔的位置
    const own = !i.auto && Number.isFinite(i.x), want = own && Number.isFinite(i.z) ? { x: i.x, z: i.z } : null;   // 使用者微調過的照他的，孔撞到就取最近能鑽的
    const seat = (own && Number.isFinite(i.turn) ? [i.turn] : [0, 1, 2, 3]).map(turn => { const t = turned(i.board, turn); return { turn, t, s: wallSeat(t, { mirror: i.zone === 'sideL', want }) }; }).sort((p, q) => (p.s?.c ?? Infinity) - (q.s?.c ?? Infinity) || p.t.h - q.t.h)[0];
    Object.assign(i, { x: seat.s?.x ?? i.x ?? 0, y: 0, z: seat.s?.z ?? i.z ?? 63, turn: seat.turn, wall: seat.s, noWall: !seat.s });
  } else if (i.board && i.zone === 'cabin' && UNO_SEATS[i.key.slice(6)] && (i.auto || !Number.isFinite(i.x))) { const { x, y, turn } = UNO_SEATS[i.key.slice(6)]; Object.assign(i, { x, y, turn, uno: true }); }
  else if (i.board && i.zone === 'cabin' && !Number.isFinite(i.x)) { const w = i.board.w <= i.board.h ? 0 : 1; if (!out.some(k => k !== i && k.board && k.zone === 'cabin')) Object.assign(i, { x: 0, y: 0, turn: i.turn ?? w }); }
  for (const i of out) if (i.fitted || i.on) { i.x = 0; i.y = 0; if (i.fitted) done.push(i); } else if (i.alone) { i.x = 0; i.y = 0; } else if (fixed(i)) { if (i.board) snapBoard(i, ch); done.push(i); }
  const a = (ch.cabin.length || ch.A) / 2, free = out.filter(i => !done.includes(i) && !i.fitted && !i.on && !i.alone);
  for (const i of free.filter(k => k.board)) {   // 用最省長度的方向：轉到寬度放得下、長度最短
    if (!Number.isFinite(i.turn)) i.turn = i.zone !== 'cabin' ? 0 : i.board.h <= ch.cabin.width && i.board.w <= ch.cabin.width ? (i.board.w <= i.board.h ? 0 : 1) : i.board.h <= ch.cabin.width ? 0 : 1;
    if (i.zone !== 'cabin') continue;
    // 一字排開超長時（ch.pairs）：寬度夠就在前一塊旁邊並排，兩塊一起置中。
    if (ch.pairs) {
      const t0 = i.turn, mate = done.filter(d => d.board && d.zone === 'cabin' && !d.paired).at(-1); let ok = false;
      if (mate) for (const [ti, tm] of [[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => [t0 + p, mate.turn + q])) {
        const a1 = turned(i.board, ti), b1 = turned(mate.board, tm), back = mate.x - turned(mate.board, mate.turn).w / 2; if (a1.h + b1.h + GAP + P > ch.cabin.width) continue;
        const keep = { x: mate.x, y: mate.y, turn: mate.turn }, sum = a1.h + b1.h + GAP + P; Object.assign(mate, { turn: tm, x: r1(back + b1.w / 2), y: r1(sum / 2 - b1.h / 2) }); snapBoard(mate, ch, back); Object.assign(i, { turn: ti, x: r1(back + a1.w / 2), y: r1(a1.h / 2 - sum / 2) }); snapBoard(i, ch, back);
        if (clash(placeItem(mate, ch).rest, placeItem(i, ch).rest)) { Object.assign(mate, keep); continue; }
        mate.paired = i.paired = true; ok = true; break;
      }
      if (ok) { done.push(i); continue; } i.turn = t0;
    }
    i.y = 0; const w = turned(i.board, i.turn).w, rear = Math.max(-a, ...done.filter(d => d.board && d.zone === 'cabin').map(d => d.x + turned(d.board, d.turn).w / 2 + GAP)); i.x = r1(rear + w / 2); snapBoard(i, ch, rear); done.push(i);
  }
  const deck = free.filter(i => !i.board || i.zone !== 'cabin'), solid = k => done.filter(d => !d.board || d.zone !== 'cabin').map(d => placeItem(d, ch, out)[k]);
  const low = ch.decks ? done.filter(d => d.board && d.zone === 'cabin').map(d => placeItem(d, ch, out).rest) : [];
  // 固定橫板上板子和機構共用版面：排不下就把板子轉 90 度，或把機構往側邊移。
  const flips = Array.from({ length: ch.decks ? 2 ** deck.filter(i => i.board).length : 1 }, (_, n) => n), base = deck.map(i => i.turn), pack = k => { for (const fore of ch.decks ? [0, 1, 2, 3] : [0]) for (const n of flips) { let b = 0; deck.forEach((i, m) => { if (i.board) i.turn = (base[m] || 0) + (n >> b++ & 1); }); const s = packDeck(ch, deck, solid(k), k, fore, low); if (s) return s; } deck.forEach((i, m) => { if (i.board) i.turn = base[m]; }); return null; };
  let spot = deck.length ? pack('active') || pack('rest') : [];
  if (!spot && ch.decks) {   // 全部放不下：先保住機構，再一塊一塊加板子；放不下的留在原點，由檢查說明
    let ok = [], at = []; for (const i of [...deck].sort((p, q) => !!p.board - !!q.board)) { const list = [...ok, i], s = packDeck(ch, list, solid('rest'), 'rest', 0, low) || packDeck(ch, list, solid('rest'), 'rest', 2, low) || packDeck(ch, list, solid('rest'), 'rest', 3, low); if (s) { ok = list; at = s; } }
    spot = deck.map(i => at[ok.indexOf(i)]);
  }
  deck.forEach((i, n) => { [i.x, i.y] = spot?.[n] || [i.zone === 'front' ? snap(a / 2) : 0, 0]; if (i.board) snapBoard(i, ch); });
  // 座板或機構跨過中間那疊電路板：改用較高的銅柱。
  if (ch.decks) for (const i of out) if (i.card && !i.on && !i.alone) { i.lift = 0; if (low.some(b => clash(placeItem(i, ch, out).rest, b))) i.lift = STACK_LIFT_MM; }
  return out;
}
/** 由空間推算底盤：先求排得下，再取最小；超出最大外形就說明差多少與可以怎麼改，不硬做。
 *  lock：使用者鎖定的 { cols, rows, wall }；layerMm：使用者填的艙內淨高。fixed：不能改尺寸的底盤（直接用它的空間）。atLeast：孔數下限。 */
export function planSpace(items, { limit = null, lock = null, layerMm = 0, fixed = null, atLeast = null, kind = lock?.kind } = {}) {
  const range = kind === 'double' ? DOUBLE_RANGE : CHASSIS_RANGE;
  if (lock && kind === 'double' && !fixed && doubleProblem(lock)) {
    const r = planSpace(items, { fixed: boxChassis({ kind }), limit });
    r.ok = false;
    r.issues.push({ kind: 'size', keys: [], level: 'error', text: doubleProblem(lock) });
    return r;
  }
  const tryOne = ch => { const placed = autoPlace(ch, items); return { ch, items: placed, ...checkSpace(ch, placed, limit) }; };
  if (fixed || lock) { const r = tryOne(fixed || boxChassis({ ...lock, kind })); return { ...r, spec: r.ch.spec || null, fixes: r.ok ? [] : fixesFor(r, items, !!lock) }; }
  const tall = Math.max(39, layerMm || 0, ...items.filter(i => i.board && i.zone === 'cabin' && !(items.some(k => k.fitted) && !(i.board.heightMm > 0))).map(i => needOf(i.board))), wall = Math.min(CHASSIS_RANGE.wall[1], Math.max(7, 7 + Math.ceil((tall - 39) / P - 1e-9)));
  const span = ([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i), all = span(range.cols).flatMap(cols => span(range.rows).map(rows => [cols, rows])).filter(([c, r]) => c >= (atLeast?.cols || 0) && r >= (atLeast?.rows || 0)).sort((p, q) => p[0] + p[1] - q[0] - q[1] || p[0] * p[1] - q[0] * q[1]);
  const sized = r => r.issues.filter(i => i.level === 'error' && i.kind !== 'limit' && i.kind !== 'alone').length, calm = r => r.issues.every(i => i.kind === 'limit' || i.kind === 'alone');
  // 「最小」取長加寬最小，才不會排出又細又長的車。車艙先一字排開；做不到才試兩塊並排。
  const search = pairs => {
  let roomy = null, best = null, least = null;   // 完全不碰的／只有動作時會碰的／都不行時問題最少的
  // 座板不能疊在一起：面積加起來都放不下的尺寸直接跳過。
  const need = items.filter(i => i.card && !i.on && !i.fitted && !i.alone).reduce((a, i) => a + i.card.seatMm[0] * (i.card.posture === 'flat' ? i.card.seatMm[1] : 3), 0);
  for (const [cols, rows] of all) {
    if (mm(cols) * mm(rows) < need && least) continue;
    const r = tryOne({ ...boxChassis({ cols, rows, wall, kind }), pairs }), bad = sized(r), over = r.issues.some(i => i.kind === 'limit' && i.level === 'error');
    if (!bad && calm(r) && !over) return { ...r, spec: r.ch.spec, fixes: [] };
    if (!bad && !over) best ||= r; if (!bad && calm(r)) roomy ||= r;
    if (!least || bad < sized(least)) least = r;
  }
  const r = best || roomy || least; return { ...r, spec: r.ch.spec, fixes: r.ok ? [] : fixesFor(r, items, false) };
  };
  const line = search(false); if (line.ok || items.filter(i => i.board && i.zone === 'cabin').length < 2) return line;
  const pair = search(true); return pair.ok ? pair : line;
}
function fixesFor(r, items, locked) {
  const out = [], limit = r.issues.find(i => i.kind === 'limit' && i.level === 'error'), top = !locked && r.issues.some(i => i.kind === 'overlap' || i.kind === 'seat'), kinds = new Set(r.issues.filter(i => i.level === 'error').map(i => i.kind));
  if (locked) out.push('解除鎖定底盤尺寸，讓程式重算');
  if (top && r.ch.resizable) out.push(`底盤頂板最大只做到 ${mm(CHASSIS_RANGE.cols[1])} × ${mm(CHASSIS_RANGE.rows[1])} mm，請減少頂板上的機構`);
  if (limit) out.push(`放寬最大外形：${limit.text.replace(/^靜止時整台|。$/g, '').replaceAll('超出', '至少加')}`);
  const big = items.filter(i => i.card && !i.fitted && !i.on).sort((a, b) => b.card.seatMm[0] * b.card.seatMm[1] - a.card.seatMm[0] * a.card.seatMm[1])[0];
  if (big && (limit || kinds.has('seat') || kinds.has('overlap'))) out.push(`把「${big.label}」換成較小的機構，或改放別的區域`);
  if (items.some(i => i.board && i.zone === 'cabin') && (limit || kinds.has('cabin') || kinds.has('height'))) out.push('把控制板改放頂板後段');
  return out;
}
/** 作品裡的一組夾爪換算到手臂座標：沿手臂全行程掃過的方塊。夾爪座板前緣對齊末端座板可鎖的最前位置。 */
export function wristBoxes(arm, grip, hang = false) {   // hang：夾爪翻面裝在座板下面，高低和左右都反過來
  const tip = arm.tips?.[0]; if (!tip) return null;
  const reachOut = tip.cols * P / 2 - 48 - EDGE + grip.seatMm[grip.posture === 'flat' && grip.forward.b ? 1 : 0] / 2, off = Math.max(0, reachOut);
  const sweep = (at, b) => { const [o, u, v] = [at.slice(0, 3), at.slice(3, 6), at.slice(6, 9)], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], pts = []; for (const x of [b.lo[0], b.hi[0]]) for (const y of [b.lo[1], b.hi[1]].map(v => hang ? -v : v)) for (const z of [b.lo[2], b.hi[2]].map(v => hang ? -v : v + 3)) pts.push([0, 1, 2].map(i => o[i] + u[i] * (x + off) + v[i] * y + n[i] * z)); return union(pts.map(p => ({ lo: p, hi: p }))); };
  return { rest: sweep(tip.at[0], grip.rest), active: union(tip.at.map(a => sweep(a, grip.active))) };
}
export { P as STEP_MM };

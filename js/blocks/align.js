/** 對齊、置中、貼齊：算出一個項目該放的中心，再找最近一個能固定又不碰到別人的位置。純資料，無 DOM；尺寸與檢查沿用 space.js。
 *  座標同排空間：x 朝車頭、y 朝左、z 朝上（只有立板用 z）。 */
import { autoPlace, checkSpace, placeItem } from './space.js';
import { turned } from './electronics.js';

const P = 8, r1 = v => Math.round(v * 10) / 10, wall = i => /^side/.test(i.zone);
/** 項目相對自己中心的範圍：{ x:[lo,hi], y:[lo,hi] } 或立板的 { x, z }。 */
function extent(i, ch, items) {
  if (wall(i)) { const t = turned(i.board, i.turn); return { x: [-t.w / 2, t.w / 2], z: [-t.h / 2, t.h / 2] }; }
  const s = placeItem({ ...i, x: 0, y: 0 }, ch, items).seat; return s ? { x: [s.lo[0], s.hi[0]], y: [s.lo[1], s.hi[1]] } : null;
}
/** 這個項目可用的範圍：立板、艙內、固定底盤的一片橫板，或頂板。 */
function room(i, ch) {
  if (wall(i)) return { x: [-80, 80], z: [21, 100] };   // 立板：前後 160 mm，下緣到提把開口
  if (i.zone === 'cabin') { const a = (ch.cabin.length || ch.A) / 2, b = ch.cabin.width / 2; return { x: [-a, a], y: [-b, b] }; }
  if (ch.decks) { const d = [...ch.decks].sort((p, q) => Math.abs(p.x - i.x) - Math.abs(q.x - i.x))[0]; return { x: [d.x - 43, d.x + 43], y: [d.y - 104.1, d.y + 104.1] }; }
  const b = ch.B / 2 - (ch.wallMm || 0); return { x: [-ch.A / 2, ch.A / 2], y: [-b, b] };
}
export const AXES = Object.freeze({ x: { name: '前後', lo: '貼後', hi: '貼前' }, y: { name: '左右', lo: '貼右', hi: '貼左' }, z: { name: '高低', lo: '貼下', hi: '貼上' } });
/** 能不能對齊：貼著車頭、裝在手臂上或不在車上的項目位置是算出來的，不能搬。 */
export const canAlign = i => !!i && !i.on && !i.fitted && !i.alone && Number.isFinite(i.x);
export const axesOf = i => wall(i) ? ['x', 'z'] : ['x', 'y'];
/** 只能落在 8 mm 孔格的項目（頂板、橫板上的機構與托板）；艙內的板子由排空間對孔，立板另外找孔。 */
const onGrid = i => !wall(i) && i.zone !== 'cabin';
/** 想放的中心座標。how：'lo'｜'mid'｜'hi'，或另一個項目的 key（對齊兩者的中心）。比可用範圍還大的一律置中。 */
export function targetOf(plan, key, axis, how) {
  const i = plan.items.find(q => q.key === key), e = i && extent(i, plan.ch, plan.items)?.[axis]; if (!e) return null; const mid = (e[0] + e[1]) / 2;
  if (how === 'lo' || how === 'hi' || how === 'mid') { const [lo, hi] = room(i, plan.ch)[axis], over = e[1] - e[0] > hi - lo; return r1(over || how === 'mid' ? (lo + hi) / 2 - mid : how === 'lo' ? lo - e[0] : hi - e[1]); }
  const other = plan.items.find(q => q.key === how), o = other && extent(other, plan.ch, plan.items)?.[axis]; return o ? r1(other[axis] + (o[0] + o[1]) / 2 - mid) : null;
}
/** 可以拿來對齊的其他項目：同一個方向都有座標就行。 */
export const partners = (plan, key) => { const i = plan.items.find(q => q.key === key); return plan.items.filter(q => q.key !== key && canAlign(q)).flatMap(q => axesOf(i).filter(a => axesOf(q).includes(a)).map(axis => ({ key: q.key, axis, label: q.label.replace(/（.*）/, '') }))); };
const EDGE = how => how === 'lo' || how === 'hi';
/** 由目標往外找最近的合法位置：貼邊只往內找，遇到別的東西就貼著它；置中與對齊只找附近 12 mm。
 *  how 也可以是 { at: 中心座標 }（在 3D 點邊線時用）。回傳 { how 實際用的做法, patch:{x,y｜z}, off 離目標幾 mm, by 擋在中間的東西, moved }；找不到回 { why }。 */
export function alignTo(plan, key, axis, how) {
  const own = plan.items.find(q => q.key === key), size = own && extent(own, plan.ch, plan.items)?.[axis], space = own && room(own, plan.ch)[axis]; if (size && EDGE(how) && size[1] - size[0] > space[1] - space[0]) how = 'mid';
  const spot = typeof how === 'object', want = spot ? how.at : targetOf(plan, key, axis, how), me = plan.items.find(q => q.key === key); if (want === null || !canAlign(me)) return { why: '這個項目的位置是算出來的，不能移。' };
  const { ch, items } = plan, other = axesOf(me).find(a => a !== axis), exact = wall(me) || ch.decks && me.zone === 'cabin', step = exact ? 1 : P, e = extent(me, ch, items)[other], [lo, hi] = room(me, ch)[other];
  const clamp = Math.max(Math.min(lo - e[0], hi - e[1]), Math.min(Math.max(lo - e[0], hi - e[1]), me[other]));   // 離開原有的 4 孔後，另一個方向也要在開口內，並可小幅調整來避開原有的孔
  const keeps = me.uno ? [clamp, ...Array.from({ length: 24 }, (_, n) => clamp + (n % 2 ? -1 : 1) * (Math.floor(n / 2) + 1))] : [me[other]];
  const start = onGrid(me) ? (how === 'lo' ? Math.ceil(want / P - 1e-6) : how === 'hi' ? Math.floor(want / P + 1e-6) : Math.round(want / P)) * P : want, far = EDGE(how) ? 400 : 12; let why = '', by = '';
  for (let n = 0; n * step <= far; n++) for (const s of EDGE(how) ? [how === 'lo' ? 1 : -1] : n ? [1, -1] : [1]) for (const keep of keeps) {
    const list = items.map(({ auto, wall: w, noWall, uno, ...q }) => q.key === key ? { ...q, [axis]: r1(start + s * n * step), [other]: r1(keep) } : uno ? { ...q, x: undefined } : q), put = autoPlace(ch, list), got = put.find(q => q.key === key), bad = checkSpace(ch, put, null).issues.find(q => q.level === 'error' && q.kind !== 'limit' && q.keys.includes(key));
    if (bad) { why ||= bad.text; if (bad.kind === 'overlap') by = items.find(q => bad.keys.includes(q.key) && q.key !== key)?.label.replace(/（.*）/, '') || ''; continue; }
    if (how === 'lo' && got[axis] < want - 0.05 || how === 'hi' && got[axis] > want + 0.05) continue;
    const off = r1(Math.abs(got[axis] - want)); if (!EDGE(how) && off > far) continue;
    return { how, patch: Object.fromEntries(axesOf(me).map(a => [a, r1(got[a])])), off, by: off > P ? by : '', moved: !!me.uno || Math.abs(got[axis] - me[axis]) > 0.05 || Math.abs(got[other] - me[other]) > 0.05 };
  }
  return { why: why || '附近沒有能固定的位置。' };
}
// ---- 在 3D 點邊線或實體（pick-align.js） ----
const short = i => i.label.replace(/（.*）/, '');
/** 可以點的矩形：每個能移的項目，以及車體的板與開口。range：各方向 [低, 高]（和項目座標相同）；flat＝第三個方向與它離地（或離中線）的位置。 */
export function rectsOf(plan) {
  const { ch, items } = plan, z0 = ch.cabin.z0, put = (key, label, range, flat, more = {}) => ({ key, label, range, flat, ...more }), out = [];
  for (const i of items.filter(canAlign)) {
    const e = extent(i, ch, items); if (!e) continue; const range = Object.fromEntries(axesOf(i).map(a => [a, e[a].map(v => r1(v + i[a]))])), up = i.board ? i.board.standMm || 8 : 3;
    out.push(put(i.key, short(i), range, wall(i) ? ['y', (i.zone === 'sideL' ? 1 : -1) * (107.5 + up)] : ['z', i.zone === 'cabin' ? z0 + (!i.uno ? up : i.key === 'board-drive' ? 28 : i.stand || 15) : ch.deckZ + up + (i.board?.tray ? 3 : 0)], { item: true, zone: i.zone }));
  }
  if (ch.decks) {
    ch.decks.forEach(d => out.push(put(`plate-${d.id}`, d.x > 0 ? '前橫板' : '後橫板', { x: [d.x - 43, d.x + 43], y: [d.y - 104.1, d.y + 104.1] }, ['z', ch.deckZ])));
    for (const s of [1, -1]) out.push(put(s > 0 ? 'wall-L' : 'wall-R', s > 0 ? '左立板' : '右立板', { x: [-80, 80], z: [21, 100] }, ['y', s * 107.5]));
  } else out.push(put('plate-top', '頂板', { x: [-ch.A / 2, ch.A / 2], y: [-(ch.B / 2 - (ch.wallMm || 0)), ch.B / 2 - (ch.wallMm || 0)] }, ['z', ch.deckZ]));
  if (items.some(i => i.board && i.zone === 'cabin')) { const a = (ch.cabin.length || ch.A) / 2, b = ch.cabin.width / 2; out.push(put('room-cabin', ch.decks ? '中間開口' : '車艙', { x: [-a, a], y: [-b, b] }, ['z', z0])); }
  return out;
}
/** 移 key 時可以對齊的矩形：其他項目，加上它自己所在的那片板或開口；別處的板不列，線才不會太多。 */
export function goalsOf(plan, key) {
  const all = rectsOf(plan), me = all.find(r => r.key === key), i = plan.items.find(q => q.key === key); if (!me) return [];
  const x = (me.range.x[0] + me.range.x[1]) / 2, mid = r => Math.abs((r.range.x[0] + r.range.x[1]) / 2 - x), home = wall(i) ? i.zone === 'sideL' ? 'wall-L' : 'wall-R' : i.zone === 'cabin' ? 'room-cabin' : all.filter(r => /^plate-/.test(r.key)).sort((p, q) => mid(p) - mid(q))[0]?.key;
  return all.filter(r => r !== me && (r.item || r.key === home));
}
const SIDE = { x: { lo: '後緣', mid: '前後中心', hi: '前緣' }, y: { lo: '右緣', mid: '左右中心', hi: '左緣' }, z: { lo: '下緣', mid: '高低中心', hi: '上緣' } };
export const sideName = (axis, side) => SIDE[axis][side];
/** 矩形上可對齊的線：兩邊與中線。 */
export const linesOf = rect => Object.keys(rect.range).flatMap(axis => ['lo', 'mid', 'hi'].map(side => { const [a, b] = rect.range[axis]; return { rect, axis, side, value: side === 'lo' ? a : side === 'hi' ? b : (a + b) / 2, text: `「${rect.label}」${SIDE[axis][side]}` }; }));
/** 把 key 的一條線（side）移到 line 上。side 為 null（點的是中間）：對中線就用中心，對邊線就用移動較少的那一邊。 */
export function alignLine(plan, key, side, line) {
  const own = rectsOf(plan).find(r => r.key === key), me = plan.items.find(q => q.key === key); if (!own?.range[line.axis]) return { why: '這個方向不能移。', side: side || 'mid' };
  const mine = linesOf(own).filter(l => l.axis === line.axis), run = l => ({ side: l.side, ...alignTo(plan, key, line.axis, { at: r1(me[line.axis] + line.value - l.value) }) });
  if (side || line.side === 'mid') return run(mine.find(l => l.side === (side || 'mid')));
  const both = mine.filter(l => l.side !== 'mid').sort((a, b) => Math.abs(a.value - line.value) - Math.abs(b.value - line.value)).map(run); return both.find(r => !r.why) || both[0];
}
export function tellLine(r, line) {
  const what = `${SIDE[line.axis][r.side]}和${line.text}`; if (r.why) return `${what}對不齊：${r.why}`;
  return r.off < 0.6 ? `${what}${r.moved ? '已對齊' : '本來就對齊'}。` : `${what}差 ${r.off} mm，這是最近能固定的位置。`;
}
/** 做完要說的一句話。 */
export function tellAlign(r, axis, how, partner = '') {
  how = r.how || how;
  const word = EDGE(how) ? AXES[axis][how] : how === 'mid' ? `${AXES[axis].name}置中` : `和「${partner}」${AXES[axis].name}對齊`, from = EDGE(how) ? '離邊' : how === 'mid' ? '離正中' : '相差';
  if (r.why) return `不能${word}：${r.why}`;
  if (r.by) return r.moved ? `那邊有「${r.by}」，已貼著它放。` : `已經貼著「${r.by}」，不能再過去。`;
  return r.off < 0.6 ? `${r.moved ? '已' : '本來就'}${word}。` : `${r.moved ? '已移到' : '現在就是'}最近能固定的位置，${from} ${r.off} mm。`;
}
/** 拖曳時的貼齊：靠近邊緣、正中或別人的中心就吸過去，並回傳要畫的輔助線。 */
export function snapPoint(plan, key, point, near = 6) {
  const me = plan.items.find(q => q.key === key), out = { ...point, lines: [] }; if (!canAlign(me)) return out;
  for (const axis of axesOf(me).filter(a => a in point)) {
    const list = [['mid', '置中'], ['lo', AXES[axis].lo], ['hi', AXES[axis].hi], ...partners(plan, key).filter(q => q.axis === axis).map(q => [q.key, `對齊${q.label}`])].map(([how, text]) => ({ text, how, at: targetOf(plan, key, axis, how) })).filter(q => q.at !== null).map(q => ({ ...q, raw: q.at, at: !onGrid(me) ? q.at : (q.how === 'lo' ? Math.ceil(q.at / P - 1e-6) : q.how === 'hi' ? Math.floor(q.at / P + 1e-6) : Math.round(q.at / P)) * P })).filter(q => EDGE(q.how) || Math.abs(q.at - q.raw) < 0.6);   // 孔格對不到的不說「對齊」
    const hit = list.filter(q => Math.abs(q.at - point[axis]) <= near).sort((a, b) => Math.abs(a.at - point[axis]) - Math.abs(b.at - point[axis]))[0]; if (hit) { const e = extent(me, plan.ch, plan.items)[axis]; out[axis] = hit.at; out.lines.push({ axis, at: r1(hit.at + (hit.how === 'lo' ? e[0] : hit.how === 'hi' ? e[1] : (e[0] + e[1]) / 2)), text: hit.text }); }
  }
  return out;
}

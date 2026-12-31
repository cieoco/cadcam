/** 對齊、置中、貼齊：算出一個項目該放的中心，再找最近一個能固定又不碰到別人的位置。純資料，無 DOM；尺寸與檢查沿用 space.js。
 *  座標同排空間：x 朝車頭、y 朝左、z 朝上（只有立板用 z）。 */
import { autoPlace, checkSpace, placeItem } from './space.js';
import { turned } from './electronics.js';

const P = 8, r1 = v => Math.round(v * 10) / 10, wall = i => /^side/.test(i.zone);
/** 項目相對自己中心的範圍：{ x:[lo,hi], y:[lo,hi] } 或立板的 { x, z }。 */
export function extent(i, ch, items) {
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
  if (spot && me.uno && Math.abs(want - me[axis]) < 0.06) return { how, patch: Object.fromEntries(axesOf(me).map(a => [a, r1(me[a])])), off: 0, by: '', moved: false };   // 本來就在那裡：繼續用原有的孔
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
/** 車體本身的面：橫板或頂板、兩側立板、中間的開口（車艙）。 */
export function homesOf(ch) {
  const put = (key, label, range, flat) => ({ key, label, range, flat }), a = (ch.cabin.length || ch.A) / 2, b = ch.cabin.width / 2, side = ch.B / 2 - (ch.wallMm || 0), room = put('room-cabin', ch.decks ? '中間開口' : '車艙', { x: [-a, a], y: [-b, b] }, ['z', ch.cabin.z0]);
  if (!ch.decks) return [put('plate-top', '頂板', { x: [-ch.A / 2, ch.A / 2], y: [-side, side] }, ['z', ch.deckZ]), room];
  return [...ch.decks.map(d => put(`plate-${d.id}`, d.x > 0 ? '前橫板' : '後橫板', { x: [d.x - 43, d.x + 43], y: [d.y - 104.1, d.y + 104.1] }, ['z', ch.deckZ])), ...[1, -1].map(s => put(s > 0 ? 'wall-L' : 'wall-R', s > 0 ? '左立板' : '右立板', { x: [-80, 80], z: [21, 100] }, ['y', s * 107.5])), room];
}
/** 可以點的矩形：每個能移的項目，以及車體的板與開口。range：各方向 [低, 高]（和項目座標相同）；flat＝第三個方向與它離地（或離中線）的位置。 */
export function rectsOf(plan) {
  const { ch, items } = plan, z0 = ch.cabin.z0, put = (key, label, range, flat, more = {}) => ({ key, label, range, flat, ...more }), out = [];
  for (const i of items.filter(canAlign)) {
    const e = extent(i, ch, items); if (!e) continue; const range = Object.fromEntries(axesOf(i).map(a => [a, e[a].map(v => r1(v + i[a]))])), up = i.board ? i.board.standMm || 8 : 3;
    out.push(put(i.key, short(i), range, wall(i) ? ['y', (i.zone === 'sideL' ? 1 : -1) * (107.5 + up)] : ['z', i.zone === 'cabin' ? z0 + (!i.uno ? up : i.key === 'board-drive' ? 28 : i.stand || 15) : ch.deckZ + up + (i.board?.tray ? 3 : 0)], { item: true, zone: i.zone }));
  }
  return [...out, ...homesOf(ch).filter(r => r.key !== 'room-cabin' || items.some(i => i.board && i.zone === 'cabin'))];
}
/** 項目所在的那片板或開口。 */
function homeOf(plan, i, me) {
  const x = (me.range.x[0] + me.range.x[1]) / 2, mid = r => Math.abs((r.range.x[0] + r.range.x[1]) / 2 - x);
  return wall(i) ? i.zone === 'sideL' ? 'wall-L' : 'wall-R' : i.zone === 'cabin' ? 'room-cabin' : homesOf(plan.ch).filter(r => /^plate-/.test(r.key)).sort((p, q) => mid(p) - mid(q))[0]?.key;
}
/** 移 key 時可以對齊的矩形：其他項目，加上它自己所在的那片板或開口；別處的板不列，線才不會太多。 */
export function goalsOf(plan, key) {
  const all = rectsOf(plan), me = all.find(r => r.key === key), i = plan.items.find(q => q.key === key); if (!me) return [];
  const home = homeOf(plan, i, me);
  return all.filter(r => r !== me && (r.item || r.key === home));
}
const SIDE = { x: { lo: '後緣', mid: '前後中心', hi: '前緣' }, y: { lo: '右緣', mid: '左右中心', hi: '左緣' }, z: { lo: '下緣', mid: '高低中心', hi: '上緣' } };
export const sideName = (axis, side) => SIDE[axis][side];
/** 矩形上可對齊的線：兩邊與中線。 */
export const linesOf = rect => Object.keys(rect.range).flatMap(axis => ['lo', 'mid', 'hi'].map(side => { const [a, b] = rect.range[axis]; return { rect, axis, side, value: side === 'lo' ? a : side === 'hi' ? b : (a + b) / 2, text: `「${rect.label}」${SIDE[axis][side]}` }; }));
/** 把 key 的一條線（side）移到 line 上；line.offset＝再往車頭／左／上多少 mm。side 為 null（點的是中間）：對中線就用中心，對邊線就用移動較少的那一邊。 */
export function alignLine(plan, key, side, line) {
  const own = rectsOf(plan).find(r => r.key === key), me = plan.items.find(q => q.key === key); if (!own?.range[line.axis]) return { why: '這個方向不能移。', side: side || 'mid' };
  const mine = linesOf(own).filter(l => l.axis === line.axis), run = l => ({ side: l.side, ...alignTo(plan, key, line.axis, { at: r1(me[line.axis] + line.value + (line.offset || 0) - l.value) }) });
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
// ---- 記住接在誰身上：place[key].hold = { 方向: '自己的邊|基準|基準的邊|距離' }，邊是 lo／mid／hi；距離 0 時省略，正的朝車頭／左／上 ----
export const holdText = (side, to, at, off = 0) => `${side}|${to}|${at}${Math.abs(off) >= 0.05 ? `|${r1(off)}` : ''}`;
export const holdOf = t => { const [side, to, at, off] = String(t).split('|'), ok = v => ['lo', 'mid', 'hi'].includes(v); return ok(side) && ok(at) && to ? { side, to, at, off: Number.isFinite(Number(off)) ? Number(off) : 0 } : null; };
/** 對齊按鈕按下去要記的關係；離目標太遠（被擋住）就不記。 */
export function holdFrom(plan, key, axis, how, r) {
  const i = plan.items.find(q => q.key === key), me = rectsOf(plan).find(q => q.key === key); if (r.why || r.off > P || !me) return null; how = r.how || how;
  return ['lo', 'mid', 'hi'].includes(how) ? { axis, side: how, to: homeOf(plan, i, me), at: how } : { axis, side: 'mid', to: how, at: 'mid' };
}
/** 換了位置後還成立的關係：有移動的那個方向就放開。 */
export const keptHold = (now, patch) => { const left = Object.entries(now?.hold || {}).filter(([a]) => patch[a] === undefined || Math.abs(patch[a] - now[a]) < 0.06); return left.length ? { hold: Object.fromEntries(left) } : {}; };
/** 記一條關係；會繞回自己的那一條放開，才不會互相追。place 直接改。 */
export function addHold(place, key, { axis, side, to, at, off = 0 }) {
  for (let k = to, n = 0; k && n < 40; n++) { const t = holdOf(place[k]?.hold?.[axis]); if (t?.to === key) { const { [axis]: _, ...rest } = place[k].hold; if (Object.keys(rest).length) place[k].hold = rest; else delete place[k].hold; break; } k = t?.to; }
  place[key] = { ...place[key], hold: { ...place[key].hold, [axis]: holdText(side, to, at, off) } };
}
/** 對象換了編號（換一個機構）：關係跟著改。 */
export function renameHolds(place, from, to) { for (const q of Object.values(place)) for (const [a, t] of Object.entries(q?.hold || {})) { const h = holdOf(t); if (h?.to === from) q.hold = { ...q.hold, [a]: holdText(h.side, to, h.at, h.off) }; } return place; }
/** 目前記著的關係，寫成人看得懂的話。 */
export function tellHolds(plan, key) {
  const i = plan.items.find(q => q.key === key), all = rectsOf(plan); return Object.entries(i?.hold || {}).flatMap(([axis, t]) => { const h = holdOf(t), r = h && all.find(q => q.key === h.to); return r ? [{ axis, text: `${SIDE[axis][h.side]} ↔「${r.label}」${SIDE[axis][h.at]}`, why: i.heldWhy?.[axis] || '' }] : []; });
}
/** 依記住的關係把項目排回去（車體變大、對象搬走之後）。對象先排、跟的人後排；做不到的留在原地並說明。 */
export function keepHolds(plan, limit = null) {
  if (!plan.items.some(i => i.hold)) return plan; let cur = { ...plan, items: plan.items.map(({ heldWhy, ...i }) => i) }; const todo = new Set(cur.items.filter(i => i.hold).map(i => i.key)); let moved = false;
  const settle = key => {
    if (!todo.delete(key)) return; const start = cur.items.find(i => i.key === key), left = {}, why = {}; for (const t of Object.values(start.hold)) { const h = holdOf(t); if (h) settle(h.to); }
    for (const [axis, t] of Object.entries(start.hold)) {
      const h = holdOf(t), me = cur.items.find(i => i.key === key), line = h && linesOf(rectsOf(cur).find(r => r.key === h.to) || { range: {} }).find(l => l.axis === axis && l.side === h.at); if (!line || !canAlign(me) || !axesOf(me).includes(axis)) continue;   // 對象不在了、或換到別的面：放開
      left[axis] = t; const r = alignLine(cur, key, h.side, { ...line, offset: h.off }); if (r.why) { why[axis] = r.why; continue; } if (!r.moved) continue;
      cur = { ...cur, items: cur.items.map(({ uno, wall: w, noWall, ...i }) => i.key === key ? { ...i, ...r.patch } : { ...i, ...(uno ? { uno } : {}), ...(w ? { wall: w } : {}), ...(noWall ? { noWall } : {}) }) }; moved = true;
    }
    cur = { ...cur, items: cur.items.map(({ hold, ...i }) => i.key !== key ? hold ? { ...i, hold } : i : { ...i, ...(Object.keys(left).length ? { hold: left } : {}), ...(Object.keys(why).length ? { heldWhy: why } : {}) }) };
  };
  for (const key of [...todo]) settle(key); if (!moved) return cur;
  const items = autoPlace(cur.ch, cur.items.map(({ auto, ...i }) => i)).map((i, n) => cur.items[n].auto ? { ...i, auto: true } : i); return { ...cur, items, ...checkSpace(cur.ch, items, limit) };
}
// ---- 先選基準，再訂距離 ----
/** 畫面上的距離：貼邊時往內為正，其餘往車頭／左／上為正，和存檔的方向只差正負號。 */
const signOf = side => side === 'hi' ? -1 : 1, WAY = { x: ['往後', '往前'], y: ['往右', '往左'], z: ['往下', '往上'] };
const lineAt = (plan, key, axis, side) => { const r = rectsOf(plan).find(q => q.key === key); return r?.range[axis] ? linesOf(r).find(l => l.axis === axis && l.side === side) : null; };
/** 這個方向可以選的基準：自己那片板的兩邊與中心，以及每個別的項目的中心、前面與後面。 */
export function basesOf(plan, key, axis) {
  const home = goalsOf(plan, key).filter(r => r.range[axis]), out = []; for (const r of home.filter(q => !q.item)) for (const at of ['hi', 'mid', 'lo']) out.push({ value: holdText(at, r.key, at), text: `「${r.label}」${SIDE[axis][at]}` });
  const [back, front] = { x: ['後面', '前面'], y: ['右邊', '左邊'], z: ['下面', '上面'] }[axis]; for (const r of home.filter(q => q.item)) out.push({ value: holdText('mid', r.key, 'mid'), text: `「${r.label}」${SIDE[axis].mid}` }, { value: holdText('lo', r.key, 'hi'), text: `放在「${r.label}」${front}` }, { value: holdText('hi', r.key, 'lo'), text: `放在「${r.label}」${back}` });
  return out;
}
/** 目前離基準多遠：{ raw 存檔用, shown 畫面用, way 方向的字, line, own }；基準不在了回 null。 */
export function gapTo(plan, key, axis, base) {
  const h = typeof base === 'string' ? holdOf(base) : base, line = h && lineAt(plan, h.to, axis, h.at), own = h && lineAt(plan, key, axis, h.side); if (!line || !own) return null;
  const raw = r1(own.value - line.value); return { raw, shown: r1(raw * signOf(h.side)) || 0, way: Math.abs(raw) < 0.05 ? '' : WAY[axis][raw > 0 ? 1 : 0], line, own, side: h.side };
}
/** 離基準 shown mm（畫面上的正負）。回傳 alignTo 的結果，加上 hold 與要說的話。 */
export function setGap(plan, key, axis, base, shown) {
  const h = holdOf(base), g = h && gapTo(plan, key, axis, h); if (!g) return { why: '基準已經不在了，請重新選。', text: '基準已經不在了，請重新選。' };
  const off = r1(shown * signOf(h.side)), r = alignLine(plan, key, h.side, { ...g.line, offset: off }), what = `${SIDE[axis][h.side]}離${g.line.text}`; if (r.why) return { ...r, text: `${what}${sayGap(axis, h.side, shown)}放不下：${r.why}` };
  const got = r1((off + r.patch[axis] - (plan.items.find(i => i.key === key)[axis] + off - g.raw)) * signOf(h.side)) || 0;
  return { ...r, got, hold: { axis, side: h.side, to: h.to, at: h.at, off }, text: r.off < 0.6 ? `${what}${sayGap(axis, h.side, got)}。` : `${what}${sayGap(axis, h.side, got)}；要 ${f(Math.abs(shown))} mm，這是最近能固定的位置。` };
}
/** 往一個方向移一格：找到第一個真的會動的位置。 */
export function stepGap(plan, key, axis, base, dir) {
  const i = plan.items.find(q => q.key === key), g = gapTo(plan, key, axis, base); if (!g) return setGap(plan, key, axis, base, 0); let last = null;
  for (let n = 1; n <= 6; n++) { last = setGap(plan, key, axis, base, g.shown + dir * n * P); if (!last.why && last.moved && (last.got - g.shown) * dir > 0.05) return last; } return { ...last, why: last?.why || '這個方向沒有別的位置。', text: last?.why ? last.text : '這個方向沒有別的位置能固定。', stuck: !!i };
}
const f = v => String(r1(v)), sayGap = (axis, side, v) => Math.abs(v) < 0.05 ? ' 0 mm' : `${WAY[axis][v * signOf(side) > 0 ? 1 : 0]} ${f(Math.abs(v))} mm`;

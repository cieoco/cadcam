/** 固定麥輪底盤（底盤 2026 STEP）裡不另外加工的實體：側板、多孔梁、橫管、電控板與四輪。純資料，無 DOM、無 three。
 *  只算外形與互撞，不列入切割與匯出；座標是 STEP 的 mm，原點在車體中心、z＝0 是橫管底面，前橫板底面在 z＝26。 */
import { multiply4 } from './orthogonal-3d.js';
const DECK = [53, -0.4, 26], WHEEL_R = 39.7;
const ring = r => Array.from({ length: 32 }, (_, i) => ({ x: r * Math.cos(i * Math.PI / 16), y: r * Math.sin(i * Math.PI / 16) }));
const rect = (l, w) => [{ x: -l / 2, y: -w / 2 }, { x: l / 2, y: -w / 2 }, { x: l / 2, y: w / 2 }, { x: -l / 2, y: w / 2 }];
const WALL = [[-80, -11], [-56, -11], [-56, 21], [56, 21], [56, -11], [80, -11], [80, 111], [56, 111], [56, 135], [-56, 135], [-56, 111], [-80, 111]].map(([x, y]) => ({ x, y }));
const flat = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const upright = y => [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, y, 0, 1];   // 局部 x→前、y→上，厚度往 −y
const BODIES = [
  ...[-1, 1].flatMap(s => [
    ['車體側板', s, WALL, 3, upright(s * 106 + 1.5)],
    ['車體多孔梁', s, rect(278, 32), 30, flat(0, s * 88.5, -4)],
    // 原圖只畫右側兩顆 JGA25-371；左側照對稱位置補上。單顆在橫板下 3 mm，正確間隙交給互撞檢查。
    ...[-1, 1].map(e => ['輪馬達', `${s}${e}`, ring(12.9), 75, (m => { m[12] = e * 96; m[14] = 10; return m; })(upright(s > 0 ? 84 : -9)), true]),
    ['車體橫管', s, rect(20, 135), 20, flat(s * 48, 0, 0)],
    ...[-1, 1].map(e => ['麥輪', `${s}${e}`, ring(WHEEL_R), 42.8, (m => { m[12] = e * 128; m[14] = 10; return m; })(upright(s > 0 ? 155.3 : -112.5))])
  ]),
  ['車體電控板', 0, rect(116, 132), 3, flat(0, 0, -3)]
];
/** 前橫板的姿態 → 其餘車體的實體。 */
export function mecanumBodies(deck) {
  const root = multiply4(deck.pose.matrix, flat(-DECK[0], -DECK[1], -DECK[2]));
  return BODIES.map(([name, key, outline, thicknessMm, local, tight]) => {
    const partId = `${name}/${deck.partId}:${key}`;
    return { partId, moduleId: deck.moduleId, pickKey: deck.pickKey, reference: true, ...(tight ? { tight } : {}), geometry: { id: partId, partId, kind: 'reference-body', geometryVersion: 1, thicknessMm, outlines: [outline], holes: [], cutouts: [] }, pose: { partId, matrix: multiply4(root, local) } };
  });
}
/** 前、後橫板就是承接面：只用原有的孔，不另外鑽。以 8 mm 為一格時，孔落在偶數格；最外側兩排留給鎖多孔梁的螺絲。 */
export const DECK_GRID = Object.freeze({ cols: 7, rows: 15, ox: 19, oy: -56.1, cx: 43, cy: 0 });
/** 橫板孔群中心在車體座標的位置（原點＝車體中心）。 */
export const deckCentre = c => ({ x: 96 * c.boxPanel.chassisDeck, y: -0.4 * c.boxPanel.chassisDeck - 0.1 });
export const decksOf = comps => comps.filter(c => c.boxPanel?.chassisDeck).sort((a, b) => b.boxPanel.chassisDeck - a.boxPanel.chassisDeck);
/** 前橫板的姿態 → 車體中心、橫板底面的座標系（同 module-card.js 的 seatFrame）。 */
export function deckFrame(deck) {
  const m = multiply4(deck.pose.matrix, flat(-DECK[0], -DECK[1], 0)), col = i => [m[4 * i], m[4 * i + 1], m[4 * i + 2]];
  return { o: [m[12], m[13], m[14]], x: col(0), y: col(1), z: col(2) };
}
// 側板原有的 Ø5 孔與提把開口（STEP 座標：x 往車頭、z 往上）；兩側相同。
const WALL_HOLES = [...[1, 19].flatMap(z => [-75, 75].map(x => [x, z])), ...[39, 55, 71, 87].flatMap(z => Array.from({ length: 10 }, (_, i) => [16 * i - 72, z])), ...[-72, -56, 56, 72].map(x => [x, 103])];
/** 板子鎖在側板外側。先找能直接用原有 Ø5 孔的位置（至少 3 孔、跨 48 mm 以上），沒有才新鑽 M3 孔；新孔離原有孔、提把與板邊都留 3 mm 以上。
 *  t：turned() 的結果；mirror：左側板從外面看，車頭在左邊，孔位要左右鏡射；want：使用者想放的中心。
 *  回傳中心 { x, z }、keep＝用到的原有孔、holes＝要新鑽的孔；c＝排序用的分數，越小越好；找不到回 null。 */
export function wallSeat(t, opts = {}) {
  const key = JSON.stringify([t.w, t.h, t.holes, t.more, opts]); if (!seats.has(key)) { if (seats.size > 200) seats.clear(); seats.set(key, findWallSeat(t, opts)); }
  return structuredClone(seats.get(key));
}
const seats = new Map();   // 同一塊板、同一個位置只找一次
function findWallSeat(t, { mirror = false, want = null }) {
  const { w, h } = t, flip = p => ({ x: mirror ? w - p.x : p.x, y: p.y }), four = (t.holes || []).map(flip), all = [...four, ...(t.more || []).map(flip)], same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05;
  const clear = ([x, z]) => Math.abs(x) <= 80 - 4.7 && z >= (Math.abs(x) < 56 ? 21 : -11) + 4.7 && z <= 111 - 4.7 && Math.hypot(Math.max(0, Math.abs(x) - 35), Math.max(0, 100 - z)) >= 4.7 && WALL_HOLES.every(q => Math.hypot(q[0] - x, q[1] - z) >= 2.5 + 1.6 + 3);
  const span = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), ox = want ? want.x - Math.round(want.x) : 0, oz = want ? want.z - Math.round(want.z) : 0;
  const spots = [...span(-56, 56).flatMap(x => span(20, 110).map(z => [x + ox, z + oz])), ...all.flatMap(p => WALL_HOLES.map(q => [q[0] - p.x + w / 2, q[1] - p.y + h / 2]))];
  // 沒指定時靠近正中間，並盡量不蓋到提把開口（高 100 mm 以上）；能用原有孔的優先。
  const cost = ([x, z]) => want ? Math.hypot(x - want.x, z - want.z) : Math.hypot(x, z - 63) + 5 * Math.max(0, z + h / 2 - 100);
  let best = null;
  for (const [x, z] of spots) {
    if (Math.abs(x) + w / 2 > 86 || z - h / 2 < 0) continue;
    const at = p => [x - w / 2 + p.x, z - h / 2 + p.y], keep = all.map(at).filter(p => WALL_HOLES.some(q => same(p, q))), far = keep.length > 2 ? Math.max(...keep.map(p => Math.hypot(p[0] - keep[0][0], p[1] - keep[0][1]))) : 0, reuse = far >= 48;
    const c = cost([x, z]) + (reuse ? -2 * keep.length : want ? 4 : 1000); if (best && c >= best.c - 1e-9) continue;
    const rest = four.map(at).filter(p => !keep.some(q => same(p, q)));
    // 原有孔夠用時，另一側再建議鑽一孔，板子才不會單邊懸空。
    if (reuse) best = { c, x, z, keep, holes: rest.filter(clear).sort((p, q) => Math.hypot(q[0] - keep[0][0], q[1] - keep[0][1]) - Math.hypot(p[0] - keep[0][0], p[1] - keep[0][1])).slice(0, 1), spare: true };
    else if (rest.every(clear)) best = { c, x, z, keep, holes: rest };
  }
  return best;
}
/** 車體中間那塊板原有的 4 孔就是 UNO／D1 R32 的固定孔；控制板用它們定位，不用新鑽。DRIVE 疊在 D1 R32 上面，位置由兩片板檔的排針換算。
 *  銅柱至少 15 mm，DRIVE 才會高過旁邊的橫管與多孔梁。x、y 是板子中心，w、h 已轉好。 */
export const UNO_SEATS = Object.freeze({ drive: { x: 12.1, y: -28.4, w: 72, h: 96, turn: 1 }, 'host-direct': { x: 3, y: -28.7, w: 53.34, h: 68.58, turn: 1 } });
export const UNO_STACK_MM = 52, STACK_LIFT_MM = 30;   // 銅柱 15＋D1 R32＋中介板＋馬達盾板的估計總高，待實物量；座板跨過它的機構改用 30 mm 銅柱
/** 這種底盤的四顆輪馬達沒有做成零件；算電控路數時要補上。 */
export const wheelMotors = comps => 4 * comps.filter(c => c.boxPanel?.chassisDeck === 1).length;

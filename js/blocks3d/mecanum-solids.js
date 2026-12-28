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
/** 板子鎖在側板外側：找出新鑽 M3 孔的位置，離原有孔、提把與板邊都留 3 mm 以上。want：使用者想放的中心，取最近能鑽的位置。
 *  回傳中心 { x, z } 與 holes；找不到回 null。 */
export function wallSeat(w, h, holes = null, want = null) {
  const clear = (x, z) => Math.abs(x) <= 80 - 4.7 && z >= (Math.abs(x) < 56 ? 21 : -11) + 4.7 && z <= 111 - 4.7 && Math.hypot(Math.max(0, Math.abs(x) - 35), Math.max(0, 100 - z)) >= 4.7 && WALL_HOLES.every(([u, v]) => Math.hypot(u - x, v - z) >= 2.5 + 1.6 + 3 || Math.hypot(u - x, v - z) < 0.01);
  const span = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), ox = want ? want.x - Math.round(want.x) : 0, oz = want ? want.z - Math.round(want.z) : 0, spots = span(-56, 56).flatMap(x => span(20, 110).map(z => [x + ox, z + oz]));
  // 沒指定時放正中間，並盡量不蓋到提把開口（高 100 mm 以上）。
  const cost = ([x, z]) => want ? Math.hypot(x - want.x, z - want.z) : Math.hypot(x, z - 63) + 5 * Math.max(0, z + h / 2 - 100);
  spots.sort((a, b) => cost(a) - cost(b));
  for (const [x, z] of spots) { if (Math.abs(x) + w / 2 > 86 || z - h / 2 < 0) continue; const at = (holes || []).map(p => [x - w / 2 + p.x, z - h / 2 + p.y]); if (at.every(q => clear(...q))) return { x, z, holes: at }; }
  return null;
}
/** 這種底盤的四顆輪馬達沒有做成零件；算電控路數時要補上。 */
export const wheelMotors = comps => 4 * comps.filter(c => c.boxPanel?.chassisDeck === 1).length;

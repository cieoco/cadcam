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
    ['車體橫管', s, rect(20, 135), 20, flat(s * 48, 0, 0)],
    ...[-1, 1].map(e => ['麥輪', `${s}${e}`, ring(WHEEL_R), 42.8, (m => { m[12] = e * 128; m[14] = 10; return m; })(upright(s > 0 ? 155.3 : -112.5))])
  ]),
  ['車體電控板', 0, rect(116, 132), 3, flat(0, 0, -3)]
];
/** 前橫板的姿態 → 其餘車體的實體。 */
export function mecanumBodies(deck) {
  const root = multiply4(deck.pose.matrix, flat(-DECK[0], -DECK[1], -DECK[2]));
  return BODIES.map(([name, key, outline, thicknessMm, local]) => {
    const partId = `${name}/${deck.partId}:${key}`;
    return { partId, moduleId: deck.moduleId, pickKey: deck.pickKey, reference: true, geometry: { id: partId, partId, kind: 'reference-body', geometryVersion: 1, thicknessMm, outlines: [outline], holes: [], cutouts: [] }, pose: { partId, matrix: multiply4(root, local) } };
  });
}
/** 上裝板用銅柱墊高，和橫板共用原本鎖在多孔梁上的 8 個孔；底下才放得下其他機構的螺帽。 */
export const TOP_BOLTS = [-1, 1].flatMap(y => [-120, -72, 72, 120].map(x => [x, y * 88])), TOP_GAP = 10;
export function mecanumStandoffs(deck, top) {
  const root = multiply4(deck.pose.matrix, flat(-DECK[0], -DECK[1], -DECK[2])), add = (key, x, y, z, r, h) => {
    const partId = `connection:${top.moduleId}/${key}`;
    return { partId, moduleId: top.moduleId, pickKey: partId, color: '#b38c55', geometry: { id: partId, partId, kind: 'washer', geometryVersion: 1, thicknessMm: h, outlines: [ring(r)], holes: [{ x: 0, y: 0, r: 1.6 }], cutouts: [] }, pose: { partId, matrix: multiply4(root, flat(x, y, z)) } };
  };
  return TOP_BOLTS.flatMap(([x, y], i) => [add(`standoff:${i}`, x, y, 28, 2.75, TOP_GAP), add(`deck-bolt:${i}`, x, y, 31 + TOP_GAP, 2.8, 1.5)]);
}
/** 這種底盤的四顆輪馬達沒有做成零件；算電控路數時要補上。 */
export const wheelMotors = comps => 4 * comps.filter(c => c.boxPanel?.chassisDeck === 1).length;

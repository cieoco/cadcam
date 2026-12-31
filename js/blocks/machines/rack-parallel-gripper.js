/**
 * 標準 8 mm 積木配方：齒條平行夾爪（MG995＋單一小齒輪＋上下對向齒條）
 *
 * 與四連桿平行夾爪的差別：夾指走直線，不隨開合前後移動；開合量與角度成正比（單側 s＝R·θ）。
 *
 * 動力路徑：MG995 → 16 齒／模數 3 小齒輪（R＝24 mm，3 格）→ 下齒條往右、上齒條往左 → 左右 L 型夾指。
 * - 兩支齒條各有一道長槽，套在座板兩支相距 32 mm 的固定導銷上，只能左右直線移動。
 * - 舵機 −60°～+60°，單側行程 50.3 mm。夾口淨開＝2×(25.5＋R·θ)，約 0.7～101.3 mm。
 * - 右夾指接下齒條，從上層跨過上齒條；左夾指直接接上齒條。各用兩孔接合，兩孔沿移動方向排列（相距 16 mm）。
 * - 夾口是 L 型件短臂的直邊，高 29 mm，全程平行。
 *
 * 界限：齒側間隙、長槽摩擦、夾持力與物件接觸未模擬。右夾指較長，受力時的撓曲與歪斜待實物確認。
 */
const CX = 64, CY = 48; // 小齒輪軸心＝座板 [9,7]
const rackHoles = id => [
  { id: `${id}A`, u: 56, v: -16, diameter: 3.2 },
  { id: `${id}B`, u: 72, v: -16, diameter: 3.2 }
];
const rack = (id, axisDeg, row, color, name) => ({
  id, kind: 'rack', pinion: '小齒輪', length: 160, axisDeg, sign: 1, bodyHeight: 24.5,
  slot: { length: 92, width: 5, offset: 0 },
  framePins: [{ on: '座板', hole: [7, row] }, { on: '座板', hole: [11, row] }],
  rackHoles: rackHoles(id === '下齒條' ? 'LowRack' : 'UpRack'), color, name
});
export const RACK_GRIPPER = Object.freeze({ finger: 10, open: 60 });
/** 舵機在 deg 時的夾口淨開。 */
export const rackGripperGap = deg => 2 * (25.5 + 24 * deg * Math.PI / 180);
/** finger：夾指從小齒輪中心往前幾格；open：舵機往外轉幾度。兩支夾指一起加長，保持一樣高。 */
export function rackGripperRecipe({ finger, open } = RACK_GRIPPER) {
  const more = finger - RACK_GRIPPER.finger;
  return {
    name: '標準積木：齒條平行夾爪',
    thicknessMm: 3,
    sampleAngles: [...new Set([-60, -40, -20, 0, 20, 40, open])].filter(a => a <= open),
    designs: {
      齒條平行夾爪: {
        parts: [
          { id: '座板', kind: 'plate', cols: 17, rows: 13, ground: true, color: '#475569', name: '夾爪固定座板' },
          { id: '小齒輪', kind: 'gear', on: '座板', hole: [9, 7], teeth: 16, module: 3, color: '#e74c3c', name: '16 齒驅動小齒輪' },
          rack('下齒條', 0, 2, '#0ea5e9', '下齒條（帶右夾指）'),
          rack('上齒條', 180, 12, '#6366f1', '上齒條（帶左夾指）'),
          { id: '右夾指', kind: 'lshape', cols: 6, rows: 16 + more, armRows: 3, origin: { x: CX + 72, y: CY + 80 + more * 8 }, angleDeg: 180, color: '#f59e0b', name: '右夾指（L 型）' },
          { id: '左夾指', kind: 'lshape', cols: 6 + more, rows: 6, armRows: 3, origin: { x: CX - 72, y: CY + 80 + more * 8 }, angleDeg: 270, color: '#22c55e', name: '左夾指（L 型）' }
        ],
        motors: [
          { id: 'M1', motorType: 'mg995', on: '座板', hole: [9, 7], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-60, open], drives: '小齒輪' }
        ],
        pins: [
          ['下齒條', 'LowRackA', '右夾指', [3, 16 + more]],
          ['下齒條', 'LowRackB', '右夾指', [1, 16 + more]],
          ['上齒條', 'UpRackA', '左夾指', [6 + more, 3]],
          ['上齒條', 'UpRackB', '左夾指', [6 + more, 1]]
        ]
      }
    }
  };
}

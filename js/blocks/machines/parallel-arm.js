/** 平行連桿舉臂的配方，臂長與轉軸高度可調；recipes/parallel-arm.mjs 用預設值。純資料。
 * 平行連桿舉臂（docs/SDD-MY-ROBOT.md 第 2 步）：上、下兩支等長連桿組成平行四邊形，末端座板全程保持水平，夾爪才能水平夾取。
 * 一顆 MG995 帶 12 齒小輪，再帶 24 齒大輪（2:1）；大輪鎖著上連桿，下連桿只負責保持方向。
 * 腕架由上連桿往下掛，末端座板在最下面：手臂放到最低時，座板低於安裝面約 60 mm。
 * 平放的夾爪翻面鎖在座板下面（舵機朝上），夾指才碰得到地上的東西。
 * 上、下樞軸在直立板上相距 7 格（56 mm），避開大輪；直立板背面留有 Blockly 板的位置。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'], y = ['front', 'back'], z = ['top', 'bottom'];
export const PARALLEL_ARM = Object.freeze({ link: 18, up: 14 });
/** link：連桿孔數（18 孔＝臂長 136 mm）；up：上樞軸在座板的第幾列（14＝離座板下緣 104 mm）。上、下連桿同一個孔數，所以末端一定水平。 */
export function parallelArmRecipe({ link: LINK, up: UP } = PARALLEL_ARM) {
  const AXIS = 14, MOTOR = 5, GAP = 7, DROP = 3;   // 大輪與馬達的欄；兩樞軸相距格數；腕架再往下幾格
  return {
    name: '標準積木：平行連桿舉臂',
    thicknessMm: 3,
    sampleAngles: [-85, -40, 0, 40, 80],
    designs: {
      固定底座: { parts: [{ id: '底座', kind: 'plate', cols: 19, rows: 13, ground: true, color: '#475569', name: '固定底座' }] },
      平行舉臂: {
        parts: [
          { id: '座板', kind: 'plate', cols: 19, rows: UP + 7, ground: true, color: '#64748b', name: '舉臂座板' },
          { id: '小輪', kind: 'gear', on: '座板', hole: [MOTOR, UP], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動齒輪' },
          { id: '大輪', kind: 'gear', on: '座板', hole: [AXIS, UP], mesh: '小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒從動齒輪' },
          { id: '上連桿', kind: 'plate', cols: LINK - 2, rows: 3, origin: { x: (AXIS + 1) * 8, y: (UP - 2) * 8 }, color: '#f59e0b', name: '上連桿（主動）' },
          { id: '下連桿', kind: 'bar', holes: LINK, angleDeg: 0, color: '#e67e22', name: '下連桿（平行）' },
          { id: '腕架', kind: 'plate', cols: GAP + 1 + DROP, rows: 5, angleDeg: -90, origin: { x: (AXIS + LINK - 2) * 8, y: (UP - 1) * 8 }, color: '#2ecc71', name: '水平腕架' }
        ],
        motors: [{ id: 'M1', motorType: 'mg995', on: '座板', hole: [MOTOR, UP], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-85, 80], drives: '小輪' }],
        pins: [
          ['大輪', [16, 0], '上連桿', [1, 2]], ['大輪', [32, 0], '上連桿', [3, 2]],
          ['座板', [AXIS, UP - GAP], '下連桿', 1],
          ['上連桿', [LINK - 2, 2], '腕架', [1, 1]],
          ['下連桿', LINK, '腕架', [GAP + 1, 1], { branch: 1 }]
        ]
      },
      末端座板: { parts: [{ id: '座', kind: 'plate', cols: 9, rows: 9, ground: true, color: '#10b981', name: '末端座板' }] }
    },
    assembly: [
      { place: '固定底座', as: '底座', plane: 'xy' },
      { place: '平行舉臂', as: '舉臂', plane: 'xz' },
      { mate: '舉臂', to: '底座', hostPart: '固定底座', childPart: '舉臂座板', relations: [mate('top', 'back'), center(y, z), center(x, x)], fastener: { kind: 'tab-nut', setCount: 2 } },
      { place: '末端座板', as: '末端座', plane: 'xy' },
      { mate: '末端座', to: '舉臂', hostPart: '水平腕架', childPart: '末端座板', relations: [mate('back', 'top'), center(z, y), center(x, x, -24)], fastener: { kind: 'bracket' } }
    ]
  };
}

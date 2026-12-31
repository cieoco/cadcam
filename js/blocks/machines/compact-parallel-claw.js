/**
 * 標準 8 mm 積木獨立模組範例：方案 A — 精巧平行內折夾爪（24T 小齒輪＋平行四連桿）
 *
 * 結構配置與動作（1 模組、8 片 3 mm 雷切板材、1 顆 MG995、DOF＝1）：
 * - `爪座`（12×13 標準板＝93×101 mm，中心線 y＝48）：承載左右對嚙小齒輪與平行從動支點，
 *   背面以 180° 水平安裝 1 顆 MG995 舵機直驅左主動輪。
 * - `左齒輪`／`右齒輪`（標準 24T m=2，節圓 Ø48 mm、外徑 Ø52 mm，中心距 48 mm）：
 *   1:1 嚴格反向同步，外觀比 16T m=4（Ø72 mm）更精巧緊湊，適合裝在機器人手臂前端。
 * - 雙側平行四連桿（主動驅臂 r＝40 mm、平行從動桿 r＝40 mm、前後支點距 32 mm）：
 *   行程 −32°～+26°（曲柄角 −77°～−19°，全程遠離 0°／−90° 死點）。
 * - `左夾指`／`右夾指`（單體鈍角 150° 內折彎臂，彎折點設於前端關節，第一臂向後 32 mm 接平行四連桿，
 *   第二臂向前內折 56 mm）：開合全程保持平行、無銳角分叉，末端淨開口約 5.0 mm～57.0 mm（中腔最寬約 113 mm）。
 *
 * 誠實界限：
 * - 僅驗證幾何、全行程無分支翻轉、3D 層間材料干涉與 SVG／DXF 輸出；
 * - 雷切切縫、齒側間隙、物件接觸與實際夾持力尚未實物測試。
 */
const CLAW_DEG = -45, CR = CLAW_DEG * Math.PI / 180, CC = Math.cos(CR), CS = Math.sin(CR);
export const PARALLEL_CLAW = Object.freeze({ link: 5, tip: 7 });
/** 舵機在 deg 時兩指尖的淨開口。兩齒輪相距 48 mm，指寬 13 mm，指尖段內折 30°。 */
export const parallelClawGap = ({ link, tip }, deg) => 2 * (24 - link * 8 * Math.sin((CLAW_DEG + deg) * Math.PI / 180) - tip * 4) - 13;
/** 夾到剩 5 mm 就停；連桿不可轉到離拉直不到 10°，過了會翻面。 */
export const parallelClawClose = v => Math.min(35, Math.floor(-CLAW_DEG - Math.asin(Math.max(0, tipRise(v))) * 180 / Math.PI + 1e-6));
const tipRise = ({ link, tip }) => (tip * 4 - 15) / (link * 8);
/** link：平行連桿幾格（決定張開多寬）；tip：指尖段幾格。兩側、主動與從動桿一起改，夾指一直平行。 */
export function parallelClawRecipe({ link, tip } = PARALLEL_CLAW) {
  const close = parallelClawClose({ link, tip });
  return {
    name: '精巧平行內折夾爪（24T 小齒輪）',
    thicknessMm: 3,
    sampleAngles: [-32, -16, 0, Math.round(close / 2 + 1), close],
    designs: {
      精巧平行內折夾爪: {
        parts: [
          { id: '爪座', kind: 'plate', cols: 12, rows: 13, ground: true, color: '#475569', name: '精巧平行夾爪座板（93×101）' },
          { id: '左齒輪', kind: 'gear', on: '爪座', hole: [7, 4], teeth: 24, module: 2, phase: CLAW_DEG, color: '#dc2626', name: '主動 24T 小齒輪（Ø52, M1）' },
          { id: '右齒輪', kind: 'gear', on: '爪座', hole: [7, 10], mesh: '左齒輪', teeth: 24, module: 2, phase: -CLAW_DEG, color: '#ef4444', name: '從動 24T 小齒輪（Ø52）' },
          { id: '左驅臂', kind: 'bar', holes: link + 3, origin: { x: 48 - 16 * CC, y: 24 - 16 * CS }, angleDeg: CLAW_DEG, color: '#94a3b8', name: '左側平行主動臂' },
          { id: '左從臂', kind: 'bar', holes: link + 1, origin: { x: 80, y: 24 }, angleDeg: CLAW_DEG, color: '#cbd5e1', name: '左側平行從動桿' },
          {
            id: '左夾指',
            kind: 'arms',
            arms: [{ holes: 4, angleDeg: 0 }, { holes: tip, angleDeg: 210 }],
            origin: { x: 80 + link * 8 * CC, y: 24 + link * 8 * CS },
            angleDeg: 180,
            color: '#22c55e',
            name: '左側單體平行內折爪'
          },
          { id: '右驅臂', kind: 'bar', holes: link + 3, origin: { x: 48 - 16 * CC, y: 72 + 16 * CS }, angleDeg: -CLAW_DEG, color: '#94a3b8', name: '右側平行主動臂' },
          { id: '右從臂', kind: 'bar', holes: link + 1, origin: { x: 80, y: 72 }, angleDeg: -CLAW_DEG, color: '#cbd5e1', name: '右側平行從動桿' },
          {
            id: '右夾指',
            kind: 'arms',
            arms: [{ holes: 4, angleDeg: 0 }, { holes: tip, angleDeg: 150 }],
            origin: { x: 80 + link * 8 * CC, y: 72 - link * 8 * CS },
            angleDeg: 180,
            color: '#10b981',
            name: '右側單體平行內折爪'
          }
        ],
        motors: [
          { id: 'M1', motorType: 'mg995', on: '爪座', hole: [7, 4], face: 'back', orientation: 'horizontal', angleDeg: 180, servo: [-32, close], drives: '左齒輪' }
        ],
        pins: [
          ['左齒輪', [-16, 0], '左驅臂', 1],
          ['左齒輪', [16, 0], '左驅臂', 5],
          ['爪座', [11, 4], '左從臂', 1],
          ['左驅臂', link + 3, '左夾指', 'arm1:4'],
          ['左從臂', link + 1, '左夾指', 'center', { branch: -1 }],
          ['右齒輪', [-16, 0], '右驅臂', 1],
          ['右齒輪', [16, 0], '右驅臂', 5],
          ['爪座', [11, 10], '右從臂', 1],
          ['右驅臂', link + 3, '右夾指', 'arm1:4'],
          ['右從臂', link + 1, '右夾指', 'center', { branch: 1 }]
        ]
      }
    }
  };
}

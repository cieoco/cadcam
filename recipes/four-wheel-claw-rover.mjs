/**
 * 標準 8 mm 積木 3D 組立配方：四輪外包底盤＋精巧雙齒輪蟹爪車（5 軸）
 *
 * 組合架構（5 模組、3 套共用設計、13 件輸出、4 顆 TT 馬達 M1、M2、M4、M5 ＋ 1 顆 MG995 舵機 M3、DOF＝5）：
 * 1. **四輪外包立板雙層 TT 底盤（M1、M2、M4、M5，沿用 `four-wheel-box-chassis` 外包箱體架構）**：
 *    - 左右 `外包輪架側板`（XZ，25×7＝205×61 mm）置於最外側上下突出 8 mm，包夾 `下底板` 與 `上頂板`（XY，25×17＝205×141 mm），
 *      四條長接縫全鎖 2 組 M3 榫槽螺母（共 8 組 `tab-nut`＋`peers`），外側無凸板遮擋 Ø65 mm TT 輪子（輪底接地高度 z＝−10 mm）。
 * 2. **套用方案 B「精巧雙齒輪蟹爪（`compact-crab-claw`，M3）」直接鎖固於上頂板前端**：
 *    - `精巧蟹爪座板`（XY，12×13＝101×109 mm）後段重疊 29 mm 直接平貼鎖固於 `上頂板` 頂面（z＝+45 mm），
 *      以對齊 8 mm 格孔、相距 48 mm 的兩支鎖固 M3 直接裝配於底盤上板中央前端，免額外前置立板；
 *    - MG995 舵機採 `angleDeg: 0` 朝前掛載於座板下方（完全閃開 `上頂板` 前緣約 7.8 mm），
 *      機身最低處距輪底地面保有約 **+17 mm 淨離地高度**（且高於下底板，完全不觸地）；
 *    - 正面兩顆小巧 `24T m=2`（Ø52 mm）紅齒輪直驅左右一體式 138° 內勾 C 型蟹爪（行程 −30°～+12°，末端淨開口 2.3 mm～140.2 mm）。
 *
 * 誠實界限：
 * - 四顆 TT 馬達僅模擬四顆 TT 輪子原地旋轉，未模擬地面行進、輪胎摩擦或夾持物體受力；
 * - 雷射切縫、齒側間隙、M3 緊固件與載重重心須實切試裝驗證。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'];
const y = ['front', 'back'];

const PHASE_DEG = -15;
const PR = PHASE_DEG * Math.PI / 180;
const PC = Math.cos(PR);
const PS = Math.sin(PR);

// 稽核要核對的馬達本體：1 顆 MG995，加上 4 顆 TT 各自的齒輪箱與馬達罐。
export const auditServoCount = 9;

export default {
  name: '四輪外包底盤＋精巧雙齒輪蟹爪車（5 軸）',
  thicknessMm: 3,
  sampleAngles: [-30, -15, 0, 12],
  designs: {
    水平底頂板: {
      parts: [
        { id: '水平板', kind: 'plate', cols: 25, rows: 17, ground: true, manufacturedHoles: [[24, 6], [24, 12]], color: '#64748b', name: '雙層車架水平板（205×141）' }
      ]
    },
    外包輪架側板: {
      parts: [
        { id: '側板', kind: 'plate', cols: 25, rows: 7, ground: true, color: '#94a3b8', name: '外包 TT 輪架側板（205×61）' },
        { id: '後輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '後驅 TT 輪子（Ø65）' },
        { id: '前輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '前驅 TT 輪子（Ø65）' }
      ],
      motors: [
        { motorType: 'tt', on: '側板', hole: [3, 4], face: 'back', orientation: 'follow-frame', angleDeg: 0, drives: '後輪' },
        { motorType: 'tt', on: '側板', hole: [23, 4], face: 'back', orientation: 'follow-frame', angleDeg: 180, drives: '前輪' }
      ]
    },
    精巧雙齒輪蟹爪: {
      parts: [
        { id: '爪座', kind: 'plate', cols: 12, rows: 13, ground: true, manufacturedHoles: [[2, 4], [2, 10]], color: '#475569', name: '精巧蟹爪座板（101×109）' },
        { id: '左齒輪', kind: 'gear', on: '爪座', hole: [7, 4], teeth: 24, module: 2, phase: PHASE_DEG, color: '#dc2626', name: '主動 24T 小齒輪（Ø52, M3）' },
        { id: '右齒輪', kind: 'gear', on: '爪座', hole: [7, 10], mesh: '左齒輪', teeth: 24, module: 2, phase: -PHASE_DEG, color: '#ef4444', name: '從動 24T 小齒輪（Ø52）' },
        {
          id: '左蟹爪',
          kind: 'arms',
          arms: [{ holes: 11, angleDeg: 0 }, { holes: 4, angleDeg: 222 }],
          origin: { x: 48 + 72 * PC, y: 24 + 72 * PS },
          angleDeg: 180 + PHASE_DEG,
          zlift: 1,
          color: '#f59e0b',
          name: '左側 138° 內勾蟹爪'
        },
        {
          id: '右蟹爪',
          kind: 'arms',
          arms: [{ holes: 11, angleDeg: 0 }, { holes: 4, angleDeg: 138 }],
          origin: { x: 48 + 72 * PC, y: 72 - 72 * PS },
          angleDeg: 180 - PHASE_DEG,
          zlift: 1,
          color: '#d97706',
          name: '右側 138° 內勾蟹爪'
        }
      ],
      motors: [
        { id: 'M3', motorType: 'mg995', on: '爪座', hole: [7, 4], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-30, 12], drives: '左齒輪' }
      ],
      pins: [
        ['左齒輪', [-16, 0], '左蟹爪', 'arm1:11'],
        ['左齒輪', [16, 0], '左蟹爪', 'arm1:7'],
        ['右齒輪', [-16, 0], '右蟹爪', 'arm1:11'],
        ['右齒輪', [16, 0], '右蟹爪', 'arm1:7']
      ]
    }
  },
  // 兩支鎖固才能防止蟹爪座繞單一插銷轉動。
  axles: {
    前置蟹爪: [40, 88].map(v => [['上頂板', '雙層車架水平板（205×141）', 184, v], ['前置蟹爪', '精巧蟹爪座板（101×109）', 8, v - 16], true])
  },
  assembly: [
    { place: '水平底頂板', as: '下底板', plane: 'xy' },
    { place: '外包輪架側板', as: '左側板', plane: 'xz' },
    {
      mate: '左側板',
      to: '下底板',
      hostPart: '雙層車架水平板（205×141）',
      childPart: '外包 TT 輪架側板（205×61）',
      relations: [
        mate('front', 'bottom'),
        flush('bottom', 'back', 8),
        center(x, x)
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '外包輪架側板', as: '右側板', plane: 'xz' },
    {
      mate: '右側板',
      to: '下底板',
      hostPart: '雙層車架水平板（205×141）',
      childPart: '外包 TT 輪架側板（205×61）',
      quarterTurns: 2,
      relations: [
        mate('back', 'bottom'),
        flush('bottom', 'back', 8),
        center(x, x)
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '水平底頂板', as: '上頂板', plane: 'xy' },
    {
      mate: '上頂板',
      to: '左側板',
      hostPart: '外包 TT 輪架側板（205×61）',
      childPart: '雙層車架水平板（205×141）',
      relations: [
        mate('bottom', 'front'),
        flush('front', 'top', -8),
        center(x, x)
      ],
      fastener: {
        kind: 'tab-nut',
        setCount: 2,
        peers: [{ module: '右側板', part: '外包 TT 輪架側板（205×61）', setCount: 2 }]
      }
    },
    { place: '精巧雙齒輪蟹爪', as: '前置蟹爪', plane: 'xy' },
    {
      mate: '前置蟹爪',
      to: '上頂板',
      hostPart: '雙層車架水平板（205×141）',
      childPart: '精巧蟹爪座板（101×109）',
      relations: [mate('top', 'bottom'), center(x, x, -124), center(y, y)]
    }
  ]
};

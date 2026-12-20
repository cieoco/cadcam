/**
 * 標準 8 mm 積木 3D 組立配方：VEX V5 Clawbot（6 軸完整版：外包立板雙層 TT 四驅底盤＋門型高塔＋M3 減速平行舉臂＋M4 水平夾爪）
 *
 * 來源對照（VEX V5 Clawbot Build Instructions, V5-Clawbot-BuildInstructions-0720.pdf, img_001 & img_050–084）：
 * 1. **四輪外包立板雙層 TT 底盤（M1、M2、M5、M6，沿用 `four-wheel-box-chassis` 穩固箱型架構）**：
 *    - `下底板` 與 `上頂板`（XY，各 25×18＝205×149 mm 銀灰鋁架）收進左右 `外包輪架側板`（XZ，25×7＝205×61 mm）之間，
 *      四條接縫各以 2 組 M3 榫槽螺母（共 8 組 `tab-nut`＋`peers`）鎖成封閉箱體；
 *    - 左右側板上下各突出 8 mm、外側零板材凸出遮擋，4 顆真實 TT 馬達（M1、M2、M5、M6）藏於箱體內側，輸出軸直穿 3 mm 單片側板直驅 4 顆 Ø65×15 mm TT 輪子（軸距 160 mm）。
 * 2. **門型雙細立柱高塔（裝於平整的上頂板後段）**：
 *    - 左右 `主舉臂高塔` 與 `對稱副高塔`（XZ，各 8×25＝69×205 mm）以 90° 金屬角碼鎖固於上頂板後段，
 *      頂端再以 `高塔頂部門型橫樑`（XY，8×8＝69×69 mm）橫向蓋頂鎖固成剛性門型龍門架，消除雙柱側向晃動。
 * 3. **舉臂軸（M3，MG995 −90°～+25°）— 上下直疊 12T→24T 減速平行四連桿舉臂（縮短前懸防點頭）**：
 *    - 下方 12T 主動小齒輪直驅上方 24T 標準大齒輪（VEX 紅、中心距 72.0 mm＝9 格、2:1 減速），
 *    - 14 孔 `下主臂`（雙孔鎖於 24T `(16,0)`／`(32,0)`，等效半徑 120 mm）配 16 孔 `上平行桿`（120 mm）與 `5×8` 活動承載架，
 *      初始 −25° 前傾收於前輪軸線內側防點頭，舉升 114.1 mm 全程保持 0.000° 水平。
 * 4. **夾爪軸（M4，MG995 −32°～+26°）— 套用方案 A「精巧平行內折夾爪（`compact-parallel-claw`）」**：
 *    - 採小巧 **24 齒／模數 2 標準齒輪**（外徑 Ø52 mm、中心距 48 mm）與精簡座板（12×13＝93×101 mm），
 *      搭配左右等長平行四連桿（40 mm 主動臂＋40 mm 從動桿，曲柄角 −77°～−19° 遠離 0° 死點），
 *      並以**前端關節為彎折點**設計單體鈍角 150° 內折平行夾指（消除銳角分叉），開合全程維持 **0.000° 平行平移**
 *      （末端中心距 18.0～69.9 mm、淨開口 5.0～56.9 mm）。
 *
 * 誠實界限：
 * - 四顆 TT 馬達僅模擬四顆 TT 輪子獨立旋轉，尚未模擬車體地面行進與輪胎摩擦；
 * - 省略 V5 Brain／電池與走線（雙層箱體中後段已預留 60 mm 電池配重空間）；原機 12T→84T 改為 12T→24T（2:1）；
 * - 雷射切縫、齒側間隙、夾持接觸力與實物載重強度須實切驗證。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'];
const y = ['front', 'back'];
const z = ['top', 'bottom'];

const ARM_DEG = -25;
const RAD = ARM_DEG * Math.PI / 180;
const C = Math.cos(RAD), S = Math.sin(RAD);

const CLAW_DEG = -45;
const CRAD = CLAW_DEG * Math.PI / 180;
const CC = Math.cos(CRAD), CS = Math.sin(CRAD);

export default {
  name: 'VEX V5 Clawbot（6 軸雙層 TT 四驅＋門型舉臂夾爪）',
  thicknessMm: 3,
  sampleAngles: [-90, -45, 0, 25],
  designs: {
    水平底頂板: {
      parts: [
        { id: '水平板', kind: 'plate', cols: 25, rows: 18, ground: true, color: '#94a3b8', name: '雙層車架水平板（205×149）' }
      ]
    },
    外包輪架側板: {
      parts: [
        { id: '側板', kind: 'plate', cols: 25, rows: 7, ground: true, color: '#cbd5e1', name: '外包 TT 輪架側板（205×61）' },
        { id: '後輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '後驅 TT 輪子（Ø65）' },
        { id: '前輪', kind: 'wheel', diameterMm: 65, widthMm: 15, name: '前驅 TT 輪子（Ø65）' }
      ],
      motors: [
        { motorType: 'tt', on: '側板', hole: [3, 4], face: 'back', orientation: 'follow-frame', angleDeg: 0, drives: '後輪' },
        { motorType: 'tt', on: '側板', hole: [23, 4], face: 'back', orientation: 'follow-frame', angleDeg: 180, drives: '前輪' }
      ]
    },
    對稱副高塔: {
      parts: [
        { id: '副柱', kind: 'plate', cols: 8, rows: 26, ground: true, color: '#cbd5e1', name: '對稱副高塔細立柱' }
      ]
    },
    高塔頂部橫樑: {
      parts: [
        { id: '頂樑', kind: 'plate', cols: 8, rows: 10, ground: true, color: '#94a3b8', name: '高塔頂部門型橫撐板' }
      ]
    },
    主舉臂高塔: {
      parts: [
        { id: '高塔', kind: 'plate', cols: 8, rows: 26, ground: true, color: '#cbd5e1', name: '主高塔細立柱' },
        { id: '主動小輪', kind: 'gear', on: '高塔', hole: [5, 8], teeth: 12, module: 4, phase: 0, color: '#ef4444', name: '12 齒主動小齒輪（M3）' },
        { id: '從動大輪', kind: 'gear', on: '高塔', hole: [5, 17], mesh: '主動小輪', teeth: 24, module: 4, phase: ARM_DEG, color: '#dc2626', name: '24 齒減速大齒輪（2:1）' },
        { id: '下主臂', kind: 'bar', holes: 14, origin: { x: 32 + 16 * C, y: 128 + 16 * S }, angleDeg: ARM_DEG, color: '#cbd5e1', name: '下平行鋁質主舉臂（104 mm）' },
        { id: '上平行桿', kind: 'bar', holes: 16, origin: { x: 32, y: 184 }, angleDeg: ARM_DEG, color: '#94a3b8', name: '上平行保平拉桿（120 mm）' },
        { id: '夾爪架', kind: 'plate', cols: 5, rows: 8, ground: false, origin: { x: 32 + 120 * C, y: 128 + 120 * S }, color: '#334155', name: '前端活動夾爪承載架' }
      ],
      motors: [
        { id: 'M3', motorType: 'mg995', on: '高塔', hole: [5, 8], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-90, 25], drives: '主動小輪' }
      ],
      pins: [
        ['從動大輪', [16, 0], '下主臂', 1],
        ['從動大輪', [32, 0], '下主臂', 3],
        ['高塔', [5, 24], '上平行桿', 1],
        ['下主臂', 14, '夾爪架', 'p1'],
        ['上平行桿', 16, '夾爪架', 'p3', { branch: 1 }]
      ]
    },
    水平雙齒輪夾爪: {
      parts: [
        { id: '爪座', kind: 'plate', cols: 12, rows: 13, ground: true, color: '#475569', name: '精巧平行夾爪座板（93×101）' },
        { id: '左齒輪', kind: 'gear', on: '爪座', hole: [7, 4], teeth: 24, module: 2, phase: CLAW_DEG, color: '#dc2626', name: '主動 24T 小齒輪（Ø52, M4）' },
        { id: '右齒輪', kind: 'gear', on: '爪座', hole: [7, 10], mesh: '左齒輪', teeth: 24, module: 2, phase: -CLAW_DEG, color: '#ef4444', name: '從動 24T 小齒輪（Ø52）' },
        { id: '左驅臂', kind: 'bar', holes: 8, origin: { x: 48 - 16 * CC, y: 24 - 16 * CS }, angleDeg: CLAW_DEG, color: '#94a3b8', name: '左側平行主動臂' },
        { id: '左從臂', kind: 'bar', holes: 6, origin: { x: 80, y: 24 }, angleDeg: CLAW_DEG, color: '#cbd5e1', name: '左側平行從動桿' },
        {
          id: '左夾指',
          kind: 'arms',
          arms: [{ holes: 4, angleDeg: 0 }, { holes: 7, angleDeg: 210 }],
          origin: { x: 80 + 40 * CC, y: 24 + 40 * CS },
          angleDeg: 180,
          color: '#22c55e',
          name: '左側單體平行內折爪'
        },
        { id: '右驅臂', kind: 'bar', holes: 8, origin: { x: 48 - 16 * CC, y: 72 + 16 * CS }, angleDeg: -CLAW_DEG, color: '#94a3b8', name: '右側平行主動臂' },
        { id: '右從臂', kind: 'bar', holes: 6, origin: { x: 80, y: 72 }, angleDeg: -CLAW_DEG, color: '#cbd5e1', name: '右側平行從動桿' },
        {
          id: '右夾指',
          kind: 'arms',
          arms: [{ holes: 4, angleDeg: 0 }, { holes: 7, angleDeg: 150 }],
          origin: { x: 80 + 40 * CC, y: 72 - 40 * CS },
          angleDeg: 180,
          color: '#10b981',
          name: '右側單體平行內折爪'
        }
      ],
      motors: [
        { id: 'M4', motorType: 'mg995', on: '爪座', hole: [7, 4], face: 'back', orientation: 'horizontal', angleDeg: 180, servo: [-32, 26], drives: '左齒輪' }
      ],
      pins: [
        ['左齒輪', [-16, 0], '左驅臂', 1],
        ['左齒輪', [16, 0], '左驅臂', 5],
        ['爪座', [11, 4], '左從臂', 1],
        ['左驅臂', 8, '左夾指', 'arm1:4'],
        ['左從臂', 6, '左夾指', 'center', { branch: -1 }],
        ['右齒輪', [-16, 0], '右驅臂', 1],
        ['右齒輪', [16, 0], '右驅臂', 5],
        ['爪座', [11, 10], '右從臂', 1],
        ['右驅臂', 8, '右夾指', 'arm1:4'],
        ['右從臂', 6, '右夾指', 'center', { branch: 1 }]
      ]
    }
  },
  assembly: [
    { place: '水平底頂板', as: '下底板', plane: 'xy' },
    { place: '外包輪架側板', as: '左側板', plane: 'xz' },
    {
      mate: '左側板',
      to: '下底板',
      hostPart: '雙層車架水平板（205×149）',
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
      hostPart: '雙層車架水平板（205×149）',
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
      childPart: '雙層車架水平板（205×149）',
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
    { place: '主舉臂高塔', as: '舉臂高塔', plane: 'xz' },
    {
      mate: '舉臂高塔',
      to: '上頂板',
      hostPart: '雙層車架水平板（205×149）',
      childPart: '主高塔細立柱',
      relations: [
        mate('top', 'back'),
        center(y, z, 20),
        center(x, x, 56)
      ],
      fastener: { kind: 'bracket' }
    },
    { place: '對稱副高塔', as: '副高塔', plane: 'xz' },
    {
      mate: '副高塔',
      to: '上頂板',
      hostPart: '雙層車架水平板（205×149）',
      childPart: '對稱副高塔細立柱',
      relations: [
        mate('top', 'back'),
        center(y, z, -28),
        center(x, x, 56)
      ],
      fastener: { kind: 'bracket' }
    },
    { place: '高塔頂部橫樑', as: '頂部橫撐', plane: 'xy' },
    {
      mate: '頂部橫撐',
      to: '舉臂高塔',
      hostPart: '主高塔細立柱',
      childPart: '高塔頂部門型橫撐板',
      relations: [
        mate('front', 'bottom'),
        center(x, x),
        center(z, y, 24)
      ],
      fastener: { kind: 'bracket' }
    },
    { place: '水平雙齒輪夾爪', as: '前端夾爪', plane: 'xy' },
    {
      mate: '前端夾爪',
      to: '舉臂高塔',
      hostPart: '前端活動夾爪承載架',
      childPart: '精巧平行夾爪座板（93×101）',
      relations: [
        mate('back', 'top'),
        center(x, x, -40),
        center(z, y)
      ],
      fastener: { kind: 'bracket' }
    }
  ]
};

export function auditMotion({ pose }) {
  for (const mArm of [-90, -45, 0, 25]) {
    for (const mClaw of [-32, 0, 26]) pose({ 3: mArm, 4: mClaw });
  }
}

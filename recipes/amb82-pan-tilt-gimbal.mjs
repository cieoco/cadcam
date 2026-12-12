/**
 * 標準 8 mm 積木 3D 組立配方：AMB82 Mini 二軸全景雲台（左右 Pan＋上下 Tilt，全板材免 3D 列印）
 *
 * 結構配置與受力路徑（5 模組、7 片 3 mm 平面板、馬達直驅板件、全機 4 處 90° 交接皆為雙組 M3 榫槽共 8 組、真二自由度 DOF＝2）：
 * 1. `固定底座＋雙底腳`（XY 水平面＋2 片 XZ 支撐底腳，各 2 組共 4 組 M3 榫槽螺母 tab-nut 直交鎖固）：
 *    將底座架高約 45 mm，讓底部 M1 水平旋轉馬達本體與排線完整容納於底座下方不觸桌。
 * 2. `水平旋轉座（M1 Pan，−60°～+60°）`：
 *    M1 MG995 裝於底座中央 [8,7] 背面，舵機舵盤孔直接開在 11×11 `水平旋轉載台` 正中心 [6,6]，免中介轉接桿。
 * 3. `俯仰雲台座（M2 Tilt，−30°～+30°）`（垂直 XZ 平面，以 2 組 M3 榫槽螺母 tab-nut 直交鎖固於可動 `水平旋轉載台` 上方）：
 *    隨 M1 同步左右旋轉；11×14 `俯仰雲台立座` 上端正中 [6,10] 裝 M2 MG995，
 *    舵盤孔直接開在 9×11 `俯仰側載板` 正中心 [5,6]，直接驅動俯仰轉動。
 * 4. `AMB82 相機背板`（垂直 YZ 平面，8×11 平面板，以 2 組 M3 榫槽螺母 tab-nut 直交鎖固於可動 `俯仰側載板`）：
 *    正對前方 AprilTag 標靶，隨 M1 左右掃描 ±60° 並隨 M2 上下俯仰 ±30°，鏡頭中心緊貼雙軸交點。
 *
 * 誠實界限（重要施工說明）：
 * - 全機四處 90° 板件交接皆已生成雙組 M3 榫槽（tab-nut，共 8 組 M3×12 螺絲／螺母、16 個定位榫）並直接輸出至 SVG/DXF；
 * - 雷射切縫未自動補償，組裝前請先用試片核對實際板厚與間隙；
 * - AMB82 Mini 實板鎖孔距、走線餘裕、馬達扭力與重心平衡尚未實物驗證。
 */
export default {
  name: '標準積木：AMB82 二軸全景雲台（左右＋上下）',
  thicknessMm: 3,
  sampleAngles: [-30, 0, 30],
  designs: {
    水平旋轉座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 16, rows: 14, ground: true, color: '#475569', name: '固定式桌面底座' },
        { id: '轉盤', kind: 'plate', cols: 11, rows: 11, color: '#94a3b8', name: '水平旋轉載台' }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '底座', hole: [8, 7], face: 'back', angleDeg: 0, servo: [-60, 60], drives: '轉盤', driveEnd: [6, 6] }
      ]
    },
    底座支撐腳: {
      parts: [
        { id: '底腳', kind: 'plate', cols: 14, rows: 6, ground: true, color: '#334155', name: '底座架高支撐腳' }
      ]
    },
    俯仰立座: {
      parts: [
        { id: '立座', kind: 'plate', cols: 11, rows: 14, ground: true, color: '#64748b', name: '俯仰雲台立座' },
        { id: '俯仰板', kind: 'plate', cols: 9, rows: 11, color: '#38bdf8', name: '俯仰側載板' }
      ],
      motors: [
        { id: 'M2', motorType: 'mg995', on: '立座', hole: [6, 10], face: 'back', angleDeg: 270, servo: [-30, 30], drives: '俯仰板', driveEnd: [5, 6] }
      ]
    },
    相機背板: {
      parts: [
        { id: '背板', kind: 'plate', cols: 8, rows: 11, ground: true, color: '#2ecc71', name: 'AMB82 相機安裝背板' }
      ]
    }
  },
  assembly: [
    { place: '水平旋轉座', as: '底座水平軸', plane: 'xy' },
    { place: '底座支撐腳', as: '前支撐底腳', plane: 'xz' },
    {
      mate: '前支撐底腳',
      to: '底座水平軸',
      hostPart: '固定式桌面底座',
      childPart: '底座架高支撐腳',
      relations: [
        { kind: 'mate', host: 'bottom', child: 'front', offsetMm: 0 },
        { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -10 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '底座支撐腳', as: '後支撐底腳', plane: 'xz' },
    {
      mate: '後支撐底腳',
      to: '底座水平軸',
      hostPart: '固定式桌面底座',
      childPart: '底座架高支撐腳',
      relations: [
        { kind: 'mate', host: 'bottom', child: 'front', offsetMm: 0 },
        { kind: 'flush', host: 'back', child: 'top', offsetMm: -10 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '俯仰立座', as: '俯仰雲台軸', plane: 'xz' },
    {
      mate: '俯仰雲台軸',
      to: '底座水平軸',
      hostPart: '水平旋轉載台',
      childPart: '俯仰雲台立座',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -10 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '相機背板', as: 'AMB82相機座', plane: 'yz' },
    {
      mate: 'AMB82相機座',
      to: '俯仰雲台軸',
      hostPart: '俯仰側載板',
      childPart: 'AMB82 相機安裝背板',
      relations: [
        { kind: 'mate', host: 'top', child: 'left', offsetMm: 0 },
        { kind: 'flush', host: 'right', child: 'bottom', offsetMm: -10 },
        { kind: 'center', host: ['front', 'back'], child: ['front', 'back'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

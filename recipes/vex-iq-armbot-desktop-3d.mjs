/**
 * 標準 8 mm 積木 3D 組立配方：VEX IQ Armbot 3D 桌面機械手臂座
 *
 * 來源對照與板材化改製說明：
 * - 參考 VEX IQ Armbot IQ（228-4444-751）完整桌面機械手臂配置：
 *   原機包含寬底盤桌面底座、雙側直立支撐塔、後背主控器支撐板、雙段平行六連桿力臂與前端夾爪。
 * - 本範例將單平面六連桿力臂升級為「三正交平面（XY＋XZ＋YZ）3D 多模組直交組立」：
 *   1. `桌面底座`（水平 XY，18×14）：提供大面積穩定支撐，自動開出 5 組 M3 榫槽（TAB_NUT_SLOT）；
 *   2. `主臂立塔` 與 `對稱副塔`（垂直 XZ，15×14）：各以 2 組 M3 榫槽螺母（tab-nut）直交鎖固於底座；
 *   3. `後背支撐板`（垂直 YZ，10×10）：以 1 組 M3 榫槽直交鎖固於底座後緣，構成三軸立體機座框；
 *   4. `主臂立塔` 搭載單顆 MG995 舵機（−20°～+45°）驅動六連桿雙平行水平力臂（19 孔主臂＋9 孔上輔桿＋9 孔肘部直桿＋11 孔前臂桿，外段採 80×64 mm 非菱形平行四邊形避免反轉分岔）
 *      與三叉開口腕爪（前伸夾口全程維持 0° 水平、垂直舉升 151.1 mm）。
 * - 原機底部旋轉盤馬達、齒輪減速、獨立夾爪馬達與球體夾持接觸未納入模擬；實物承重與傾覆重心尚未實測。
 */
export default {
  name: '標準積木：VEX IQ Armbot 3D 桌面機械手臂座',
  thicknessMm: 3,
  sampleAngles: [-20, -10, 0, 15, 30, 45],
  designs: {
    桌面底座: {
      parts: [
        { id: '底板', kind: 'plate', cols: 18, rows: 14, ground: true, color: '#475569', name: '寬幅桌面底座板' }
      ]
    },
    對稱副塔: {
      parts: [
        { id: '副板', kind: 'plate', cols: 15, rows: 14, ground: true, color: '#94a3b8', name: '對稱副支撐立塔' }
      ]
    },
    後背支撐板: {
      parts: [
        { id: '背板', kind: 'plate', cols: 10, rows: 10, ground: true, color: '#64748b', name: '後背主控支撐板' }
      ]
    },
    主臂立塔: {
      parts: [
        { id: '塔座', kind: 'plate', cols: 15, rows: 14, ground: true, name: '主臂舵機立塔' },
        { id: '驅動長臂', kind: 'bar', holes: 19, angleDeg: 0, color: '#e67e22', name: '下段驅動長臂' },
        { id: '平行輔桿', kind: 'bar', holes: 9, angleDeg: 0, color: '#3498db', name: '上段平行輔桿' },
        { id: '肘部直桿', kind: 'bar', holes: 9, angleDeg: 90, color: '#9b59b6', name: '肘部垂直傳動桿' },
        { id: '前臂桿', kind: 'bar', holes: 11, angleDeg: 0, color: '#2980b9', name: '前臂平行桿' },
        {
          id: '腕爪架',
          kind: 'arms',
          arms: [
            { holes: 8, angleDeg: 0 },
            { holes: 6, angleDeg: 90 },
            { holes: 6, angleDeg: 50 }
          ],
          angleDeg: 270,
          color: '#2ecc71',
          name: '前伸水平腕爪架'
        }
      ],
      motors: [
        { id: '舵機', motorType: 'mg995', on: '塔座', hole: [10, 9], face: 'back', angleDeg: 180, servo: [-20, 45], drives: '驅動長臂', outputPlate: true }
      ],
      pins: [
        ['塔座', [10, 13], '平行輔桿', 1],
        ['驅動長臂', 9, '肘部直桿', 1],
        ['平行輔桿', 9, '肘部直桿', 5, { branch: 1 }],
        ['肘部直桿', 9, '前臂桿', 1],
        ['驅動長臂', 19, '腕爪架', 'arm1:8'],
        ['前臂桿', 11, '腕爪架', 'center', { branch: 1 }]
      ]
    }
  },
  assembly: [
    { place: '桌面底座', as: '桌面主底座', plane: 'xy' },
    { place: '主臂立塔', as: '六連桿主塔', plane: 'xz' },
    {
      mate: '六連桿主塔',
      to: '桌面主底座',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -12 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '對稱副塔', as: '右側副立塔', plane: 'xz' },
    {
      mate: '右側副立塔',
      to: '桌面主底座',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'back', child: 'top', offsetMm: -12 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    },
    { place: '後背支撐板', as: '後背加強牆', plane: 'yz' },
    {
      mate: '後背加強牆',
      to: '桌面主底座',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'flush', host: 'left', child: 'bottom', offsetMm: -10 },
        { kind: 'center', host: ['front', 'back'], child: ['left', 'right'], offsetMm: 0 }
      ],
      fastener: { kind: 'tab-nut', setCount: 1 }
    }
  ]
};

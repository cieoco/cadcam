/**
 * 標準 8 mm 積木配方：MG995 直驅三格分球盤（儲存分度）
 *
 * 結構（3 設計、4 件組立、DOF＝1）：
 * 0. `安裝底板`（XY 水平，21×17 孔）：整組的根件；左右各比頂板多兩排孔，露在頂板外可用 M3 鎖到底盤頂板或桌面。
 * 1. `分球盤`（XY 水平）：17×17 孔頂板（141×141 mm）下方裝 MG995，向上直驅 7×7 轂板，
 *    三臂件（每臂 7 孔，端孔距中心 56 mm，夾角 120°）以兩支插銷固定在轂板上。
 * 2. `底腳`（XZ，兩件共用設計）：各以 2 組 M3 榫槽螺母把頂板架高，容納舵機與出線。
 *    舵機 −60°／0°／+60° 三個停位（每格 60°，全程 120°）；相鄰臂端淨距大於 76 mm。
 *
 * 誠實界限：76 mm 球徑只是淨空依據；球的滾動、接觸與輸送未模擬，不代表符合比賽規則。
 * 沒有外圈擋牆與出球口；臂高、定位精度與扭力須實物確認。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
// 支撐腳立在安裝底板上，頂板再同時榫接兩支腳。
const foot = (as, side) => [
  { place: '底腳', as, plane: 'xz' },
  {
    mate: as, to: '安裝座', hostPart: '安裝底板', childPart: '架高支撐腳',
    relations: [mate('top', 'back'), side, center(['left', 'right'], ['left', 'right'])],
    fastener: { kind: 'tab-nut', setCount: 2 }
  }
];

export default {
  name: '標準積木：三格分球盤',
  thicknessMm: 3,
  sampleAngles: [-60, -45, -30, -15, 0, 15, 30, 45, 60],
  designs: {
    安裝底板: {
      parts: [{ id: '安裝板', kind: 'plate', cols: 21, rows: 17, ground: true, color: '#1f2937', name: '安裝底板' }]
    },
    分球盤: {
      parts: [
        { id: '頂板', kind: 'plate', cols: 17, rows: 17, ground: true, color: '#475569', name: '分球座頂板' },
        { id: '轂', kind: 'plate', cols: 7, rows: 7, origin: { x: 40, y: 40 }, manufacturedHoles: [[4, 6], [4, 7]], color: '#94a3b8', name: '分球盤轂板' },
        {
          id: '三臂', kind: 'arms',
          arms: [{ holes: 7, angleDeg: 0 }, { holes: 7, angleDeg: 120 }, { holes: 7, angleDeg: 240 }],
          origin: { x: 64, y: 64 }, angleDeg: 90, color: '#f59e0b', name: '三臂分球轉盤'
        }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '頂板', hole: [9, 9], face: 'back', angleDeg: 0, servo: [-60, 60], drives: '轂', driveEnd: [4, 4] }
      ],
      pins: [
        ['轂', [4, 6], '三臂', 'arm1:2'],
        ['轂', [4, 7], '三臂', 'arm1:3']
      ]
    },
    底腳: {
      parts: [
        { id: '底腳', kind: 'plate', cols: 17, rows: 7, ground: true, color: '#334155', name: '架高支撐腳' }
      ]
    }
  },
  assembly: [
    { place: '安裝底板', as: '安裝座', plane: 'xy' },
    ...foot('前腳', flush('front', 'bottom', -10)),
    ...foot('後腳', flush('back', 'top', -10)),
    { place: '分球盤', as: '分球座', plane: 'xy' },
    {
      mate: '分球座', to: '前腳', hostPart: '架高支撐腳', childPart: '分球座頂板',
      relations: [mate('front', 'bottom'), flush('bottom', 'front', 10), center(['left', 'right'], ['left', 'right'])],
      fastener: { kind: 'tab-nut', setCount: 2, peers: [{ module: '後腳', part: '架高支撐腳', setCount: 2 }] }
    }
  ]
};

// 支撐腳立在安裝底板上，轉台座底板再同時榫接兩支腳。安裝底板（23×17）左右各比轉台座底板多兩排孔，可用 M3 鎖到底盤或桌面。
const leg = (as, host, child) => ([
  { place: '底座支撐腳', as, plane: 'xz' },
  { mate: as, to: '安裝座', hostPart: '安裝底板', childPart: '底座架高支撐腳', relations: [
    { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
    { kind: 'flush', host, child, offsetMm: -10 },
    { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
  ], fastener: { kind: 'tab-nut', setCount: 2 } }
]);
export default {
  name: '標準積木：齒輪轉台',
  thicknessMm: 3,
  sampleAngles: [-80, -60, -40, -20, 0, 20, 40, 60, 80],
  designs: {
    安裝底板: {
      parts: [{ id: '安裝板', kind: 'plate', cols: 23, rows: 17, ground: true, color: '#1f2937', name: '安裝底板' }]
    },
    轉台座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 19, rows: 17, ground: true, color: '#475569', name: '轉台座底板' },
        { id: '小輪', kind: 'gear', on: '底座', hole: [4, 9], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動小齒輪' },
        { id: '大輪', kind: 'gear', on: '底座', hole: [13, 9], mesh: '小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒轉台大齒輪' },
        { id: '轉台', kind: 'plate', cols: 9, rows: 9, origin: { x: 64, y: 32 }, color: '#f59e0b', name: '上層轉台板', manufacturedHoles: [[1, 1], [9, 1], [1, 9], [9, 9]] }
      ],
      motors: [{ id: 'M1', motorType: 'mg995', on: '底座', hole: [4, 9], face: 'back', angleDeg: 0, servo: [-80, 80], drives: '小輪' }],
      pins: [
        // 中心軸最後穿過轉台板，軸端螺帽才會落在板子上方。
        ['大輪', [16, 0], '轉台', [7, 5]],
        ['大輪', [-16, 0], '轉台', [3, 5]],
        ['轉台', [5, 5], '底座', [13, 9]]
      ]
    },
    底座支撐腳: { parts: [{ id: '底腳', kind: 'plate', cols: 17, rows: 7, ground: true, color: '#334155', name: '底座架高支撐腳' }] }
  },
  assembly: [
    { place: '安裝底板', as: '安裝座', plane: 'xy' },
    ...leg('前腳', 'front', 'bottom'),
    ...leg('後腳', 'back', 'top'),
    { place: '轉台座', as: '轉台座', plane: 'xy' },
    { mate: '轉台座', to: '前腳', hostPart: '底座架高支撐腳', childPart: '轉台座底板', relations: [
      { kind: 'mate', host: 'front', child: 'bottom', offsetMm: 0 },
      { kind: 'flush', host: 'bottom', child: 'front', offsetMm: 10 },
      { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
    ], fastener: { kind: 'tab-nut', setCount: 2, peers: [{ module: '後腳', part: '底座架高支撐腳', setCount: 2 }] } }
  ]
};

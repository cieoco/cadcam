const tab = setCount => ({ kind: 'tab-nut', setCount });
const P = { x: 48, y: 72 };
const stop = (as, offsetMm) => ([
  { place: '擋片', as, plane: 'yz' },
  { mate: as, to: '托底', hostPart: '托座底板', childPart: '托座擋片', relations: [
    { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
    { kind: 'center', host: ['left', 'right'], child: ['top', 'bottom'], offsetMm },
    { kind: 'center', host: ['front', 'back'], child: ['left', 'right'], offsetMm: 0 }
  ], fastener: tab(1) }
]);
export default {
  // 前側板用兩支 13 mm 隔柱鎖到後側板，另一支可轉插銷扶住翻轉臂樞軸（座標為各板本地 XY，mm）。
  axles: {
    前側座: [
      [['翻轉塔', '塔板', 8, 24], ['前側板', '前板', 8, 16], true, 13],
      [['翻轉塔', '塔板', 88, 24], ['前側板', '前板', 88, 16], true, 13],
      [['翻轉塔', '臂', 8, 24], ['前側板', '前板', 48, 64], false, 6]
    ]
  },
  name: '標準積木：翻轉交接臂',
  thicknessMm: 3,
  sampleAngles: [-80, -60, -40, -20, 0, 20, 40, 60, 80],
  designs: {
    固定底座: { parts: [{ id: '底座', kind: 'plate', cols: 19, rows: 13, ground: true, color: '#475569', name: '固定式桌面底座' }] },
    翻轉塔: {
      parts: [
        { id: '塔板', kind: 'plate', cols: 13, rows: 11, ground: true, color: '#64748b', name: '翻轉塔後側板', manufacturedHoles: [[2, 4], [12, 4]] },
        { id: '臂', kind: 'plate', cols: 11, rows: 7, origin: { x: P.x + 24, y: P.y - 8 }, angleDeg: 90, color: '#e74c3c', name: '翻轉臂板' }
      ],
      motors: [{ id: 'M1', motorType: 'mg995', on: '塔板', hole: [7, 10], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-80, 80], drives: '臂', driveEnd: [2, 4] }]
    },
    前側板: { parts: [{ id: '前板', kind: 'plate', cols: 13, rows: 10, ground: true, color: '#94a3b8', name: '翻轉塔前側板', manufacturedHoles: [[2, 3], [12, 3], [7, 10]] }] },
    托座底: { parts: [{ id: '托底', kind: 'plate', cols: 14, rows: 9, ground: true, color: '#f59e0b', name: '托座底板' }] },
    擋片: { parts: [{ id: '擋片', kind: 'plate', cols: 9, rows: 5, ground: true, color: '#22c55e', name: '托座擋片' }] }
  },
  assembly: [
    { place: '固定底座', as: '桌面底座', plane: 'xy' },
    { place: '翻轉塔', as: '翻轉塔座', plane: 'xz' },
    { mate: '翻轉塔座', to: '桌面底座', hostPart: '固定式桌面底座', childPart: '翻轉塔後側板', relations: [
      { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
      { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
      { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 16 }
    ], fastener: tab(2) },
    { place: '前側板', as: '前側座', plane: 'xz' },
    { mate: '前側座', to: '翻轉塔座', hostPart: '翻轉塔後側板', childPart: '翻轉塔前側板', relations: [
      { kind: 'mate', host: 'top', child: 'bottom', offsetMm: 13 },
      { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
      { kind: 'flush', host: 'front', child: 'front', offsetMm: 0 }
    ] },
    { place: '托座底', as: '托底', plane: 'xy' },
    { mate: '托底', to: '翻轉塔座', hostPart: '翻轉臂板', childPart: '托座底板', relations: [
      { kind: 'mate', host: 'front', child: 'bottom', offsetMm: 0 },
      { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
      { kind: 'center', host: ['top', 'bottom'], child: ['front', 'back'], offsetMm: 0 }
    ], fastener: tab(1) },
    ...stop('左擋片', -44),
    ...stop('右擋片', 44)
  ]
};

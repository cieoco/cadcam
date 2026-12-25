/**
 * 標準 8 mm 積木 3D 組立配方：單飛輪發射座與可調導板
 *
 * 構型參考 FIRST 課程的 single-wheel hooded launcher：球從飛輪上方通過，導板在上方壓住球並決定出球仰角。
 * 1. `飛輪座`：TT 直接帶 65 mm 輪子，座板頂端低於球道，球不會碰到。
 * 2. `導板舵座`：立在球道後方，MG995 帶導臂；舵軸偏離飛輪軸 16 mm，讓導板改仰角時球道間隙變化最小。
 * 3. `導板`：以榫槽固定在導臂上緣，向前伸到飛輪正上方。
 *
 * 限制：TT 轉速不足以把球射出，本例只示範構造、轉向與仰角；球的壓縮、摩擦與彈道未模擬，承載未驗。
 */
const tab = setCount => ({ kind: 'tab-nut', setCount });
const onBase = (mate, childPart, x, y) => ({ mate, to: '桌面底座', hostPart: '固定式桌面底座', childPart, relations: [
  { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
  { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: x },
  { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: y }
], fastener: tab(2) });
export default {
  name: '標準積木：單飛輪發射座與可調導板',
  thicknessMm: 3,
  sampleAngles: [0, 7, 14, 21, 28],
  designs: {
    固定底座: { parts: [{ id: '底座', kind: 'plate', cols: 21, rows: 19, ground: true, color: '#475569', name: '固定式桌面底座' }] },
    飛輪座: {
      parts: [
        { id: '輪板', kind: 'plate', cols: 11, rows: 8, ground: true, color: '#64748b', name: '飛輪座板' },
        { id: '飛輪', kind: 'wheel', diameterMm: 65, widthMm: 26, name: '發射飛輪' }
      ],
      motors: [{ id: 'M2', motorType: 'tt', on: '輪板', hole: [8, 6], face: 'back', angleDeg: 180, drives: '飛輪' }]
    },
    導板舵座: {
      parts: [
        { id: '舵座', kind: 'plate', cols: 13, rows: 16, ground: true, color: '#94a3b8', name: '導板舵機座板' },
        { id: '導臂', kind: 'plate', cols: 11, rows: 7, origin: { x: 40, y: 88 }, color: '#e74c3c', name: '導板舵臂' }
      ],
      motors: [{ id: 'M1', motorType: 'mg995', on: '舵座', hole: [7, 15], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [0, 28], drives: '導臂', driveEnd: [2, 4] }]
    },
    導板: { parts: [{ id: '導板', kind: 'plate', cols: 11, rows: 11, ground: true, color: '#f59e0b', name: '仰角導板' }] }
  },
  assembly: [
    { place: '固定底座', as: '桌面底座', plane: 'xy' },
    { place: '飛輪座', as: '飛輪座', plane: 'xz' },
    onBase('飛輪座', '飛輪座板', 0, -8),
    { place: '導板舵座', as: '舵座', plane: 'xz' },
    onBase('舵座', '導板舵機座板', 0, 24),
    { place: '導板', as: '導板件', plane: 'xy' },
    { mate: '導板件', to: '舵座', hostPart: '導板舵臂', childPart: '仰角導板', relations: [
      { kind: 'mate', host: 'front', child: 'bottom', offsetMm: 0 },
      { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
      { kind: 'center', host: ['top', 'bottom'], child: ['front', 'back'], offsetMm: 28 }
    ], fastener: tab(1) }
  ]
};

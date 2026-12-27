/**
 * 標準 8 mm 積木配方：MG995 交替放行閘（放行）
 *
 * 結構（2 設計、5 片板材、DOF＝1）：
 * 1. `固定底座`（XY，19×17 孔）：球道地板，以 2 組 M3 榫槽螺母承接靠後的側板。
 * 2. `閘門側板`（XZ，19×14 孔）：[10,13] 背面 MG995 直驅 13×3 搖臂板中心；
 *    搖臂兩端各用兩支插銷垂掛 9 孔擋球指，兩指中心距 96 mm（淨距 83 mm）。
 *    舵機 −36°：一指抬到 76 mm 以上、另一指仍在球道；+36° 換邊；中間兩指都在球道。
 *
 * 誠實界限：76 mm 球徑只是淨空依據；球的滾動、接觸與放行節奏未模擬，不代表符合比賽規則。
 * 擋球指單側支承、扭力與球撞擊強度須實物確認。
 */
const finger = (id, x, name, color) => ({ id, kind: 'bar', holes: 9, origin: { x, y: 104 }, angleDeg: 270, color, name });

export default {
  name: '標準積木：交替放行閘',
  thicknessMm: 3,
  sampleAngles: [-36, -27, -18, -9, 0, 9, 18, 27, 36],
  designs: {
    固定底座: {
      parts: [
        { id: '底座', kind: 'plate', cols: 19, rows: 17, ground: true, color: '#475569', name: '球道底板' }
      ]
    },
    閘門側板: {
      parts: [
        { id: '側板', kind: 'plate', cols: 19, rows: 14, ground: true, color: '#64748b', name: '放行閘側板' },
        { id: '搖臂', kind: 'plate', cols: 13, rows: 3, origin: { x: 24, y: 88 }, color: '#e74c3c', name: '放行搖臂板' },
        finger('左指', 24, '左側擋球指', '#f59e0b'),
        finger('右指', 120, '右側擋球指', '#22c55e')
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '側板', hole: [10, 13], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-36, 36], drives: '搖臂', driveEnd: [7, 2] }
      ],
      pins: [
        ['搖臂', [1, 3], '左指', 1],
        ['搖臂', [1, 1], '左指', 3],
        ['搖臂', [13, 3], '右指', 1],
        ['搖臂', [13, 1], '右指', 3]
      ]
    }
  },
  assembly: [
    { place: '固定底座', as: '球道', plane: 'xy' },
    { place: '閘門側板', as: '放行閘', plane: 'xz' },
    {
      mate: '放行閘',
      to: '球道',
      hostPart: '球道底板',
      childPart: '放行閘側板',
      relations: [
        { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
        { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 },
        { kind: 'center', host: ['front', 'back'], child: ['top', 'bottom'], offsetMm: 32 }
      ],
      fastener: { kind: 'tab-nut', setCount: 2 }
    }
  ]
};

/**
 * 末端座試作（docs/SDD-MY-ROBOT.md P0）：一支減速舉臂，末端是水平的「末端座板」，前緣有 48 × 8 mm 四顆 M3 的共同座。
 * 夾爪不在配方裡，由 js/blocks/seats.js 裝上或互換。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'], y = ['front', 'back'], z = ['top', 'bottom'];

export default {
  name: '標準積木：可換夾爪舉臂（2:1 減速，末端共同座）',
  thicknessMm: 3,
  sampleAngles: [-60, -30, 0, 30, 60],
  designs: {
    固定底座: { parts: [{ id: '底座', kind: 'plate', cols: 19, rows: 13, ground: true, color: '#475569', name: '固定底座' }] },
    減速舉臂: {
      parts: [
        { id: '座板', kind: 'plate', cols: 19, rows: 18, ground: true, color: '#64748b', name: '舉臂座板' },
        { id: '小輪', kind: 'gear', on: '座板', hole: [5, 12], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動齒輪' },
        { id: '大輪', kind: 'gear', on: '座板', hole: [14, 12], mesh: '小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒從動齒輪' },
        { id: '臂', kind: 'plate', cols: 16, rows: 3, origin: { x: 120, y: 80 }, color: '#f59e0b', name: '舉臂板' }
      ],
      motors: [{ id: 'M1', motorType: 'mg995', on: '座板', hole: [5, 12], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-60, 60], drives: '小輪' }],
      pins: [['大輪', [16, 0], '臂', [1, 2]], ['大輪', [32, 0], '臂', [3, 2]]]
    },
    末端座板: { parts: [{ id: '座', kind: 'plate', cols: 9, rows: 9, ground: true, color: '#10b981', name: '末端座板', manufacturedHoles: [[8, 2], [8, 8], [9, 2], [9, 8]] }] }
  },
  assembly: [
    { place: '固定底座', as: '底座', plane: 'xy' },
    { place: '減速舉臂', as: '舉臂', plane: 'xz' },
    { mate: '舉臂', to: '底座', hostPart: '固定底座', childPart: '舉臂座板', relations: [mate('top', 'back'), center(y, z), center(x, x)], fastener: { kind: 'tab-nut', setCount: 2 } },
    { place: '末端座板', as: '末端座', plane: 'xy' },
    { mate: '末端座', to: '舉臂', hostPart: '舉臂板', childPart: '末端座板', relations: [mate('back', 'top'), center(z, y), center(x, x, -56)], fastener: { kind: 'bracket' } }
  ]
};

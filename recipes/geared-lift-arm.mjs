/**
 * 減速升降臂（docs/SDD-ROBOT-MODULE-SPACE.md 第 5 節）：直立座板、2:1 齒輪、160 mm 臂與水平「末端座板」。
 * 座板就是根件，直接立在底盤頂板上；夾爪不在配方裡，由 js/blocks/seat-rule.js 依通則裝上或互換。
 */
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['left', 'right'], y = ['front', 'back'], z = ['top', 'bottom'];

export default {
  name: '標準積木：減速升降臂',
  thicknessMm: 3,
  sampleAngles: [-60, -30, 0, 30, 60],
  designs: {
    減速舉臂: {
      parts: [
        { id: '座板', kind: 'plate', cols: 19, rows: 22, ground: true, color: '#64748b', name: '舉臂座板' },
        { id: '小輪', kind: 'gear', on: '座板', hole: [5, 16], teeth: 12, module: 4, phase: 0, color: '#e74c3c', name: '12 齒主動齒輪' },
        { id: '大輪', kind: 'gear', on: '座板', hole: [14, 16], mesh: '小輪', teeth: 24, module: 4, phase: 0, color: '#3b82f6', name: '24 齒從動齒輪' },
        { id: '臂', kind: 'plate', cols: 21, rows: 3, origin: { x: 120, y: 112 }, color: '#f59e0b', name: '舉臂板' }
      ],
      motors: [{ id: 'M1', motorType: 'mg995', on: '座板', hole: [5, 16], face: 'back', orientation: 'vertical', angleDeg: 0, servo: [-60, 60], drives: '小輪' }],
      pins: [['大輪', [16, 0], '臂', [1, 2]], ['大輪', [32, 0], '臂', [3, 2]]]
    },
    末端座板: { parts: [{ id: '座', kind: 'plate', cols: 9, rows: 9, ground: true, color: '#10b981', name: '末端座板' }] }
  },
  assembly: [
    { place: '減速舉臂', as: '舉臂', plane: 'xz' },
    { place: '末端座板', as: '末端座', plane: 'xy' },
    { mate: '末端座', to: '舉臂', hostPart: '舉臂板', childPart: '末端座板', relations: [mate('back', 'top'), center(z, y), center(x, x, -80)], fastener: { kind: 'bracket' } }
  ]
};

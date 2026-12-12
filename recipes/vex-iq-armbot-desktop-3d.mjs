import claw from './vex-v5-dual-jaw-claw.mjs';

/**
 * VEX IQ Armbot 228-4444-751 — 8 mm 孔格改製。
 * 依完成圖的肩、肘、腕與雙指分段。各軸以 MG995 直驅取代原機齒輪箱。
 */
const steel = '#8796a6';
const dark = '#526579';
const blue = '#2687d1';
const plate = (name, cols, rows, color = dark) =>
  ({ id: name, name, kind: 'plate', ground: true, cols, rows, color });
const bar = (name, holes, angleDeg = 0, color = steel) =>
  ({ id: name, name, kind: 'bar', holes, angleDeg, color });
const drive = (on, hole, drives, servo) =>
  ({ on, hole, drives, servo, motorType: 'mg995', face: 'back', angleDeg: 180, outputPlate: true });
const mate = (host, child, offsetMm = 0) => ({ kind: 'mate', host, child, offsetMm });
const flush = (host, child, offsetMm = 0) => ({ kind: 'flush', host, child, offsetMm });
const center = (host, child, offsetMm = 0) => ({ kind: 'center', host, child, offsetMm });
const x = ['right', 'left'];
const y = ['front', 'back'];
const z = ['top', 'bottom'];

function arm(base, length, angle, limits, tip) {
  const wrist = tip === '腕架';
  const spacing = wrist ? 4 : 7;
  return {
    parts: [
      plate(base, 10, 6 + spacing), bar('主臂', length, angle, blue),
      bar('上拉桿', length, angle), wrist ? { ...plate(tip, 4, 5), ground: false } : bar(tip, spacing + 1, 90, dark)
    ],
    motors: [drive(base, [7, 5], '主臂', limits)],
    pins: [
      [base, [7, 5 + spacing], '上拉桿', 1],
      ['主臂', length, tip, 'p1'],
      ['上拉桿', length, tip, wrist ? 'p3' : 'p2', { branch: 1 }]
    ]
  };
}

export default {
  name: 'Armbot｜雙段手臂與活動夾爪',
  thicknessMm: 3,
  sampleAngles: [-10, 0, 10],
  designs: {
    肩部: arm('肩座', 16, 48, [-15, 10], '肘架'),
    前臂: arm('肘座', 19, 0, [-15, 20], '腕架'),
    回轉底座: {
      parts: [plate('底板', 19, 15), bar('轉臂', 7, 0, blue)],
      motors: [drive('底板', [10, 8], '轉臂', [-45, 45])]
    },
    轉台: { parts: [plate('轉台板', 13, 11, steel)] },
    雙指夾爪: structuredClone(claw.designs.單舵機雙側夾爪),
    肩部橫撐: { parts: [plate('肩部橫樑', 2, 7)] },
    外側上臂: { parts: [{ ...bar('外側上臂桿', 16, 48), ground: true }] },
    前臂橫撐: { parts: [plate('臂端橫撐', 4, 7, dark)] },
    外側前臂: { parts: [{ ...bar('外側前臂桿', 19), ground: true }] },
    前橫樑: { parts: [plate('前梁', 15, 6)] },
    後橫樑: { parts: [plate('後梁', 15, 6)] },
    ...Object.fromEntries(['前左', '前右', '後左', '後右'].map(side => [
      side + '腳墊', { parts: [plate(side + '支腳', 5, 5, steel)] }
    ]))
  },
  assembly: [
    { place: '回轉底座' },
    { place: '轉台' },
    { mate: '轉台', to: '回轉底座', hostPart: '格孔輸出板', relations: [mate('top', 'bottom'), center(x, x, -20), center(y, y)] },
    { place: '肩部', plane: 'xz' },
    { mate: '肩部', to: '轉台', relations: [mate('top', 'back'), center(y, z, 16), center(x, x, -8)] },
    { place: '前臂', plane: 'xz' },
    { mate: '前臂', to: '肩部', hostPart: '肘架', relations: [mate('top', 'bottom'), center(x, x, 12), center(y, y, -24)] },
    { place: '肩部橫撐', plane: 'xy' },
    { mate: '肩部橫撐', to: '肩部', hostPart: '格孔輸出板', relations: [
      mate('top', 'back')
    ] },
    { place: '外側上臂', plane: 'xz' },
    { mate: '外側上臂', to: '肩部橫撐', childPart: '外側上臂桿', relations: [
      mate('front', 'bottom')
    ] },
    { place: '前臂橫撐', plane: 'xy' },
    { mate: '前臂橫撐', to: '前臂', hostPart: '格孔輸出板', relations: [
      mate('top', 'back'), center(x, x, 46), center(y, z)
    ] },
    { place: '外側前臂', plane: 'xz' },
    { mate: '外側前臂', to: '前臂橫撐', childPart: '外側前臂桿', relations: [
      mate('front', 'bottom'), center(x, x, -42), center(z, y)
    ] },
    { place: '雙指夾爪', plane: 'yz' },
    { mate: '雙指夾爪', to: '前臂', hostPart: '腕架', relations: [
      mate('right', 'bottom'), flush('back', 'front', 52), center(z, x, 18)
    ] },
    ...['前', '後'].flatMap((end, i) => {
      const beam = end + '橫樑';
      return [
        { place: beam, plane: 'yz' },
        { mate: beam, to: '回轉底座', hostPart: '底板', fastener: { kind: 'tab-nut', setCount: 2 }, relations: [
          mate('bottom', 'front'), flush('right', 'top', i ? -144 : -10), center(y, x)
        ] },
        ...['左', '右'].flatMap((side, j) => {
          const foot = end + side + '腳墊';
          return [
            { place: foot },
            { mate: foot, to: beam, relations: [
              mate('back', 'top'), center(z, x), center(x, y, j ? -56 : 56)
            ] }
          ];
        })
      ];
    })
  ]
};

// 只供配方驗收使用。確認真正移動的是末端，而非僅有輸出板轉動。
export function auditMotion({ pose, comps }) {
  const part = (scene, name) => scene.model.materialParts.find(p =>
    p.partId === comps.find(c => c.name === name).id);
  const wrist = angles => part(pose(angles), '腕架').pose.matrix.slice(12, 15);
  for (const [motor, lo, hi, axis] of [[1, -15, 10, 2], [2, -15, 20, 2], [3, -45, 45, 1]]) {
    const delta = wrist({ [motor]: hi })[axis] - wrist({ [motor]: lo })[axis];
    console.log('M' + motor, '腕架位移 mm', delta.toFixed(1));
    if (!(Math.abs(delta) > 20)) throw Error('腕架未隨馬達移動');
  }
  const fingers = ['左側彎臂夾指', '右側彎臂夾指'];
  const gaps = [-30, 0, 30].map(angle => {
    const scene = pose({ 4: angle });
    const [a, b] = fingers.map(name => scene.points[comps.find(c => c.name === name).p3.id]);
    const low = pose({ 1: -15, 2: -15, 4: angle });
    const bottom = name => {
      const p = part(low, name), m = p.pose.matrix;
      return Math.min(...p.geometry.outlines.flat().map(q =>
        m[2] * q.x + m[6] * q.y + m[14] + Math.min(0, m[10] * p.geometry.thicknessMm)));
    };
    const clearance = Math.min(...fingers.map(bottom)) - bottom('前左支腳');
    console.log('M4', angle, '雙臂低位爪尖離桌 mm', clearance.toFixed(1));
    if (!(clearance > 0)) throw Error('爪尖低於桌面');
    return Math.hypot(a.x - b.x, a.y - b.y);
  });
  console.log('M4 爪尖孔距 mm', gaps.map(d => d.toFixed(1)));
  if (!(gaps[0] < gaps[1] && gaps[1] < gaps[2] && gaps[2] - gaps[0] > 100)) throw Error('夾爪開合異常');
}

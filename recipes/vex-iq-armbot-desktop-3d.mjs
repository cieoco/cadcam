// One equal spur pair replaces the original IQ reduction train. Each finger
// shares two registration pins with its gear.
const claw = {
  parts: [
    {id:'座板', name:'夾爪舵機座板', kind:'plate', cols:17, rows:10, ground:true},
    ...['左','右'].flatMap((side,i)=>[
      {id:side+'齒輪', name:side+'同步齒輪', kind:'gear', on:'座板', hole:[i?13:5,6],
        teeth:20, module:3.2, pinRadius:16, phase:0, color:i?'#2687d1':'#e67e22',
        ...(i?{mesh:'左齒輪'}:{})},
      {id:side+'指', name:side+'側彎臂夾指', kind:'arms', color:'#27ae60', angleDeg:270,
        arms:[{holes:4,angleDeg:0},{holes:9,angleDeg:i?190:170}]}
    ])
  ],
  motors:[{on:'座板',hole:[5,6],motorType:'mg995',face:'back',angleDeg:90,servo:[-17,30],drives:'左齒輪'}],
  pins:['左','右'].flatMap((side,i)=>[
    [side+'齒輪',[i?16:-16,16],side+'指','center'],
    [side+'齒輪',[i?16:-16,-16],side+'指','arm1:4']
  ])
};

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
      { ...plate(base, wrist ? 13 : 10, 6 + spacing), manufacturedHoles: wrist ? [[2, 5], [2, 7], [2, 9]] : [] }, { ...bar('主臂', length, angle, blue), manufacturedHoles: wrist ? [7, 13] : [6, 10] },
      bar('上拉桿', length, angle), wrist ? { ...plate(tip, 4, 5), ground: false } : { ...bar(tip, spacing + 1, 90, dark), manufacturedHoles: [3, 5] }
    ],
    motors: [{ ...drive(base, [7, 5], '主臂', limits), angleDeg: wrist ? 0 : 180 }],
    pins: [
      [base, [7, 5 + spacing], '上拉桿', 1],
      ['主臂', length, tip, 'p1'],
      ['上拉桿', length, tip, wrist ? 'p3' : 'p2', { branch: 1 }]
    ]
  };
}

export default {
  name: 'Armbot｜雙段手臂與齒輪夾爪',
  thicknessMm: 3,
  sampleAngles: [-10, 0, 10],
  designs: {
    肩部: arm('肩座', 16, 48, [-15, 10], '肘架'),
    前臂: arm('肘座', 19, 0, [-15, 20], '腕架'),
    回轉底座: {
      parts: [plate('底板', 19, 15), { ...plate('轉台板', 13, 19, steel), ground: false }],
      motors: [{ ...drive('底板', [10, 8], '轉台板', [-45, 45]), driveEnd: [7, 8], outputPlate: false }]
    },
    雙指夾爪: claw,
    外側上臂: { parts: [{ ...bar('外側上臂桿', 16, 48), ground: true, manufacturedHoles: [1, 16, 6, 10] }] },
    外側前臂: { parts: [{ ...bar('外側前臂桿', 19), ground: true, manufacturedHoles: [1, 19, 7, 13] }] },
    外肩座: { parts: [{ ...plate('外肩板', 5, 7), manufacturedHoles: [[3, 5]] }] },
    肘底撐: { parts: [plate('肘底板', 6, 11)] },
    外肘座: { parts: [{ ...plate('外肘板', 6, 6), manufacturedHoles: [[1, 5], [6, 5]] }] },
    外腕座: { parts: [{ ...plate('外腕板', 4, 5), manufacturedHoles: [[1, 4]] }] },
    前橫樑: { parts: [plate('前梁', 15, 6)] },
    後橫樑: { parts: [plate('後梁', 15, 6)] },
    ...Object.fromEntries(['前左', '前右', '後左', '後右'].map(side =>
      [side + '腳墊', { parts: [plate(side + '支腳', 6, 5, steel)] }]))
  },
  axles: {
    前臂: [16, 32].map(u => [['肩部', '肘架', u, 0], ['前臂', '肘座', 8, 32 + u], true]),
    外側上臂: [
      ...[40, 72].map(u => [['肩部', '主臂', u, 0], ['外側上臂', '外側上臂桿', u, 0], true, 61]),
      [['外側上臂', '外側上臂桿', 0, 0], ['外肩座', '外肩板', 16, 32], false],
      [['外側上臂', '外側上臂桿', 120, 0], ['外肘座', '外肘板', 0, 32], false]
    ],
    外側前臂: [
      ...[48, 96].map(u => [['前臂', '主臂', u, 0], ['外側前臂', '外側前臂桿', u, 0], true, 45]),
      [['外側前臂', '外側前臂桿', 0, 0], ['外肘座', '外肘板', 40, 32], false],
      [['外側前臂', '外側前臂桿', 144, 0], ['外腕座', '外腕板', 0, 24], false]
    ]
  },
  assembly: [
    { place: '回轉底座' },
    { place: '肩部', plane: 'xz' },
    { mate: '肩部', fastener: { kind: 'bracket' }, to: '回轉底座', hostPart: '轉台板', relations: [mate('top', 'back'), center(y, z, 16), center(x, x, -8)] },
    { place: '前臂', plane: 'xz' },
    { mate: '前臂', to: '肩部', hostPart: '肘架', relations: [mate('top', 'bottom'), center(x, x, 40), center(y, y, -24)] },
    // 外側桿直接跨接輸出板，兩支隔柱的位置由 8 mm 格孔決定。
    ...['肩部', '前臂'].flatMap((host, i) => {
      const name = i ? '外側前臂' : '外側上臂';
      const angle = (i ? 0 : 48) * Math.PI / 180;
      return [
        { place: name, plane: 'xz' },
        { mate: name, to: host, hostPart: '格孔輸出板', childPart: name + '桿',
          offsetU: 4 * Math.cos(angle), offsetV: 4 * Math.sin(angle),
          relations: [mate('top', 'bottom', i ? 45 : 61)] }
      ];
    }),
    { place: '雙指夾爪', plane: 'yz' },
    { mate: '雙指夾爪', fastener: { kind: 'bracket', offsets: { L1: -3, R1: -3 } }, to: '前臂', hostPart: '腕架', relations: [
      mate('right', 'bottom'), flush('back', 'front', 52), center(z, x, 42)
    ] },
    { place: '外肩座', plane: 'xz' },
    { mate: '外肩座', fastener: { kind: 'bracket' }, to: '回轉底座', hostPart: '轉台板', relations: [mate('top', 'back'), center(y, z, -58), center(x, x, 4)] },
    { place: '肘底撐' },
    { mate: '肘底撐', fastener: { kind: 'bracket' }, to: '前臂', hostPart: '肘座', relations: [
      mate('back', 'top'), center(x, x, -20), center(z, y, 26)
    ] },
    { place: '外肘座', plane: 'xz' },
    { mate: '外肘座', fastener: { kind: 'bracket' }, to: '肘底撐', relations: [
      mate('top', 'back'), center(x, x), center(y, z, -26)
    ] },
    { place: '外腕座', plane: 'xz' },
    { mate: '外腕座', fastener: { kind: 'bracket' }, to: '雙指夾爪', hostPart: '夾爪舵機座板', relations: [
      mate('bottom', 'right'), center(x, z, -3), center(y, y, -24)
    ] },
    ...['前', '後'].flatMap((end, i) => {
      const beam = end + '橫樑';
      return [
        { place: beam, plane: 'yz' },
        { mate: beam, to: '回轉底座', hostPart: '底板', fastener: { kind: 'tab-nut', setCount: 2 }, relations: [
          mate('bottom', 'front'), flush('right', 'top', i ? -144 : -10), center(y, x)
        ] },
      ];
    }),
    ...['前左', '前右', '後左', '後右'].flatMap((side, i) => [
      { place: side + '腳墊' },
      { mate: side + '腳墊', to: side[0] + '橫樑', fastener: { kind: 'bracket' },
        relations: [mate('back', 'top'), center(z, x), center(x, y, i % 2 ? -40 : 40)] }
    ])
  ]
};

// 只供配方驗收使用。確認真正移動的是末端，而非僅有輸出板轉動。
export const auditServoCount = 4;
export const auditPartCount = 218;
export function auditMotion({ pose, comps }) {
  // 5° shoulder/elbow grid, independent base and claw sweeps, then all four-axis extremes.
  for (let a = -15; a <= 10; a += 5)
    for (let b = -15; b <= 20; b += 5) pose({1:a, 2:b});
  for (let c = -45; c <= 45; c += 5) pose({3:c});
  for (let d = -15; d <= 30; d += 5) pose({4:d});
  for (const a of [-15, 10]) for (const b of [-15, 20])
    for (const c of [-45, 45]) for (const d of [-17, 30]) pose({1:a, 2:b, 3:c, 4:d});
  for (const shoulder of [-15, 0, 10]) {
    for (const elbow of [-15, 0, 20]) {
      const scene = pose({ 1: shoulder, 2: elbow });
      const wings = scene.model.materialParts.filter(p => p.geometry.kind === 'bracket-wing');
      if (wings.length !== 42) throw Error('肩、肘、腕和腳墊應有 21 顆角碼');
    }
  }
  const part = (scene, name) => scene.model.materialParts.find(p =>
    p.partId === comps.find(c => c.name === name).id);
  // 比對加工孔在世界座標的軸線與兩片板的接觸面，含轉台旋轉後的姿態。
  const world = (p, h) => {
    const m = p.pose.matrix;
    return [0, 1, 2].map(i => m[12+i] + m[i]*h.x + m[4+i]*h.y + m[8+i]*p.geometry.thicknessMm/2);
  };
  const joints = [
    ['外側上臂桿', 0, '外肩板', 16, 32],
    ['外側上臂桿', 120, '外肘板', 0, 32],
    ['外側前臂桿', 0, '外肘板', 40, 32],
    ['外側前臂桿', 144, '外腕板', 0, 24]
  ];
  const hole = (p, x, y) => p.geometry.holes.find(h =>
    Math.hypot(h.x-x, h.y-y) < 0.01 && h.r >= 1.5);
  for (const angles of [{}, {1:-15,2:20,3:45}, {1:10,2:-15,3:-45}, {1:-15,2:-15}, {1:10,2:20}]) {
    const scene = pose(angles);
    for (const [bar, end, plate, u, v] of joints) {
      const a = part(scene, bar), b = part(scene, plate);
      const h = hole(a, end, 0), k = hole(b, u, v);
      if (!h || !k) throw Error(bar + ' / ' + plate + ' 缺轉軸孔');
      const p = world(a, h), q = world(b, k);
      const distance = (a.geometry.thicknessMm + b.geometry.thicknessMm) / 2;
      for (const board of [a, b]) {
        const n = board.pose.matrix.slice(8, 11);
        const error = Math.min(...[-1, 1].map(sign =>
          Math.hypot(...p.map((x, i) => x - q[i] - sign * distance * n[i]))));
        if (!(error < 0.01)) throw Error(bar + ' / ' + plate + ' 軸孔或貼面偏差 ' + error + ' mm');
      }
    }
  }
  const wrist = angles => part(pose(angles), '腕架').pose.matrix.slice(12, 15);
  for (const [motor, lo, hi, axis] of [[1, -15, 10, 2], [2, -15, 20, 2], [3, -45, 45, 1]]) {
    const delta = wrist({ [motor]: hi })[axis] - wrist({ [motor]: lo })[axis];
    console.log('M' + motor, '腕架位移 mm', delta.toFixed(1));
    if (!(Math.abs(delta) > 20)) throw Error('腕架未隨馬達移動');
  }
  const fingers = ['左側彎臂夾指', '右側彎臂夾指'];
  const gears = ['左同步齒輪','右同步齒輪'].map(name=>comps.find(c=>c.name===name));
  if (gears[1].mesh!==gears[0].id || gears.some(g=>g.teeth!==20 || g.module!==3.2))
    throw Error('夾爪齒輪嚙合資料遺失');
  for (const angle of [-17,-15,-10,-5,0,5,10,15,20,25,30]) {
    const scene=pose({4:angle});
    const centers=gears.map(g=>scene.points[g.p1.id]);
    const tips=fingers.map(name=>scene.points[comps.find(c=>c.name===name).p3.id]);
    if (Math.abs(centers[1].x-centers[0].x-64)>0.01 || Math.abs(centers[1].y-centers[0].y)>0.01 ||
        Math.abs(tips[0].y-tips[1].y)>0.01 || Math.abs(tips[0].x+tips[1].x-centers[0].x-centers[1].x)>0.01 ||
        tips[1].x-tips[0].x<13) throw Error('爪尖偏心或交叉 '+angle);
    gears.forEach((g,i)=>{
      const pin=scene.points[g.p2.id], c=centers[i];
      const rotation=Math.atan2(pin.y-c.y,pin.x-c.x)*180/Math.PI;
      if(Math.abs(rotation-(i?-angle:angle))>0.01) throw Error('齒輪未反向同步 '+angle);
    });
  }
  const gaps = [-17, 0, 30].map(angle => {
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

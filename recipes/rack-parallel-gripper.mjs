/**
 * 標準 8 mm 積木配方：齒條平行夾爪（MG995＋單一小齒輪＋上下對向齒條）
 *
 * 與四連桿平行夾爪的差別：夾指走直線，不隨開合前後移動；開合量與角度成正比（單側 s＝R·θ）。
 *
 * 動力路徑：MG995 → 16 齒／模數 3 小齒輪（R＝24 mm，3 格）→ 下齒條往右、上齒條往左 → 左右 L 型夾指。
 * - 兩支齒條各有一道長槽，套在座板兩支相距 32 mm 的固定導銷上，只能左右直線移動。
 * - 舵機 −60°～+60°，單側行程 50.3 mm。夾口淨開＝2×(25.5＋R·θ)，約 0.7～101.3 mm。
 * - 右夾指接下齒條，從上層跨過上齒條；左夾指直接接上齒條。各用兩孔接合，兩孔沿移動方向排列（相距 16 mm）。
 * - 夾口是 L 型件短臂的直邊，高 29 mm，全程平行。
 *
 * 界限：齒側間隙、長槽摩擦、夾持力與物件接觸未模擬。右夾指較長，受力時的撓曲與歪斜待實物確認。
 */
const CX = 64, CY = 48; // 小齒輪軸心＝座板 [9,7]
const rackHoles = id => [
  { id: `${id}A`, u: 56, v: -16, diameter: 3.2 },
  { id: `${id}B`, u: 72, v: -16, diameter: 3.2 }
];
const rack = (id, axisDeg, row, color, name) => ({
  id, kind: 'rack', pinion: '小齒輪', length: 160, axisDeg, sign: 1, bodyHeight: 24.5,
  slot: { length: 92, width: 5, offset: 0 },
  framePins: [{ on: '座板', hole: [7, row] }, { on: '座板', hole: [11, row] }],
  rackHoles: rackHoles(id === '下齒條' ? 'LowRack' : 'UpRack'), color, name
});

export default {
  name: '標準積木：齒條平行夾爪',
  thicknessMm: 3,
  sampleAngles: [-60, -40, -20, 0, 20, 40, 60],
  designs: {
    齒條平行夾爪: {
      parts: [
        { id: '座板', kind: 'plate', cols: 17, rows: 13, ground: true, color: '#475569', name: '夾爪固定座板' },
        { id: '小齒輪', kind: 'gear', on: '座板', hole: [9, 7], teeth: 16, module: 3, color: '#e74c3c', name: '16 齒驅動小齒輪' },
        rack('下齒條', 0, 2, '#0ea5e9', '下齒條（帶右夾指）'),
        rack('上齒條', 180, 12, '#6366f1', '上齒條（帶左夾指）'),
        { id: '右夾指', kind: 'lshape', cols: 6, rows: 16, armRows: 3, origin: { x: CX + 72, y: CY + 80 }, angleDeg: 180, color: '#f59e0b', name: '右夾指（L 型）' },
        { id: '左夾指', kind: 'lshape', cols: 6, rows: 6, armRows: 3, origin: { x: CX - 72, y: CY + 80 }, angleDeg: 270, color: '#22c55e', name: '左夾指（L 型）' }
      ],
      motors: [
        { id: 'M1', motorType: 'mg995', on: '座板', hole: [9, 7], face: 'back', orientation: 'horizontal', angleDeg: 0, servo: [-60, 60], drives: '小齒輪' }
      ],
      pins: [
        ['下齒條', 'LowRackA', '右夾指', [3, 16]],
        ['下齒條', 'LowRackB', '右夾指', [1, 16]],
        ['上齒條', 'UpRackA', '左夾指', [6, 3]],
        ['上齒條', 'UpRackB', '左夾指', [6, 1]]
      ]
    }
  }
};

/** 稽核腳本逐姿態呼叫：夾口、平行度、導銷與長槽、同一設計內的板件干涉。 */
export function auditMotion({ pose, comps, checkMaterialInterference }) {
  const by = name => comps.find(c => c.name?.startsWith(name));
  const right = by('右夾指'), left = by('左夾指'), racks = [by('下齒條'), by('上齒條')];
  const need = (ok, msg) => { if (!ok) throw Error('齒條平行夾爪：' + msg); };
  for (let a = -60; a <= 60; a += 5) {
    const { points, model } = pose({ 1: a });
    const at = p => points[p.id], tip = c => [at(c.p1), at(c.p2), at(c.p3)];
    const travel = 24 * a * Math.PI / 180;
    // 短臂末孔到直邊 6.5 mm
    const [, rIn] = tip(right), lIn = at(left.p3);
    const gap = (rIn.x - 6.5) - (lIn.x + 6.5);
    need(Math.abs(gap - 2 * (25.5 + travel)) < 0.01, `${a}° 夾口 ${gap.toFixed(2)} mm 與算式不符`);
    need(Math.abs(rIn.y - lIn.y) < 0.01 && Math.abs(rIn.y - 128) < 0.01, `${a}° 夾指前後偏移`);
    need(Math.abs(at(right.p1).x - at(right.p3).x) < 0.01 && Math.abs(at(left.p1).x - at(left.p2).x) < 0.01, `${a}° 夾指歪斜`);
    for (const r of racks) for (const id of r.framePins)
      need(Math.abs(points[id].x - points[r.p1.id].x) + r.slot.width / 2 <= r.slot.length / 2, `${a}° 導銷超出長槽`);
    const flat = model.materialParts.map(p => ({ ...p, moduleId: p.partId }));
    need(flat.length === 6, `應有 6 片板，實得 ${flat.length}`);
    if (checkMaterialInterference) {
      const found = checkMaterialInterference({ ...model, collisionParts: [], materialParts: flat, poseRevision: 'self' + a }).findings;
      need(!found.length, `${a}° 板件互撞 ${JSON.stringify(found.map(f => f.partIds))}`);
    }
  }
}

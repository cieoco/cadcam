/**
 * 標準 8 mm 積木配方：雙滾輪進料（TT 馬達＋1:1 齒輪對＋兩片吊掛圓盤滾輪）
 *
 * 動力路徑：TT → 24 齒主動齒輪 → 24 齒從動齒輪（外嚙合，轉向相反、轉速相同）→ 左右滾輪。
 * - 座板水平裝在車頭上方，齒輪貼著座板；滾輪以每片兩支 M3 隔柱吊在齒輪下方，球在地面上從兩滾輪之間通過。
 * - 兩軸相距 96 mm（12 格）＝節圓直徑，滾輪 Ø53 mm，裸切間隙 43 mm。
 * - 對象為 Ø42 mm 球。裸切圓盤碰不到球，外緣要貼約 3 mm 軟墊，間隙剩約 37 mm，由軟墊壓住球兩側。
 *   不可直接把圓盤加大到比球小的間隙：硬邊會把球卡死。
 * - 齒輪與滾輪在 3D 模型中相隔 27 mm；球心對準滾輪中線時，球頂離齒輪約 7 mm。
 *
 * 界限：摩擦、軟墊壓縮、球的動向、地面與實際安裝高度未模擬；隔柱晃動與從動軸磨耗待實物確認。
 */
export const BALL_MM = 42;
const Y = 48;
const roller = (id, x, name) => ({ id, kind: 'disk', diameterMm: 53, pinRadius: 16, extraHoles: [[-16, 0]], origin: { x, y: Y }, zlift: 4, color: '#f59e0b', name });

export default {
  name: '標準積木：雙滾輪進料',
  thicknessMm: 3,
  sampleAngles: [0, 45, 90, 135, 180, 225, 270, 315],
  designs: {
    雙滾輪進料: {
      parts: [
        { id: '座板', kind: 'plate', cols: 19, rows: 10, ground: true, color: '#475569', name: '進料座板' },
        { id: '主動輪', kind: 'gear', on: '座板', hole: [4, 7], teeth: 24, module: 4, color: '#e74c3c', name: '24 齒主動齒輪（TT）' },
        { id: '從動輪', kind: 'gear', on: '座板', hole: [16, 7], mesh: '主動輪', teeth: 24, module: 4, color: '#3b82f6', name: '24 齒從動齒輪' },
        roller('左滾輪', 24, '左滾輪（Ø53）'),
        roller('右滾輪', 120, '右滾輪（Ø53）')
      ],
      motors: [
        { id: 'M1', motorType: 'tt', on: '座板', hole: [4, 7], face: 'back', angleDeg: 270, drives: '主動輪' }
      ],
      pins: [
        ['左滾輪', [16, 0], '主動輪', [16, 0]],
        ['左滾輪', [-16, 0], '主動輪', [-16, 0]],
        ['右滾輪', [16, 0], '從動輪', [16, 0]],
        ['右滾輪', [-16, 0], '從動輪', [-16, 0]]
      ]
    }
  }
};

/** 稽核腳本逐姿態呼叫：反向同速、滾輪不偏心、間隙固定、球的通道淨空、同一設計內的板件干涉。 */
export function auditMotion({ pose, comps, checkMaterialInterference }) {
  const need = (ok, msg) => { if (!ok) throw Error('雙滾輪進料：' + msg); };
  const rollers = comps.filter(c => c.shape === 'disk'), gears = comps.filter(c => c.type === 'gear');
  const angle = (points, c) => Math.atan2(points[c.p2.id].y - points[c.p1.id].y, points[c.p2.id].x - points[c.p1.id].x) * 180 / Math.PI;
  const turn = (a, b) => ((a - b) % 360 + 540) % 360 - 180;
  const home = pose({ 1: 0 }).points, zero = rollers.map(c => angle(home, c));
  for (let a = 0; a < 360; a += 15) {
    const { points, model } = pose({ 1: a });
    const [l, r] = rollers.map((c, i) => turn(angle(points, c), zero[i]));
    need(Math.abs(turn(l, a)) < 0.01 && Math.abs(turn(r, -a)) < 0.01, `${a}° 左 ${l.toFixed(2)}°、右 ${r.toFixed(2)}°，不是反向同速`);
    rollers.forEach((c, i) => { const p = points[c.p1.id], g = points[gears[i].p1.id]; need(Math.hypot(p.x - g.x, p.y - g.y) < 0.01, `${a}° 滾輪偏心`); });
    const gap = points[rollers[1].p1.id].x - points[rollers[0].p1.id].x - rollers[0].diameterMm;
    need(Math.abs(gap - 43) < 0.01 && gap > BALL_MM, `${a}° 裸切間隙 ${gap.toFixed(2)} mm`);
    const parts = model.materialParts, z = id => parts.find(p => p.partId === id).pose.matrix[14];
    const ballTop = z(rollers[0].id) + 1.5 - BALL_MM / 2, gearFace = Math.max(...gears.map(g => z(g.id) + 3));
    need(ballTop - gearFace > 5, `${a}° 球離齒輪只剩 ${(ballTop - gearFace).toFixed(1)} mm`);
    need(parts.length === 5, `應有 5 片板，實得 ${parts.length}`);
    if (checkMaterialInterference) {
      const found = checkMaterialInterference({ ...model, collisionParts: [], materialParts: parts.map(p => ({ ...p, moduleId: p.partId })), poseRevision: 'self' + a }).findings;
      need(!found.length, `${a}° 板件互撞 ${JSON.stringify(found.map(f => f.partIds))}`);
    }
  }
}

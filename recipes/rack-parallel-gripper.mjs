/** 齒條平行夾爪：配方在 js/blocks/machines/rack-parallel-gripper.js，指長與張開角度可在工作台改。 */
import { rackGripperRecipe } from '../js/blocks/machines/rack-parallel-gripper.js';

export default rackGripperRecipe();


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

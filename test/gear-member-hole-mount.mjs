// 安裝到齒輪：桿件中間的格孔可當定位孔（升降臂端點在齒輪軸心、第 3 孔接齒輪偏心孔），臂隨齒輪轉動。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import { gearMountMember, planGearMemberMount } from '../js/blocks/gear-member-mount.js';
import { compileTopology } from '../js/core/topology.js';
import { solveTopology } from '../js/multilink/solver.js';
const pr = JSON.parse(readFileSync(new URL('../examples/lifting-claw-car.json', import.meta.url), 'utf8')).project;
const comps = structuredClone(pr.comps.filter(c => c.moduleId === 'ClawLift' && c.type !== 'triangle')), params = structuredClone(pr.params);
const arm = comps.find(c => c.id === 'ClawLiftArm');
// 拆開：臂改成獨立件，移到別處、轉 30°，中間孔改回自己的 id
const ang = Math.PI / 6, o = { x: 40, y: 120 };
arm.p1 = { id: 'ArmA', type: 'floating', x: o.x, y: o.y }; arm.p2 = { id: 'ArmB', type: 'floating', x: o.x + 160 * Math.cos(ang), y: o.y + 160 * Math.sin(ang) };
arm.holes.find(h => h.id === 'ClawLiftPin').id = 'ArmH24';
const src = { comps, params, modules: [] }, before = JSON.stringify(src);
const m = gearMountMember(src, 'ClawLiftArm');
check('可選孔含桿件中間的格孔（距 A 端 24 mm）', m.ok && m.holes.some(h => h.id === 'ArmH24' && h.u === 24), m.reason);
const plan = planGearMemberMount(src, { memberId: 'ClawLiftArm', gearId: 'ClawLiftGear', centerId: 'ArmA', pinId: 'ArmH24' });
check('臂端接齒輪軸心、第 3 孔接齒輪偏心孔：可安裝且不改齒輪孔距', plan.ok && !plan.mismatch, plan.reason);
check('預覽不改原作品', JSON.stringify(src) === before);
if (plan.ok) {
  const a = plan.comps.find(c => c.id === 'ClawLiftArm');
  check('安裝後臂端與中間孔改用齒輪的軸心與偏心孔', a.p1.id === 'ClawLiftAxis' && a.holes.some(h => h.id === 'ClawLiftPin'));
  const topo = compileTopology(plan.comps, { params: plan.params }, new Set()), tips = [];
  for (let t = 0; t <= 90; t += 15) { const s = solveTopology(topo, { thetaDeg: 0, motorAngles: { '5': t } }); if (s.isValid) tips.push(Math.atan2(s.points.ArmB.y, s.points.ArmB.x) * 180 / Math.PI); }
  check('舵機 0～90° 全部可解，臂隨升降輪轉動（減速 2:1，擺動約 45°）', tips.length === 7 && Math.abs(Math.abs(tips.at(-1) - tips[0]) - 45) < 1, JSON.stringify(tips.map(x => +x.toFixed(1))));
}
const bad = planGearMemberMount(src, { memberId: 'ClawLiftArm', gearId: 'ClawLiftGear', centerId: 'ArmA', pinId: 'Blank205_H16_0' });
check('選到孔距不符的格孔：需確認調整齒輪孔距，不會靜默修改', !bad.ok && bad.mismatch === true, bad.reason);
report('gear-member-hole-mount');

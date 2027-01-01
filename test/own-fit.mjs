// 直接在車上加滑軌與針筒：學生選的孔放不下時，自動建議附近的孔或加大底板（docs/SDD-OWN-IN-CAR.md）。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { motionIssue } from '../js/blocks/seat-rule.js';
import { addBar, fitSlide, fitSyringe, isOwn, slidesOf, startOwn } from '../js/blocks/own-ops.js';
import { scanSyringe } from '../js/blocks/syringe-operations.js';

async function begin(fn, opts, chassis = 'four-wheel-box-chassis') {
  const rig = await startRobot({ chassis }); rig.robot = { ...rig.robot, slots: { ...rig.robot.slots, [fn]: [] } };
  const s = startOwn(rig.work, rig.robot, fn, opts); rig.work = s.work; rig.robot = s.robot; const built = await rig.build(), id = rig.work.modules.find(isOwn).id, plate = rig.work.comps.find(c => c.moduleId === id);
  return { rig, id, plate, built, hole: (u, v, c = plate) => actuatorHostPoints(c).find(p => p.u === u && p.v === v)?.id, mounted: r => !!r.work.modules.find(m => m.id === r.robot.slots[fn][0]).mount };
}

for (const chassis of ['four-wheel-box-chassis', 'mecanum-chassis']) {
  const lift = await begin('lift', { up: true }, chassis), was = JSON.stringify(lift.rig.work);
  for (const [stroke, deg] of [[64, 90], [32, 90], [64, 0]]) {
    const s = await fitSlide(lift.rig.work, lift.rig.robot, 'lift', lift.id, { hostId: lift.plate.id, holeId: lift.hole(40, 24), stroke, deg });
    check(`${chassis}：預設底板放不下滑軌時自動加大，行程 ${stroke}、方向 ${deg}`, s.ok && !!s.size && slidesOf(s.work, lift.id)[0]?.stroke === stroke && await motionIssue(s.work, new Set([lift.id])) === '' && JSON.stringify(lift.rig.work) === was, s.reason);
  }
  const arm = await begin('arm', { up: true }, chassis);
  for (const deg of [0, 90]) {
    const bar = addBar(arm.rig.work, arm.id, { hostId: arm.plate.id, holeId: arm.hole(56, 40), holes: 9, deg }), b = bar.work.comps.find(c => c.id === bar.id);
    const s = await fitSyringe(bar.work, arm.rig.robot, 'arm', arm.id, { hostId: arm.plate.id, holeId: arm.hole(24, 16), barId: b.id, barHoleId: b.p2.id });
    check(`${chassis}：選的孔推不動時，針筒換到附近推得動的孔（桿子 ${deg} 度）`, s.ok && s.moved && scanSyringe(s.work.comps, s.work.params, s.id).ok && await motionIssue(s.work, new Set([arm.id])) === '', s.reason);
  }
}

report('own-fit');

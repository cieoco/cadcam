// 馬達夠不夠力：由整台立體模型算舉起重量要的力，和手算比對；重一點、長一點就更吃力。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { loadCheck, loadHint, tellLoad } from '../js/blocks/load-check.js';
import { actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { addBar, isOwn, safeSwing, startOwn } from '../js/blocks/own-ops.js';

const rig = await startRobot({ chassis: 'four-wheel-box-chassis' }); rig.robot = { ...rig.robot, slots: { ...rig.robot.slots, arm: [] } }; const s = startOwn(rig.work, rig.robot, 'arm', { up: true }); rig.work = s.work; rig.robot = s.robot; await rig.build();
const id = rig.work.modules.find(isOwn).id, plate = rig.work.comps.find(c => c.moduleId === id), hole = actuatorHostPoints(plate).find(p => p.u === 56 && p.v === 40).id;
const arm = async holes => { const b = addBar(rig.work, id, { hostId: plate.id, holeId: hole, holes, deg: 0 }), m = await safeSwing(b.work, rig.robot, 'arm', id, { nodeId: b.pin }); return (loadG = 0) => loadCheck(m.work, m.robot, { loadG }).rows[0]; };
const short = await arm(14), long = await arm(24), empty = short(), held = short(200), near = (a, b, e) => Math.abs(a - b) <= e;
// 末端離軸 104 + 6.5 mm；200 g 水平時：0.2 kgf × 11.05 cm ÷ 效率 0.9 = 2.46 kgf·cm
check('夾著 200 g：多出來的力和手算相同', near(held.need - empty.need, 0.2 * 11.05 / 0.9, 0.06), held.need - empty.need); check('空手臂只有自己的重量，水平時最吃力', empty.need > 0 && empty.need < 0.3 && empty.at <= 1 && empty.level === 'green', `${empty.need} @${empty.at}`);
check('手臂變長更吃力', long(200).need > held.need * 1.5); check('同一顆馬達，太重就說舉不動並給建議', short(1500).level === 'red' && /舉不動/.test(tellLoad(short(1500))) && /臂長縮短/.test(loadHint(short(1500))));
const car = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }); await car.build(); const r = loadCheck(car.work, car.robot, { loadG: 100 }), bare = await startRobot({ chassis: 'four-wheel-box-chassis', arm: 'swap-tool-arm' }); await bare.build();
check('手臂要連夾爪和夾著的東西一起舉；輪子馬達不列', r.rows.map(q => q.fn).join() === 'arm,gripper' && r.rows[0].need > loadCheck(bare.work, bare.robot).rows[0].need && r.load.fn === 'gripper');
check('沒有會動的機構就沒有清單', loadCheck((await startRobot({ chassis: 'four-wheel-box-chassis' })).work, { slots: {} }).rows.length === 0); report('load-check');

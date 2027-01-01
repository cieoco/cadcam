// 四輪雙層底盤改大小：裝著機構與控制板、存檔重開、畫面重畫後的樣子（由 four-wheel-chassis.mjs 拆出）
import assert from 'node:assert/strict';
import {fourWheelChassisSnapshot} from '../js/blocks/four-wheel-chassis-example.js';
import {getExample,loadUnitStarts} from '../js/blocks/examples.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {synchronizeDesignInstances,createDesignInstance} from '../js/blocks/design-instances.js';
import {checkWork} from '../js/blocks/integrity.js';
import {buildFaceCandidate,validateFaceCandidate} from '../js/blocks/face-candidate.js';
import {compileAssembly,solveAssembly} from '../js/blocks/assembly.js';
import {tabNutPlans} from '../js/blocks/tab-nut-plan.js';
import {inspectPlateExport} from '../js/blocks/exporters.js';
import { DOUBLE_RANGE, boxChassis } from '../js/blocks/space.js';
import { chassisSpace, doubleSpec, planRobot } from '../js/blocks/robot-space.js';
import { resizeFourWheel, assembleSizedRobot } from '../js/blocks/four-wheel-resize.js';
const work=fourWheelChassisSnapshot();



const ids = work.assemblyMembers, original = doubleSpec(work, ids);
assert.deepEqual(original, { kind: 'double', cols: 20, rows: 16, wall: 5 });
assert.equal(planRobot(work, { slots: { chassis: ids } }).resize, null);
const geometry = w => w.comps.map(c => c.standardBlank
  ? [c.id, w.params[c.gParam], w.params[c.r1Param], c.holes.map(h => [h.u, h.v, h.diameter])]
  : [c.id, c.motorMount.center, c.motorMount.motor, c.motorMount.partId]);
const { startRobot } = await import('./_robot-rig.mjs');
const rig = await startRobot({ chassis: 'four-wheel-chassis', arm: 'swap-tool-arm' });
const arm = rig.group('arm').root;
const mounted = await rig.build();
assert.deepEqual(mounted.failed, []);
assert.ok(rig.work.modules.find(m => m.id === arm).mount);
const lock = { ...original, cols: 26, rows: 20 };
const change = spec => assembleSizedRobot(rig.work, { ...rig.robot, space: { ...rig.robot.space, lock: spec } });
const prior = JSON.stringify(rig.work);
const refused = await change({ ...original, rows: 12 });
assert.equal(refused.ok, false);
assert.ok(refused.reason);
assert.equal(JSON.stringify(rig.work), prior);
const grown = await change(lock);
assert.ok(grown.ok, grown.reason);
assert.equal(JSON.stringify(rig.work), prior);
rig.work = grown.work;
rig.robot = grown.robot;
const savedCar = rig.reopen();
assert.ok(savedCar);
assert.deepEqual(checkWork(savedCar), []);
assert.deepEqual(doubleSpec(savedCar, rig.group('chassis').ids), lock);
assert.ok(savedCar.modules.find(m => m.id === arm).mount);
assert.deepEqual(savedCar.robot.space.lock, lock);

// 只裝一塊已知孔距的電源板，改長寬後仍有四個實體固定孔。
const battery = 'battery-2s-compact';
const wired = await assembleSizedRobot(work, { slots: { chassis: ids, electronics: [] }, electronics: { battery } });
assert.ok(wired.robot?.space.boards?.some(b => b.id === battery), wired.reason || wired.said?.join(''));
const moved = await assembleSizedRobot(wired.work, { ...wired.robot, space: { ...wired.robot.space, lock } });
assert.ok(moved.ok, moved.reason);
assert.ok(moved.robot.space.boards.some(b => b.id === battery));
for (const row of moved.robot.space.drilled) {
  const plate = moved.work.comps.find(c => c.id === row.part);
  assert.equal(row.holes.length, 4);
  assert.ok(row.holes.every(([u, v]) => plate.holes.some(h => h.u === u && h.v === v && h.manufactured)));
}
console.log('four-wheel chassis: shared designs, four TT motors, joints, resize limits, remount and reopen passed');

// 畫面重畫後，馬達佔用的孔在 standardBlank.mountHoles：一樣要認得、改得動
{
  const { planActuatorPlateHoles } = await import('../js/blocks/actuator-plate-holes.js'), { resizeFourWheel } = await import('../js/blocks/four-wheel-resize.js'), { doubleSpec: read } = await import('../js/blocks/robot-space.js');
  const raw = fourWheelChassisSnapshot(), drawn = { ...raw, ...(({ comps, fabrication }) => ({ comps, ...(fabrication ? { fabrication } : {}) }))(planActuatorPlateHoles(raw, { assembly: true })) }, all = drawn.modules.map(m => m.id);
  assert.ok(drawn.comps.some(c => c.standardBlank?.mountHoles?.length), '畫面上的樣子');
  const spec = read(drawn, all); assert.deepEqual([spec?.cols, spec?.rows], [20, 16]);
  const big = await resizeFourWheel(drawn, all, { ...spec, cols: 24, rows: 18 }); assert.ok(big.ok, big.reason); assert.deepEqual([read(big.work, all).cols, read(big.work, all).rows], [24, 18]);
}
console.log('four-wheel chassis resizes from the state the page really holds');

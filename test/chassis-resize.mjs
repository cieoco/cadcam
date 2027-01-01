// 四輪雙層底盤改大小：範圍四角與反例（由 four-wheel-chassis.mjs 拆出）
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
const work=fourWheelChassisSnapshot(),before=JSON.stringify(work);



const ids = work.assemblyMembers, original = doubleSpec(work, ids);
assert.deepEqual(original, { kind: 'double', cols: 20, rows: 16, wall: 5 });
assert.equal(planRobot(work, { slots: { chassis: ids } }).resize, null);
const geometry = w => w.comps.map(c => c.standardBlank
  ? [c.id, w.params[c.gParam], w.params[c.r1Param], c.holes.map(h => [h.u, h.v, h.diameter])]
  : [c.id, c.motorMount.center, c.motorMount.motor, c.motorMount.partId]);
for (const cols of DOUBLE_RANGE.cols) for (const rows of DOUBLE_RANGE.rows) {
  const spec = { ...original, cols, rows };
  const r = await resizeFourWheel(work, ids, spec);
  assert.ok(r.ok, r.reason);
  const w = r.work, measured = chassisSpace(w, ids), expected = boxChassis(spec);
  assert.deepEqual(measured.spec, spec);
  assert.deepEqual(measured.cabin, expected.cabin);
  for (const end of ['lo', 'hi']) for (const axis of [0, 1, 2])
    assert.ok(Math.abs(measured.box[end][axis] - expected.box[end][axis]) < 0.1);
  assert.deepEqual(checkWork(w), []);
  const plans = tabNutPlans(w.comps, w.modules, w.params, { stockMm: 3, exportSettings: w.fabrication.export });
  assert.equal(plans.length, 4);
  assert.ok(plans.every(p => p.ok && p.sets.length === 3));
  for (const c of w.comps.filter(c => c.standardBlank)) {
    const count = cols * (w.params[c.r1Param] === 32 ? 5 : rows);
    assert.equal(inspectPlateExport(c, [c.p1, c.p2, c.p3], {}).holes.length, count);
  }
  if (cols === DOUBLE_RANGE.cols[1] && rows === DOUBLE_RANGE.rows[1]) {
    const back = await resizeFourWheel(w, ids, original);
    assert.ok(back.ok, back.reason);
    assert.deepEqual(geometry(back.work), geometry(work));
  }
}
assert.match((await resizeFourWheel(work, ids, { ...original, rows: 1 })).reason, /寬/);
assert.equal(JSON.stringify(work), before);

console.log('chassis-resize: corners and limits passed');

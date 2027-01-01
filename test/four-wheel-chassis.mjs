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
const work=fourWheelChassisSnapshot(),before=JSON.stringify(work);
assert.equal(work.modules.length,4);assert.equal(work.comps.filter(c=>c.wheelWidthMm===15).length,4);assert.equal(work.modules.filter(m=>m.designInstance).length,2);assert.equal(work.modules.filter(m=>m.mount).length,3);
assert.deepEqual(checkWork(work),[],'shared wheel motors have no duplicate or dangling records');
const roof=work.modules.find(m=>m.id==='Mod141');assert.equal(roof.mount.to.module,'Mod139','upper deck joins side plate 2');assert.equal(roof.mount.face.selection.faceRelations.length,3);
const board=work.comps.find(c=>c.id==='Blank137_141');assert.ok(board.holes.length>300,'dense user-authored hole grid is preserved');assert.equal(work.params[board.gParam],152);assert.equal(work.params[board.r1Param],120);
assert.equal(inspectPlateExport(board,[board.p1,board.p2,board.p3],{}).holes.length,320,'the perforated deck explicitly retains its full 20×16 hole grid');
const side=work.comps.find(c=>c.id==='Blank3');assert.equal(work.params[side.r1Param],32,'completed side dimension preserved');
const joints=tabNutPlans(work.comps,work.modules,work.params,{stockMm:3,exportSettings:work.fabrication.export});assert.equal(joints.length,4);assert.ok(joints.every(p=>p.ok&&p.sets.length===3),'all four authored contacts retain three joinery groups');
for(const id of ['Mod1','Mod139'])assert.equal(work.modules.find(m=>m.id===id).mount.face.selection.faceRelations[0].offsetMm,-10);
const motors=work.comps.filter(c=>c.motorMount);assert.equal(new Set(motors.map(c=>c.motorMount.partId)).size,4);assert.deepEqual(motors.map(c=>c.motorMount.motor),['1','2','3','4']);
const asm=compileAssembly(structuredClone(work.comps),structuredClone(work.modules),{params:work.params});
const home=solveAssembly(asm,{thetaDeg:0,motorAngles:{'1':0,'2':0,'3':0,'4':0}});assert.ok(home.isValid);
for(const motor of ['1','2','3','4']){const result=solveAssembly(asm,{thetaDeg:90,motorAngles:{'1':0,'2':0,'3':0,'4':0,[motor]:90}});assert.ok(result.isValid,`M${motor} rotates independently`);const owner=motors.find(c=>c.motorMount.motor===motor);assert.notDeepEqual(result.points[owner.p2.id],home.points[owner.p2.id]);}
const candidate=await validateFaceCandidate(buildFaceCandidate(work,{childId:'Mod141',reselect:true,hostEndpoint:{moduleId:'Mod139',partId:'Blank3_139'},childEndpoint:{partId:'Blank137_141'},selection:roof.mount.face.selection}),{theta:0,motorAngles:{'1':0,'2':0,'3':0,'4':0}});
assert.ok(candidate.saveable,candidate.reason);assert.equal(candidate.validation.material.findings.length,0);assert.ok(candidate.validation.coverage.checkedPartIds.includes(board.id),'dense board is actually checked, never skipped after an argument-stack error');assert.ok(candidate.validation.coverage.notSupported.every(r=>r.code==='material_representation_not_supported'&&['pins','grounds','motors'].includes(r.kind)));
const clone=createDesignInstance(work,'Mod1',{x:600,y:0});assert.ok(clone.ok,clone.reason);const allIds=clone.comps.filter(c=>c.motorMount?.partId).map(c=>c.motorMount.partId);assert.equal(new Set(allIds).size,allIds.length,'adding another shared side plate renames motor-part IDs as well as motor channels');
const damaged=structuredClone(work);damaged.comps.find(c=>c.id==='Wheel1_139').motorMount.partId='Motor3';delete damaged.modules.find(m=>m.id==='Mod139').designInstance.tokens.Motor3;
const repaired=synchronizeDesignInstances(damaged);assert.ok(repaired.ok);assert.deepEqual(checkWork(repaired),[],'old materialized copies are repaired from their source and stable identity');const again=synchronizeDesignInstances(repaired);assert.deepEqual(again.comps,repaired.comps,'synchronizing does not churn motor-part IDs');
const stored=storedProject(toSnapshot(work.comps,{params:work.params,assemblyMembers:work.assemblyMembers,projectName:work.projectName},work.counter,{modules:work.modules,fabrication:work.fabrication,motorAngles:work.motorAngles}));await prepareMotorParts(stored);const reopened=normalizeSnapshot(JSON.parse(JSON.stringify(stored)));assert.ok(reopened);assert.deepEqual(checkWork(synchronizeDesignInstances(reopened)),[]);assert.deepEqual(reopened.modules.find(m=>m.id==='Mod141').mount.face.selection.faceRelations,roof.mount.face.selection.faceRelations);
await loadUnitStarts();assert.equal(getExample('four-wheel-chassis').title,'四輪雙層底盤');assert.equal(JSON.stringify(work),before,'validation and examples never mutate the source');assert.notEqual(fourWheelChassisSnapshot().comps,work.comps);


import { DOUBLE_RANGE, boxChassis } from '../js/blocks/space.js';
import { chassisSpace, doubleSpec, planRobot } from '../js/blocks/robot-space.js';
import { resizeFourWheel, assembleSizedRobot } from '../js/blocks/four-wheel-resize.js';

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

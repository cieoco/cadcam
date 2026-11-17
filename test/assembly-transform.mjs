import assert from 'node:assert/strict';
import {assemblyTransformFields,transformValues,changeTransformValue,buildAssemblyTransform} from '../js/blocks/assembly-transform.js';
import {buildFaceCandidate,faceCandidateModel,validateFaceCandidate,createFaceCandidateTransaction} from '../js/blocks/face-candidate.js';
import {placementFrame} from '../js/blocks/placement-plane.js';
import {orthogonalMatrix,applyMatrix4} from '../js/blocks3d/orthogonal-3d.js';
import {createDesignInstance,synchronizeDesignInstances} from '../js/blocks/design-instances.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {buildMountSurfaces} from '../js/blocks/mount-surfaces.js';
import {identifiedHoles} from '../js/blocks/part-hole-trace.js';
import {f1AssemblyFixture} from './fixtures/f1-assembly-fixture.mjs';
import {tabNutFixture,tabNutRequest} from './fixtures/tab-nut-fixture.mjs';
import {fourWheelChassisSnapshot} from './fixtures/chassis-positioned.mjs';
import {TAB_NUT_DEFAULTS} from '../js/blocks/tab-nut-geometry.js';
import {refreshFaceMounts} from '../js/blocks/face-mount-refresh.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const fixture=tabNutFixture(),free=structuredClone(fixture),freeBefore=JSON.stringify(free);
free.topo={params:free.params};
const original=JSON.stringify(free),pose={translation:{x:120.25,y:-60.5,z:35.75},rotationDeg:{x:15.5,y:20.25,z:33.75},pivot:{x:12.25,y:3.125,z:1.5}};
assert.equal(assemblyTransformFields(free.modules[1]).length,6);
const moved=buildAssemblyTransform(free,{childId:'Child',values:pose});assert.ok(moved.ok,moved.reason);
assert.deepEqual(moved.work.comps,free.comps,'free placement never rewrites design geometry');
assert.deepEqual(moved.work.topo,free.topo);assert.equal(JSON.stringify(free),original);
const scene=faceCandidateModel(moved);assert.ok(scene.solveValidity.valid);
const part=scene.model.materialParts.find(p=>p.partId==='ChildPlate');assert.ok(part);
const origin=applyMatrix4(orthogonalMatrix(placementFrame('xy',pose)),pose.pivot);
const baseline=faceCandidateModel(buildAssemblyTransform(free,{childId:'Child',values:transformValues(free.modules[1])}));
const basePart=baseline.model.materialParts.find(p=>p.partId==='ChildPlate');
const local={x:2,y:3,z:1},beforePoint=applyMatrix4(basePart.pose.matrix,local),expected=applyMatrix4(orthogonalMatrix(placementFrame('xy',pose)),beforePoint),actual=applyMatrix4(part.pose.matrix,local);
for(const k of ['x','y','z']){near(actual[k],expected[k]);near(origin[k],pose.translation[k]+pose.pivot[k]);}
const saved=storedProject(toSnapshot(moved.work.comps,moved.work.topo,10,{modules:moved.work.modules}));await prepareMotorParts(saved);
const reopened=normalizeSnapshot(JSON.parse(JSON.stringify(saved)));assert.deepEqual(reopened.modules[1].placementPose,pose);
const instanced=createDesignInstance(free,'Child',{x:250,y:0});assert.ok(instanced.ok,instanced.reason);const instance=instanced.modules.at(-1);instance.placementPose=structuredClone(pose);
const synced=synchronizeDesignInstances(instanced);assert.deepEqual(synced.modules.at(-1).placementPose,pose,'source refresh retains instance placement');
assert.equal(buildAssemblyTransform(free,{childId:'Child',values:{...pose,translation:{...pose.translation,x:Infinity}}}).ok,false);
assert.equal(JSON.stringify(fixture),freeBefore);

// A legacy quarter-turn is the same angle even when only a placement scalar changes.
const f1=f1AssemblyFixture(),mod=f1.modules[1];delete mod.mount.face.selection.brackets;
assert.equal(mod.mount.face.selection.quarterTurns,1);assert.equal(transformValues(mod).rotationDeg,90);
const f1Before=JSON.stringify(f1),gap=buildAssemblyTransform(f1,{childId:mod.id,values:changeTransformValue(transformValues(mod),'gap',1.25)});
assert.ok(gap.ok,gap.reason);assert.deepEqual(gap.work.modules[1].mount.face.rotation,mod.mount.face.rotation);assert.equal(gap.work.modules[1].mount.face.selection.gap,1.25);assert.equal(JSON.stringify(f1),f1Before);

// Locked pins retain both lock and angle even if an unexposed value is supplied.
const pinSource=tabNutFixture(),holes=(id,part)=>identifiedHoles(part,buildMountSurfaces({...pinSource,moduleId:id,partId:part,thicknessMm:3}).surfaces.find(s=>s.compId===part).holes);
const hp=holes('Host','HostPlate'),cp=holes('Child','ChildPlate');
const pin=buildFaceCandidate(pinSource,{...tabNutRequest(),selection:{hostFace:'top',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:0,gap:2,quarterTurns:1,pin:{hostHole:hp[0].id,childHole:cp[0].id,locked:true,diameterMm:3}}});assert.ok(pin.ok,pin.reason);
const pinMod=pin.work.modules[1];assert.ok(!assemblyTransformFields(pinMod).some(f=>f.rotation));
const pinMove=buildAssemblyTransform(pin.work,{childId:'Child',values:{...transformValues(pinMod),rotationDeg:135,gap:3}});assert.ok(pinMove.ok,pinMove.reason);
assert.deepEqual(pinMove.work.modules[1].mount.face.rotation,pinMod.mount.face.rotation);assert.deepEqual(pinMove.work.modules[1].mount.face.selection.pin,pinMod.mount.face.selection.pin);
assert.ok((await validateFaceCandidate(pinMove)).saveable);

const rules=[{kind:'mate',hostFaces:['top'],childFaces:['bottom'],offsetMm:3},{kind:'flush',hostFaces:['front'],childFaces:['front'],offsetMm:1.25}];
const relation=buildFaceCandidate(fixture,{...tabNutRequest(),selection:{hostFace:'top',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,faceRelations:rules}});assert.ok(relation.ok,relation.reason);
const rm=relation.work.modules[1],rv=changeTransformValue(transformValues(rm),'faceRelations.0.offsetMm',4.5),adjusted=buildAssemblyTransform(relation.work,{childId:'Child',values:rv});assert.ok(adjusted.ok,adjusted.reason);
assert.deepEqual(adjusted.work.modules[1].mount.face.selection.faceRelations,[{...rules[0],offsetMm:4.5},rules[1]]);
const reordered=structuredClone(relation.work);reordered.modules[1].mount.face.selection.faceRelations.reverse();
const reorderedMove=buildAssemblyTransform(reordered,{childId:'Child',values:changeTransformValue(transformValues(reordered.modules[1]),'faceRelations.1.offsetMm',4.5)});assert.ok(reorderedMove.ok,reorderedMove.reason);
assert.deepEqual(reorderedMove.work.modules[1].mount.face.translation,adjusted.work.modules[1].mount.face.translation);assert.deepEqual(reorderedMove.work.modules[1].mount.face.rotation,adjusted.work.modules[1].mount.face.rotation);

// Real joinery regeneration: host slots move together with the child's tabs.
const joined=buildFaceCandidate(fixture,tabNutRequest());assert.ok(joined.ok,joined.reason);const joinBefore=JSON.stringify(joined.work),joinMod=joined.work.modules[1];
const shifted=buildAssemblyTransform(joined.work,{childId:'Child',values:changeTransformValue(transformValues(joinMod),'offsetU',3.25)});assert.ok(shifted.ok,shifted.reason);
const j0=faceCandidateModel(joined),j1=faceCandidateModel(shifted);assert.ok(j1.catalog.extras.tabNutPlans.every(p=>p.ok));
assert.notDeepEqual(j1.catalog.parts.HostPlate.cutouts,j0.catalog.parts.HostPlate.cutouts,'paired host slots follow edited placement');
assert.equal(j1.catalog.parts.HostPlate.cutouts.length,j0.catalog.parts.HostPlate.cutouts.length);assert.deepEqual(shifted.work.comps,joined.work.comps);
assert.ok((await validateFaceCandidate(shifted)).saveable,'real regenerated tab/slot geometry validates');
for(const [key,value]of [['gap',1],['offsetU',10000]]){const bad=buildAssemblyTransform(joined.work,{childId:'Child',values:changeTransformValue(transformValues(joinMod),key,value)});assert.equal(bad.ok,false,`${key} must reject detached joinery`);assert.ok(!bad.saveable);}
assert.equal(JSON.stringify(joined.work),joinBefore);

// Native user-authored chassis uses the same relation edit path as the small fixtures.
const chassis=fourWheelChassisSnapshot();await prepareMotorParts(chassis);
const chassisBefore=JSON.stringify(chassis),roof=chassis.modules.find(m=>m.id==='Mod141'),field=assemblyTransformFields(roof).find(f=>f.key.startsWith('faceRelations.'));
assert.ok(field);const roofValues=changeTransformValue(transformValues(roof),field.key,transformValues(roof).faceRelations[0].offsetMm+.5);
const roofMoved=buildAssemblyTransform(chassis,{childId:roof.id,values:roofValues});assert.ok(roofMoved.ok,roofMoved.reason);
const roofChecked=await validateFaceCandidate(roofMoved);assert.ok(roofChecked.saveable,roofChecked.reason);assert.ok(roofChecked.model.materialParts.length>4);
assert.deepEqual(roofMoved.work.modules.find(m=>m.id===roof.id).mount.to,roof.mount.to);assert.equal(JSON.stringify(chassis),chassisBefore);

// Actual roof contact reaches both side boards; moving the root transports every
// descendant and both halves of each generated joint as one rigid assembly.
let contact=fourWheelChassisSnapshot();for(const id of ['Mod1','Mod139'])contact.modules.find(m=>m.id===id).mount.face.selection.faceRelations[0].offsetMm=-10;
contact.modules.find(m=>m.id==='Mod141').mount.face.selection.faceRelations[1].offsetMm=10;
contact.modules=refreshFaceMounts(contact.comps,contact.modules,contact.params,{stockMm:3,exportSettings:contact.fabrication.export}).modules;
for(const id of ['Mod1','Mod139','Mod141']){
 const mod=contact.modules.find(m=>m.id===id),fastener={...TAB_NUT_DEFAULTS,contactMode:'actual'};if(id==='Mod141')fastener.peers=[{moduleId:'Mod1',partId:'Blank3',settings:{...TAB_NUT_DEFAULTS,contactMode:'actual'}}];
 const built=buildFaceCandidate(contact,{childId:id,reselect:true,hostEndpoint:{moduleId:mod.mount.to.module,outputId:mod.mount.to.output},childEndpoint:{partId:mod.mount.face.childPart},selection:{...mod.mount.face.selection,fastener}});assert.ok(built.ok,built.reason);contact=structuredClone(built.work);
}
const contactBefore=JSON.stringify(contact),root=contact.modules.find(m=>!m.mount),contactBase=faceCandidateModel(buildAssemblyTransform(contact,{childId:root.id,values:transformValues(root)})),globalPose={translation:{x:51.25,y:-12.5,z:30.125},rotationDeg:{x:13.25,y:7.5,z:31.75},pivot:{x:80,y:-40,z:0}};
const transport=buildAssemblyTransform(contact,{childId:root.id,values:globalPose});assert.ok(transport.ok,transport.reason);const transported=faceCandidateModel(transport),globalMatrix=orthogonalMatrix(placementFrame(root.placementPlane || 'xy',globalPose));
assert.deepEqual(transport.work.comps,contact.comps);assert.deepEqual(transported.catalog.extras.tabNutPlans,contactBase.catalog.extras.tabNutPlans,'rigid root placement preserves paired fabrication features');
for(const part of contactBase.model.materialParts){const next=transported.model.materialParts.find(p=>p.partId===part.partId&&p.moduleId===part.moduleId);assert.ok(next,part.partId);const p={x:1.25,y:-2.5,z:.75},expected=applyMatrix4(globalMatrix,applyMatrix4(part.pose.matrix,p)),actual=applyMatrix4(next.pose.matrix,p);for(const k of ['x','y','z'])near(actual[k],expected[k]);}
assert.ok((await validateFaceCandidate(transport)).saveable,'rigid assembly transport preserves validated descendant joinery');assert.equal(JSON.stringify(contact),contactBefore);
const contactRoof=contact.modules.find(m=>m.id==='Mod141'),departed=buildAssemblyTransform(contact,{childId:contactRoof.id,values:changeTransformValue(transformValues(contactRoof),'faceRelations.2.offsetMm',60)});
assert.equal(departed.ok,false,'roof moving clear of its supplementary side contact must reject joinery');assert.ok(!departed.saveable);assert.equal(JSON.stringify(contact),contactBefore);
const invalidDependent=structuredClone(contact);invalidDependent.modules.find(m=>m.id===contactRoof.id).mount.face.selection.faceRelations[2].offsetMm=60;
const invalidBefore=JSON.stringify(invalidDependent),freeWithBrokenJoin=buildAssemblyTransform(invalidDependent,{childId:root.id,values:globalPose});assert.ok(freeWithBrokenJoin.ok);
const refusedDependent=await validateFaceCandidate(freeWithBrokenJoin);assert.ok(!refusedDependent.saveable,'free root transport cannot silently save broken dependent joinery');assert.equal(JSON.stringify(invalidDependent),invalidBefore);

let commits=0,committed=null;const transaction=()=>createFaceCandidateTransaction({readSource:()=>free,build:buildAssemblyTransform,commit:work=>{commits++;committed=work;}});
const unchanged=transaction(),noOp=await unchanged.preview({childId:'Child',values:transformValues(free.modules[1])});assert.ok(noOp.saveable,noOp.reason);assert.equal(commits,0);unchanged.cancel();
assert.equal((await unchanged.confirm(noOp)).ok,false);assert.equal(commits,0);
const cancelled=transaction(),cancelPreview=await cancelled.preview({childId:'Child',values:pose});assert.ok(cancelPreview.saveable,cancelPreview.reason);cancelled.cancel();assert.equal((await cancelled.confirm(cancelPreview)).ok,false);assert.equal(commits,0);
const confirmed=transaction(),preview=await confirmed.preview({childId:'Child',values:pose});assert.ok(preview.saveable,preview.reason);assert.ok((await confirmed.confirm(preview)).ok);assert.equal(commits,1);assert.equal((await confirmed.confirm(preview)).ok,false);assert.equal(commits,1);
assert.deepEqual(committed.modules[1].placementPose,pose);assert.equal(JSON.stringify(free),original,'all transaction lifecycle paths preserve their source');
console.log('assembly transforms: free pose/render/reopen/source sync, quarter-turns, locked pins, independent face offsets, actual joinery and once-only transaction passed');

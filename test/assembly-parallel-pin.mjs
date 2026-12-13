import {buildPlan,hardwareList} from '../js/blocks/build-plan.js';
import assert from 'node:assert/strict';
import {buildFaceCandidate,validateFaceCandidate,createFaceCandidateTransaction} from '../js/blocks/face-candidate.js';
import {buildMountSurfaces} from '../js/blocks/mount-surfaces.js';
import {identifiedHoles} from '../js/blocks/part-hole-trace.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject,readStoredProject} from '../js/blocks/project-envelope.js';
import {normalizeFaceMountContract} from '../js/blocks/face-mount-contract.js';
import {refreshFaceMounts} from '../js/blocks/face-mount-refresh.js';
const point=(id,x,y)=>({id,x,y,type:'fixed'});
const work={kind:'blocks',v:1,counter:3,comps:[{id:'H',moduleId:'Host',type:'bar',p1:point('A',0,0),p2:point('B',100,0),lenParam:'L1',stock:{widthMm:13,thicknessMm:3}},{id:'C',moduleId:'Child',type:'bar',p1:point('C0',180,30),p2:point('C1',240,30),lenParam:'L2',stock:{widthMm:13,thicknessMm:5}}],modules:[{id:'Host',name:'承接件',base:'A',outputs:[{id:'body',at:'A',body:{kind:'bar',id:'H'}}],mount:null},{id:'Child',name:'安裝件',base:'C0',outputs:[],mount:null}],params:{L1:100,L2:60,theta:0}};
const surface=(id,partId)=>buildMountSurfaces({...work,moduleId:id,partId,thicknessMm:3}).surfaces.find(s=>s.compId===partId);
const hh=identifiedHoles('H',surface('Host','H').holes),ch=identifiedHoles('C',surface('Child','C').holes);
assert.ok(hh.length>1&&ch.length>1);
const selection={hostFace:'top',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:0,gap:2,quarterTurns:0,rotationDeg:0,pin:{hostHole:hh[1].id,childHole:ch[0].id,locked:false,diameterMm:3}};
const request={childId:'Child',hostEndpoint:{moduleId:'Host',partId:'H'},childEndpoint:{partId:'C'},selection};
const before=JSON.stringify(work),candidate=buildFaceCandidate(work,request);assert.ok(candidate.ok,candidate.reason);
const checked=await validateFaceCandidate(candidate);assert.ok(checked.saveable,checked.reason);
const pin=checked.model.materialParts.find(p=>p.geometry.kind==='pin');assert.ok(pin,'the visible pin uses the same geometry checked for interference');
assert.ok(checked.validation.material.pairs.some(p=>p.reason==='named_coaxial_fastener'),'shaft and hole axes are validated');
assert.equal(checked.validation.material.findings.some(f=>f.partIds.includes(pin.partId)),false,'pin does not collide with its real paired holes');
const plan=buildPlan(candidate.work);assert.equal(plan.assemblyPins.length,1);assert.ok(hardwareList(plan).some(r=>r.spec==='插銷 Ø3 mm'&&r.qty===1));
const turned=buildFaceCandidate(work,{...request,selection:{...selection,gap:5,rotationDeg:90,pin:{...selection.pin,locked:true}}});assert.ok(turned.ok,turned.reason);const turnedCheck=await validateFaceCandidate(turned);assert.ok(turnedCheck.model.materialParts.some(p=>p.geometry.kind==='pin'));assert.ok(turnedCheck.validation.material.pairs.some(p=>p.reason==='named_coaxial_fastener'));
const saved=storedProject(candidate.work);assert.ok(saved.requires.includes('assembly-pin-v1'));const reopened=normalizeSnapshot(JSON.parse(JSON.stringify(saved)));assert.ok(reopened);assert.deepEqual(reopened.modules[1].mount.face.selection.pin,selection.pin);
assert.equal(readStoredProject({...saved,requires:['future-pin-v99']}),null);
const bad=structuredClone(candidate.work.modules[1].mount.face);bad.selection.pin.locked='yes';assert.equal(normalizeFaceMountContract(bad).ok,false);
const corrupt=structuredClone(candidate.work);corrupt.modules[1].mount.face=bad;assert.equal(normalizeSnapshot(storedProject(corrupt)),null,'malformed pin data must not silently drop its mount');
assert.equal(buildFaceCandidate(work,{...request,selection:{...selection,pin:{...selection.pin,diameterMm:20}}}).ok,false);
assert.equal(buildFaceCandidate(work,{...request,selection:{...selection,pin:{...selection.pin,childHole:'missing'}}}).ok,false);
assert.equal(buildFaceCandidate(work,{...request,selection:{...selection,childFace:'right'}}).ok,false);
const refreshed=refreshFaceMounts(candidate.work.comps,candidate.work.modules,candidate.work.params,{stockMm:3});assert.equal(refreshed.warnings.length,0);assert.deepEqual(refreshed.modules[1].mount.face.selection.pin,selection.pin);
let commits=0;const tx=createFaceCandidateTransaction({readSource:()=>work,commit:()=>commits++});const shown=await tx.preview(request);assert.ok(shown.saveable);tx.cancel();assert.equal((await tx.confirm(shown)).ok,false);assert.equal(commits,0);
const tx2=createFaceCandidateTransaction({readSource:()=>work,commit:()=>commits++});const shown2=await tx2.preview(request);assert.ok((await tx2.confirm(shown2)).ok);assert.equal(commits,1);assert.equal((await tx2.confirm(shown2)).ok,false);
assert.equal(JSON.stringify(work),before,'preview/cancel/confirm never write the input snapshot');
console.log('parallel assembly pins: point identities, diameter, axis, material, v1 reopen, refresh, invalid data, isolated preview and once-only confirmation');

// Cross-design axles must survive reopening and fail closed on a displaced seat.
import {readFileSync} from 'node:fs';
import {prepareMotorParts} from '../js/blocks/project-envelope.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
const raw=JSON.parse(readFileSync(new URL('../examples/vex-iq-armbot-desktop-3d.json',import.meta.url)));
await prepareMotorParts(raw);
const arm=normalizeSnapshot(readStoredProject(raw));
assert.ok(storedProject(arm).requires.includes('axles-v1'));
const axles=arm.modules.flatMap(m=>m.mount?.face?.selection?.axles||[]);
assert.equal(axles.length,10);
const bom=hardwareList(buildPlan(arm));
assert.equal(bom.filter(r=>r.spec==='M3 穿孔鎖固組').length,6);
assert.equal(bom.filter(r=>r.spec==='Ø3 轉軸銷').length,4);
const testPose=()=>faceCandidateModel({work:{...arm,topo:{params:arm.params,assemblyMembers:arm.assemblyMembers}}},{theta:0,motorAngles:{}}).model;
const material=checkMaterialInterference(testPose());
assert.equal(material.status,'pass');
assert.equal(material.coverage.checkedPartIds.length,219);
axles[0].gap++;
assert.ok(testPose().geometryDiagnostics.some(d=>d.code==='axle_invalid'));
axles[0].gap--;
axles[0].a[1]+=1;
assert.ok(testPose().geometryDiagnostics.some(d=>d.code==='axle_invalid'));
axles[0].gap=-1;
assert.equal(normalizeSnapshot(readStoredProject(storedProject(arm))),null);

import {createRockStepper} from '../js/blocks/rock-motion.js';
import {extrapolateSeed} from '../js/blocks/motion.js';
import {compileAssembly,solveAssembly} from '../js/blocks/assembly.js';
const original=normalizeSnapshot(readStoredProject(raw));
const asm=compileAssembly(original.comps,original.modules,{params:original.params});
for(const sign of [-1,1]){
  const step=createRockStepper();
  let last={},prev={},angle=0,dir=sign;
  for(let i=0;i<12;i++){
    const input={thetaDeg:0,motorAngles:{1:0,2:angle,3:0,4:0}};
    const cold=solveAssembly(asm,input);
    const live=solveAssembly(asm,{...input,_prevPoints:extrapolateSeed(last,prev)});
    assert.ok(cold.isValid&&live.isValid);
    for(const [id,p] of Object.entries(cold.points)){
      const q=live.points[id];
      assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<0.01,'M2 crossed linkage at '+angle+'° '+id);
    }
    const next=step(angle,dir,i===0?2:12,-15,20);
    prev=next.resetSeed?live.points:last;
    last=live.points;
    angle=next.theta;
    dir=next.direction;
  }
}

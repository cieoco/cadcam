import {register} from '../js/blocks/four-wheel-gripper-car-example.js';
import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {withPivotHardware} from '../js/blocks3d/pivot-hardware.js';
import {motorCollisionParts} from '../js/blocks3d/motor-collision.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
import {checkWork} from '../js/blocks/integrity.js';
import {encodeSnapshot} from '../js/share-codec.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const examples=[];
await register(examples,{});
const w=structuredClone(examples[0].snapshot);
w.projectName='短臂四輪夾爪車';
w.activeMotor='5';
w.motorAngles['5']=0;
const arms=w.comps.filter(c=>c.standardBlank?.kind==='arms');
assert.equal(arms.length,2);
for(const c of arms){
 // Trim five pitches from the elbow end, retaining both gear joints.
 const old=w.params[c.gParam], trim=40;
 for(const p of [c.p3,c.p1]){
   p.x+=(c.p2.x-c.p1.x)*trim/old;
   p.y+=(c.p2.y-c.p1.y)*trim/old;
 }
 c.holes=c.holes.filter(h=>h.u<0||h.u>trim);
 for(const h of c.holes)if(h.u>0)h.u-=trim;
 c.standardBlank.arms[0].holes=(old-trim)/8;
 w.params[c.gParam]=old-trim;
 w.params[c.r2Param]=Math.hypot(c.p2.x-c.p3.x,c.p2.y-c.p3.y);
 assert.equal(c.holes.find(h=>h.id.includes('mount1')).u,64);
}
const file=storedProject(toSnapshot(w.comps,w,w.counter,w));
await prepareMotorParts(file);
const saved=normalizeSnapshot(structuredClone(file));
assert.deepEqual(checkWork(saved),[]);
for(let angle=0;angle<=90;angle+=5){
 const scene=faceCandidateModel({ok:true,work:saved,validation:{checks:[]}},{theta:angle,motorAngles:{...w.motorAngles,5:angle}});
 assert.ok(scene.solveValidity.valid,JSON.stringify(scene.solveValidity));
 const decorated=withPivotHardware(scene.model);
 const report=checkMaterialInterference({...decorated,collisionParts:motorCollisionParts(decorated,saved.fabrication)});
 assert.deepEqual(report.findings,[],String(angle));
}
console.log(saved.projectName,saved.activeMotor,encodeSnapshot(file).length);
writeFileSync(new URL('../examples/compact-claw-car.json',import.meta.url),JSON.stringify(file));

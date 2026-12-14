import {FOUR_WHEEL_CHASSIS_EXAMPLE as base} from '../js/blocks/four-wheel-chassis-example.js';
import {IQ_CLAWBOT_EXAMPLES as arms} from '../js/blocks/iq-clawbot-examples.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {buildFaceCandidate,faceCandidateModel} from '../js/blocks/face-candidate.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
import {checkWork} from '../js/blocks/integrity.js';
const w=normalizeSnapshot(base.snapshot),arm=normalizeSnapshot(arms[1].snapshot);
for(const c of arm.comps)for(const p of [c.p1,c.p2,c.p3])if(p?.physicalMotor)p.physicalMotor=String(+p.physicalMotor+4);
import {makeStandardBlank} from '../js/blocks/standard-blank.js';
const {comp:tower,params}=makeStandardBlank({kind:'plate',columns:9,rows:13,n:200,origin:{x:-32,y:-80}});
tower.moduleId='ClawLift';
tower.name='升降支架';
tower.p1.type=tower.p2.type='fixed';
for(const [v,id,type] of [[32,'ClawLiftMotor','motor'],[80,'ClawLiftAxis','fixed']]){
 const h=tower.holes.find(h=>h.u===32&&h.v===v);
 Object.assign(h,{id,type});
}
arm.modules[0].name='雙支架減速升降臂';
arm.comps[0]=tower;
Object.assign(arm.params,params);
for(const c of arm.comps){
 if(c.p1.id==='ClawLiftMotor'){c.p1.y=-48;c.p2.y=-48;}
 if(c.type==='gear'&&c.moduleId==='ClawLift'){c.module=2;c.teeth=c.mesh?32:16;c.name=c.mesh?'32 齒升降輪':'16 齒輸入輪';}
 if(c.shape==='jaw'){
   c.p3.x=c.p1.x+(c.p3.x-c.p1.x)*2/3;
   c.p3.y=-64;
   arm.params[c.r1Param]=80;
   arm.params[c.r2Param]=Math.hypot(48,88);
 }
}
Object.assign(arm.params,{ClawLiftCenters:48,ClawLiftDriveRadius:16,ClawLiftGearRadius:32});
const other=makeStandardBlank({kind:'plate',columns:9,rows:13,n:201,origin:{x:-32,y:-80}});
other.comp.moduleId='Bearing';
other.comp.name='右軸座';
tower.name='左軸座';
for(const c of [tower,other.comp]){
 c.p1.type=c.p2.type='fixed';
 c.color='#52718a';
}
arm.comps.push(other.comp);
Object.assign(arm.params,other.params);
arm.modules.push({id:'Bearing',name:'右軸座',base:other.comp.p1.id,outputs:[],mount:null});
arm.assemblyMembers.push('Bearing');
const bearing=makeStandardBlank({kind:'plate',columns:5,rows:3,n:202,origin:{x:0,y:0}});
bearing.comp.moduleId='Sleeve';
bearing.comp.name='右軸承補強板';
bearing.comp.p1.type=bearing.comp.p2.type='fixed';
for(const [c,y,x] of [[other.comp,80,32],[bearing.comp,8,16]]){
 for(const h of c.holes)if(h.v===y&&[x-8,x,x+8].includes(h.u))h.manufactured=true;
}
arm.comps.push(bearing.comp);
arm.modules.push({id:'Sleeve',name:'軸承補強板',base:bearing.comp.p1.id,outputs:[],mount:null});
arm.assemblyMembers.push('Sleeve');
Object.assign(arm.params,bearing.params);
w.counter=202;
w.comps.push(...arm.comps);
w.modules.push(...arm.modules);
w.assemblyMembers.push(...arm.assemblyMembers);
Object.assign(w.params,arm.params);
w.projectName='四輪升降夾爪車';
w.motorAngles={'1':0,'2':0,'3':0,'4':0,'5':0,'6':15};
w.activeMotor='5';
// Symmetric tower centers, 36 mm apart. Center the claw despite the arm layer.
const u=-32,v=-18,q=0;
Object.assign(w.comps.find(c=>c.id==='ClawLiftDrive'),{servoStart:-60,servoEnd:59});
const result=buildFaceCandidate(w,{childId:'ClawLift',hostEndpoint:{moduleId:'Mod141',partId:'Blank137_141'},childEndpoint:{partId:tower.id},selection:{hostFace:'top',childFace:'back',alignU:0,alignV:0,offsetU:u,offsetV:v,gap:0,quarterTurns:q,fastener:{...w.modules[1].mount.face.selection.fastener,peers:[],setCount:1}}});

import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
assert.ok(result.ok,result.reason);
const second=buildFaceCandidate(result.work,{childId:'Bearing',hostEndpoint:{moduleId:'Mod141',partId:'Blank137_141'},childEndpoint:{partId:other.comp.id},selection:{hostFace:'top',childFace:'back',alignU:0,alignV:0,offsetU:u,offsetV:18,gap:0,quarterTurns:0,fastener:{...w.modules[1].mount.face.selection.fastener,peers:[],setCount:1}}});
assert.ok(second.ok,second.reason);
const support=buildFaceCandidate(second.work,{childId:'Sleeve',hostEndpoint:{moduleId:'Bearing',partId:'Blank201'},childEndpoint:{partId:'Blank202'},selection:{hostFace:'top',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:32,gap:3,quarterTurns:0,axles:[
 ...[-8,8].map(d=>({a:['Blank201',32+d,80],b:['Blank202',16+d,8],locked:true,gap:3})),
 {a:['ClawLiftGear',0,0],b:['Blank202',16,8],locked:false,gap:9}
]}});
assert.ok(support.ok,support.reason);
const claw=buildFaceCandidate(support.work,{childId:'Grip1',reselect:true,hostEndpoint:{moduleId:'ClawLift',outputId:'tool',partId:'ClawLiftExtension'},childEndpoint:{partId:'frame'},selection:{...arm.modules[1].mount.face.selection,offsetV:-12}});
assert.ok(claw.ok,claw.reason);
const work=claw.work;
const file=storedProject(toSnapshot(work.comps,work,w.counter,{...work,activeMotor:'5',motorAngles:w.motorAngles,projectName:w.projectName}));
await prepareMotorParts(file);
const saved=normalizeSnapshot(structuredClone(file));
assert.deepEqual(checkWork(saved),[]);
console.log(saved.projectName,saved.activeMotor,saved.assemblyMembers);
for(const grip of [0,15,30])for(const angle of [59,40,20,0,-20,-40,-60]){
 const scene=faceCandidateModel({ok:true,work:saved,validation:{checks:[]}},{theta:angle,motorAngles:{...w.motorAngles,5:angle,6:grip}});
 assert.ok(scene.solveValidity.valid,scene.solveValidity.reason);
 const report=checkMaterialInterference(scene.model);
 const part=id=>scene.model.materialParts.find(p=>p.partId===id);

 const low=id=>{
   const {geometry:g,pose:{matrix:m}}=part(id);
   return Math.min(...g.outlines.flat().map(p=>m[2]*p.x+m[6]*p.y+m[14]))-Math.abs(m[10])*g.thicknessMm/2;
 };
 for(const id of ['ClawLiftDrive','ClawLiftGear']){
   const gear=saved.comps.find(c=>c.id===id);
   for(const h of part(id).geometry.holes)assert.ok(Math.hypot(h.x,h.y)+h.r < gear.module*(gear.teeth/2-1.25));
 }
 assert.deepEqual(report.findings,[]);
 assert.deepEqual(scene.model.geometryDiagnostics.filter(d=>d.code==='axle_invalid'),[]);
 assert.ok(part('connection:Sleeve/axle:2'));
 const center=id=>part(id).pose.matrix[13]+1.5*part(id).pose.matrix[9];
 const mid=(center('Blank200')+center('Blank201'))/2;
 assert.ok(Math.abs(center('ClawLiftGear')-mid)<0.01);
 assert.ok(Math.abs((center('GearA')+center('GearB'))/2-mid)<0.01);
 const clearance=Math.min(low('LeftJaw'),low('RightJaw'))-low('Wheel1');
 assert.ok(clearance>0);
 console.log(angle,grip,clearance.toFixed(1));
}
writeFileSync(new URL('../examples/lifting-claw-car.json',import.meta.url),JSON.stringify(file));


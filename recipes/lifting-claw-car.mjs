import {register} from '../js/blocks/four-wheel-gripper-car-example.js';
import {IQ_CLAWBOT_EXAMPLES as arms} from '../js/blocks/iq-clawbot-examples.js';
import {makeStandardBlank} from '../js/blocks/standard-blank.js';
import {planMotorInstallation} from '../js/blocks/actuator-installation.js';
import {planActuatorPlateHoles} from '../js/blocks/actuator-plate-holes.js';
import {pointCoords} from '../js/blocks/model.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {buildFaceCandidate,faceCandidateModel} from '../js/blocks/face-candidate.js';
import {loadAssemblyPinScene} from '../js/blocks3d/assembly-pin-runtime.js';
import {withPivotHardware} from '../js/blocks3d/pivot-hardware.js';
import {motorCollisionParts} from '../js/blocks3d/motor-collision.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
import {checkWork} from '../js/blocks/integrity.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

await loadAssemblyPinScene();
const ex=[];
await register(ex,{});
const w=normalizeSnapshot(structuredClone(ex[0].snapshot));

// Reuse the standard-plate dual-gear gripper (Mod143) with 88 mm short jaws, driven by M6.
const jawArms=w.comps.filter(c=>c.standardBlank?.kind==='arms');
assert.equal(jawArms.length,2);
for(const c of jawArms){
  const old=w.params[c.gParam],trim=48;
  for(const p of [c.p3,c.p1]){
    p.x+=(c.p2.x-c.p1.x)*trim/old;
    p.y+=(c.p2.y-c.p1.y)*trim/old;
  }
  c.holes=c.holes.filter(h=>h.u<0||h.u>trim);
  for(const h of c.holes)if(h.u>0)h.u-=trim;
  c.standardBlank.arms[0].holes=(old-trim)/8;
  w.params[c.gParam]=old-trim;
  w.params[c.r2Param]=Math.hypot(c.p2.x-c.p3.x,c.p2.y-c.p3.y);
}
for(const c of w.comps.filter(c=>c.moduleId==='Mod143')){
  if(c.physicalMotor==='5')c.physicalMotor='6';
  if(c.motorMount?.motor==='5')c.motorMount.motor='6';
  for(const p of [c.p1,c.p2,c.p3,...(c.holes||[])])if(p?.physicalMotor==='5')p.physicalMotor='6';
}
w.modules.find(m=>m.id==='Mod143').mount=null;

// Build the 2:1 geared lifting arm (16T -> 32T, M5) with a real front-mounted MG995 on the left tower
// and a single 21-hole (160 mm) standard bar so the arm and claw share one exact reference frame.
const arm=normalizeSnapshot(arms[1].snapshot);
const liftComps=arm.comps.filter(c=>c.moduleId==='ClawLift'&&c.id!=='ClawLiftArm'&&c.id!=='ClawLiftExtension');
const {comp:tower,params:towerParams}=makeStandardBlank({kind:'plate',columns:9,rows:13,n:200,origin:{x:-32,y:-80}});
tower.moduleId='ClawLift';
tower.name='左軸座';
tower.p1.type=tower.p2.type='fixed';
tower.color='#52718a';
for(const [v,id,type] of [[32,'ClawLiftMotor','motor'],[80,'ClawLiftAxis','fixed']]){
  const h=tower.holes.find(h=>h.u===32&&h.v===v);
  Object.assign(h,{id,type});
}
liftComps[0]=tower;
const armBar=makeStandardBlank({kind:'bar',columns:21,n:205,origin:{x:0,y:0}});
armBar.comp.id='ClawLiftArm';
armBar.comp.moduleId='ClawLift';
armBar.comp.name='升降臂';
armBar.comp.color='#e67e22';
armBar.comp.zlift=-3;
armBar.comp.p1.id='ClawLiftAxis';
armBar.comp.p2.id='ClawLiftTip';
armBar.comp.holes.find(h=>h.u===24).id='ClawLiftPin';
liftComps.push(armBar.comp);
const liftParams={...arm.params,...towerParams,...armBar.params,ClawLiftCenters:48,ClawLiftDriveRadius:16,ClawLiftGearRadius:32};
for(const c of liftComps){
  if(c.p1.id==='ClawLiftMotor'){c.p1.y=-48;c.p2.y=-48;c.p1.physicalMotor='5';}
  if(c.type==='gear'){c.module=2;c.teeth=c.mesh?32:16;c.name=c.mesh?'32 齒升降輪':'16 齒輸入輪';}
}
const liftMod={...arm.modules[0],name:'雙支架減速升降臂',base:tower.p1.id,outputs:[{id:'tool',name:'升降臂工具端',at:'ClawLiftTip',body:{kind:'bar',id:'ClawLiftArm'}}]};
const mPlan=planMotorInstallation(
  {comps:liftComps,params:liftParams,modules:[liftMod],fabrication:FABRICATION_DEFAULTS,counter:210,moduleId:'ClawLift'},
  {type:'mg995',motorId:'5',hostId:tower.id,hostEnd:'ClawLiftMotor',position:{x:0,y:-48},face:'front',orientation:'vertical',angleDeg:0,reversed:true,outputId:'ClawLiftDrive',outputEnd:'p1',start:-60,end:59},
  pointCoords(liftComps),{}
);
assert.ok(mPlan.ok,mPlan.message);
for(const c of mPlan.comps){
  if(c.physicalMotor==='1')c.physicalMotor='5';
  if(c.motorMount?.motor==='1')c.motorMount.motor='5';
  for(const p of [c.p1,c.p2,c.p3,...(c.holes||[])])if(p?.physicalMotor==='1')p.physicalMotor='5';
}

// Symmetric right tower + bearing reinforcement plate.
const other=makeStandardBlank({kind:'plate',columns:9,rows:13,n:201,origin:{x:-32,y:-80}});
other.comp.moduleId='Bearing';
other.comp.name='右軸座';
other.comp.p1.type=other.comp.p2.type='fixed';
other.comp.color='#52718a';
const sleeve=makeStandardBlank({kind:'plate',columns:5,rows:3,n:202,origin:{x:0,y:0}});
sleeve.comp.moduleId='Sleeve';
sleeve.comp.name='右軸承補強板';
sleeve.comp.p1.type=sleeve.comp.p2.type='fixed';
for(const [c,y,x] of [[other.comp,80,32],[sleeve.comp,8,16]]){
  for(const h of c.holes)if(h.v===y&&[x-8,x,x+8].includes(h.u))h.manufactured=true;
}

w.comps.push(...mPlan.comps,other.comp,sleeve.comp);
Object.assign(w.params,mPlan.params,other.params,sleeve.params);
w.modules.push(
  liftMod,
  {id:'Bearing',name:'右軸座',base:other.comp.p1.id,outputs:[],mount:null},
  {id:'Sleeve',name:'軸承補強板',base:sleeve.comp.p1.id,outputs:[],mount:null}
);
w.assemblyMembers.push('ClawLift','Bearing','Sleeve');
w.counter=220;
w.projectName='四輪升降夾爪車';
w.motorAngles={'1':0,'2':0,'3':0,'4':0,'5':0,'6':15};
w.activeMotor='5';

// Symmetric towers 32 mm apart (v=-16 / +16): 4 mm head clearance to right tower and 9 mm pin clearance to sleeve.
const u=-32,v=16;
const tabF={...w.modules[1].mount.face.selection.fastener,peers:[],setCount:1};
const result=buildFaceCandidate(w,{childId:'ClawLift',hostEndpoint:{moduleId:'Mod141',partId:'Blank137_141'},childEndpoint:{partId:tower.id},selection:{hostFace:'top',childFace:'back',alignU:0,alignV:0,offsetU:u,offsetV:-v,gap:0,quarterTurns:0,fastener:tabF}});
assert.ok(result.ok,result.reason);
const second=buildFaceCandidate(result.work,{childId:'Bearing',hostEndpoint:{moduleId:'Mod141',partId:'Blank137_141'},childEndpoint:{partId:other.comp.id},selection:{hostFace:'top',childFace:'back',alignU:0,alignV:0,offsetU:u,offsetV:v,gap:0,quarterTurns:0,fastener:tabF}});
assert.ok(second.ok,second.reason);
const support=buildFaceCandidate(second.work,{childId:'Sleeve',hostEndpoint:{moduleId:'Bearing',partId:'Blank201'},childEndpoint:{partId:'Blank202'},selection:{hostFace:'top',childFace:'bottom',alignU:0,alignV:0,offsetU:0,offsetV:32,gap:4,quarterTurns:0,axles:[
  ...[-8,8].map(d=>({a:['Blank201',32+d,80],b:['Blank202',16+d,8],locked:true,gap:4})),
  {a:['ClawLiftArm',0,0],b:['Blank202',16,8],locked:false,gap:9}
]}});
assert.ok(support.ok,support.reason);
const claw=buildFaceCandidate(support.work,{childId:'Mod143',hostEndpoint:{moduleId:'ClawLift',outputId:'tool',partId:'ClawLiftArm'},childEndpoint:{partId:'Blank1_143'},selection:{brackets:{enabled:true,offsets:{L1:0,R1:0,L2:0},childPart:'Blank1_143'},hostFace:'front',childFace:'bottom',alignU:0,alignV:0,offsetU:-100,offsetV:-3,gap:0,quarterTurns:1}});
assert.ok(claw.ok,claw.reason);

const work=claw.work;
const file=storedProject(toSnapshot(work.comps,work,w.counter,{...work,activeMotor:'5',motorAngles:w.motorAngles,projectName:w.projectName}));
await prepareMotorParts(file);
const saved=normalizeSnapshot(structuredClone(file));
assert.deepEqual(checkWork(saved),[]);
const plateHoles=planActuatorPlateHoles({comps:saved.comps,params:saved.params,modules:saved.modules,fabrication:saved.fabrication},{assembly:false});
assert.ok(plateHoles.ok,plateHoles.message);

console.log(saved.projectName,saved.activeMotor,saved.assemblyMembers);
for(const grip of [0,30,60,90])for(const angle of [59,40,20,0,-20,-40,-60]){
  const scene=faceCandidateModel({ok:true,work:saved,validation:{checks:[]}},{theta:angle,motorAngles:{...w.motorAngles,5:angle,6:grip}});
  assert.ok(scene.solveValidity.valid,scene.solveValidity.reason);
  const part=id=>scene.model.materialParts.find(p=>p.partId===id);
  assert.ok(part('connection:Sleeve/axle:2'));
  assert.deepEqual(scene.model.geometryDiagnostics.filter(d=>d.code==='axle_invalid'),[]);
  const decorated=withPivotHardware(scene.model);
  const existingCols=new Set((decorated.collisionParts||[]).map(p=>p.partId));
  const collisionParts=[...(decorated.collisionParts||[]),...motorCollisionParts(decorated,saved.fabrication).filter(p=>!existingCols.has(p.partId))];
  const report=checkMaterialInterference({...decorated,collisionParts});
  assert.deepEqual(report.findings,[],`angle=${angle},grip=${grip}: ${report.findings.map(f=>f.pairId).join(', ')}`);
  const low=id=>{
    const {geometry:g,pose:{matrix:m}}=part(id);
    return Math.min(...g.outlines.flat().map(p=>m[2]*p.x+m[6]*p.y+m[14]))-Math.abs(m[10])*g.thicknessMm/2;
  };
  for(const id of ['ClawLiftDrive','ClawLiftGear']){
    const gear=saved.comps.find(c=>c.id===id);
    for(const h of part(id).geometry.holes)assert.ok(Math.hypot(h.x,h.y)+h.r<gear.module*(gear.teeth/2-1.25));
  }
  const center=id=>part(id).pose.matrix[13]+1.5*part(id).pose.matrix[9];
  const mid=(center('Blank200')+center('Blank201'))/2;
  assert.ok(Math.abs((center('Gear65_143')+center('Gear66_143'))/2-mid)<0.05);
  const clearance=Math.min(low('Blank68_143'),low('Blank68_70_143'))-low('Wheel1');
  assert.ok(clearance>0,`clearance=${clearance}`);
  if(grip===0||grip===90)console.log(`M5=${angle}, M6=${grip}, clearance=${clearance.toFixed(1)}mm`);
}
writeFileSync(new URL('../examples/lifting-claw-car.json',import.meta.url),JSON.stringify(file));

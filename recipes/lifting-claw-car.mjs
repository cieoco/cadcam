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
import {inspectFusion} from '../js/blocks/exporters.js';
import {findInterference} from '../js/blocks/interference.js';
import {buildPlan} from '../js/blocks/build-plan.js';
import {checkWork} from '../js/blocks/integrity.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {storedProject,prepareMotorParts} from '../js/blocks/project-envelope.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

await loadAssemblyPinScene();
const ex=[];
await register(ex,{});
const w=normalizeSnapshot(structuredClone(ex[0].snapshot));

// Remove legacy oversized Mod143 (m=4, 18T:18T) gripper and replace with a compact 3 mm laser-cut
// fused one-piece dual-gear claw (m=2.5, 16T:16T, center distance 40 mm, overall width 85 mm), driven by M6.
w.comps=w.comps.filter(c=>c.moduleId!=='Mod143');
w.modules=w.modules.filter(m=>m.id!=='Mod143');
w.assemblyMembers=(w.assemblyMembers||[]).filter(id=>id!=='Mod143');
if(w.designs)w.designs=w.designs.filter(d=>!String(d.id||'').includes('143'));

const {comp:gripPlate,params:gripPlateParams}=makeStandardBlank({kind:'plate',columns:10,rows:8,n:203,origin:{x:0,y:0}});
gripPlate.moduleId='Grip1';
gripPlate.name='夾爪座板';
gripPlate.color='#27ae60';
gripPlate.p1.type=gripPlate.p2.type='fixed';
gripPlate.standardBlank.drill='used';
const gearAU=16,gearBU=56,gearV=40,pinR=12,jawReach=52,tipLen=26,tipX=10;
Object.assign(gripPlate.holes.find(h=>h.u===gearAU&&h.v===gearV),{id:'GripMotorA',type:'motor'});
Object.assign(gripPlate.holes.find(h=>h.u===gearBU&&h.v===gearV),{id:'GripPivotB',type:'fixed'});
const gripGearA={
  type:'gear',id:'GripGearA',name:'主動 16 齒輪',moduleId:'Grip1',color:'#e74c3c',
  p1:{id:'GripMotorA',type:'motor',x:gearAU,y:gearV},
  p2:{id:'GripPinA',type:'floating',x:gearAU,y:gearV-pinR},
  radiusParam:'GripGearAR',pinRadiusParam:'GripPinRA',pinHoleDiameter:3.2,
  module:2.5,teeth:16,phase:270,stock:{widthMm:12,thicknessMm:3}
};
const gripGearB={
  type:'gear',id:'GripGearB',name:'從動 16 齒輪',moduleId:'Grip1',color:'#3498db',
  p1:{id:'GripPivotB',type:'fixed',x:gearBU,y:gearV},
  p2:{id:'GripPinB',type:'floating',x:gearBU,y:gearV-pinR},
  radiusParam:'GripGearBR',pinRadiusParam:'GripPinRB',pinHoleDiameter:3.2,
  module:2.5,teeth:16,phase:270,mesh:'GripGearA',stock:{widthMm:12,thicknessMm:3}
};
const dxL=tipX-gearAU,dxR=(72-tipX)-gearBU;
const gripLeftJaw={
  type:'triangle',id:'GripLeftJaw',name:'左一體夾指',moduleId:'Grip1',color:'#e67e22',
  shape:'jaw',shapeMode:'polyline',fusedWith:'GripGearA',jawTurnSign:-1,jawTipLength:tipLen,sign:-1,
  p1:{id:'GripMotorA',type:'motor',x:gearAU,y:gearV},
  p2:{id:'GripPinA',type:'floating',x:gearAU,y:gearV-pinR},
  p3:{id:'GripLeftTip',type:'floating',x:tipX,y:gearV+jawReach},
  gParam:'GripPinRA',r1Param:'GripL_R1',r2Param:'GripL_R2',
  stock:{widthMm:11,thicknessMm:3},
  vertices:[{solve:true,ref:'p1'},{solve:true,ref:'p2'},{solve:true,ref:'p3'}]
};
const gripRightJaw={
  type:'triangle',id:'GripRightJaw',name:'右一體夾指',moduleId:'Grip1',color:'#f39c12',
  shape:'jaw',shapeMode:'polyline',fusedWith:'GripGearB',jawTurnSign:1,jawTipLength:tipLen,sign:1,
  p1:{id:'GripPivotB',type:'fixed',x:gearBU,y:gearV},
  p2:{id:'GripPinB',type:'floating',x:gearBU,y:gearV-pinR},
  p3:{id:'GripRightTip',type:'floating',x:72-tipX,y:gearV+jawReach},
  gParam:'GripPinRB',r1Param:'GripR_R1',r2Param:'GripR_R2',
  stock:{widthMm:11,thicknessMm:3},
  vertices:[{solve:true,ref:'p1'},{solve:true,ref:'p2'},{solve:true,ref:'p3'}]
};
const gripComps=[gripPlate,gripGearA,gripGearB,gripLeftJaw,gripRightJaw];
const gripParams={
  ...gripPlateParams,GripGearAR:20,GripGearBR:20,GripPinRA:pinR,GripPinRB:pinR,
  GripL_R1:Math.hypot(dxL,jawReach),GripL_R2:Math.hypot(dxL,jawReach+pinR),
  GripR_R1:Math.hypot(dxR,jawReach),GripR_R2:Math.hypot(dxR,jawReach+pinR)
};
const gripMod={id:'Grip1',name:'m2.5 一體齒輪夾爪',base:gripPlate.p1.id,outputs:[],mount:null};
const gPlan=planMotorInstallation(
  {comps:gripComps,params:gripParams,modules:[gripMod],fabrication:FABRICATION_DEFAULTS,counter:230,moduleId:'Grip1'},
  {type:'mg995',motorId:'6',hostId:gripPlate.id,hostEnd:'GripMotorA',position:{x:gearAU,y:gearV},face:'back',orientation:'horizontal',angleDeg:0,reversed:false,outputId:'GripGearA',outputEnd:'p1',start:0,end:50},
  pointCoords(gripComps),{}
);
assert.ok(gPlan.ok,gPlan.message);
for(const c of gPlan.comps){
  if(c.physicalMotor==='1')c.physicalMotor='6';
  if(c.motorMount?.motor==='1')c.motorMount.motor='6';
  for(const p of [c.p1,c.p2,c.p3,...(c.holes||[])])if(p?.physicalMotor==='1')p.physicalMotor='6';
}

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

w.comps.push(...mPlan.comps,other.comp,sleeve.comp,...gPlan.comps);
Object.assign(w.params,mPlan.params,other.params,sleeve.params,gPlan.params);
w.modules.push(
  liftMod,
  {id:'Bearing',name:'右軸座',base:other.comp.p1.id,outputs:[],mount:null},
  {id:'Sleeve',name:'軸承補強板',base:sleeve.comp.p1.id,outputs:[],mount:null},
  gripMod
);
w.assemblyMembers.push('ClawLift','Bearing','Sleeve','Grip1');
w.counter=250;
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
const claw=buildFaceCandidate(support.work,{childId:'Grip1',hostEndpoint:{moduleId:'ClawLift',outputId:'tool',partId:'ClawLiftArm'},childEndpoint:{partId:'Blank203'},selection:{brackets:{enabled:true,offsets:{L1:0,R1:0,L2:0},childPart:'Blank203'},hostFace:'front',childFace:'bottom',alignU:0,alignV:0,offsetU:-88,offsetV:-3,gap:0,quarterTurns:1}});
assert.ok(claw.ok,claw.reason);

const work=claw.work;
const file=storedProject(toSnapshot(work.comps,work,w.counter,{...work,activeMotor:'5',motorAngles:w.motorAngles,projectName:w.projectName}));
await prepareMotorParts(file);
const saved=normalizeSnapshot(structuredClone(file));
assert.deepEqual(checkWork(saved),[]);
const plateHoles=planActuatorPlateHoles({comps:saved.comps,params:saved.params,modules:saved.modules,fabrication:saved.fabrication},{assembly:false});
assert.ok(plateHoles.ok,plateHoles.message);

// Verify fused one-piece gear-jaws export & 2D same-layer non-interference across M6 = 0..50 deg.
const gripOnly=saved.comps.filter(c=>c.moduleId==='Grip1');
for(const jawId of ['GripLeftJaw','GripRightJaw']){
  const f=inspectFusion(gripOnly,gripOnly.find(c=>c.id===jawId),saved.params,saved.exportSettings||{});
  assert.ok(f.ok,`${jawId}: ${f.reason}`);
}
const grip2dPlan=buildPlan({comps:gripOnly,modules:[saved.modules.find(m=>m.id==='Grip1')],params:saved.params,exportSettings:saved.exportSettings||{}});
const grip2dHits=findInterference({comps:gripOnly,modules:[saved.modules.find(m=>m.id==='Grip1')],params:saved.params,plan:grip2dPlan,ranges:{'6':{lo:0,hi:50}},samplesPerMotor:15});
assert.deepEqual(grip2dHits,[],`2D fused jaw interference: ${grip2dHits.map(h=>h.parts.join('+')).join(', ')}`);

console.log(saved.projectName,saved.activeMotor,saved.assemblyMembers);
const partLow=p=>{
  const {geometry:g,pose:{matrix:m}}=p;
  return Math.min(...g.outlines.flat().map(pt=>m[2]*pt.x+m[6]*pt.y+m[14]))-Math.abs(m[10])*g.thicknessMm/2;
};
for(const grip of [0,15,30,50])for(const angle of [59,40,20,0,-20,-40,-60]){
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
  for(const id of ['ClawLiftDrive','ClawLiftGear']){
    const gear=saved.comps.find(c=>c.id===id);
    for(const h of part(id).geometry.holes)assert.ok(Math.hypot(h.x,h.y)+h.r<gear.module*(gear.teeth/2-1.25));
  }
  const center=id=>part(id).pose.matrix[13]+1.5*part(id).pose.matrix[9];
  const mid=(center('Blank200')+center('Blank201'))/2;
  assert.ok(Math.abs((center('GripGearA')+center('GripGearB'))/2-mid)<0.05);
  const m6Servo=collisionParts.find(p=>p.partId==='servo-body:GripMotorA');
  assert.ok(m6Servo,'M6 servo collision envelope missing');
  const wLow=partLow(part('Wheel1'));
  const clearance=Math.min(partLow(part('GripGearA')),partLow(part('GripGearB')),partLow(part('Blank203')),partLow(m6Servo))-wLow;
  assert.ok(clearance>0,`clearance=${clearance}`);
  if(grip===0||grip===50)console.log(`M5=${angle}, M6=${grip}, clearance=${clearance.toFixed(1)}mm`);
}
writeFileSync(new URL('../examples/lifting-claw-car.json',import.meta.url),JSON.stringify(file));

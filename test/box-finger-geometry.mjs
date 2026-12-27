import assert from 'node:assert/strict';
import {FINGER_BOX_DEFAULTS,BOX_DEFAULTS,BOX_ROLES,normalizeBoxSettings,boxPanelSize} from '../js/plugins/box-maker/box-config.js';
import {checkedBox,boxScrewCount} from '../js/plugins/box-maker/box-generator.js';
import {planBoxChange} from '../js/plugins/box-maker/box-operations.js';
import {fingerOutline} from '../js/plugins/box-maker/finger-geometry.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {faceFileExportData} from '../js/blocks/face-export.js';
import {applyMatrix4} from '../js/blocks3d/orthogonal-3d.js';
import {tabNutPlans} from '../js/blocks/tab-nut-plan.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const area=poly=>Math.abs(poly.reduce((sum,p,i)=>{const q=poly[(i+1)%poly.length];return sum+p.x*q.y-p.y*q.x;},0))/2;
const bounds=part=>{
 const points=part.geometry.outlines.flat().flatMap(p=>[0,part.geometry.thicknessMm].map(z=>applyMatrix4(part.pose.matrix,{...p,z})));
 return Object.fromEntries(['x','y','z'].map(k=>[k,[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))]]));
};
for(const raw of [FINGER_BOX_DEFAULTS,{...FINGER_BOX_DEFAULTS,lengthMm:180,widthMm:110,heightMm:70},{...FINGER_BOX_DEFAULTS,thicknessMm:3.2,lengthMm:120.5}]){
 const s=normalizeBoxSettings(raw),t=s.thicknessMm,L=s.lengthMm,W=s.widthMm,H=s.heightMm;
 const box=await checkedBox(s);
 assert.equal(box.saveable,true,box.reason);
 assert.equal(box.validation.status,'pass');
 assert.deepEqual(box.validation.material.findings,[]);
 assert.deepEqual(box.validation.coverage.notSupported,[]);
 assert.equal(box.model.materialParts.length,5);
 assert.equal(box.model.pins.length,0);
 assert.equal(boxScrewCount(s),0);
 assert.deepEqual(tabNutPlans(box.work.comps,box.work.modules,box.work.params),[]);
 const volume=BOX_ROLES.reduce((sum,role)=>sum+t*area(fingerOutline(s,role)),0);
 near(volume,(L+2*t)*(W+2*t)*(H+t)-L*W*H);
 const B=Object.fromEntries(box.work.comps.map(c=>[c.boxPanel.role,bounds(box.model.materialParts.find(p=>p.partId===c.id))]));
 near(B.right.x[0]-B.left.x[1],L);
 near(B.front.y[0]-B.back.y[1],W);
 near(B.front.z[1]-B.base.z[1],H);
 near(B.front.z[0],B.base.z[0]);
 for(const role of BOX_ROLES){
  const size=boxPanelSize({role,settings:s}),poly=fingerOutline(s,role);
  near(Math.max(...poly.map(p=>p.x))-Math.min(...poly.map(p=>p.x)),size.length);
  near(Math.max(...poly.map(p=>p.y))-Math.min(...poly.map(p=>p.y)),size.width);
 }
 const reopened=normalizeSnapshot(storedProject({...box.work,kind:'blocks',v:1}));
 assert.ok(reopened);
 assert.deepEqual(reopened.comps.map(c=>c.boxPanel),box.work.comps.map(c=>c.boxPanel));
 const scene=faceCandidateModel({...box,work:reopened});
 assert.ok(scene.solveValidity.valid);
 for(const c of reopened.comps){
  const role=c.boxPanel.role;
  const actual=bounds(scene.model.materialParts.find(p=>p.partId===c.id));
  for(const k of ['x','y','z'])actual[k].forEach((x,i)=>near(x,B[role][k][i]));
 }
 const data=faceFileExportData(reopened);
 assert.equal(data.comps.length,5);
}
const start=await planBoxChange({kind:'blocks',v:1,comps:[],modules:[],params:{},counter:1},FINGER_BOX_DEFAULTS);
assert.equal(start.ok,true,start.reason);
const before=structuredClone(start.work),settings=start.work.comps.find(c=>c.boxPanel.role==='base').boxPanel.settings;
const resized=await planBoxChange(start.work,{...settings,widthMm:110.5,thicknessMm:3.2},{rootPart:start.rootPart});
assert.equal(resized.ok,true,resized.reason);
assert.deepEqual(start.work,before);
assert.deepEqual(resized.work.comps.map(c=>c.id),start.work.comps.map(c=>c.id));
assert.deepEqual(resized.work.comps.map(c=>c.boxPanel.settings.fingerSegments),start.work.comps.map(c=>c.boxPanel.settings.fingerSegments));
assert.equal(resized.work.comps[0].boxPanel.settings.widthMm,110.5);
for(const patch of [{lengthMm:59},{thicknessMm:6.01},{fingerSegments:{length:4,width:7,height:5}},{clearanceMm:NaN}])assert.equal(normalizeBoxSettings({...FINGER_BOX_DEFAULTS,...patch}),null);
assert.equal(normalizeBoxSettings({...BOX_DEFAULTS}).jointKind,undefined);
const loosened=await checkedBox({...FINGER_BOX_DEFAULTS,clearanceMm:.15});
assert.equal(loosened.validation.status,'pass');
assert.equal(loosened.saveable,true);
console.log('PASS finger box nominal complementary material volume, dimensions, no hardware, persisted geometry, editing and clearance');

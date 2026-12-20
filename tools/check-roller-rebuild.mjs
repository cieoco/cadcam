// Audit the saved result of manual construction, never create or patch the model.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {checkWork} from '../js/blocks/integrity.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
import {Matrix4,Vector3} from '../js/vendor/three.module.js';
import {loadAssemblyPinScene} from '../js/blocks3d/assembly-pin-runtime.js';
import {buildShareUrl} from '../js/blocks/storage.js';
import {decodeShareString} from '../js/share-codec.js';
import {plates} from '../examples/roller-frame.js';
import {readDxf} from '../js/blocks/dxf-nest.js';
import {liftGuides,liftState,setLiftState} from '../js/blocks/lift-state.js';

const file=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
await loadAssemblyPinScene();
const w=normalizeSnapshot(file);
assert.deepEqual(checkWork(w),[]);
assert.equal(w.assemblyMembers.length,5);
assert.equal(w.modules.filter(m=>m.mount?.face?.selection.fastener?.setCount===2).length,2);
assert.equal(w.modules.filter(m=>m.mount?.face?.selection.pin?.locked).length,2);
const scene=faceCandidateModel({ok:true,work:w,validation:{checks:[]}},{theta:0});
assert.ok(scene.solveValidity.valid);
const model=scene.model;
assert.deepEqual(model.geometryDiagnostics,[]);
assert.deepEqual(checkMaterialInterference(model).findings,[]);
const parts=w.comps.map(c=>model.materialParts.find(p=>p.partId===c.id));
const [back,...sides]=parts;
const matrix=p=>new Matrix4().fromArray(p.pose.matrix);
const inv=matrix(back).invert();
const near=(x,y)=>assert.ok(Math.abs(x-y)<.001,x+' vs '+y);
for(const [i,p] of sides.entries()){
  const transform=inv.clone().multiply(matrix(p));
  const has=(x,y,d)=>assert.ok(p.geometry.holes.some(h=>Math.abs(2*h.r-d)<.001&&
    new Vector3(h.x,h.y,0).applyMatrix4(transform).distanceTo(new Vector3(x-6.5,[-6.5,171.5,-9.5,174.5][i],y-64))<.001),[i,x,y,d].join(','));
  near(p.geometry.thicknessMm,3);
  for(let k=0;k<4;k++)has(51.9875+k*66.675,128,22);
  for(const x of [12.5,291.5])for(const y of [8.5,148])has(x,y,3.4);
  if(i%2===0){
    has(252.0125,29.575,i===0?11.5:8);
    for(const y of [21.075,38.075])has(252.0125,y,3.4);
  }
  if(i>=2)for(const x of [27,225])has(x,65.5,9);
  else{
    assert.equal(p.geometry.cutouts.filter(c=>c.layer==='TAB_NUT_SLOT').length,4);
    assert.equal(p.geometry.holes.filter(h=>h.purpose==='TAB_NUT_BOLT').length,2);
  }
}
for(const ext of ['svg','dxf']){
  const out=prepareScopedExport({...w,topo:{params:w.params},exportSettings:w.fabrication.export},{scope:'assembly'},ext);
  assert.equal(out.files?.length,5,out.reason);
}
assert.equal(readDxf(plates(file)).entities.filter(e=>e.r===11).length,16);
globalThis.location={origin:'http://localhost',pathname:'/blocks.html'};
const enc=buildShareUrl(file).split('#m=')[1];
assert.deepEqual(normalizeSnapshot(decodeShareString(enc)),w);
console.log('Five plates, world-space bores, joints, exports and share round trip passed');

// Optional shaft hardware is installed through the assembly inspector.
const guide=liftGuides(w.comps,w.params)[0];
if(guide){
  const {rollerPlacement}=await import('../js/blocks3d/roller-preview.js');
  const {rollerMotion}=await import('../examples/roller-motion.js');
  const {Group}=await import('../js/vendor/three.module.js');
  const {motorClearance,scan}=await import('../examples/roller-layout.js');
  const p=liftState(w.comps,w.params,guide);
  assert.equal(p.liftAxes,15);
  assert.equal(p.liftDrive,3);
  const variant=(mask,stage)=>{
    const params={...w.params};setLiftState(w.comps,params,guide,mask,stage);
    return {...model,holeDisplaySource:{...model.holeDisplaySource,params}};
  };
  for(const [mask,stage,n,gears] of [[1,0,1,0],[15,0,4,0],[15,1,4,6],[15,2,4,8],[15,3,4,8]]){
    const {g,fixture}=rollerPlacement(variant(mask,stage));
    const root=new Group(),tick=rollerMotion(root,g,...fixture);
    const objects=[];
    root.traverse(o=>objects.push(o));
    const count=name=>objects.filter(o=>o.name===name).length;
    assert.equal(count('608ZZ'),2*n);
    assert.equal(count('Ø8'),n);
    assert.equal(count('11T'),gears);
    assert.equal(count('JGA25-370'),Number(stage>=2));
    assert.deepEqual(objects.filter(o=>o.isInstancedMesh&&o.userData.step).map(o=>o.count),
      stage===0?[]:stage===1?[32,32,32]:[32,32,32,42]);
    assert.equal(objects.find(o=>o.geometry?.type==='SphereGeometry').visible,stage===3);
    if(stage===3){
      assert.ok(motorClearance(g,true)>0);
      assert.deepEqual(scan(g),[]);
      near(tick(0).height,0);
      near(tick(g.time).height,250);
      near(tick(g.cycle).rear,119);
    }
  }
  assert.throws(()=>rollerPlacement(variant(7,2)));
  const moved=structuredClone(model);
  moved.materialParts.find(p=>p.partId===sides[0].partId).pose.matrix[12]+=1;
  assert.throws(()=>rollerPlacement(moved));
  console.log('608ZZ, shafts, sprockets, chains, motor, lift and exit passed');
}

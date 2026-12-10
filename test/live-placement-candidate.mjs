import assert from 'node:assert/strict';
import {buildLivePlacementCandidate,livePlacementCandidateModel} from '../js/blocks/live-placement-candidate.js';
import {synchronizeDesignInstances} from '../js/blocks/design-instances.js';
import {PLACEMENT_PLANES,placementFrame} from '../js/blocks/placement-plane.js';
import {applyMatrix4,orthogonalMatrix} from '../js/blocks3d/orthogonal-3d.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';

const bar=(id,moduleId,x,y,fixed)=>({
  id,type:'bar',moduleId,lenParam:`L${id}`,fixedLen:true,frameSeparate:fixed,
  p1:{id:`${id}A`,x,y,type:fixed?'fixed':'floating'},
  p2:{id:`${id}B`,x:x+40,y:y+30,type:fixed?'fixed':'floating'}
});
const module=(id,base,placementPlane)=>({id,name:id,base,placementPlane,outputs:[],mount:null});
const source={
  comps:[bar('HostBar','Host',160,260,true),bar('SourceBar','Source',160,260,false),bar('HiddenBar','Hidden',900,900,true)],
  modules:[module('Host','HostBarA','xz'),module('Source'),module('Hidden','HiddenBarA','xy')],
  topo:{params:{LHostBar:50,LSourceBar:50,LHiddenBar:50},assemblyMembers:['Host']},
  counter:10
};
const before=structuredClone(source);
const materialLimits=(parts,axis)=>parts.flatMap(p=>p.geometry.outlines.flatMap(r=>r.flatMap(q=>
  [0,p.geometry.thicknessMm].map(z=>applyMatrix4(p.pose.matrix,{...q,z})[axis]))));

for(const plane of PLACEMENT_PLANES){
  const candidate=buildLivePlacementCandidate(source,{id:'Source',plane,targetModuleId:'Host'});
  assert.equal(candidate.ok,true,candidate.reason);
  assert.equal(candidate.repeated,false);
  assert.equal(candidate.moduleId,'Source');
  assert.equal(candidate.work.counter,10);
  assert.deepEqual(candidate.work.topo.assemblyMembers,['Host','Source']);
  assert.deepEqual(source,before,'preview never changes the source work');
  const moved=candidate.work.comps[1];
  assert.equal(moved.p1.type,'fixed');
  assert.ok(Math.abs(moved.p2.x-moved.p1.x-40)<1e-8);
  assert.ok(Math.abs(moved.p2.y-moved.p1.y-30)<1e-8);
  const scene=livePlacementCandidateModel(candidate);
  assert.equal(scene.solveValidity.valid,true);
  assert.deepEqual(scene.model.orthogonal.find(m=>m.id==='Source').matrix,orthogonalMatrix(placementFrame(plane)));
  const material=scene.model.materialParts;
  assert.ok(!material.some(p=>p.moduleId==='Hidden'));
  const side=plane==='yz'?'y':'x';
  const host=materialLimits(material.filter(p=>p.moduleId==='Host'),side);
  const incoming=materialLimits(material.filter(p=>p.moduleId==='Source'),side);
  assert.ok(host.length&&incoming.length);
  assert.ok(Math.min(...incoming)-Math.max(...host)>=39.999);
  const {comps,modules,topo,counter}=candidate.work;
  const reopened=normalizeSnapshot(storedProject(toSnapshot(comps,topo,counter,{modules})));
  assert.equal(reopened.modules.find(m=>m.id==='Source').placementPlane,plane);
}

const first=buildLivePlacementCandidate(source,{id:'Source',plane:'yz'});
const repeated=buildLivePlacementCandidate(first.work,{id:'Source',plane:'xz'});
assert.ok(repeated.ok);
assert.equal(repeated.repeated,true);
assert.equal(first.work.modules[1].placementPlane,'yz');
assert.equal(repeated.work.modules[1].placementPlane,'yz');
const occurrence=repeated.work.modules.find(m=>m.id===repeated.moduleId);
assert.equal(occurrence.placementPlane,'xz');
assert.equal(occurrence.designInstance.sourceId,'Source');
const resized=structuredClone(repeated.work);
resized.comps.find(c=>c.id==='SourceBar').p2.x+=10;
resized.topo.params.LSourceBar=Math.hypot(50,30);
const resynced=synchronizeDesignInstances(resized);
assert.ok(resynced.ok);
assert.equal(resynced.modules.find(m=>m.id===repeated.moduleId).placementPlane,'xz');
const resyncedBar=resynced.comps.find(c=>c.moduleId===repeated.moduleId);
assert.deepEqual(resyncedBar.p1,repeated.work.comps.find(c=>c.moduleId===repeated.moduleId).p1);
assert.ok(Math.abs(resyncedBar.p2.x-resyncedBar.p1.x-50)<1e-8);
const legacy=structuredClone(first.work);
delete legacy.topo.assemblyMembers;
assert.deepEqual(buildLivePlacementCandidate(legacy,{id:'Source',plane:'xy'}).work.topo.assemblyMembers,['Host','Source','Hidden','Mod11']);
assert.equal(buildLivePlacementCandidate(source,{id:'Source',plane:'invalid'}).ok,false);
assert.equal(buildLivePlacementCandidate(source,{id:'Missing',plane:'xy'}).ok,false);
console.log('live placement candidates passed');

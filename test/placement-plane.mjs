import assert from 'node:assert/strict';
import {placementFrame,PLACEMENT_PLANES,normalizePlacementPose} from '../js/blocks/placement-plane.js';
import {orthogonalMatrix,applyMatrix4,buildOrthogonalChildren} from '../js/blocks3d/orthogonal-3d.js';
import {planeOf,orthogonalFrame} from '../js/blocks/assembly.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {createDesignInstance,synchronizeDesignInstances} from '../js/blocks/design-instances.js';
import {placedFaceSelection,placedModuleAxes} from '../js/blocks/face-placement-direction.js';
import {solveFaceMate} from '../js/blocks/face-mate.js';
const work={counter:1,comps:[{id:'Bar',type:'bar',moduleId:'Source',p1:{id:'A',x:0,y:0,type:'fixed'},p2:{id:'B',x:40,y:0,type:'fixed'},fixedLen:true,lenParam:'L'}],modules:[{id:'Source',name:'板',base:'A',outputs:[],mount:null,placementPlane:'xy'}],topo:{params:{L:40},assemblyMembers:['Source']}};
for(const plane of PLACEMENT_PLANES){
 const f=placementFrame(plane),matrix=orthogonalMatrix(f),a=applyMatrix4(matrix,{x:10,y:20,z:0});
 assert.deepEqual(a,plane==='xy'?{x:10,y:20,z:0}:plane==='xz'?{x:10,y:0,z:20}:{x:0,y:10,z:20});
 const cross={x:f.d.y*f.n.z-f.d.z*f.n.y,y:f.d.z*f.n.x-f.d.x*f.n.z,z:f.d.x*f.n.y-f.d.y*f.n.x};assert.deepEqual(cross,f.m);
 const w=structuredClone(work);w.modules[0].placementPlane=plane;assert.equal(planeOf(w.comps,w.modules,'Source'),'Source');
 const saved=storedProject(toSnapshot(w.comps,w.topo,1,{modules:w.modules}));assert.ok(saved.requires.includes('placement-plane-v1'));assert.equal(normalizeSnapshot(saved).modules[0].placementPlane,plane);
 const children=buildOrthogonalChildren({comps:w.comps,modules:w.modules,params:w.topo.params,inputs:{pts:{A:w.comps[0].p1,B:w.comps[0].p2}},mainModel:{},buildModel:i=>({points:i.pts})});assert.equal(children.length,1);assert.deepEqual(children[0].matrix,matrix);
}
const repeated=createDesignInstance(work,'Source',{x:100,y:0});repeated.modules[1].placementPlane='yz';const synced=synchronizeDesignInstances(repeated);assert.equal(synced.modules[0].placementPlane,'xy');assert.equal(synced.modules[1].placementPlane,'yz');
const invalid=toSnapshot(work.comps,work.topo,1,{modules:work.modules});invalid.modules[0].placementPlane='bad';assert.equal(normalizeSnapshot(invalid),null);
console.log('placement planes passed');
for(const host of PLACEMENT_PLANES)for(const child of PLACEMENT_PLANES){
 const selected=placedFaceSelection(host,child);assert.ok(selected.error<1e-10);
 const box={min:{x:-20,y:-10,z:-1.5},max:{x:20,y:10,z:1.5}};
 const mate=solveFaceMate({...selected,hostBox:box,childBox:box});
 const h=orthogonalMatrix(placementFrame(host)),c=orthogonalMatrix(placementFrame(child));
 for(let col=0;col<3;col++)for(let row=0;row<3;row++)assert.ok(Math.abs([0,1,2].reduce((s,k)=>s+h[k*4+row]*mate.rotation[k][col],0)-c[col*4+row])<1e-10,'entering mating preserves the chosen world orientation');
 const w=structuredClone(work);w.modules[0].placementPlane=host;const axes=placedModuleAxes({...w,params:w.topo.params},'Source');assert.equal(placedFaceSelection(axes,child).error,selected.error);
}
console.log('all nine placement-to-mating direction pairs preserved');
const pose={translation:{x:12.25,y:-30.5,z:8.125},rotationDeg:{x:90,y:0,z:90}},poseBefore=structuredClone(pose);
const near=(a,b)=>{for(const k of ['x','y','z'])assert.ok(Math.abs(a[k]-b[k])<1e-9,`${k}: ${a[k]} vs ${b[k]}`);};
near(applyMatrix4(orthogonalMatrix(placementFrame('xy',pose)),{x:1,y:2,z:3}),{x:15.25,y:-29.5,z:10.125});
near(applyMatrix4(orthogonalMatrix(placementFrame('xz',pose)),{x:1,y:2,z:3}),{x:15.25,y:-32.5,z:9.125});
assert.deepEqual(pose,poseBefore);
const posed=structuredClone(work);delete posed.modules[0].placementPlane;posed.modules[0].placementPose=pose;
const original=structuredClone(posed),snap=toSnapshot(posed.comps,posed.topo,1,{modules:posed.modules}),envelope=storedProject(snap);
assert.ok(envelope.requires.includes('placement-pose-v1'));
const reopened=normalizeSnapshot(JSON.parse(JSON.stringify(envelope)));assert.deepEqual(reopened.modules[0].placementPose,pose);
assert.notEqual(reopened.modules[0].placementPose,pose);assert.deepEqual(posed,original);
assert.equal(planeOf(posed.comps,posed.modules,'Source'),'Source');
const children=buildOrthogonalChildren({comps:posed.comps,modules:posed.modules,params:posed.topo.params,inputs:{pts:{A:posed.comps[0].p1,B:posed.comps[0].p2}},mainModel:{},buildModel:i=>({points:i.pts})});
assert.equal(children.length,1);assert.deepEqual(children[0].matrix,orthogonalMatrix(placementFrame('xy',pose)));
const mounted=structuredClone(posed);mounted.modules[0].mount={to:{module:'Missing',output:'out'},ref:{x:0,y:0,a:0},home:{}};
assert.equal(orthogonalFrame(mounted.comps,mounted.modules,'Source',{},mounted.topo.params),null,'mounted members do not use their dormant free pose');assert.deepEqual(mounted.modules[0].placementPose,pose);
for(const invalidPose of [null,{}, {...pose,translation:{x:Infinity,y:0,z:0}}, {...pose,rotationDeg:{x:0,y:NaN,z:0}}, {...pose,translation:{x:1000001,y:0,z:0}}, {...pose,rotationDeg:{x:360001,y:0,z:0}}, {...pose,translation:{x:'1',y:0,z:0}}]){
 assert.equal(normalizePlacementPose(invalidPose),null);const bad=structuredClone(snap);bad.modules[0].placementPose=invalidPose;assert.equal(normalizeSnapshot(bad),null);
}
const legacy=structuredClone(work);delete legacy.modules[0].placementPlane;assert.equal(planeOf(legacy.comps,legacy.modules,'Source'),null);assert.equal(normalizeSnapshot(toSnapshot(legacy.comps,legacy.topo,1,{modules:legacy.modules})).modules[0].placementPose,undefined);
console.log('free placement pose validation, transforms and reopen passed');
for(const plane of PLACEMENT_PLANES){
 const pivot={x:105.25,y:-80.5,z:2.125},centered={translation:{x:0,y:0,z:0},rotationDeg:{x:23.5,y:-19.25,z:81.75},pivot},before=structuredClone(centered);
 const base=applyMatrix4(orthogonalMatrix(placementFrame(plane)),pivot);
 near(applyMatrix4(orthogonalMatrix(placementFrame(plane,centered)),pivot),base);
 centered.translation={x:12.5,y:-7.25,z:20.125};
 near(applyMatrix4(orthogonalMatrix(placementFrame(plane,centered)),pivot),Object.fromEntries(['x','y','z'].map(k=>[k,base[k]+centered.translation[k]])));
 const saved=structuredClone(snap);saved.modules[0].placementPose=centered;saved.modules[0].placementPlane=plane;
 const normalized=normalizeSnapshot(JSON.parse(JSON.stringify(storedProject(saved))));assert.deepEqual(normalized.modules[0].placementPose,centered);
 assert.notEqual(normalizePlacementPose(centered).pivot,centered.pivot);assert.deepEqual(centered.rotationDeg,before.rotationDeg);assert.deepEqual(centered.pivot,before.pivot);
}
for(const pivot of [null,{}, {x:NaN,y:0,z:0},{x:0,y:Infinity,z:0},{x:1000001,y:0,z:0},{x:'1',y:0,z:0}])assert.equal(normalizePlacementPose({...pose,pivot}),null);
console.log('optional local pivot preserves center in every plane with independent world translation and reopen');

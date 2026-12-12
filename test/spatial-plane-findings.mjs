import assert from 'node:assert/strict';
import {spatialPlaneFindings,groupMaterialFindings} from '../js/blocks/face-material-coverage.js';
const part=(id,z,x=0)=>({partId:id,geometry:{outlines:[[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}]],thicknessMm:3},pose:{matrix:[1,0,0,0,0,1,0,0,0,0,1,0,x,0,z,1]}});
const model={materialParts:[part('base',0),part('gear',19),part('jaw',38),part('overlap',1),part('touch',3)]};
const same=(a,b)=>({kind:'same-layer',parts:[a,b]});
assert.deepEqual(spatialPlaneFindings([same('gear','base')],model),[],'actual motor seating overrides a stale planar layer');
assert.deepEqual(spatialPlaneFindings([{kind:'hardware',parts:['base','gear','jaw']}],model),[],'a spacer between lower bodies cannot reach a plate above both');
assert.equal(spatialPlaneFindings([same('base','overlap')],model).length,1,'positive overlap remains a finding');
assert.deepEqual(spatialPlaneFindings([same('base','touch')],model),[],'face contact has no positive penetration');
assert.equal(spatialPlaneFindings([same('base','missing')],model).length,1,'unknown geometry never proves clearance');
const rotated=part('rotated',0,20);rotated.pose.matrix=[0,0,-1,0,0,1,0,0,1,0,0,0,20,0,0,1];
assert.deepEqual(spatialPlaneFindings([same('base','rotated')],{materialParts:[...model.materialParts,rotated]}),[],'world transform is used for perpendicular boards');
assert.equal(spatialPlaneFindings([{kind:'motor-body',parts:['base','gear']}],model).length,1,'unrelated checks retain their own semantics');
const bad=part('bad',0);bad.pose.matrix[12]=NaN;
assert.equal(spatialPlaneFindings([same('base','bad')],{materialParts:[...model.materialParts,bad]}).length,1);
console.log('planar findings: spatial separation, spacer span, contact, real overlap, rotated, missing/invalid geometry');
const raw=['screw','head','washer'].map(kind=>({partIds:['board','connection:A/'+kind],pickKeys:['board',kind]}));
const grouped=groupMaterialFindings(raw);assert.equal(grouped.length,1);assert.equal(grouped[0].contactPairs,3);assert.equal(grouped[0].pickKeys.length,4);
assert.equal(groupMaterialFindings([...raw,{partIds:['board','connection:B/screw'],pickKeys:['board','other']}]).length,2,'different fasteners remain distinct');
assert.equal(raw[0].contactPairs,undefined,'report grouping does not change raw validation');

const tilted=(id,d)=>{
 const p=part(id,0),k=Math.SQRT1_2;
 p.pose.matrix=[k,0,-k,0,0,1,0,0,k,0,k,0,d*k,0,d*k,1];
 return p;
};
const turntable={materialParts:[tilted('seat',0),tilted('arm',4),tilted('hit',2)]};
assert.deepEqual(spatialPlaneFindings([same('seat','arm'),same('seat','hit')],turntable),
 [same('seat','hit')],'rotating a stack preserves clearance and penetration');

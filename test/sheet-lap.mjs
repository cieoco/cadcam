import {lapCandidate} from '../js/blocks/sheet-lap.js';
import {makeSheet} from '../js/blocks/free-sheet.js';
const w={kind:'blocks',v:1,comps:[],params:{},modules:[],counter:2};
for(const n of [1,2]){
 const {comp,params}=makeSheet({n,origin:{x:0,y:0},lengthMm:n===1?119.5:79.5,heightMm:45,thicknessMm:3.2});
 comp.moduleId='M'+n;
 w.comps.push(comp);Object.assign(w.params,params);
 w.modules.push({id:comp.moduleId,name:'板'+n,base:comp.p1.id,outputs:[],mount:null});
}
const r=lapCandidate(w,'M1','M2',69.75,31.75,.15);
import assert from 'node:assert/strict';
import {validateFaceCandidate} from '../js/blocks/face-candidate.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {planDeleteParts} from '../js/blocks/delete-part.js';
import {detachAssembly} from '../js/blocks/mate-connect.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {buildNestedDxf,readDxf} from '../js/blocks/dxf-nest.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {dividerOutline} from '../js/plugins/box-maker/divider-geometry.js';

assert(r.ok,r.reason);
assert.equal((await validateFaceCandidate(r)).validation.status,'pass');
assert.deepEqual(r.placement.transform.translation,{x:69.75,y:0,z:-31.75});
const saved=storedProject(structuredClone(r.work));
assert(saved.requires.includes('sheet-v1'));
const loaded=normalizeSnapshot(JSON.parse(JSON.stringify(saved)));
assert(loaded);
for(const part of loaded.comps){
 const result=planDeleteParts(loaded,{part});
 assert(!result.ok && /拆下十字插接/.test(result.message));
}
const bad=structuredClone(saved);
bad.project.comps[1].boxPanel.settings.lap.upper=true;
assert.equal(normalizeSnapshot(bad),null);
const base={lengthMm:120,widthMm:80,heightMm:50,divider:{x:70,y:32,topGapMm:5,endGapMm:.25,thicknessMm:3.2,clearanceMm:.15}};
for(const [i,c] of loaded.comps.entries()){
 const ring=dividerOutline(base,i?'dividerShort':'dividerLong');
 assert.deepEqual(boxPanelGeometry(c).outlines[0],ring.map(p=>({...p,x:p.x+c.boxPanel.settings.lengthMm/2})));
}
for(const [x,y,g] of [[1,20,.15],[70,79,.15],[70,30,.9]])assert(!lapCandidate(w,'M1','M2',x,y,g).ok);
assert(w.comps.every(c=>!c.boxPanel.settings.lap));
const detached=detachAssembly(loaded.comps,loaded.modules,'M2',loaded.params,{});
assert(detached.ok&&detached.comps.every(c=>boxPanelGeometry(c).outlines[0].length===4));
assert(lapCandidate({...w,...detached},'M1','M2',50,24,.1).ok);
const files=work=>prepareScopedExport({...work,topo:work,fabrication:structuredClone(FABRICATION_DEFAULTS)},{scope:'assembly'},'dxf').files;
for(const [method,toolDiameterMm] of [['cnc',3.175],['cnc',2],['laser',3.175]]){
 const n=buildNestedDxf(files(loaded),{method,toolDiameterMm});
 assert.equal(n.parts.length,2);
 assert.equal(readDxf(n.text).entities.filter(e=>e.layer===(method==='cnc'?'CNC_ONLINE':'CUT')&&e.type==='LWPOLYLINE').length,2);
}
const thin=structuredClone(w);
for(const c of thin.comps)c.stock.thicknessMm=c.boxPanel.settings.thicknessMm=3;
assert.throws(()=>buildNestedDxf(files(lapCandidate(thin,'M1','M2',50,24,.15).work),{method:'cnc',toolDiameterMm:3.175}),/3\.15/);
console.log('PASS sheet-lap fit, persistence, detach/rejoin and DXF');

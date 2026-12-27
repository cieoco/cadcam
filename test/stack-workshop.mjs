import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './_harness.mjs';
import {storedProject,readStoredProject} from '../js/blocks/project-envelope.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {buildNestedDxf,readDxf} from '../js/blocks/dxf-nest.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {planHangChange,hangTargets} from '../js/plugins/box-maker/stack-plan.js';
import {buildBox} from '../js/plugins/box-maker/box-generator.js';
import {boxFile} from '../js/plugins/box-maker/box-files.js';

const envelope=JSON.parse(readFileSync(new URL('../examples/stackable-organizer.json',import.meta.url)));
const sample=readStoredProject(envelope);
const root=sample.comps.find(c=>c.boxPanel.role==='base');
assert.equal(sample.fabrication.cnc.toolDiameterMm,5);
assert.equal(sample.fabrication.cnc.stockThicknessMm,6);
assert.equal(sample.comps.length,12);
const single=buildBox({...root.boxPanel.settings,hangFaces:['front']}).work;
assert.match(boxFile(single,'dxf',{method:'cnc',toolDiameterMm:5}),/sheet=390x390/);
function verify(work,label){
 const stored=storedProject(work);
 assert(stored.requires.includes('box-stack-v1'));
 const saved=normalizeSnapshot(JSON.parse(JSON.stringify(stored)));
 assert(saved,label);
 assert.equal(saved.comps.length,work.comps.length);
 assert(saved.comps.every(c=>c.stock.thicknessMm===6));
 const source={...saved,topo:{params:saved.params,assemblyMembers:saved.modules.map(m=>m.id)}};
 const {files}=prepareScopedExport(source,{scope:'assembly'},'dxf');
 assert.equal(files.length,work.comps.length);
 for(const d of [5,3.175,2,0]){
  const nested=buildNestedDxf(files,{sheetW:390,sheetH:390,method:d?'cnc':'laser',toolDiameterMm:d||5});
  assert.equal(nested.fallback.length,0);
  assert.equal(nested.parts.length,work.comps.length);
  assert.equal(nested.sourceIds.length,work.comps.length);
  const paths=readDxf(nested.text).entities.filter(e=>e.layer===(d?'CNC_ONLINE':'CUT'));
  assert.equal(paths.length,work.comps.length,label+' outer profiles');
  const inner=readDxf(nested.text).entities.filter(e=>d?e.layer==='CNC_INNER_ONLINE':['WALL_HANG_SLOT','STACK_ADJUST_SLOT','STACK_GUIDE_HOLE'].includes(e.layer));
  assert.equal(inner.length,label==='D'?7:15,label+' slots and holes');
  if(d===5)console.log(label,nested.parts.length,'pieces',nested.sheets,'sheets',paths.length,'cuts');
 }
}
verify(sample,'03');
for(const type of ['A','B','C','D']){
 const work=type==='D'?single:sample;
 const rootPart=work.comps.find(c=>c.boxPanel.role==='base').id;
 const opts={rootPart,face:'front'};
 const slot=hangTargets(work,opts).find(s=>s.available);
 assert(slot);
 const r=await planHangChange(work,{...opts,action:'attach',type,col:slot.col,row:slot.row});
 assert(r.ok,r.reason);
 verify(r.work,type);
}

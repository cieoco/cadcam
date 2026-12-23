import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkedBox,BOX_DEFAULTS} from '../js/plugins/box-maker/box-generator.js';
import {FINGER_BOX_DEFAULTS} from '../js/plugins/box-maker/box-config.js';
import {boxLayout,boxFile} from '../js/plugins/box-maker/box-files.js';
import {readDxf,buildNestedDxf} from '../js/blocks/dxf-nest.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {gridIssues} from '../js/blocks/grid-rule.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {readStoredProject} from '../js/blocks/project-envelope.js';

const raw=JSON.parse(readFileSync(new URL('../examples/finger-organizer.json',import.meta.url)));
assert(raw.requires.includes('box-finger-v1'));
const sample=normalizeSnapshot(readStoredProject(raw));
assert.equal(sample.comps.length,5);
assert.equal(gridIssues(sample.comps,sample.params).length,0);
const cnc=toolDiameterMm=>({method:'cnc',toolDiameterMm});
const laser={method:'laser'};
for(const settings of [FINGER_BOX_DEFAULTS,{...FINGER_BOX_DEFAULTS,lengthMm:180,widthMm:110,heightMm:70}]){
 const {work}=await checkedBox(settings);
 const source={...work,assemblyMembers:work.modules.map(m=>m.id)};
 const {files}=prepareScopedExport(source,{scope:'assembly'},'dxf');
 assert.equal(files.length,5);
 const nominal=boxLayout(work);
 if(settings===FINGER_BOX_DEFAULTS)assert.deepEqual(sample.comps.map(c=>c.boxPanel),work.comps.map(c=>c.boxPanel));
 for(const options of [cnc(3.175),cnc(2),laser]){
  const isCnc=options.method==='cnc';
  const nested=buildNestedDxf(files,options);
  assert(nested.separate&&nested.gapMm>(options.toolDiameterMm||0));
  assert.equal(nested.fallback.length,0);
  for(const text of [nested.text,boxFile(work,'dxf',options)]){
   const {entities}=readDxf(text);
   const paths=entities.filter(e=>e.layer===(isCnc?'CNC_ONLINE':'CUT'));
   assert.equal(paths.length,5);
   assert(paths.every(e=>e.closed&&e.points.length>10));
   assert.equal(entities.filter(e=>e.layer==='PART_REF').length,isCnc?5:0);
   assert(!entities.some(e=>e.layer===(isCnc?'CUT':'CNC_ONLINE')));
  }
  console.log(settings.lengthMm,options,'five independent contours at both export entries');
 }
 const original=boxFile(work,'dxf',laser);
 assert.throws(()=>boxFile(work,'dxf',cnc(10)),/刀徑|避空/);
 assert.throws(()=>buildNestedDxf(files,{...laser,sheetW:30,sheetH:30}));
 assert.equal(boxFile(work,'dxf',laser),original);
 assert.deepEqual(boxLayout(work),nominal);
 assert.match(boxFile(work,'svg',laser),/NO KERF/);
 assert.match(boxFile(work,'svg',cnc(3.175)),/REFERENCE ONLY/);
}
const old=(await checkedBox(BOX_DEFAULTS)).work;
for(const [diameter,reason] of [[3.175,/3\.15.*2\.6/],[3,/螺母槽/],[2.4,/刀心路徑/]])
 assert.throws(()=>boxFile(old,'dxf',cnc(diameter)),reason);
for(const d of [2.2,2])assert.match(boxFile(old,'dxf',cnc(d)),/CNC_ONLINE/);

// 目錄中的真實七片作品必須可重開、整組匯出，且與同參數的盒體產生器相同。
const crossRaw=JSON.parse(readFileSync(new URL('../examples/cross-divider-box.json',import.meta.url)));
assert(crossRaw.requires.includes('box-divider-v1'));
const cross=normalizeSnapshot(readStoredProject(crossRaw));
assert.equal(cross.comps.length,7);
const crossSettings=cross.comps[0].boxPanel.settings;
assert.equal(crossSettings.thicknessMm,3);
assert.equal(crossSettings.divider.thicknessMm,3.2);
const crossBuilt=await checkedBox(crossSettings);
assert(crossBuilt.saveable);
assert.deepEqual(cross.comps.map(c=>c.boxPanel),crossBuilt.work.comps.map(c=>c.boxPanel));
const crossFiles=prepareScopedExport({...cross,topo:{params:cross.params},assemblyMembers:cross.modules.map(m=>m.id)},{scope:'assembly'},'dxf').files;
assert.equal(crossFiles.length,7);
for(const options of [cnc(3.175),cnc(2),laser]){
 const nested=buildNestedDxf(crossFiles,options);
 assert.equal(nested.fallback.length,0);
 assert.equal(readDxf(nested.text).entities.filter(e=>e.layer===(options.method==='cnc'?'CNC_ONLINE':'CUT')).length,7);
}
console.log('cross-divider-box catalog sample: seven independent CNC/laser contours');

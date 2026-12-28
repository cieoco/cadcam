import assert from 'node:assert/strict';
import {buildNestedDxf,readDxf} from '../js/blocks/dxf-nest.js';
import {dxfForFrameGeometry,inspectLinkExport} from '../js/blocks/exporters.js';
import {boxPanelGeometry,normalizeBoxSettings} from '../js/plugins/box-maker/box-contract.js';
import {GUIDE_SIZE,hangSlots} from '../js/plugins/box-maker/stack-geometry.js';

const roles=['base','front','back','left','right'];
const wallSettings=normalizeBoxSettings({lengthMm:120,widthMm:80,heightMm:50,thicknessMm:6,jointKind:'finger',stackSide:true});
assert.equal(wallSettings.thicknessMm,6);
const panel=(role,settings,rootPart='TestBox')=>({v:1,role,settings,rootPart});
const file=boxPanel=>{
 const comp={boxPanel};
 const name=boxPanel.rootPart+'_'+boxPanel.role;
 const geometry=inspectLinkExport(comp);
 assert.deepEqual(geometry,boxPanelGeometry(comp));
 return {name:name+'.dxf',text:dxfForFrameGeometry(geometry,name),boxPanel};
};

const guides=['GuideLeft','GuideRight'].map(id=>panel('guide',GUIDE_SIZE,id));
const stackFiles=[...['Lower','Upper'].flatMap(id=>roles.map(role=>panel(role,{...wallSettings,stackSide:id==='Lower'},id))),...guides].map(file);
const count=(nest,layer)=>readDxf(nest.text).entities.filter(e=>e.layer===layer).length;
const nest=(files,options)=>buildNestedDxf(files,{sheetW:390,sheetH:390,...options});
for(const toolDiameterMm of [2,3.175,5]){
 const cut=nest(stackFiles,{method:'cnc',toolDiameterMm});
 assert.equal(cut.parts.length,12);
 assert.ok(cut.sheets<=2);
 assert.deepEqual(cut.thicknesses,[6]);
 assert.deepEqual(cut.fallback,[]);
 assert.equal(count(cut,'INNER_REF'),8);
 assert.equal(count(cut,'CNC_INNER_ONLINE'),8);
 assert.equal(count(cut,'CNC_ONLINE'),12);
 const slots=readDxf(cut.text).entities.filter(e=>e.layer==='CNC_INNER_ONLINE'&&e.type==='LWPOLYLINE');
 assert.ok(slots.every(e=>e.points.filter(p=>p.b===1).length===2));
 const holes=readDxf(cut.text).entities.filter(e=>e.layer==='CNC_INNER_ONLINE'&&e.type==='CIRCLE');
 assert.ok(holes.every(e=>Math.abs(e.r-(6-toolDiameterMm)/2)<=0.0001));
}
assert.throws(()=>nest(stackFiles,{method:'cnc',toolDiameterMm:6}),/刀徑/);
const laser=nest(stackFiles,{method:'laser'});
assert.equal(count(laser,'CUT'),12);
assert.equal(count(laser,'STACK_ADJUST_SLOT'),4);
assert.equal(count(laser,'STACK_GUIDE_HOLE'),4);
assert.equal(count(laser,'CNC_INNER_ONLINE'),0);

const hangSettings=normalizeBoxSettings({...wallSettings,hangFaces:['front','left']});
assert.deepEqual(hangSlots(panel('front',hangSettings)).map(s=>[s.col,s.row]),[1,2,3,4,5,6,7].map(col=>[col,2]));
const slotCount=['front','left'].reduce((sum,role)=>sum+hangSlots(panel(role,hangSettings)).length,0);
const binSettings=normalizeBoxSettings({lengthMm:58,widthMm:60,heightMm:36,thicknessMm:6,jointKind:'finger',hangBin:true});
const hanging=[...roles.map(role=>panel(role,hangSettings)),panel('hangerA',{wallThicknessMm:6,thicknessMm:6},'HookA'),
 panel('hangerA',{wallThicknessMm:6,thicknessMm:6},'HookB'),panel('hangerC',{wallThicknessMm:6,thicknessMm:6},'HookC'),
 ...roles.map(role=>panel(role,binSettings,'Bin'))].map(file);
for(const toolDiameterMm of [2,3.175,5]){
 const cut=nest(hanging,{method:'cnc',toolDiameterMm});
 assert.equal(cut.parts.length,13);
 assert.equal(count(cut,'CNC_INNER_ONLINE'),slotCount+4);
 assert.equal(count(cut,'CNC_ONLINE'),13);
 const roundedTips=readDxf(cut.text).entities.filter(e=>e.layer==='CNC_ONLINE').flatMap(e=>e.points.filter(p=>p.b));
 assert.equal(roundedTips.length,6);
 assert(roundedTips.every(p=>Math.abs(p.b-Math.tan(Math.PI/8))<.0001));
 assert.deepEqual(cut.fallback,[]);
}
assert.equal(count(nest(hanging,{method:'laser'}),'WALL_HANG_SLOT'),slotCount);
assert.equal(count(nest(hanging,{method:'laser'}),'CUT'),13);
console.log('Stack cut and hanger cut passed.');

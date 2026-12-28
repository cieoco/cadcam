import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildNestedDxf} from '../js/blocks/dxf-nest.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {unmountModule} from '../js/blocks/module-operations.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject} from '../js/blocks/project-envelope.js';
import {boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {planBoxChange} from '../js/plugins/box-maker/box-operations.js';
import {hangAttachments,hangTargets,planHangChange,planStackChange} from '../js/plugins/box-maker/stack-plan.js';

const fixture=JSON.parse(await readFile(new URL('../examples/stackable-workshop.json',import.meta.url),'utf8'));
const saved=normalizeSnapshot(fixture.project);
assert.ok(saved);
assert.ok(storedProject(saved).requires.includes('box-stack-v1'));
const [lower,upper]=saved.comps.filter(c=>c.boxPanel?.role==='base');
const lowerRoot=lower.id,upperRoot=upper.id;
const stack={lowerRoot,upperRoot};
const front={rootPart:lowerRoot,face:'front'};
const part=(w,id)=>w.comps.find(c=>c.id===id);
const mod=(w,id)=>w.modules.find(m=>m.id===id);
const wall=(w,role)=>w.comps.find(c=>c.boxPanel?.rootPart===lowerRoot&&c.boxPanel.role===role);
const success=async(p)=>{const r=await p;assert.ok(r.ok,r.reason);return r.work;};
const failure=async(p,reason)=>{const r=await p;assert.equal(r.ok,false);assert.match(r.reason,reason);};
const guides=w=>w.comps.filter(c=>c.boxPanel?.role==='guide');

assert.equal(saved.modules.length,12);
assert.equal(saved.fabrication.cnc.toolDiameterMm,5);
assert.equal(saved.fabrication.cnc.stockThicknessMm,6);
assert.ok(saved.comps.every(c=>c.stock.material==='plywood'));
assert.equal(guides(saved).length,2);
const exportSource={...saved,topo:{params:saved.params},exportSettings:saved.fabrication.export};
const files=prepareScopedExport(exportSource,{scope:'assembly'},'dxf').files;
for(const method of ['cnc','laser']){
 const nested=buildNestedDxf(files,{method,sheetW:390,sheetH:390,toolDiameterMm:5,defaultThicknessMm:6});
 assert.equal(nested.parts.length,12);
 assert.equal(nested.sheets,2);
 assert.deepEqual(nested.fallback,[]);
}
assert.equal(mod(saved,upper.moduleId).mount.face.selection.gap,50);
assert.equal(mod(saved,upper.moduleId).mount.face.translation.z,56);
assert.equal(boxPanelGeometry(wall(saved,'left')).cutouts.filter(s=>s.layer==='STACK_ADJUST_SLOT').length,2);
await failure(planStackChange(saved,{...stack,action:'remove-guides'}),/提走/);
await failure(planStackChange(saved,{...stack,action:'stack'}),/兩層/);

const lifted=await success(planStackChange(saved,{...stack,action:'lift'}));
assert.equal(mod(lifted,upper.moduleId).mount,null);
assert.deepEqual(guides(lifted),guides(saved));
const [guide]=guides(saved);
assert.equal(unmountModule(saved.comps,saved.modules,guide.moduleId,saved.params).ok,false);
const oneRemoved=await success(planStackChange(lifted,{...stack,guideId:guide.id,action:'remove-guides'}));
assert.equal(guides(oneRemoved).filter(c=>mod(oneRemoved,c.moduleId).mount).length,1);
const cleared=await success(planStackChange(lifted,{...stack,action:'remove-guides'}));
assert.equal(boxPanelGeometry(wall(cleared,'left')).cutouts.length,0);
assert.ok(guides(cleared).every(c=>!mod(cleared,c.moduleId).mount));
const reguided=await success(planStackChange(cleared,{...stack,action:'attach-guides'}));
assert.deepEqual(guides(reguided),guides(lifted));
assert.equal(boxPanelGeometry(wall(reguided,'right')).cutouts.length,2);
await failure(planStackChange(reguided,{...stack,upperRoot:lowerRoot,action:'stack'}),/另外/);
const moved=await planBoxChange(cleared,{...upper.boxPanel.settings,widthMm:90},{rootPart:upperRoot});
assert.ok(moved.ok,moved.reason);
const mismatched=await success(planStackChange(moved.work,{...stack,action:'attach-guides'}));
await failure(planStackChange(mismatched,{...stack,action:'stack'}),/一致/);
const restacked=await success(planStackChange(reguided,{...stack,action:'stack'}));
assert.deepEqual(mod(restacked,upper.moduleId).mount,mod(saved,upper.moduleId).mount);

const slots=hangTargets(saved,front);
assert.deepEqual(slots.map(({col,row})=>[col,row]),Array.from({length:7},(_,i)=>[i+1,2]));
const attach=(w,options)=>planHangChange(w,{...front,action:'attach',col:1,row:2,...options});
const a=await success(attach(saved,{type:'A'}));
assert.equal(saved.modules.length,12);
const [hook]=hangAttachments(a);
assert.equal(hook.type,'A');
assert.equal(hook.col,1);
await failure(attach(a,{type:'C'}),/已有掛件/);
await failure(planHangChange(a,{...front,action:'configure',enabled:false}),/拔除/);
const shifted=await success(planHangChange(a,{action:'move',moduleId:hook.moduleId,col:2,row:2}));
assert.equal(hangAttachments(shifted)[0].col,2);
assert.equal(hangAttachments(normalizeSnapshot(storedProject(shifted).project))[0].col,2);
const removed=await success(planHangChange(shifted,{action:'remove',moduleId:hook.moduleId}));
assert.equal(hangAttachments(removed).length,0);
const disassembled=await success(planStackChange(removed,{...stack,action:'lift'}));
const guideFree=await success(planStackChange(disassembled,{...stack,action:'remove-guides'}));
const resized=await planBoxChange(guideFree,{...lower.boxPanel.settings,widthMm:90},{rootPart:lowerRoot});
assert.ok(resized.ok,resized.reason);
const refitted=await success(planStackChange(resized.work,{...stack,action:'attach-guides'}));
assert.equal(guides(refitted).filter(c=>mod(refitted,c.moduleId).mount).length,2);
assert.equal(hangTargets(removed,front).filter(s=>s.available).length,7);
const reattached=await success(attach(removed,{moduleId:hook.moduleId}));
assert.equal(reattached.modules.length,13);
assert.equal(hangAttachments(reattached)[0].col,1);

const b=await success(attach(saved,{type:'B',spacing:32}));
assert.deepEqual(hangAttachments(b).map(a=>a.col),[1,3]);
assert.equal(hangAttachments(await success(planHangChange(b,{action:'remove',moduleId:hangAttachments(b)[0].moduleId})))[0].col,3);
const c=await success(attach(saved,{type:'C'}));
assert.equal(hangAttachments(c)[0].type,'C');
const stackedBin=await success(attach(saved,{type:'D'}));
assert.equal(stackedBin.modules.length,17);
assert.equal(hangAttachments(stackedBin)[0].type,'D');

const fullDesigns={...saved,modules:[...saved.modules,...Array.from({length:14},(_,i)=>({id:`extraDesign${i}`}))]};
await failure(attach(fullDesigns,{type:'D'}),/16 件設計/);
const filler=Array.from({length:48},(_,i)=>({id:`extraPanel${i}`}));
const fullPanels={...saved,modules:[...saved.modules,...filler],comps:[...saved.comps,...filler.map(({id})=>({id,moduleId:id,boxPanel:lower.boxPanel}))]};
await failure(attach(fullPanels,{type:'D'}),/64 片/);

const single={...lifted,comps:lifted.comps.filter(c=>c.boxPanel?.rootPart===lowerRoot&&c.boxPanel.role!=='guide')};
single.modules=single.modules.filter(m=>single.comps.some(c=>c.moduleId===m.id));
const d=await success(attach(single,{type:'D'}));
assert.equal(d.modules.length,10);
assert.deepEqual(hangAttachments(d)[0].slots.map(s=>s.col),[1,5]);
const dModule=hangAttachments(d)[0].moduleId;
const dMoved=await success(planHangChange(d,{action:'move',moduleId:dModule,col:2,row:2}));
assert.deepEqual(hangAttachments(dMoved)[0].slots.map(s=>s.col),[2,6]);
await failure(planHangChange(dMoved,{action:'move',moduleId:dModule,col:5,row:2}),/沒有可用掛槽/);
assert.deepEqual(hangAttachments(dMoved)[0].slots.map(s=>s.col),[2,6]);
const dRemoved=await success(planHangChange(dMoved,{action:'remove',moduleId:dModule}));
assert.equal(hangAttachments(dRemoved).length,0);
assert.equal(dRemoved.modules.length,10);

// A neighbouring face uses its own local coordinates and keeps wall slots on removal.
for(const face of ['back','left','right']){
 const enabled=await success(planHangChange(single,{...front,face,action:'configure',enabled:true}));
 const slot=hangTargets(enabled,{...front,face}).find(s=>s.available);
 const hooked=await success(attach(enabled,{face,col:slot.col,row:slot.row}));
 assert.equal(hangAttachments(hooked)[0].face,face);
 assert.equal(hangAttachments(hooked)[0].slots[0].x,slot.x);
}
assert.equal(part(saved,lowerRoot).boxPanel.settings.hangFaces[0],'front');
console.log('PASS stack-plan: 03 stack and 03a A/B/C/D, save/reopen, bounds, lift, detach and reuse');

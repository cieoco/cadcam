// 多層抽屜櫃：淨空算式、整櫃干涉、抽屜行程、改櫃體尺寸、保存與三種加工。
import {readFileSync} from 'node:fs';
import {check,report} from './_harness.mjs';
const B='../js/plugins/box-maker/';
const G=await import(B+'cabinet-generator.js'),{cabinetFile}=await import(B+'cabinet-files.js'),{FINGER_BOX_DEFAULTS:D,BOX_DEFAULTS}=await import(B+'box-config.js');
const {normalizeBoxPanel}=await import(B+'box-contract.js'),{boxesInWork}=await import(B+'box-generator.js'),{planBoxChange}=await import(B+'box-operations.js');
const {buildFaceCandidate,validateFaceCandidate}=await import('../js/blocks/face-candidate.js');
const {storedProject,readStoredProject}=await import('../js/blocks/project-envelope.js'),{normalizeSnapshot}=await import('../js/blocks/schema.js');
const {prepareScopedExport}=await import('../js/blocks/export-scope.js'),{buildNestedDxf}=await import('../js/blocks/dxf-nest.js'),{FABRICATION_DEFAULTS}=await import('../js/blocks/fabrication-profile.js');
const {unmountModule}=await import('../js/blocks/module-operations.js');
const empty={kind:'blocks',v:1,counter:0,comps:[],modules:[],params:{},fabrication:structuredClone(FABRICATION_DEFAULTS)},s=G.cabinetFor([D]),o=G.cabinetOuter(s);
check('B126 D86 A53 推得櫃外 134 × 90 × 121',o.width===134&&o.depth===90&&o.height===121&&s.lengthMm===128&&s.heightMm===56);
check('行程上限 D−r = 56',G.drawerTravel(s,D)===56);
const made=await G.planCabinetChange(empty,s);
check('五片櫃體加兩個抽屜共 15 個設計，整櫃干涉通過',made.ok&&made.work.modules.length===15,made.reason);
const w=made.work,drawers=w.comps.filter(c=>c.boxPanel.role==='base'&&!G.isCabinet(c));
const st=(work,i)=>G.drawerState(work,drawers[i].moduleId),pose=(work,i)=>JSON.stringify(work.modules.find(m=>m.id===drawers[i].moduleId).mount);
check('兩層各有一個關著的抽屜',st(w,0).tier===1&&st(w,1).tier===2&&st(w,0).open===0&&st(w,1).max===56);
check('底板平放：櫃子站正，抽屜水平拉出',w.modules.find(m=>m.id===made.rootModule).placementPlane==='xy');
check('抽屜盒清單不含櫃體',boxesInWork(w).length===2&&G.cabinetsInWork(w).length===1);

for(const open of [28.5,56]){
  const r=await G.planDrawer(w,drawers[1].id,st(w,1).host.id,open);
  check(`第 2 層拉出 ${open}，第 1 層不動`,r.ok&&st(r.work,1).open===open&&pose(r.work,0)===pose(w,0)&&JSON.stringify(r.work.comps)===JSON.stringify(w.comps),r.reason);
}
for(const open of [57,-1,NaN])check(`行程 ${open} 拒絕`,!(await G.planDrawer(w,drawers[1].id,st(w,1).host.id,open)).ok);
// 必敗例：繞過淨空算式把抽屜往側板推 2 mm，材料檢查仍要抓到。
const m=w.modules.find(m=>m.id===drawers[0].moduleId),hit=buildFaceCandidate(w,{childId:m.id,reselect:true,hostEndpoint:{moduleId:m.mount.to.module,outputId:'panel',partId:st(w,0).host.id},childEndpoint:{partId:drawers[0].id},selection:{...m.mount.face.selection,offsetU:2}});
check('抽屜偏 2 mm 會被干涉檢查擋下',hit.ok&&(await validateFaceCandidate(hit)).validation.status==='fail');
check('兩抽屜不可放同一層',!(await G.planDrawer(w,drawers[1].id,st(w,0).host.id,0)).ok);

const {checkedMountAdjust}=await import('../js/blocks/mount-adjust.js');
for(const [offsetV,open] of [[-22,20],[-500,56],[50,0]]){
  const r=await checkedMountAdjust(w,drawers[1].moduleId,{offsetU:9,offsetV,quarterTurns:1});
  check(`直接拖到 ${offsetV}：只沿前後移動，停在 ${open}`,r.ok&&st(r.work,1).open===open&&pose(r.work,0)===pose(w,0),r.reason);
}
check('抽屜前板也對應同一個抽屜，櫃體板不算',G.drawerRoot(w,w.comps.find(c=>c.boxPanel.role==='front').moduleId)===drawers[0].moduleId&&G.drawerRoot(w,w.comps[1].moduleId)===null);

const opened=(await G.planDrawer(w,drawers[1].id,st(w,1).host.id,40)).work,root=made.rootPart;
const wide=await G.planCabinetChange(opened,{...s,lengthMm:140.5,widthMm:100},{rootPart:root});
check('改櫃寬保留抽屜與拉出量，不改抽屜尺寸',wide.ok&&st(wide.work,1).open===40&&JSON.stringify(wide.work.comps.filter(c=>!G.isCabinet(c)))===JSON.stringify(opened.comps.filter(c=>!G.isCabinet(c))),wide.reason);
const back=await G.planCabinetChange(wide.work,s,{rootPart:root});
check('改回原尺寸，櫃體與抽屜還原',back.ok&&JSON.stringify(back.work.comps)===JSON.stringify(opened.comps)&&JSON.stringify(back.work.modules)===JSON.stringify(opened.modules));
for(const [k,v,need] of [['lengthMm',120,'少 6 mm'],['heightMm',50,'少 3 mm'],['widthMm',80,'少 6 mm']]){const r=await G.planCabinetChange(w,{...s,[k]:v},{rootPart:root});check(`${k}=${v} 拒絕並說明${need}`,!r.ok&&r.reason.includes(need),r.reason);}
check('較深留櫃量縮小行程時，已拉出的抽屜退回上限',st((await G.planCabinetChange(opened,{...s,overlapMm:60},{rootPart:root})).work,1).open===26);
const outside=await planBoxChange(w,{...D,widthMm:90},{rootPart:drawers[0].id});
check('在櫃內的抽屜須先拆下才能改尺寸',!outside.ok&&/先拆下/.test(outside.reason));
const off=unmountModule(w.comps,w.modules,drawers[0].moduleId,w.params),loose={...w,...off};
const other=await G.planDrawer(loose,drawers[1].id,st(w,1).host.id,30);
check('拆下一個抽屜後，另一個仍可拉動',other.ok&&st(other.work,1).open===30,other.reason);
const again=await G.planDrawer(loose,drawers[0].id,st(w,0).host.id,0);
check('拆下後可放回原層，零件不增減',!G.drawerState(loose,drawers[0].moduleId)&&again.ok&&st(again.work,0).open===0&&again.work.comps.length===w.comps.length,again.reason);

const crowded=await G.planCabinetChange({...empty,modules:Array.from({length:14},(_,i)=>({id:'a'+i}))},s);
check('櫃體與兩個抽屜算三件，超過 16 件整筆拒絕',!crowded.ok&&/目前 14 件，還要加 3 件/.test(crowded.reason),crowded.reason);
const only=await G.planCabinetChange(empty,s,{drawer:null});
check('可只做五片櫃體',only.ok&&only.work.modules.length===5,only.reason);
check('M3 外伸盒不可當抽屜',!G.seatDrawer({...w,comps:w.comps.map(c=>c.id===drawers[0].id?{...c,boxPanel:{...c.boxPanel,settings:BOX_DEFAULTS}}:c)},drawers[0].id,st(w,0).host.id).ok);
check('櫃體角色與盒體角色不可混用',!normalizeBoxPanel({v:1,role:'front',rootPart:'x',settings:s})&&!normalizeBoxPanel({v:1,role:'shelf',rootPart:'x',settings:D})&&!normalizeBoxPanel({v:1,role:'shelf',rootPart:'x',settings:{...s,heightMm:5}}));

const stored=storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(opened))}),read=normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(stored))));
check('保存標記 box-cabinet-v1，重開保留拉出量',stored.requires.includes('box-cabinet-v1')&&st(read,1).open===40);

const files=work=>prepareScopedExport({...work,topo:{params:work.params},fabrication:structuredClone(FABRICATION_DEFAULTS)},{scope:'assembly'},'dxf').files;
const nest=(work,method,d)=>[()=>cabinetFile(work,{method,toolDiameterMm:d}),()=>buildNestedDxf(files(work),{method,toolDiameterMm:d})].map(f=>{try{return f();}catch(e){return {error:e.message};}});
check('3 mm 櫃板 3.15 槽配 3.175 刀，兩個出口都拒絕',nest(w,'cnc',3.175).every(r=>/櫃左側板.*3\.15 mm，差 0\.025/.test(r.error||'')));
for(const [method,d] of [['cnc',2],['laser']])check(`3 mm 櫃板 ${method}${d?' 2':''} 十五件獨立輪廓`,nest(w,method,d).every(r=>!r.error&&r.parts.length===15&&!r.parts.some(p=>p.fallbackReason)));
const thick=(await G.planCabinetChange(empty,G.cabinetFor([D],G.CABINET_GAPS,{thicknessMm:3.2}))).work;
check('3.2 mm 櫃板 3.35 槽配 3.175 刀通過，與 3 mm 抽屜分板',nest(thick,'cnc',3.175).every(r=>!r.error&&r.parts.length===15&&r.thicknesses.join()==='3,3.2'));

const sample=normalizeSnapshot(readStoredProject(JSON.parse(readFileSync(new URL('../examples/drawer-cabinet.json',import.meta.url)))));
check('目錄範例與生成器一致且可用 3.175 刀',JSON.stringify(sample.comps)===JSON.stringify(normalizeSnapshot(thick).comps)&&!nest(sample,'cnc',3.175).some(r=>r.error));
report('drawer-cabinet');

// 模組化工具架：共用接口、A／B 互換、占用與干涉、工具孔、改尺寸、保存與三種加工。
import {readFileSync} from 'node:fs';
import {check,report} from './_harness.mjs';
const B='../js/plugins/box-maker/';
const G=await import(B+'rack-generator.js'),R=await import(B+'rack-geometry.js'),{cabinetFile}=await import(B+'cabinet-files.js'),{FINGER_BOX_DEFAULTS:D}=await import(B+'box-config.js');
const {boxPanelGeometry,normalizeBoxPanel}=await import(B+'box-contract.js'),{boxesInWork}=await import(B+'box-generator.js');
const {unmountModule}=await import('../js/blocks/module-operations.js');
const {storedProject,readStoredProject}=await import('../js/blocks/project-envelope.js'),{normalizeSnapshot}=await import('../js/blocks/schema.js');
const {prepareScopedExport}=await import('../js/blocks/export-scope.js'),{buildNestedDxf,readDxf}=await import('../js/blocks/dxf-nest.js'),{FABRICATION_DEFAULTS}=await import('../js/blocks/fabrication-profile.js');
const empty={kind:'blocks',v:1,counter:0,comps:[],modules:[],params:{},fabrication:structuredClone(FABRICATION_DEFAULTS)};
const s=G.rackFor(D,{toolMm:8,toolCount:5}),made=await G.planRackChange(empty,s),w=made.work;
check('四片支架、兩片托板加收納盒共 11 個設計，整架干涉通過',made.ok&&w.modules.length===11,made.reason);
const of=(work,role,rack=0)=>work.comps.filter(c=>G.isRack(c)&&c.boxPanel.role===role)[rack],pos=(work,role,rack=0)=>G.plateState(work,of(work,role,rack).moduleId).index;
check('盒用托板在 A、工具托板在 B',pos(w,'carrier')===0&&pos(w,'tray')===1);
check('收納盒清單不含架體',boxesInWork(w).length===1&&G.racksInWork(w).length===1);
const outline=role=>JSON.stringify(boxPanelGeometry(of(w,role)).outlines);
check('兩種托板外形相同，只差工具孔',outline('carrier')===outline('tray')&&boxPanelGeometry(of(w,'carrier')).holes.length===0&&boxPanelGeometry(of(w,'tray')).holes.length===5);

const swapped=await G.planPlate(w,of(w,'tray').moduleId,0);
check('工具托板換到 A，盒用托板同時換到 B，收納盒跟著走',swapped.ok&&pos(swapped.work,'tray')===0&&pos(swapped.work,'carrier')===1&&G.rackBoxes(swapped.work,made.rootPart).length===1,swapped.reason);
check('換位不改任何板件輪廓或尺寸',swapped.ok&&JSON.stringify(swapped.work.comps)===JSON.stringify(w.comps));
const again=await G.planPlate(swapped.work,of(w,'carrier').moduleId,0);
check('再換一次回到原狀',again.ok&&pos(again.work,'carrier')===0&&pos(again.work,'tray')===1);
check('已在該位置不重做',!(await G.planPlate(w,of(w,'tray').moduleId,1)).ok);
const loose={...w,...unmountModule(w.comps,w.modules,of(w,'tray').moduleId,w.params)};
check('拆下工具托板後，不可插入已占用的 A 位',G.plateState(loose,of(w,'tray').moduleId).index===null&&/A 位已有「盒用托板」/.test((await G.planPlate(loose,of(w,'tray').moduleId,0)).reason));
const put=await G.planPlate(loose,of(w,'tray').moduleId,1);
check('放回空的 B 位，零件不增減',put.ok&&pos(put.work,'tray')===1&&put.work.comps.length===w.comps.length,put.reason);
const solo=await G.planPlate(loose,of(w,'carrier').moduleId,1);
check('另一位空著時只移動一片',solo.ok&&pos(solo.work,'carrier')===1&&pos(solo.work,'tray')===null,solo.reason);

// 必敗例：每格淨高小於盒高時，淨空算式先擋；繞過算式放進去，材料檢查也要抓到。
const low=await G.planRackChange(w,{...s,heightMm:50},{rootPart:made.rootPart});
check('淨高不足拒絕並說明少 3 mm',!low.ok&&/外高 53 mm.*少 3 mm/.test(low.reason),low.reason);
check('盒子過寬、過深也說明差值',/少 6 mm/.test(G.rackFit({...s,lengthMm:120},D))&&/少 /.test(G.rackFit({...s,widthMm:80},D)));
const resized=await G.planRackChange(loose,{...s,toolCount:3},{rootPart:made.rootPart});
check('拆下的工具托板仍可一起改尺寸，不會自動裝回',resized.ok&&pos(resized.work,'tray')===null&&boxPanelGeometry(of(resized.work,'tray')).holes.length===3,resized.reason);
// B 位上方沒有板，過高的盒子在 B 位放得下；換回 A 位會撞上托板。
const tall=structuredClone(swapped.work);for(const c of tall.comps)if(!G.isRack(c)&&c.boxPanel){c.boxPanel.settings.heightMm=60;if(c.boxPanel.role!=='base')c.stock.widthMm=63;}
const hit=G.movePlate(tall,of(w,'tray').moduleId,1);
check('過高的盒子換回 A 位時由材料檢查擋下',hit.ok&&!(await G.planPlate(tall,of(w,'tray').moduleId,1)).ok);

check('工具孔預設不開',G.rackFor(D).toolCount===0&&R.rackHoles(G.rackFor(D),'tray').length===0);
check('孔太密拒絕並說明留料',/工具孔留料 .*至少要 4 mm/.test(G.rackProblem({...s,toolMm:20,toolCount:6}))&&!normalizeBoxPanel({v:1,role:'tray',rootPart:'x',settings:{...s,toolMm:20,toolCount:6}}));
const holes=await G.planRackChange(swapped.work,{...s,toolMm:10,toolCount:3,lengthMm:140},{rootPart:made.rootPart});
check('改孔與架寬保留換過的位置，不改收納盒',holes.ok&&pos(holes.work,'tray')===0&&boxPanelGeometry(of(holes.work,'tray')).holes.length===3&&JSON.stringify(holes.work.comps.filter(c=>!G.isRack(c)))===JSON.stringify(w.comps.filter(c=>!G.isRack(c))),holes.reason);
const {inspectMountingChange}=await import('../js/blocks/mounting-review.js');
const more=await G.planRackChange(w,{...s,toolMm:12,toolCount:3},{rootPart:made.rootPart});
check('只改工具孔不會被當成固定孔位改變',(r=>r.ok&&!r.changes.length)(inspectMountingChange(normalizeSnapshot(w),normalizeSnapshot(more.work))));
const back=holes.ok&&await G.planRackChange(holes.work,s,{rootPart:made.rootPart});
check('改回原尺寸完全還原',back.ok&&JSON.stringify(back.work.comps)===JSON.stringify(w.comps)&&JSON.stringify(back.work.modules)===JSON.stringify(swapped.work.modules));

const one=await G.planRackChange(empty,s,{drawer:null}),two=await G.planRackChange(one.work,s,{drawer:null});
check('同作品可放兩組無盒工具架',two.ok&&two.work.modules.length===12&&G.racksInWork(two.work).length===2,two.reason);
const changed=await G.planPlate(two.work,of(two.work,'tray',1).moduleId,0);
check('兩組獨立：換第二組不影響第一組',changed.ok&&pos(changed.work,'tray',0)===1&&pos(changed.work,'tray',1)===0,changed.reason);
const pair=await G.planRackChange(w,s);
check('含收納盒的工具架也可放兩組（四件、22 片）',pair.ok&&pair.work.modules.length===22&&G.racksInWork(pair.work).length===2,pair.reason);
const crowd=await G.planRackChange({...empty,modules:Array.from({length:15},(_,i)=>({id:'a'+i}))},s);
check('超過 16 件整筆拒絕',!crowd.ok&&/目前 15 件，還要加 2 件/.test(crowd.reason),crowd.reason);

const stored=storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(swapped.work))}),read=normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(stored))));
check('保存標記 box-rack-v1，重開保留位置與工具孔',stored.requires.includes('box-rack-v1')&&pos(read,'tray')===0&&boxPanelGeometry(of(read,'tray')).holes.length===5);

const files=work=>prepareScopedExport({...work,topo:{params:work.params},fabrication:structuredClone(FABRICATION_DEFAULTS)},{scope:'assembly'},'dxf').files;
const nest=(work,method,d)=>[()=>cabinetFile(work,{method,toolDiameterMm:d}),()=>buildNestedDxf(files(work),{method,toolDiameterMm:d})].map(f=>{try{return f();}catch(e){return {error:e.message};}});
const tools=r=>readDxf(r.text).entities.filter(e=>e.type==='CIRCLE'&&Math.abs(e.r-4)<1e-6).length;
check('3 mm 架板 3.15 槽配 3.175 刀，兩個出口都拒絕',nest(w,'cnc',3.175).every(r=>/架左側板.*3\.15 mm，差 0\.025/.test(r.error||'')));
for(const [method,d] of [['cnc',2],['laser']]){const out=nest(w,method,d);check(`3 mm 架板 ${method} 十一件、工具孔 5 個`,out.every(r=>!r.error&&r.parts.length===11&&!r.parts.some(p=>p.fallbackReason)&&tools(r)===5),out.map(r=>r.error||tools(r)).join());}
const thick=(await G.planRackChange(empty,G.rackFor(D,{thicknessMm:3.2,toolMm:8,toolCount:5}))).work;
check('3.2 mm 架板配 3.175 刀通過，與 3 mm 收納盒分板',nest(thick,'cnc',3.175).every(r=>!r.error&&r.thicknesses.join()==='3,3.2'));
const tiny=(await G.planRackChange(empty,G.rackFor(D,{thicknessMm:3.2,toolMm:3,toolCount:5}))).work;
check('工具孔小於刀徑時拒絕',nest(tiny,'cnc',3.175).every(r=>/工具孔直徑 3 mm，小於刀徑/.test(r.error||'')),nest(tiny,'cnc',3.175)[1].error);
const sample=normalizeSnapshot(readStoredProject(JSON.parse(readFileSync(new URL('../examples/modular-tool-rack.json',import.meta.url)))));
check('目錄範例與生成器一致',JSON.stringify(sample.comps)===JSON.stringify(normalizeSnapshot(thick).comps));
report('tool-rack');

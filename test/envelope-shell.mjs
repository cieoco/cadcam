// 由外框剝殼：外形不超過外框、三種櫃形、分層與用途、抽屜跟著變、片數上限、保存與加工。
import {check,report} from './_harness.mjs';
const B='../js/plugins/box-maker/';
const G=await import(B+'shell-generator.js'),S=await import(B+'shell-geometry.js'),C=await import(B+'cabinet-generator.js'),{cabinetFile}=await import(B+'cabinet-files.js');
const {boxPanelGeometry,normalizeBoxPanel}=await import(B+'box-contract.js'),{boxesInWork}=await import(B+'box-generator.js'),{planBoxChange}=await import(B+'box-operations.js');
const {buildFaceCandidate,validateFaceCandidate}=await import('../js/blocks/face-candidate.js');
const {unmountModule}=await import('../js/blocks/module-operations.js'),{storedProject,readStoredProject}=await import('../js/blocks/project-envelope.js'),{normalizeSnapshot}=await import('../js/blocks/schema.js');
const {prepareScopedExport}=await import('../js/blocks/export-scope.js'),{buildNestedDxf}=await import('../js/blocks/dxf-nest.js'),{FABRICATION_DEFAULTS}=await import('../js/blocks/fabrication-profile.js');
const {slotCount}=await import('../js/blocks/module-slots.js');
const {candidateMaterialFaces}=await import('../js/blocks/face-candidate-view.js');
const empty={kind:'blocks',v:1,counter:0,comps:[],modules:[],params:{},fabrication:structuredClone(FABRICATION_DEFAULTS)};
const make=(open,uses,patch={},clears,source=empty,opts)=>{const o={...G.SHELL_DEFAULTS,...patch},sh=G.shellShape(open);return G.planShell(source,G.shellSettings(o,sh,clears||G.evenClears(o,sh,uses.length)),uses.map(u=>typeof u==='string'?{use:u}:u),opts);};
const sorted=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const cells=(work,root)=>G.shellCells(work,root),size=r=>{const p=candidateMaterialFaces(r.preview.model).flatMap(f=>f.rings.flat());return ['x','y','z'].map(k=>Math.round((Math.max(...p.map(q=>q[k]))-Math.min(...p.map(q=>q[k])))*1e4)/1e4).join('×');};

// 1 與既有抽屜櫃逐片比對
const made=await make(['front','back'],['drawer','drawer']),w=made.work,root=made.rootPart,cab=await C.planCabinetChange(empty,C.cabinetFor([{lengthMm:120,widthMm:80,heightMm:50,thicknessMm:3}]));
const rings=work=>work.comps.map(c=>{const q=boxPanelGeometry(c).outlines[0].map(p=>[p.x+0,p.y+0].map(v=>v.toFixed(5).replace('-0.00000','0.00000')).join()),i=q.indexOf([...q].sort()[0]);return [...q.slice(i),...q.slice(0,i)].join(' ');}).sort().join('\n');
check('134×90×121 前後通兩抽屜：十五片輪廓與抽屜櫃逐片相同',made.ok&&cab.ok&&w.comps.length===15&&rings(w)===rings(cab.work),made.reason);
check('抽屜外形 126×86×53、最多拉出 56',w.modules.map(m=>C.drawerState(w,m.id)).filter(Boolean).every(d=>d.max===56&&Object.values(C.drawerOuter(d.box.boxPanel.settings)).join()==='126,86,53'));
// 2 外形不超過外框
for(const [open,uses,patch] of [[['front','back'],['drawer','open','drawer'],{heightMm:180}],[['front','top'],['drawer','open'],{depthMm:100}],[['front'],['drawer','drawer'],{depthMm:100,thicknessMm:3.2}],[['front'],['open'],{widthMm:80.5,depthMm:60,heightMm:70}]]){
  const r=await make(open,uses,patch),o={...G.SHELL_DEFAULTS,...patch};
  check(`${G.shellShape(open).name}（${uses.length} 層）外形等於外框且無干涉`,r.ok&&size(r)===`${o.widthMm}×${o.depthMm}×${o.heightMm}`,r.reason||size(r));
}
const box=await planBoxChange(empty,G.shellBox(G.SHELL_DEFAULTS));
check('只拆頂面成為整理盒，外形等於外框',box.ok&&box.work.comps.length===5&&size(box)==='134×90×121',box.reason);
// 3 不支援的開面
for(const [open,word] of [[[],'拿不到'],[['back'],'改拆前面'],[['back','top'],'轉向'],[['front','back','top'],'歪斜'],[['left'],'先保留']]){const r=G.shellShape(open);check(`拆「${open.join('、')||'無'}」拒絕並給建議`,!r.ok&&r.reason.includes(word));}
// 4 片數與尺寸必敗例
const three3=await make(['front','back'],['drawer','drawer','drawer'],{heightMm:180});
check('三層三抽屜 21 片、四件可做',three3.ok&&three3.work.modules.length===21&&slotCount(three3.work.comps,three3.work.modules)===4&&size(three3)==='134×90×180',three3.reason);
const six=await make(['front'],Array(6).fill('drawer'),{heightMm:360,depthMm:100});
check('前開六層六抽屜 40 片、七件可做且無干涉',six.ok&&six.work.modules.length===40&&slotCount(six.work.comps,six.work.modules)===7,six.reason);
const saved=storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(six.work))}),reread=normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(saved))));
check('超過 16 片標記 module-groups-v1，重開一片不少',saved.requires.includes('module-groups-v1')&&reread.modules.length===40&&reread.comps.length===40&&cells(reread,six.rootPart).every(c=>c.use==='drawer'));
check('16 片以下不加標記，舊版仍可開啟',!storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(w))}).requires.includes('module-groups-v1'));
const more=await make(['front'],Array(6).fill('drawer'),{heightMm:360,depthMm:100},null,six.work);
check('第二座六抽屜櫃超過 64 片，拒絕並說明',!more.ok&&/最多 64 片，目前 40 片，還要加 40 片/.test(more.reason),more.reason);
const busy=await make(['front','back'],['drawer','drawer'],{},null,{...empty,modules:Array.from({length:14},(_,i)=>({id:'a'+i}))});
check('其他設計已占 14 件時拒絕',!busy.ok&&/目前 14 件，還要加 3 件/.test(busy.reason),busy.reason);
check('外框太窄說明抽屜少多少',/內寬只剩 .*少 6 mm/.test((await make(['front','back'],['drawer'],{widthMm:68,heightMm:60})).reason));
check('層太矮時拒絕',/每層淨高至少 15/.test((await make(['front','back'],['open','open','open'],{heightMm:50})).reason));
// 5 改尺寸：外框不變、抽屜跟著變
const edit=(work,patch,uses,open=['front','back'],clears)=>make(open,uses,patch,clears,work,{rootPart:root}),keep=(work=w)=>cells(work,root).map(c=>({use:c.use,boxId:c.boxId}));
const thick=await edit(w,{thicknessMm:3.2},keep());
check('改板厚外框不變，抽屜一起重算並列出新舊外形',thick.ok&&size(thick)==='134×90×121'&&thick.changes.length===2&&/126 × 86 × 53 → 125\.6 × 86 × 52\.7/.test(thick.changes[0]),thick.reason||thick.changes?.join());
const back=thick.ok&&await edit(thick.work,{},keep(thick.work));
check('改回原尺寸完全還原',back.ok&&JSON.stringify(back.work.comps)===JSON.stringify(w.comps)&&sorted(back.work.modules)===sorted(w.modules));
const uneven=await edit(w,{},keep(),undefined,[70,42]);
check('拖層線改淨高，兩抽屜各自跟著變、零件 ID 不變',uneven.ok&&cells(uneven.work,root).map(c=>c.clearMm).join()==='70,42'&&uneven.work.comps.map(c=>c.id).join()===w.comps.map(c=>c.id).join()&&size(uneven)==='134×90×121',uneven.reason);
const second=w.modules.find(m=>C.drawerState(w,m.id)?.tier===2),sd=C.drawerState(w,second.id),pulled=(await C.planDrawer(w,sd.box.id,sd.host.id,40)).work;
const wide=await edit(pulled,{widthMm:150},keep(pulled));
check('改外寬保留拉出量',wide.ok&&cells(wide.work,root)[1].open===40&&C.drawerState(wide.work,second.id).max===56,wide.reason);
// 6 用途與層數
const opened=await edit(w,{},keep().map((c,i)=>i?{use:'open',boxId:c.boxId}:c));
check('一層改為開放，移除該抽屜 5 片並列出',opened.ok&&opened.work.comps.length===10&&/移除抽屜「抽屜 2・底板」/.test(opened.changes.join()),opened.reason);
const again=opened.ok&&await edit(opened.work,{},keep(opened.work).map(c=>({...c,use:'drawer'})));
check('再改回抽屜，共 15 片且無殘留參數',again.ok&&again.work.comps.length===15&&Object.keys(again.work.params).filter(k=>k!=='theta').length===15,again.reason);
const three=await edit(w,{heightMm:180},[...keep(),{use:'open'}]);
check('加一層成三層 16 片',three.ok&&three.work.comps.length===16&&cells(three.work,root).length===3,three.reason);
const two=three.ok&&await edit(three.work,{},keep(three.work).slice(0,2));
check('移除該層回到 15 片',two.ok&&two.work.comps.length===15&&JSON.stringify(two.work.modules.map(m=>m.id).sort())===JSON.stringify(w.modules.map(m=>m.id).sort()),two.reason);
const closed=await edit(opened.work,{depthMm:100},keep(opened.work),['front']);
check('裝回後面成為前開櫃，多一片背板',closed.ok&&closed.work.comps.length===11&&size(closed)==='134×100×121',closed.reason);
const reopened=closed.ok&&await edit(closed.work,{},keep(closed.work));
check('再拆後面，背板與其參數一起移除',reopened.ok&&reopened.work.comps.length===10&&!reopened.work.comps.some(c=>G.isShell(c)&&c.boxPanel.role==='back')&&reopened.work.modules.length===10,reopened.reason);
// 7 自訂抽屜與拆下的抽屜
const customWork=structuredClone(w);for(const c of customWork.comps)if(c.boxPanel.rootPart===sd.box.id){c.boxPanel.settings.heightMm=40;if(c.boxPanel.role!=='base')c.stock.widthMm=43;}
const custom=normalizeSnapshot(customWork),cu=cells(custom,root);
check('單獨改過的抽屜辨識為自訂',cu[1].custom===true&&cu[0].custom===false);
const grow=await edit(custom,{widthMm:150},keep(custom));
check('自訂抽屜不跟著變，另一個照常重算',grow.ok&&grow.changes.length===1&&grow.work.comps.find(c=>c.id===sd.box.id).boxPanel.settings.lengthMm===120,grow.reason);
const small=await edit(custom,{widthMm:120},keep(custom));
check('自訂抽屜放不下時說明差值',!small.ok&&/您改過的抽屜.*少 12 mm/.test(small.reason),small.reason);
const loose={...w,...unmountModule(w.comps,w.modules,second.id,w.params)},lc=cells(loose,root),resized=await edit(loose,{widthMm:150},keep(loose));
check('拆下的抽屜保留不動，也不自動裝回',lc[1].use==='open'&&resized.ok&&resized.work.comps.length===15&&!resized.work.modules.find(m=>m.id===second.id).mount&&resized.work.comps.find(c=>c.id===sd.box.id).boxPanel.settings.lengthMm===120,resized.reason);
const put=await C.planDrawer(loose,sd.box.id,sd.host.id,0);
check('可放回原層',put.ok&&cells(put.work,root)[1].use==='drawer',put.reason);
// 左右分格
const D={use:'drawer'},O={use:'open'},grid=(open,cells,cols,patch={},source=empty,opts)=>{const o={...G.SHELL_DEFAULTS,widthMm:300,depthMm:150,heightMm:cells.length*70,...patch},sh=G.shellShape(open);return G.planShell(source,G.shellSettings(o,sh,G.evenClears(o,sh,cells.length),cells.map((c,i)=>cols?.[i]||G.evenCols(o,c.cols?.length||1))),cells,opts);};
const two2=await grid(['front'],[{cols:[D,O]},{cols:[O,D]}]);
check('上下對齊的隔板共用一道槽，外形等於外框且無干涉',two2.ok&&size(two2)==='300×150×140'&&two2.work.modules.length===18&&S.shellPlateSlots(two2.preview.settings,'shelf1').length===1,two2.reason);
const mix=await grid(['front','back'],[{cols:[D,D,O]},D,{cols:[O,D]}],[null,null,[80,211]]),states=w=>w.modules.map(m=>C.drawerState(w,m.id)).filter(Boolean);
check('三格、整層、不等寬兩格可混用',mix.ok&&states(mix.work).map(d=>`${d.tier}-${d.column}`).join()==='1-1,1-2,2-1,3-2',mix.reason);
check('抽屜寬依各格推算',states(mix.work).map(d=>C.drawerOuter(d.box.boxPanel.settings).B).map(v=>+v.toFixed(2)).join()==='94,94,292,209');
const mroot=mix.rootPart,right=states(mix.work)[3],slide=await C.planDrawer(mix.work,right.box.id,right.host.id,30);
check('拉出右格抽屜仍留在右格，其他不動',slide.ok&&(d=>d[3].open===30&&d[3].column===2&&d.slice(0,3).every(v=>v.open===0))(states(slide.work)),slide.reason);
const {checkedMountAdjust}=await import('../js/blocks/mount-adjust.js'),dragged=await checkedMountAdjust(mix.work,right.box.moduleId,{offsetU:-99,offsetV:-999});
check('3D 直接拖動不會跑到別格，停在行程上限',dragged.ok&&states(dragged.work)[3].column===2&&states(dragged.work)[3].open===right.max,dragged.reason);
const near=await grid(['front'],[{cols:[O,O]},{cols:[O,O]}],[[140,151],[145,146]]);
check('上下層隔板太近時說明差距',!near.ok&&/只差 5 mm.*錯開至少 11\.15 mm/.test(near.reason),near.reason);
check('格子太窄放不下抽屜時說明是哪一格',/第 1 層右格的抽屜內寬只剩/.test((await grid(['front'],[{cols:[O,D]}],[[230,61]])).reason));
const wallWork=structuredClone(two2.work),wm=wallWork.modules.find(m=>/隔板/.test(m.name)),bent=buildFaceCandidate(wallWork,{childId:wm.id,reselect:true,hostEndpoint:{moduleId:wm.mount.to.module,outputId:'panel',partId:wallWork.comps.find(c=>c.moduleId===wm.mount.to.module).id},childEndpoint:{partId:wallWork.comps.find(c=>c.moduleId===wm.id).id},selection:{...wm.mount.face.selection,offsetU:wm.mount.face.selection.offsetU+2}});
check('隔板偏離槽口 2 mm 會被干涉檢查擋下',bent.ok&&(await validateFaceCandidate(bent)).validation.status==='fail');
const gc=G.shellCells(two2.work,two2.rootPart).map(c=>({cols:c.cols.map(({use,boxId})=>({use,boxId}))})),merged=await grid(['front'],[{cols:[gc[0].cols[0]]},gc[1]],null,{},two2.work,{rootPart:two2.rootPart});
check('取消分格移除隔板，留下的抽屜變成整層寬',merged.ok&&merged.work.modules.length===17&&C.drawerOuter(states(merged.work).find(d=>d.tier===1).box.boxPanel.settings).B===292,merged.reason);
const undoSplit=merged.ok&&await grid(['front'],[{cols:[{use:'drawer',boxId:gc[0].cols[0].boxId},O]},gc[1]],null,{},merged.work,{rootPart:two2.rootPart});
check('再分回兩格，抽屜 ID 不變且無殘留參數',undoSplit.ok&&undoSplit.work.modules.length===18&&Object.keys(undoSplit.work.params).filter(k=>k!=='theta').length===18&&states(undoSplit.work).map(d=>d.box.id).sort().join()===states(two2.work).map(d=>d.box.id).sort().join(),undoSplit.reason);
const gs=storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(mix.work))}),gr=normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(gs))));
check('分格作品標記 box-shell-cols-v1，重開保留各格',gs.requires.includes('box-shell-cols-v1')&&JSON.stringify(cells(gr,mroot).map(c=>c.cols.map(v=>[v.widthMm,v.use])))===JSON.stringify(cells(mix.work,mroot).map(c=>c.cols.map(v=>[v.widthMm,v.use]))));
check('沒有分格的作品不加標記',!storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(w))}).requires.includes('box-shell-cols-v1'));

// 8 保存與加工
const stored=storedProject({kind:'blocks',v:1,...normalizeSnapshot(structuredClone(uneven.work))}),read=normalizeSnapshot(readStoredProject(JSON.parse(JSON.stringify(stored))));
check('保存標記 box-shell-v1，重開保留外框與各層',stored.requires.includes('box-shell-v1')&&cells(read,root).map(c=>c.clearMm+c.use).join()==='70drawer,42drawer');
check('盒體清單不含外框櫃體，角色不可混用',boxesInWork(w).length===2&&!normalizeBoxPanel({v:1,role:'back',rootPart:'x',settings:w.comps[0].boxPanel.settings})&&!normalizeBoxPanel({v:1,role:'shelf2',rootPart:'x',settings:w.comps[0].boxPanel.settings}));
const files=work=>prepareScopedExport({...work,topo:{params:work.params},fabrication:structuredClone(FABRICATION_DEFAULTS)},{scope:'assembly'},'dxf').files;
const nest=(work,method,d)=>[()=>cabinetFile(work,{method,toolDiameterMm:d}),()=>buildNestedDxf(files(work),{method,toolDiameterMm:d})].map(f=>{try{return f();}catch(e){return {error:e.message};}});
const framed=(await make(['front'],['drawer','drawer'],{depthMm:100})).work,framed32=(await make(['front'],['drawer','drawer'],{depthMm:100,thicknessMm:3.2})).work;
check('3.15 槽配 3.175 刀，兩個出口都拒絕',nest(framed,'cnc',3.175).every(r=>/左側板.*3\.15 mm，差 0\.025/.test(r.error||'')));
for(const [method,d] of [['cnc',2],['laser']])check(`前開櫃 ${method} 十六件`,nest(framed,method,d).every(r=>!r.error&&r.parts.length===16&&!r.parts.some(p=>p.fallbackReason)));
for(const [method,d,want] of [['cnc',2,true],['laser',undefined,true],['cnc',3.175,false]])check(`分格櫃 ${method} ${d||''} 兩個出口一致`,nest(mix.work,method,d).every(r=>want?!r.error&&r.parts.length===29&&!r.parts.some(p=>p.fallbackReason):/3\.15 mm/.test(r.error||'')),nest(mix.work,method,d).map(r=>r.error||'').join());
check('3.2 mm 板配 3.175 刀通過',nest(framed32,'cnc',3.175).every(r=>!r.error&&r.parts.length===16),nest(framed32,'cnc',3.175)[0].error);
report('envelope-shell');

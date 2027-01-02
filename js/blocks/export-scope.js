import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {actuatorMountSettings} from './fabrication-profile.js';
import {compsInFocus,ROOT_TAB} from './design-focus.js';
import {assemblyWork,assemblyFamily} from './assembly-membership.js';
import {machineComps,machineModules} from './assembly-roles.js';
import {machineFrameComps,machineMounts,moduleFrameExports,moduleFrameNodes,splitFrameMounts} from './assembly.js';
import {frameConnectorNodes} from './model.js';
import {deriveMotorMounts} from './build-plan-core.js';
import {buildPartGeometryCatalog} from './part-geometry.js';
import {usesFaceExport,faceFileExportData} from './face-export-core.js';
import {withWorldAdapterNodes,withAdapterNodes} from './orthogonal-joint.js';
import {memberStockWarnings} from './member-stock.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';
import {syringeManufacturing,syringeFiles} from './syringe-manufacturing.js';
import {cncWarnings} from './cnc-check.js';
import * as Ex from './exporters.js';

// Selection changes file membership, never the source work or its connections.
export function resolveExportScope(source,{scope='design',focus=ROOT_TAB,selectedId=null}={}) {
  const {comps,modules,topo}=source;
  let targets,context;
  if(scope==='assembly') {
    const active=assemblyWork(comps,modules,topo);
    context={comps:machineComps(active.comps,active.modules),modules:machineModules(active.modules)};
    targets=context.comps;
  } else {
    let owner=focus;
    if(scope==='selected') {
      const selected=comps.find(c=>c.id===selectedId);
      if(!selected)throw Error('請先在畫布點選桿件、板件、齒輪或齒條。');
      owner=modules.some(m=>m.id===selected.moduleId)?selected.moduleId:ROOT_TAB;
      targets=[selected];
    } else if(scope==='design')targets=compsInFocus(comps,modules,owner);
    else throw Error('未知的匯出範圍。');
    const family=new Set(assemblyFamily(modules,owner));
    context={comps:comps.filter(c=>family.has(modules.some(m=>m.id===c.moduleId)?c.moduleId:ROOT_TAB)),modules:modules.filter(m=>family.has(m.id))};
  }
  if(!targets.length)throw Error('這個範圍沒有零件。');
  return {context,targets,scope};
}

import {axlePurchases} from './axle-set.js';
export function prepareScopedExport(source,options,format) {
  if(!['svg','dxf'].includes(format))throw Error('不支援的格式');
  const work=structuredClone(source),{context,targets,scope}=resolveExportScope(work,options);
  // Keep cross-design pin references when exporting only one design.
  if(work.modules.some(m=>m.mount?.face?.selection.pin))context.comps=Ex.machinedComps(context.comps,work.modules,work.topo.params);
  const targetIds=new Set(targets.map(c=>c.id)),files=[],warnings=[],notices=[],cncList=[],hardware=[];
  for(const item of axlePurchases({comps:targets,modules:work.modules})){
    hardware.push({...item,label:item.name+' × '+item.qty+'，'+item.note});
  }
  for(const c of targets)if(c.axleSet?.hub){
    const note='法蘭座對角 '+c.axleSet.pitch+' mm 為照片推算，請先量實物孔距再加工。';
    warnings.push(note);
    notices.push(note);
  }
  const seats=planActuatorPlateHoles({...context,params:work.topo.params,fabrication:work.fabrication},{assembly:true});
  if(!seats.ok)throw Error(seats.message);
  const blocked=new Set((seats.issues||[]).map(i=>i.hostId));
  context.comps=seats.comps;
  // Keep the assembly context for drilled plates. Their two fixed datum
  // points locate the face and do not by themselves request machining.
  if(context.modules.some(m=>m.mount?.face)){
    const drilled=c=>c.standardBlank?.kind==='plate'&&c.holes?.some(h=>h.manufactured);
    if(context.comps.some(drilled)){
      const parts=Ex.machinedComps(context.comps,context.modules,work.topo.params);
      context.comps=context.comps.map((c,i)=>drilled(c)?parts[i]:c);
    }
  }
  for(const i of seats.issues||[])if(targetIds.has(i.hostId)){const label=targets.find(c=>c.id===i.hostId)?.name||i.hostId;const message=`未輸出 ${label}：加工待修正，${i.message}`;warnings.push(message);notices.push(message);}
  const emit=(text,name,mime,ids=[])=>{if(scope!=='selected'||ids.some(id=>targetIds.has(id)))files.push({text,name,mime,sourceIds:ids});};
  if(context.comps.some(c=>c.motorType==='n20')){const note=work.fabrication?.drive?.n20Spec===1?'N20特定前端雙孔座與3 mm軸輪轂試作：小孔需另鑽；螺絲牙深、軸向間隙及實物待核對。':'N20 僅通用模擬：固定支架、軸接頭與配對孔尚未提供；中心孔為一般參考孔，製作前須核對。';warnings.push(note);notices.push(note);}
  if(context.comps.some(c=>c.type==='syringe')) {
    const plan=syringeManufacturing(context.comps,work.topo.params,work.fabrication,{modules:context.modules});
    const selected=scope==='selected'?plan.parts.filter(p=>targetIds.has(p.id)||p.sourceIds?.some(id=>targetIds.has(id))||plan.syringes.some(s=>targetIds.has(s.id)&&p.id.startsWith(s.id+'-'))):plan.parts;
    files.push(...syringeFiles({...plan,parts:selected},format).map(f=>({...f,mime:format==='svg'?'image/svg+xml':'application/dxf'})));
    hardware.push(...(plan.hardware||[]));warnings.push(...plan.warnings,...(plan.cncWarnings||[]));cncList.push(...(plan.cncWarnings||[]));notices.push(...plan.warnings);
  } else {
    const scoped={...work,...context},params=work.topo.params;
    let data;
    if(usesFaceExport(scoped))data=faceFileExportData(scoped,{theta:0});
    else {
      const settings={...work.exportSettings,drive:work.fabrication?.drive||FABRICATION_DEFAULTS.drive};
      // 標準件只輸出用到的孔（含模組輸出點等跨零件參照）；所有檔案與 CNC 檢查用同一份。
      const mc={...context,comps:Ex.machinedComps(context.comps,context.modules,params)};
      const mounts=machineMounts(deriveMotorMounts(mc.comps).map(m=>({...m,settings:actuatorMountSettings(work.fabrication,m.kind)})),mc.comps,mc.modules);
      const catalog=buildPartGeometryCatalog({...mc,params,fabrication:work.fabrication,exportSettings:settings,mounts});
      const extras=catalog.extras,split=splitFrameMounts(Ex.splitMountsByHost(mc.comps,mounts).free,mc.comps,mc.modules);
      data={...mc,params,settings,mounts,extras,points:catalog.homePoints,frames:[
        {name:'frame',nodes:withWorldAdapterNodes(frameConnectorNodes(machineFrameComps(mc.comps,mc.modules)),extras),mounts:split.world},
        ...moduleFrameExports(mc.comps,mc.modules,params).map(e=>({name:e.fileBase,nodes:withAdapterNodes(e.moduleId,moduleFrameNodes(e,frameConnectorNodes(e.comps)),extras),mounts:split.byModule[e.moduleId]||[]}))]};
    }
    const stockWarnings=memberStockWarnings(targets,data.settings);
    if(stockWarnings.length)throw Error(stockWarnings[0]);
    Ex.assertAdapterFeatures(data.extras);
    // Keep dependencies for geometry (e.g. a rack's pinion), then filter actual files.
    const collect=(text,name,mime,ids)=>{if(ids.some(id=>targetIds.has(id)))emit(text,name,mime,ids);};
    (format==='svg'?Ex.exportLinksAsSvg:Ex.exportLinksAsDxf)(data.comps,data.points,data.params,data.settings,data.mounts,data.extras,collect);
    const fileParts=new Set(files.map(f=>f.name.slice(0,-4)));
    const cncParts=Ex.cncPartsForExport(data.comps,data.points,data.params,data.settings,data.mounts,data.extras).filter(p=>fileParts.has(p.name));
    if(scope!=='selected') {
      const frameOwners=new Map(moduleFrameExports(data.comps,data.modules,data.params).map(e=>[e.fileBase,new Set(e.comps.map(c=>c.id))]));
      frameOwners.set('frame',new Set(machineFrameComps(data.comps,data.modules).map(c=>c.id)));
      for(const frame of data.frames)if([...frameOwners.get(frame.name)||[]].some(id=>targetIds.has(id))) {
        (format==='svg'?Ex.exportFrameAsSvg:Ex.exportFrameAsDxf)(frame.nodes,data.settings,frame.mounts,frame.name,emit);
        warnings.push(...Ex.frameExportWarnings(frame.nodes,data.settings,frame.mounts));
        const geometry=Ex.inspectFrameExport(frame.nodes,data.settings,frame.mounts);
        if(geometry)cncParts.push({name:frame.name,holes:geometry.holes,cutouts:geometry.cutouts});
      }
    }
    cncList.push(...cncWarnings(cncParts,work.fabrication?.cnc||FABRICATION_DEFAULTS.cnc));warnings.push(...cncList);
    const skipped=targets.filter(c=>!['anchor','bar','triangle','gear','rack'].includes(c.type)&&!['sprocket','chain'].includes(c.kind));   // 鏈輪與鏈條是買現成的，不出板材檔也不提醒
    if(skipped.length){const notice=`未提供獨立板材檔：${skipped.map(c=>c.id).join('、')}`;warnings.push(notice);notices.push(notice);}
  }
  for(let i=files.length-1;i>=0;i--)if(files[i].sourceIds?.some(id=>blocked.has(id)))files.splice(i,1);
  if(!files.length)throw Error(warnings.filter(w=>w.startsWith('未輸出 ')).join(' ')||'這個範圍沒有可匯出的板材零件；請選板身，不是接點。');
  if(new Set(files.map(f=>f.name)).size!==files.length)throw Error('零件檔名重複，請調整零件名稱後再匯出。');
  for(const file of files){
    const panel=context.comps.find(c=>c.boxPanel&&file.sourceIds?.includes(c.id))?.boxPanel;
    if(panel)file.boxPanel=panel;
    // 錯誤訊息用設計名稱稱呼板件，不用內部 id。
    const owner=panel&&context.comps.find(c=>c.boxPanel===panel)?.moduleId,label=work.modules.find(m=>m.id===owner)?.name;
    if(label)file.label=label;
  }
  if(files.some(f=>f.boxPanel))notices.push('逐件檔為原尺寸輪廓，未補切縫。CNC 加工請選合併銑削檢查刀徑與避空。');
  // cncWarnings 另列一份，供合併 CNC 排版顯示；逐件輸出內容不變。
  return {files,warnings:[...new Set(warnings)],notices,scope,hardware,cncWarnings:[...new Set(cncList)]};
}

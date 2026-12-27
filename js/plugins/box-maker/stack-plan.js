import {buildFaceCandidate,faceCandidateModel} from '../../blocks/face-candidate.js';
import {COMPOSITE_MAX_MODULES,instantiateComposite,unmountModule} from '../../blocks/module-operations.js';
import {boxPanelSize,FINGER_BOX_DEFAULTS} from './box-config.js';
import {planBoxChange} from './box-operations.js';
import {GUIDE_SIZE,HANG_ROLES,HANG_THICKNESS,WALL_ROLES,hangSlots} from './stack-geometry.js';

const fail=reason=>({ok:false,reason});
const mod=(work,id)=>work.modules?.find(m=>m.id===id);
const base=(work,id)=>work.comps.find(c=>c.id===id&&c.boxPanel?.role==='base');
const panels=(work,id)=>work.comps.filter(c=>c.boxPanel?.rootPart===id&&['base',...WALL_ROLES].includes(c.boxPanel.role));
const wall=(work,id,role)=>panels(work,id).find(c=>c.boxPanel.role===role);
const guides=(work,id)=>work.comps.filter(c=>c.boxPanel?.role==='guide'&&c.boxPanel.rootPart===id);
const isBox=c=>c?.boxPanel.settings.jointKind==='finger'&&!c.boxPanel.settings.hangBin;
const near=(a,b)=>Math.abs(a-b)<1e-6;
const selection=(hostFace,childFace,values={})=>({hostFace,childFace,alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,...values});

function draft(source){
 const work=structuredClone({...source,modules:source.modules || [],params:source.topo?.params || source.params || {}});
 if(!work.assemblyMembers&&Array.isArray(work.topo?.assemblyMembers))work.assemblyMembers=work.topo.assemblyMembers;
 delete work.topo;
 return work;
}

function mate(work,host,child,selected,reselect=false){
 const placed=buildFaceCandidate(work,{childId:child.moduleId,hostEndpoint:{moduleId:host.moduleId,partId:host.id},childEndpoint:{partId:child.id},selection:selected,reselect});
 return placed.ok?{ok:true,work:draft(placed.work),placement:placed.placement}:placed;
}

async function checkMaterials(work,parts){
 const {checkMaterialInterference}=await import('../../blocks/material-interference.js');
 const scene=faceCandidateModel({work:{...work,topo:{params:work.params,assemblyMembers:work.assemblyMembers}}});
 if(!scene.solveValidity?.valid)return fail('無法驗證組立姿態。');
 const material=checkMaterialInterference(scene.model);
 const blocked=material.findings?.some(f=>f.partIds?.some(id=>parts.has(id)))||
  material.coverage?.notSupported?.some(f=>parts.has(f.partId));
 return blocked?fail('移動路徑或落座位置會干涉，請選其他格位。'):{ok:true};
}

async function checkHangPath(work,host,child,final){
 const parts=new Set([child.id]);
 if(hangerType(child)==='D')for(const c of work.comps)if(c.boxPanel?.rootPart===child.id)parts.add(c.id);
 const checked=await checkMaterials(work,parts);
 if(!checked.ok)return checked;
 // Scan vertical seating plus the critical crossings of the blade and wall faces.
 const depth=host.boxPanel.settings.thicknessMm;
 for(const [lift,pull] of [[2,0],[4,0],[4,depth/2],[4,depth],[4,depth+4.2]]){
  const raised={...final,offsetV:final.offsetV-lift};
  if(final.faceRelations){
   raised.faceRelations=final.faceRelations.map(r=>({...r,offsetMm:r.offsetMm+pull}));
  }else raised.gap+=pull;
  const result=mate(work,host,child,raised,true);
  if(!result.ok)return result;
  const pass=await checkMaterials(result.work,parts);
  if(!pass.ok)return pass;
 }
 return {ok:true};
}
function appendPanel(work,identity,name,boxPanel,color){
 const {length,width}=boxPanelSize(boxPanel);
 const id=identity,p1={id:id+'A',type:'fixed',x:0,y:0},p2={id:id+'B',type:'fixed',x:length,y:0},lenParam=id+'Length';
 const comp={id,type:'bar',moduleId:id,p1,p2,lenParam,fixedLen:true,frameSeparate:true,color,boxPanel,stock:{widthMm:width,thicknessMm:boxPanel.settings.thicknessMm,material:'plywood'}};
 const module={id,name,base:p1.id,outputs:[{id:'panel',name,at:p1.id,body:{kind:'bar',id}}],mount:null};
 const tokens=new Set();
 (function visit(value){if(typeof value==='string')tokens.add(value);else if(value&&typeof value==='object')Object.values(value).forEach(visit);})(work);
 const place={x:Math.max(0,...work.comps.flatMap(c=>[c.p1?.x,c.p2?.x].filter(Number.isFinite)))+36,y:0};
 const added=instantiateComposite({comps:[comp],modules:[module],params:{[lenParam]:length}},{counter:work.counter,existingTokens:tokens,place});
 work.comps.push(...added.comps);work.modules.push(...added.modules);Object.assign(work.params,added.params);work.counter=added.counter;
 if(work.assemblyMembers)work.assemblyMembers.push(added.modules[0].id);
 return added.comps[0];
}

function detach(work,child){
 const result=unmountModule(work.comps,work.modules,child.moduleId,work.params);
 return result.ok?{ok:true,work:{...work,comps:result.comps,modules:result.modules}}:fail('找不到原接合，請重新選擇。');
}

function changeWallFeature(work,rootPart,key,value,roles){
 for(const part of work.comps){
  if(part.boxPanel?.rootPart!==rootPart||!roles.includes(part.boxPanel.role))continue;
  const settings=part.boxPanel.settings;
  if(value)settings[key]=value;
  else delete settings[key];
 }
}

function parentBox(work,child){
 const mounted=mod(work,child.moduleId)?.mount;
 return work.comps.find(c=>c.moduleId===mounted?.to?.module&&c.boxPanel?.role==='base');
}

function stackedOn(work,lower){
 return work.comps.filter(c=>c.boxPanel?.role==='base'&&isBox(c)&&parentBox(work,c)?.id===lower.id);
}

function verifiedStackMate(work,lower,upper){
 const mount=mod(work,upper.moduleId)?.mount,settings=lower.boxPanel.settings,s=mount?.face?.selection,rotation=mount?.face?.rotation;
 return mount?.to?.module===lower.moduleId&&s?.hostFace==='top'&&s.childFace==='bottom'&&
  near(s.gap,settings.heightMm)&&s.alignU===0&&s.alignV===0&&near(s.offsetU,0)&&near(s.offsetV,0)&&
  rotation?.every((row,i)=>row.every((n,j)=>near(n,Number(i===j))));
}

async function checkStackFit(work,lower,upper){
 const parts=new Set(work.comps.filter(c=>c.boxPanel?.rootPart===upper.id).map(c=>c.id));
 for(const hanger of hangAttachments(work,upper.id)){
  parts.add(hanger.part.id);
  if(hanger.type==='D')for(const c of work.comps)if(c.boxPanel?.rootPart===hanger.part.id)parts.add(c.id);
 }
 for(const height of [0,4,12,18]){
  const placed=mate(work,lower,upper,selection('top','bottom',{gap:lower.boxPanel.settings.heightMm+height}),true);
  if(!placed.ok)return placed;
  const pass=await checkMaterials(placed.work,parts);
  if(!pass.ok)return fail('上盒提放路徑或承托位置有材料干涉。');
 }
 return {ok:true};
}
export async function planStackChange(source,{action,lowerRoot,upperRoot,guideId}={}){
 let work=draft(source);
 const lower=base(work,lowerRoot),upper=base(work,upperRoot);
 if(!isBox(lower)||!near(lower.boxPanel.settings.thicknessMm,6)||panels(work,lowerRoot).length!==5)return fail('請選擇完整的 6 mm 指接榫下盒。');
 const ls=lower.boxPanel.settings;
 const sideWalls=['left','right'].map(role=>wall(work,lowerRoot,role));
 const attached=guides(work,lowerRoot).filter(c=>sideWalls.some(w=>mod(work,c.moduleId)?.mount?.to?.module===w.moduleId));
 if(action==='attach-guides'){
  if(attached.length===2)return fail('兩片定位板已裝上。');
  if(mod(work,lower.moduleId)?.mount)return fail('請先解除下盒的外部接合。');
  const detached=guides(work,lowerRoot).filter(c=>!mod(work,c.moduleId)?.mount);
  if(work.modules.length+Math.max(0,2-attached.length-detached.length)>COMPOSITE_MAX_MODULES)return fail('定位板超出作品的 16 件上限。');
  for(const host of sideWalls){
   if(attached.some(c=>mod(work,c.moduleId)?.mount?.to?.module===host.moduleId))continue;
   const hang=hangAttachments(work,lowerRoot).some(v=>v.face===host.boxPanel.role&&v.slots.some(slot=>Math.abs(slot.x-boxPanelSize(host.boxPanel).length/2)<31&&slot.y>boxPanelSize(host.boxPanel).width/2-30));
   if(hang)return fail('定位板與已安裝的掛件相交，請先移開掛件。');
   const guide=detached.shift() || appendPanel(work,'StackGuide','跨層定位板',{v:1,role:'guide',rootPart:lowerRoot,settings:{...GUIDE_SIZE}},'#81ac75');
   const placed=mate(work,host,guide,selection('bottom','top',{offsetV:-(ls.heightMm+ls.thicknessMm)/2,gap:.25}));
   if(!placed.ok)return placed;
   work=placed.work;
   changeWallFeature(work,lowerRoot,'stackSide',true,[host.boxPanel.role]);
  }
  return {ok:true,work};
 }
 if(action==='remove-guides'){
  if(stackedOn(work,lower).length)return fail('請先提走上盒，再解除定位板。');
  const selected=guideId?attached.filter(c=>c.id===guideId||c.moduleId===guideId):attached;
  if(!selected.length)return fail('這個盒體沒有指定的已接合定位板。');
  for(const guide of selected){
   const result=detach(work,guide);
   if(!result.ok)return result;
   work=result.work;
  }
  return {ok:true,work};
 }
 if(action==='lift'){
  if(!upper||!verifiedStackMate(work,lower,upper))return fail('找不到此上盒的垂直堆疊接合。');
  const sweep=stackSweep(work,lower,upper);
  if(!sweep.ok)return sweep;
  const fit=await checkStackFit(work,lower,upper);
  return fit.ok?detach(work,upper):fit;
 }
 if(action!=='stack')return fail('請選擇堆疊、提起上盒或定位板操作。');
 if(!isBox(upper)||upper===lower||panels(work,upperRoot).length!==5)return fail('請另外選擇完整的指接榫上盒。');
 if(mod(work,lower.moduleId)?.mount||mod(work,upper.moduleId)?.mount||stackedOn(work,lower).length||stackedOn(work,upper).length||guides(work,upperRoot).some(c=>mod(work,c.moduleId)?.mount))return fail('只支援兩層，且兩盒在堆放前須獨立，上盒不可帶定位板。');
 if(attached.length!==2)return fail('請先裝好下盒的兩片定位板。');
 const us=upper.boxPanel.settings;
 if(!['lengthMm','widthMm','thicknessMm'].every(k=>near(ls[k],us[k])))return fail('上下盒的外長、外寬與壁厚須一致。');
 const sweep=stackSweep(work,lower,upper);
 if(!sweep.ok)return sweep;
 const fit=await checkStackFit(work,lower,upper);
 return fit.ok?mate(work,lower,upper,selection('top','bottom',{gap:ls.heightMm})):fit;
}

function hangerType(part){
 const role=part.boxPanel?.role;
 if(HANG_ROLES.includes(role))return role.at(-1);
 if(role==='base'&&part.boxPanel.settings.hangBin)return 'D';
}

function accessoryAnchor(part){
 if(hangerType(part)==='D'){
  const settings=part.boxPanel.settings;
  return {seatY:settings.heightMm+settings.thicknessMm/2-6,span:settings.lengthMm+settings.thicknessMm};
 }
 // The mount surface is centred on the full outline, from y=-14 to y=6.
 return {seatY:4,span:0};
}

export function hangAttachments(work,rootPart){
 return work.comps.flatMap(part=>{
  const type=hangerType(part),mount=mod(work,part.moduleId)?.mount;
  if(!type||!mount?.face)return [];
  const host=work.comps.find(c=>c.moduleId===mount.to.module&&WALL_ROLES.includes(c.boxPanel?.role));
  if(!host||rootPart!==undefined&&host.boxPanel.rootPart!==rootPart)return [];
  const {offsetU,offsetV,hostFace}=mount.face.selection;
  if(hostFace!=='bottom')return [];
  const {seatY,span}=accessoryAnchor(part),center=boxPanelSize(host.boxPanel).length/2+offsetU,y=-offsetV+seatY+4;
  const slots=hangSlots(host.boxPanel).filter(slot=>near(slot.y,y)&&[center-span/2,center+span/2].some(x=>near(x,slot.x)));
  if(slots.length!==(span?2:1))return [];
  const {col,row}=slots[0];
  return [{moduleId:part.moduleId,rootPart:host.boxPanel.rootPart,face:host.boxPanel.role,type,col,row,slots,part}];
 });
}

function hangsOnWall(work,host){
 return hangAttachments(work,host.boxPanel.rootPart).filter(a=>a.face===host.boxPanel.role);
}

function blockedSlot(work,host,slot){
 const p=host.boxPanel.settings,d=p.divider;
 if(p.stackSide&&Math.abs(slot.x-boxPanelSize(host.boxPanel).length/2)<28&&slot.y>boxPanelSize(host.boxPanel).width/2-24)return '掛件的裝拆路徑與定位板相交。';
 if(d){
  const distance=['front','back'].includes(host.boxPanel.role)?d.x:d.y;
  // A divider can only reach this wall if its end clearance is inside the hook's back reach.
  const length=boxPanelSize(host.boxPanel).length;
  const x=host.boxPanel.role==='front'||host.boxPanel.role==='right'?distance+p.thicknessMm:length-distance-p.thicknessMm;
  if(d.endGapMm<4.2&&Math.abs(slot.x-x)<(d.thicknessMm+HANG_THICKNESS)/2&&slot.y<p.heightMm/2-(d.topGapMm || 0)+4)return '掛件背扣會碰到十字隔板。';
 }
 return '';
}

export function hangTargets(work,{rootPart,face}={}){
 const host=wall(work,rootPart,face);
 if(!host)return [];
 const occupied=hangsOnWall(work,host);
 return hangSlots(host.boxPanel).map(slot=>{
  const holder=occupied.find(a=>a.slots.some(s=>s.col===slot.col&&s.row===slot.row));
  const reason=blockedSlot(work,host,slot)||(holder?'這個插槽已有掛件。':'');
  return {...slot,available:!reason,reason,moduleId:holder?.moduleId};
 });
}

function stackSweep(work,lower,upper){
 const h=lower.boxPanel.settings.heightMm+lower.boxPanel.settings.thicknessMm;
 const lowerHangers=hangAttachments(work,lower.id),upperHangers=hangAttachments(work,upper.id);
 for(const top of upperHangers){
  const upperPanel=wall(work,upper.id,top.face),upperHeight=boxPanelSize(upperPanel.boxPanel).width;
  const topY=h+upperHeight/2+top.slots[0].y-4;
  const lowY=topY-(top.type==='D'?upper.boxPanel.settings.thicknessMm+25:14);
  const minX=Math.min(...top.slots.map(s=>s.x))-3,maxX=Math.max(...top.slots.map(s=>s.x))+3;
  if(['left','right'].includes(top.face)&&minX<boxPanelSize(upperPanel.boxPanel).length/2+24&&maxX>boxPanelSize(upperPanel.boxPanel).length/2-24&&lowY<h+18)return fail('上盒掛件會在垂直提放時碰到下盒定位板。');
  for(const bottom of lowerHangers.filter(a=>a.face===top.face)){
   const lo=Math.min(...bottom.slots.map(s=>s.x))-3,hi=Math.max(...bottom.slots.map(s=>s.x))+3;
   if(minX<hi&&maxX>lo&&lowY<h/2+bottom.slots[0].y+6)return fail('兩層掛件的垂直提放路徑重疊。');
  }
 }
 return {ok:true};
}

export async function planHangChange(source,{action,rootPart,face,type='A',col,row,spacing=32,moduleId,enabled}={}){
 let work=draft(source);
 const current=hangAttachments(work).find(a=>a.moduleId===moduleId);
 let existing=moduleId&&work.comps.find(c=>c.moduleId===moduleId&&hangerType(c));
 if(action==='remove'){
  if(!current)return fail('請選擇已掛上的掛件。');
  const host=wall(work,current.rootPart,current.face);
  const pass=await checkHangPath(work,host,current.part,mod(work,moduleId).mount.face.selection);
  return pass.ok?detach(work,current.part):pass;
 }
 if(action==='configure'){
  const host=wall(work,rootPart,face);
  if(!host||typeof enabled!=='boolean'||!isBox(base(work,rootPart))||!near(host.boxPanel.settings.thicknessMm,6))return fail('請選擇 6 mm 指接榫盒的立面。');
  if(!enabled&&hangsOnWall(work,host).length)return fail('請先拔除這面的掛件。');
  const settings=base(work,rootPart).boxPanel.settings;
  const faces=WALL_ROLES.filter(role=>role===face?enabled:settings.hangFaces?.includes(role));
  changeWallFeature(work,rootPart,'hangFaces',faces.length?faces:null,['base',...WALL_ROLES,'dividerLong','dividerShort']);
  if(enabled&&!hangSlots(wall(work,rootPart,face).boxPanel).length)return fail('這面牆沒有足夠留料可開掛槽。');
  return {ok:true,work};
 }
 if(!['attach','move'].includes(action)||moduleId&&!existing||action==='move'&&!current||action==='attach'&&current)return fail('請選擇可安裝或可移動的掛件。');
 if(existing&&mod(work,existing.moduleId)?.mount&&!current)return fail('掛件已在其他位置接合，請先解除。');
 if(current){
  rootPart??=current.rootPart;face??=current.face;
  const oldHost=wall(work,current.rootPart,current.face);
  const pass=await checkHangPath(work,oldHost,current.part,mod(work,moduleId).mount.face.selection);
  if(!pass.ok)return pass;
 }
 const host=wall(work,rootPart,face),container=base(work,rootPart);
 if(!host||!isBox(container)||!host.boxPanel.settings.hangFaces?.includes(face))return fail('請先在盒體立面啟用掛槽。');
 if(existing)type=hangerType(existing);
 if(!['A','B','C','D'].includes(type)||!Number.isInteger(col)||!Number.isInteger(row)||col<1||row<1)return fail('請選擇有效的列、行與掛件型式。');
 const distance=type==='D'?64:spacing;
 if(type==='B'&&(!Number.isInteger(distance)||distance<16||distance%16))return fail('雙掛鉤間距須為 16 mm 的正整數倍。');
 const columns=[col,...(['B','D'].includes(type)?[col+distance/16]:[])];
 const targets=hangTargets(work,{rootPart,face});
 const slots=columns.map(c=>targets.find(s=>s.col===c&&s.row===row));
 if(slots.some(s=>!s))return fail('指定格位沒有可用掛槽，請調整列、行或間距。');
 if(slots.some(s=>!s.available&&(s.moduleId!==moduleId||!s.moduleId)))return fail(slots.find(s=>!s.available&&(s.moduleId!==moduleId||!s.moduleId)).reason);
 const count=existing?0:type==='D'?5:type==='B'?2:1;
 if(work.modules.length+count>COMPOSITE_MAX_MODULES)return fail('加入掛件後會超過作品的 16 件上限。需要 '+count+' 件，剩餘 '+(COMPOSITE_MAX_MODULES-work.modules.length)+' 件。'+(type==='D'?'請改在單盒試用。':''));
 if(type==='D'&&!existing){
  const bin=await planBoxChange(work,{...FINGER_BOX_DEFAULTS,lengthMm:58,widthMm:60,heightMm:36,thicknessMm:HANG_THICKNESS,hangBin:true,wallThicknessMm:host.boxPanel.settings.thicknessMm});
  if(!bin.ok)return bin;
  work=bin.work;
  existing=base(work,bin.rootPart);
  mod(work,existing.moduleId).name='掛式收納盒';
  for(const c of work.comps)if(c.boxPanel?.rootPart===existing.id)c.stock.material='plywood';
 }
 for(const here of type==='B'?slots:[slots[0]]){
  const child=existing || appendPanel(work,'WallHanger',type==='C'?'加長掛鉤':'單掛鉤',{v:1,role:type==='C'?'hangerC':'hangerA',rootPart,
   settings:{thicknessMm:HANG_THICKNESS,wallThicknessMm:host.boxPanel.settings.thicknessMm}},'#86ae79');
  const found=hangerType(child),anchor=accessoryAnchor(child);
  const center=found==='D'?(slots[0].x+slots[1].x)/2:here.x;
  const offsetU=center-boxPanelSize(host.boxPanel).length/2,offsetV=-(here.y-4-anchor.seatY);
  const local=found==='D'?selection('bottom','back',{offsetU,offsetV,gap:.1}):selection('bottom','left',{offsetU,offsetV,quarterTurns:1,
   faceRelations:[{kind:'mate',hostFaces:['bottom'],childFaces:['left'],offsetMm:-host.boxPanel.settings.thicknessMm-4.1}]});
  const placed=mate(work,host,child,local,!!current);
  if(!placed.ok)return placed;
  const pass=await checkHangPath(placed.work,host,child,local);
  if(!pass.ok)return pass;
  work=placed.work;
 }
 let lower=container,upper=stackedOn(work,container)[0];
 if(!upper&&parentBox(work,container)){upper=container;lower=parentBox(work,container);}
 const sweep=upper?stackSweep(work,lower,upper):{ok:true};
 return sweep.ok?{ok:true,work}:sweep;
}

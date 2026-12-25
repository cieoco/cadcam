/** 模組化工具架：四片支架、盒用托板（可載整理盒）與工具托板。A／B 位共用同一接口。 */
import {boxPanelSize,normalizeBoxSettings,FINGER_BOX_DEFAULTS} from './box-config.js';
import {RACK_NAMES} from './cabinet-names.js';
import {RACK_ROLES,normalizeRack,rackSize,rackHeight,rackLevels,rackHoleWeb} from './rack-geometry.js';
import {buildBox,boxRoles} from './box-generator.js';
import {drawerOuter} from './cabinet-generator.js';
import {checkConnected} from './connected-check.js';
import {buildFaceCandidate} from '../../blocks/face-candidate.js';
import {instantiateComposite,COMPOSITE_MAX_MODULES} from '../../blocks/module-operations.js';

export {RACK_NAMES};
export const RACK_PLATES=Object.freeze(['carrier','tray']),RACK_POSITIONS=Object.freeze(['A','B']);
const FRAME=RACK_ROLES.filter(r=>!RACK_PLATES.includes(r)),fixed=v=>Math.round(v*1e6)/1e6,fmt=v=>Number(v.toFixed(2)),fail=reason=>({ok:false,reason});
export const isRack=c=>c?.boxPanel?.settings?.jointKind==='rack';
export function rackFor(box=FINGER_BOX_DEFAULTS,{thicknessMm=3,clearanceMm=.15,toolMm=8,toolCount=0}={}){
 const {B,D,A}=drawerOuter(box);
 return {jointKind:'rack',lengthMm:fixed(B+2),widthMm:Math.ceil(D+thicknessMm+clearanceMm+2),heightMm:fixed(A+3),thicknessMm,clearanceMm,toolMm,toolCount};
}
export const rackOuter=s=>({width:fixed(s.lengthMm+2*s.thicknessMm),depth:s.widthMm,height:fixed(rackHeight(s))});
export function rackProblem(s){
 if(normalizeRack(s))return '';
 if(Number.isInteger(s.toolCount)&&s.toolCount>0&&s.toolMm>=3&&s.toolMm<=40&&rackHoleWeb(s)<4)return `工具孔留料 ${fmt(rackHoleWeb(s))} mm，至少要 4 mm。請減少孔數、縮小孔徑或加大架子。`;
 return '請輸入有效尺寸：架內寬 62–410、深 60–420、每格淨高 28–130、板厚 2.5–3.5、插槽總間隙 0–0.5、工具孔直徑 3–40 mm、孔數 0–20。';
}
/** 盒子放不進架子時說明方向與差值。 */
export function rackFit(s,box){
 const {B,D,A}=drawerOuter(box),depth=rackSize(s,'carrier').width;
 for(const [name,need,have] of [['寬',B,s.lengthMm],['高',A,s.heightMm],['深',D,depth]])if(need>have+1e-6)return `收納盒外${name} ${fmt(need)} mm，架內${name==='高'?'每格淨高':name==='深'?'托板深':name} ${fmt(have)} mm，少 ${fmt(need-have)} mm。請加大架子，收納盒不會自動縮小。`;
 return '';
}
function join(work,child,host,selection){
 const r=buildFaceCandidate(work,{childId:child.moduleId,hostEndpoint:{moduleId:host.moduleId,outputId:'panel',partId:host.id},childEndpoint:{partId:child.id},selection:{alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,...selection}});
 return r.ok?{...r,work:{...r.work}}:r;
}
const into=(h,c,t)=>[{kind:'mate',hostFaces:[h],childFaces:[c],offsetMm:-t}];
/** 托板插入左側板的 A（0）或 B（1）位；兩位只差高度。 */
function plateSelection(s,index){
 return {hostFace:'top',childFace:'left',offsetU:-fixed((s.widthMm-rackSize(s,'carrier').width)/2),offsetV:fixed(rackLevels(s)[index]),quarterTurns:2,faceRelations:into('top','left',s.thicknessMm)};
}
const rackParts=(work,root)=>work.comps.filter(c=>isRack(c)&&c.boxPanel.rootPart===root);
/** 托板目前的位置；拆下或移動過就回 index=null。 */
export function plateState(work,moduleId){
 const plate=work.comps.find(c=>c.moduleId===moduleId&&isRack(c)&&RACK_PLATES.includes(c.boxPanel.role));if(!plate)return null;
 const parts=rackParts(work,plate.boxPanel.rootPart),left=parts.find(c=>c.boxPanel.role==='left'),mount=work.modules.find(m=>m.id===moduleId)?.mount;
 if(!left)return null;
 const at=m=>m?.to.module===left.moduleId&&m.face?rackLevels(left.boxPanel.settings).findIndex(z=>Math.abs(m.face.selection.offsetV-z)<1e-4):-1;
 const others=parts.filter(c=>c!==plate&&RACK_PLATES.includes(c.boxPanel.role)).map(c=>({plate:c,index:at(work.modules.find(m=>m.id===c.moduleId)?.mount)}));
 const index=at(mount);
 return {plate,left,mounted:!!mount,index:index<0?null:index,occupied:RACK_POSITIONS.map((_,i)=>others.find(o=>o.index===i)?.plate||null)};
}
/** 移到指定位置；已有托板時整組互換（兩片一起換，一次復原）。 */
export function movePlate(work,moduleId,index){
 const state=plateState(work,moduleId);
 if(!state||!RACK_POSITIONS[index])return fail('請選工具架的托板與 A／B 位置。');
 if(state.index===index)return fail(`已在 ${RACK_POSITIONS[index]} 位。`);
 const other=state.occupied[index];
 if(other&&state.index===null)return fail(`${RACK_POSITIONS[index]} 位已有「${RACK_NAMES[other.boxPanel.role]}」，請先移開。`);
 const s=state.left.boxPanel.settings,free=new Set([moduleId,other?.moduleId]);
 let r={ok:true,work:{...work,modules:work.modules.map(m=>free.has(m.id)?{...m,mount:null}:m)}};
 r=join(r.work,state.plate,state.left,plateSelection(s,index));
 return r.ok&&other?join(r.work,other,state.left,plateSelection(s,state.index)):r;
}

export function buildRack(settings,{ids={},origin={x:0,y:0},places={carrier:0,tray:1}}={}){
 const s=normalizeRack(settings);if(!s)return fail(rackProblem(settings));
 const rootPart=ids.base?.part||'RackBase',t=s.thicknessMm;
 let work={kind:'blocks',v:1,counter:10,comps:[],modules:[],params:{},stockMm:t,exportSettings:{holeDiameterMm:3.4}},last;
 for(const role of RACK_ROLES){
  const i=ids[role]||{},part=role==='base'?rootPart:i.part||`Rack${role}`,mod=i.module||`RackMod${role}`,boxPanel={v:1,role,rootPart,settings:s},{length,width}=boxPanelSize(boxPanel),at=i.center||origin,x=at.x-length/2;
  const comp={type:'bar',id:part,moduleId:mod,p1:{id:i.p1||`${part}A`,type:'fixed',x,y:at.y},p2:{id:i.p2||`${part}B`,type:'fixed',x:x+length,y:at.y},lenParam:i.param||`${part}Length`,fixedLen:true,frameSeparate:true,color:role==='tray'?'#8fbf6a':role==='carrier'?'#c9a27a':'#9db7c9',boxPanel,stock:{widthMm:width,thicknessMm:t,material:'unspecified'}};
  work.comps.push(comp);work.params[comp.lenParam]=length;
  work.modules.push({id:mod,name:role==='base'?'模組化工具架・底板':RACK_NAMES[role],base:comp.p1.id,outputs:[{id:'panel',name:RACK_NAMES[role],at:comp.p1.id,body:{kind:'bar',id:part}}],mount:null,...(role==='base'?{placementPlane:'xy'}:{})});
 }
 const by=r=>work.comps.find(c=>c.boxPanel.role===r),u=(s.lengthMm+t)/2;
 const joints=[
  ['left','base',{hostFace:'top',childFace:'back',offsetU:-u,quarterTurns:1,faceRelations:into('top','back',t)}],
  ['right','base',{hostFace:'top',childFace:'back',offsetU:u,quarterTurns:3,faceRelations:into('top','back',t)}],
  ['back','base',{hostFace:'top',childFace:'back',offsetV:fixed((s.widthMm-t)/2)}],
  ...RACK_PLATES.filter(r=>places[r]!=null).map(r=>[r,'left',plateSelection(s,places[r])])
 ];
 for(const [role,host,selection] of joints){last=join(work,by(role),by(host),selection);if(!last.ok)return last;work=last.work;}
 return {...last,settings:s,rootPart,work};
}
const verified=(built,moduleId)=>checkConnected(built,moduleId,'工具架組立幾何未通過材料檢查。');
/** 收納盒放在盒用托板上，前板朝前。 */
export function seatBox(work,boxId,plateId){
 const box=work.comps.find(c=>c.id===boxId),plate=work.comps.find(c=>c.id===plateId);
 if(!isRack(plate)||plate.boxPanel.role!=='carrier'||box?.boxPanel?.role!=='base'||box.boxPanel.settings.jointKind!=='finger')return fail('請選指接榫整理盒與盒用托板。');
 const bad=rackFit(plate.boxPanel.settings,box.boxPanel.settings);
 return bad?fail(bad):join({...work,modules:work.modules.map(m=>m.id===box.moduleId?{...m,mount:null}:m)},box,plate,{hostFace:'top',childFace:'bottom',quarterTurns:2});
}
export async function buildToolRack(settings,box=FINGER_BOX_DEFAULTS){
 let built=buildRack(settings);if(!built.ok)return built;
 if(box){
  const names=boxRoles(normalizeBoxSettings(box)||{panels:{}}),ids=Object.fromEntries(names.map(r=>[r,{part:`Tool${r}`,module:`ToolMod${r}`,p1:`Tool${r}A`,p2:`Tool${r}B`,param:`Tool${r}Length`}])),part=buildBox(box,{ids,origin:{x:0,y:-300}});if(!part.ok)return part;
  const work={...built.work,comps:[...built.work.comps,...part.work.comps],modules:[...built.work.modules,...part.work.modules.map(m=>({...m,name:m.id===ids.base.module?'收納盒・底板':`收納盒・${m.name}`}))],params:{...built.work.params,...part.work.params}};
  const next=seatBox(work,ids.base.part,built.work.comps.find(c=>c.boxPanel.role==='carrier').id);if(!next.ok)return next;
  built={...next,settings:built.settings,rootPart:built.rootPart};
 }
 const checked=await verified(built,built.work.modules[0].id);
 return checked.ok?{...checked,settings:built.settings,rootPart:built.rootPart}:checked;
}
export const racksInWork=work=>work.comps.filter(c=>isRack(c)&&c.boxPanel.role==='base'&&c.boxPanel.rootPart===c.id).map(c=>({id:c.id,moduleId:c.moduleId,name:work.modules.find(m=>m.id===c.moduleId)?.name||'工具架',settings:c.boxPanel.settings}));
/** 架上的收納盒（放在盒用托板上的整理盒底板）。 */
export function rackBoxes(work,root){
 const carrier=rackParts(work,root).find(c=>c.boxPanel.role==='carrier');
 return carrier?work.modules.filter(m=>m.mount?.to.module===carrier.moduleId).map(m=>work.comps.find(c=>c.moduleId===m.id&&c.boxPanel?.role==='base'&&c.boxPanel.settings.jointKind==='finger')||null):[];
}

export async function planRackChange(source,settings,{rootPart=null,drawer=FINGER_BOX_DEFAULTS}={}){
 source={...source,modules:source.modules||[]};
 const params=source.params||source.topo?.params||{},bad=rackProblem(settings);if(bad)return fail(bad);
 if(!rootPart){
  const need=RACK_ROLES.length+(drawer?boxRoles(normalizeBoxSettings(drawer)||{panels:{}}).length:0),room=COMPOSITE_MAX_MODULES-source.modules.length;
  if(need>room)return fail(`作品最多 ${COMPOSITE_MAX_MODULES} 個設計，這組需要 ${need} 個，目前剩 ${Math.max(0,room)} 個。請另開新作品，或取消附收納盒。`);
  const preview=await buildToolRack(settings,drawer);if(!preview.ok)return preview;
  const tokens=new Set();(function visit(v){if(typeof v==='string')tokens.add(v);else if(v&&typeof v==='object')Object.values(v).forEach(visit);})(source);
  const right=Math.max(0,...source.comps.flatMap(c=>[c.p1?.x,c.p2?.x,c.p3?.x].filter(Number.isFinite)));
  const added=instantiateComposite({kind:'blocks-composite',comps:preview.work.comps,modules:preview.work.modules,params:preview.work.params,counter:source.counter||0},{counter:source.counter||0,existingTokens:tokens,place:{x:source.comps.length?right+100:0,y:0}});
  const work={...structuredClone(source),comps:[...source.comps,...added.comps],modules:[...source.modules,...added.modules],params:{...params,...added.params},counter:Math.max(source.counter||0,added.counter)};
  delete work.topo;
  if(Array.isArray(source.assemblyMembers))work.assemblyMembers=[...new Set([...source.assemblyMembers,...added.modules.map(m=>m.id)])];
  const root=added.comps.find(c=>isRack(c)&&c.boxPanel.role==='base');
  return {ok:true,work,preview,rootPart:root.id,rootModule:root.moduleId};
 }
 const prior=rackParts(source,rootPart),base=prior.find(c=>c.id===rootPart),mod=id=>source.modules.find(m=>m.id===id);
 if(!base||RACK_ROLES.some(r=>prior.filter(c=>c.boxPanel.role===r).length!==1))return fail('工具架板件已拆改，請建立新的完整工具架。');
 const frame=prior.filter(c=>FRAME.includes(c.boxPanel.role)),ids=new Set(prior.map(c=>c.moduleId));
 if(frame.some(c=>c!==base&&!ids.has(mod(c.moduleId)?.mount?.to.module)))return fail('支架板件已拆下，請先重新接合再修改尺寸。');
 if(mod(base.moduleId).mount)return fail('工具架已裝在其他零件上；請先拆下外部接合，再修改尺寸。');
 if(Math.abs(base.p2.y-base.p1.y)>1e-6||base.p2.x<=base.p1.x)return fail('工具架基準已旋轉，請先還原基準方向再修改尺寸。');
 const plates=prior.filter(c=>RACK_PLATES.includes(c.boxPanel.role)),places={};
 for(const c of plates){const st=plateState(source,c.moduleId);if(st.mounted&&st.index===null)return fail(`${RACK_NAMES[c.boxPanel.role]}不在 A 或 B 位，請先放回再修改尺寸。`);places[c.boxPanel.role]=st.index;}
 const boxes=rackBoxes(source,rootPart),known=new Set(boxes.filter(Boolean).map(c=>c.moduleId));
 if(boxes.includes(null)||source.modules.some(m=>!ids.has(m.id)&&ids.has(m.mount?.to.module)&&!known.has(m.id)))return fail('工具架上還接有收納盒以外的零件；請先拆下，再修改尺寸。');
 const built=buildRack(settings,{places,ids:Object.fromEntries(prior.map(c=>[c.boxPanel.role,{part:c.id,module:c.moduleId,p1:c.p1.id,p2:c.p2.id,param:c.lenParam,center:{x:(c.p1.x+c.p2.x)/2,y:c.p1.y}}]))});
 if(!built.ok)return built;
 const swap=(list,next)=>list.map(x=>next.find(n=>n.id===x.id)||x);
 let work={...structuredClone(source),params:{...params,...built.work.params}},candidate=null;delete work.topo;
 work.comps=swap(work.comps,built.work.comps.map(c=>({...c,stock:{...c.stock,material:prior.find(o=>o.id===c.id).stock?.material||'unspecified'}})));
 work.modules=swap(work.modules,built.work.modules.map(m=>({...m,name:mod(m.id).name,...(mod(m.id).placementPlane?{placementPlane:mod(m.id).placementPlane}:{}),outputs:[...m.outputs,...(mod(m.id).outputs||[]).filter(o=>!m.outputs.some(n=>n.id===o.id))]})));
 for(const box of boxes){candidate=seatBox(work,box.id,plates.find(c=>c.boxPanel.role==='carrier').id);if(!candidate.ok)return candidate;work=candidate.work;}
 const preview=await verified(candidate||built,base.moduleId);if(!preview.ok)return preview;
 delete work.topo;
 return {ok:true,work,preview:{...preview,settings:built.settings},rootPart,rootModule:base.moduleId};
}
export async function planBox(source,boxId,plateId){
 const checked=await verified(seatBox(source,boxId,plateId),source.comps.find(c=>c.id===plateId)?.moduleId);if(!checked.ok)return checked;
 const work={...checked.work};delete work.topo;return {ok:true,work,preview:checked};
}
export async function planPlate(source,moduleId,index){
 const checked=await verified(movePlate(source,moduleId,index),moduleId);if(!checked.ok)return checked;
 const work={...checked.work};delete work.topo;return {ok:true,work,preview:checked};
}

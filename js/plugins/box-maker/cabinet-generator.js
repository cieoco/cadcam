/** 兩層抽屜櫃：五片櫃體＋兩個既有整理盒。所有資料在確認前都是候選。 */
import {slotProblem} from '../../blocks/module-slots.js';
import {boxPanelSize,normalizeBoxSettings,FINGER_BOX_DEFAULTS} from './box-config.js';
import {CABINET_ROLES,normalizeCabinet} from './cabinet-geometry.js';
import {CABINET_NAMES} from './cabinet-names.js';
import {shellSize,shellWalls} from './shell-geometry.js';
import {buildBox,boxRoles} from './box-generator.js';
import {checkConnected} from './connected-check.js';
import {buildFaceCandidate} from '../../blocks/face-candidate.js';
import {instantiateComposite} from '../../blocks/module-operations.js';

export {CABINET_NAMES};
export const CABINET_GAPS=Object.freeze({side:1,top:3,rear:4,overlap:30});
const fixed=v=>Math.round(v*1e6)/1e6,fmt=v=>Number(v.toFixed(2));
export const isCabinet=c=>c?.boxPanel?.settings?.jointKind==='cabinet';
export const isShell=c=>c?.boxPanel?.settings?.jointKind==='shell';
const isFrame=c=>isCabinet(c)||isShell(c);
/** 承接板上方的抽屜空間，由左到右每格一筆；不是櫃體的承接板就回空陣列。
 *  seatMm 是該板前後深度，抽屜前緣與它齊平；centerMm 是該格中心（向右為正）。 */
export function drawerSpaces(host){
 if(!isFrame(host))return [];
 const s=host.boxPanel.settings,r=host.boxPanel.role;
 if(isCabinet(host))return r==='base'||r==='shelf'?[{...s,seatMm:s.widthMm,centerMm:0,tier:r==='base'?1:2,column:1,columns:1}]:[];
 const i=r==='base'?0:/^shelf/.test(r)?+r[5]:-1;
 if(i<0)return [];
 const t=s.thicknessMm,inner=fixed(s.widthMm-2*t),widths=s.cols?.[i]||[inner],walls=shellWalls(s,i);
 return widths.map((w,j)=>({lengthMm:w,widthMm:s.back?shellSize(s,'shelf1').width:s.depthMm,heightMm:s.clears[i],overlapMm:s.overlapMm,seatMm:shellSize(s,r).width,centerMm:fixed(j<walls.length?walls[j]-(t+w)/2:(inner-w)/2),tier:i+1,column:j+1,columns:widths.length}));
}
export const drawerSpace=(host,column=1)=>drawerSpaces(host)[column-1]||null;
/** 抽屜外形：寬 B、深 D、高 A。 */
export function drawerOuter(p){return {B:p.lengthMm+2*p.thicknessMm,D:p.widthMm+2*p.thicknessMm,A:p.heightMm+p.thicknessMm};}
/** 由抽屜外形推算櫃內尺寸；只提供建議值，不改抽屜。 */
export function cabinetFor(drawers,{side,top,rear,overlap}=CABINET_GAPS,{thicknessMm=3,clearanceMm=.15}={}){
 const o=drawers.map(drawerOuter),max=k=>Math.max(...o.map(d=>d[k]));
 return {jointKind:'cabinet',lengthMm:fixed(max('B')+2*side),widthMm:fixed(max('D')+rear),heightMm:fixed(max('A')+top),thicknessMm,clearanceMm,overlapMm:overlap};
}
export function cabinetOuter(s){return {width:fixed(s.lengthMm+2*s.thicknessMm),depth:s.widthMm,height:fixed(2*s.heightMm+3*s.thicknessMm)};}
/** 抽屜放不進去時說明哪個方向、少多少。 */
export function drawerFit(s,drawer){
 const {B,D,A}=drawerOuter(drawer);
 for(const [name,need,have] of [['寬',B,s.lengthMm],['高',A,s.heightMm],['深',D,s.widthMm]])if(need>have+1e-6)return `抽屜外${name} ${fmt(need)} mm，櫃內${name==='高'?'每格淨高':name} ${fmt(have)} mm，少 ${fmt(need-have)} mm。請加大櫃體，抽屜不會自動縮小。`;
 return drawerTravel(s,drawer)<=0?`抽屜深 ${fmt(D)} mm，小於最小留櫃量 ${fmt(s.overlapMm)} mm，無法拉出。`:'';
}
/** 抽出上限 D−r：至少留 r 在櫃內。 */
export const drawerTravel=(s,drawer)=>fixed(drawerOuter(drawer).D-s.overlapMm);
export const drawerSeat=(s,drawer)=>fixed(((s.seatMm??s.widthMm)-drawerOuter(drawer).D)/2);

const fail=reason=>({ok:false,reason});
export const cabinetProblem=s=>normalizeCabinet(s)?'':'請輸入有效尺寸：櫃內寬 62–410、深 62–420、每格淨高 28–130、板厚 2.5–3.5、插槽總間隙 0–0.5、最小留櫃量 20–200 mm。';

function join(work,child,host,selection){
 const r=buildFaceCandidate(work,{childId:child.moduleId,hostEndpoint:{moduleId:host.moduleId,outputId:'panel',partId:host.id},childEndpoint:{partId:child.id},selection:{alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,...selection}});
 return r.ok?{...r,work:{...r.work}}:r;
}
/** 把盒底放到櫃底板或中層板；open 為拉出量。 */
export function seatDrawer(work,boxId,hostId,open=0,column=1){
 const box=work.comps.find(c=>c.id===boxId),host=work.comps.find(c=>c.id===hostId);
 const s=drawerSpace(host,column);
 if(!s||box?.boxPanel?.role!=='base'||isFrame(box))return fail('請選抽屜與櫃內的承接板。');
 const p=box.boxPanel.settings;
 if(p.jointKind!=='finger')return fail('抽屜請使用指接榫整理盒；M3 盒的底板外伸會碰到櫃體。');
 const bad=drawerFit(s,p);if(bad)return fail(bad);
 const max=drawerTravel(s,p);
 if(!Number.isFinite(open)||open<0||open>max+1e-6)return fail(`拉出量請輸入 0–${fmt(max)} mm，至少留 ${fmt(s.overlapMm)} mm 在櫃內。`);
 return join({...work,modules:work.modules.map(m=>m.id===box.moduleId?{...m,mount:null}:m)},box,host,{hostFace:'top',childFace:'bottom',offsetU:s.centerMm,offsetV:-fixed(drawerSeat(s,p)+open),quarterTurns:2});
}
/** 已放進櫃內的抽屜：承接板、拉出量及上限。 */
export function drawerState(work,moduleId){
 const mod=work.modules.find(m=>m.id===moduleId),box=work.comps.find(c=>c.moduleId===moduleId&&c.boxPanel?.role==='base'&&!isFrame(c));
 const host=box&&mod?.mount?.face&&work.comps.find(c=>c.moduleId===mod.mount.to.module&&isFrame(c)),at=mod?.mount?.face?.selection.offsetU,s=drawerSpaces(host).find(p=>p.columns===1||Math.abs(p.centerMm-at)<=p.lengthMm/2);
 if(!s||box.boxPanel.settings.jointKind!=='finger')return null;
 const p=box.boxPanel.settings,f=mod.mount.face.selection;
 if(f.hostFace!=='top'||f.childFace!=='bottom'||f.quarterTurns!==2)return null;
 return {box,host,open:fixed(-f.offsetV-drawerSeat(s,p)),max:drawerTravel(s,p),tier:s.tier,column:s.column,columns:s.columns};
}
/** 抽屜任一片板所屬、已放進櫃內的抽屜底板；不是抽屜就回 null。 */
export function drawerRoot(work,moduleId){
 const part=work.comps.find(c=>c.moduleId===moduleId&&c.boxPanel?.rootPart),box=part&&!isFrame(part)&&work.comps.find(c=>c.id===part.boxPanel.rootPart);
 return box&&drawerState(work,box.moduleId)?box.moduleId:null;
}
/** 直接拖動抽屜時只沿前後移動，停在關上與拉出上限。 */
export function drawerSlide(state,offsetV){
 const space=drawerSpace(state.host,state.column),seat=drawerSeat(space,state.box.boxPanel.settings);
 return {offsetU:space.centerMm,offsetV:-fixed(Math.min(seat+state.max,Math.max(seat,-offsetV)))};
}

export function buildCabinet(settings,{ids={},origin={x:0,y:0}}={}){
 const s=normalizeCabinet(settings);if(!s)return fail(cabinetProblem(settings));
 const rootPart=ids.base?.part||'CabBase',t=s.thicknessMm;
 let work={kind:'blocks',v:1,counter:10,comps:[],modules:[],params:{},stockMm:t,exportSettings:{holeDiameterMm:3.4}},last;
 for(const role of CABINET_ROLES){
  const i=ids[role]||{},part=role==='base'?rootPart:i.part||`Cab${role}`,mod=i.module||`CabMod${role}`,boxPanel={v:1,role,rootPart,settings:s},{length,width}=boxPanelSize(boxPanel),at=i.center||origin,x=at.x-length/2;
  const comp={type:'bar',id:part,moduleId:mod,p1:{id:i.p1||`${part}A`,type:'fixed',x,y:at.y},p2:{id:i.p2||`${part}B`,type:'fixed',x:x+length,y:at.y},lenParam:i.param||`${part}Length`,fixedLen:true,frameSeparate:true,color:role==='left'||role==='right'?'#9db7c9':'#c9a27a',boxPanel,stock:{widthMm:width,thicknessMm:t,material:'unspecified'}};
  work.comps.push(comp);work.params[comp.lenParam]=length;
  work.modules.push({id:mod,name:role==='base'?'多層抽屜櫃・底板':CABINET_NAMES[role],base:comp.p1.id,outputs:[{id:'panel',name:CABINET_NAMES[role],at:comp.p1.id,body:{kind:'bar',id:part}}],mount:null,...(role==='base'?{placementPlane:'xy'}:{})}); // 底板平放，組立時櫃子站正、抽屜朝水平拉出
 }
 const by=r=>work.comps.find(c=>c.boxPanel.role===r),u=(s.lengthMm+t)/2,into=(h,c)=>[{kind:'mate',hostFaces:[h],childFaces:[c],offsetMm:-t}];
 for(const [role,host,selection] of [
  ['left','base',{hostFace:'top',childFace:'back',offsetU:-u,quarterTurns:1,faceRelations:into('top','back')}],
  ['right','base',{hostFace:'top',childFace:'back',offsetU:u,quarterTurns:3,faceRelations:into('top','back')}],
  ['shelf','left',{hostFace:'top',childFace:'left',quarterTurns:2,faceRelations:into('top','left')}],
  ['top','left',{hostFace:'top',childFace:'left',offsetV:s.heightMm+t,quarterTurns:2,faceRelations:into('top','left')}]
 ]){last=join(work,by(role),by(host),selection);if(!last.ok)return last;work=last.work;}
 return {...last,settings:s,rootPart,work};
}
const verified=(built,moduleId)=>checkConnected(built,moduleId,'櫃體組立幾何未通過材料檢查。');
/** 新櫃：櫃體與兩個同尺寸抽屜（drawer 為 null 時只做櫃體）。 */
export async function buildDrawerCabinet(settings,drawer=FINGER_BOX_DEFAULTS,open=[0,0]){
 let built=buildCabinet(settings);if(!built.ok)return built;
 if(drawer)for(const [i,role] of ['base','shelf'].entries()){
  const names=boxRoles(normalizeBoxSettings(drawer)||{panels:{}}),n=i+1,ids=Object.fromEntries(names.map(r=>[r,{part:`Drawer${n}${r}`,module:`Drawer${n}Mod${r}`,p1:`Drawer${n}${r}A`,p2:`Drawer${n}${r}B`,param:`Drawer${n}${r}Length`}]));
  const box=buildBox(drawer,{ids,origin:{x:0,y:-(200*n+200)}});if(!box.ok)return box;
  const part=box.work,work={...built.work,comps:[...built.work.comps,...part.comps],modules:[...built.work.modules,...part.modules.map(m=>m.id===ids.base.module?{...m,name:`抽屜 ${n}・底板`}:{...m,name:`抽屜 ${n}・${m.name}`})],params:{...built.work.params,...part.params}};
  const next=seatDrawer(work,ids.base.part,built.work.comps.find(c=>isCabinet(c)&&c.boxPanel.role===role).id,open[i]);if(!next.ok)return next;
  built={...next,settings:built.settings,rootPart:built.rootPart};
 }
 const checked=await verified(built,built.work.modules[0].id);
 return checked.ok?{...checked,settings:built.settings,rootPart:built.rootPart}:checked;
}
export const cabinetsInWork=work=>work.comps.filter(c=>isCabinet(c)&&c.boxPanel.role==='base'&&c.boxPanel.rootPart===c.id).map(c=>({id:c.id,moduleId:c.moduleId,name:work.modules.find(m=>m.id===c.moduleId)?.name||'抽屜櫃',settings:c.boxPanel.settings}));

/** 新增或改尺寸。改尺寸保留抽屜與拉出量；放不下就整筆拒絕。 */
export async function planCabinetChange(source,settings,{rootPart=null,drawer=FINGER_BOX_DEFAULTS}={}){
 source={...source,modules:source.modules||[]};
 const params=source.params||source.topo?.params||{},bad=cabinetProblem(settings);if(bad)return fail(bad);
 if(!rootPart){
  const need=5+(drawer?2*boxRoles(normalizeBoxSettings(drawer)||{panels:{}}).length:0),full=slotProblem(source,drawer?3:1,need);
  if(full)return fail(full);
  const preview=await buildDrawerCabinet(settings,drawer);if(!preview.ok)return preview;
  const tokens=new Set();(function visit(v){if(typeof v==='string')tokens.add(v);else if(v&&typeof v==='object')Object.values(v).forEach(visit);})(source);
  const right=Math.max(0,...source.comps.flatMap(c=>[c.p1?.x,c.p2?.x,c.p3?.x].filter(Number.isFinite)));
  const added=instantiateComposite({kind:'blocks-composite',comps:preview.work.comps,modules:preview.work.modules,params:preview.work.params,counter:source.counter||0},{counter:source.counter||0,existingTokens:tokens,place:{x:source.comps.length?right+100:0,y:0}});
  const work={...structuredClone(source),comps:[...source.comps,...added.comps],modules:[...source.modules,...added.modules],params:{...params,...added.params},counter:Math.max(source.counter||0,added.counter)};
  delete work.topo;
  if(Array.isArray(source.assemblyMembers))work.assemblyMembers=[...new Set([...source.assemblyMembers,...added.modules.map(m=>m.id)])];
  const root=added.comps.find(c=>isCabinet(c)&&c.boxPanel.role==='base');
  return {ok:true,work,preview,rootPart:root.id,rootModule:root.moduleId};
 }
 const prior=source.comps.filter(c=>isCabinet(c)&&c.boxPanel.rootPart===rootPart),base=prior.find(c=>c.id===rootPart);
 if(!base||prior.length!==5||CABINET_ROLES.some(r=>!prior.some(c=>c.boxPanel.role===r)))return fail('櫃體板件已拆改，請建立新的完整櫃體。');
 const ids=new Set(prior.map(c=>c.moduleId)),mod=id=>source.modules.find(m=>m.id===id);
 if(prior.some(c=>c!==base&&!ids.has(mod(c.moduleId)?.mount?.to.module)))return fail('櫃體板件已拆下，請先重新接合再修改尺寸。');
 if(mod(base.moduleId).mount)return fail('櫃體已裝在其他零件上；請先拆下外部接合，再修改尺寸。');
 if(Math.abs(base.p2.y-base.p1.y)>1e-6||base.p2.x<=base.p1.x)return fail('櫃體基準已旋轉，請先還原基準方向再修改尺寸。');
 const guests=source.modules.filter(m=>!ids.has(m.id)&&ids.has(m.mount?.to.module)).map(m=>({id:m.id,state:drawerState(source,m.id)}));
 if(guests.some(g=>!g.state))return fail('櫃體上還接有抽屜以外的零件；請先拆下，再修改尺寸。');
 const cab=buildCabinet(settings,{ids:Object.fromEntries(prior.map(c=>[c.boxPanel.role,{part:c.id,module:c.moduleId,p1:c.p1.id,p2:c.p2.id,param:c.lenParam,center:{x:(c.p1.x+c.p2.x)/2,y:c.p1.y}}]))});
 if(!cab.ok)return cab;
 const fresh=(list,next)=>list.map(x=>next.find(n=>n.id===x.id)||x);
 let work={...structuredClone(source),params:{...params,...cab.work.params}};delete work.topo;
 work.comps=fresh(work.comps,cab.work.comps.map(c=>({...c,stock:{...c.stock,material:prior.find(o=>o.id===c.id).stock?.material||'unspecified'}})));
 work.modules=fresh(work.modules,cab.work.modules.map(m=>({...m,name:mod(m.id).name,...(mod(m.id).placementPlane?{placementPlane:mod(m.id).placementPlane}:{}),outputs:[...m.outputs,...(mod(m.id).outputs||[]).filter(o=>!m.outputs.some(n=>n.id===o.id))]})));
 let candidate=null;
 for(const {state} of guests){
  const max=drawerTravel(settings,state.box.boxPanel.settings);
  candidate=seatDrawer(work,state.box.id,state.host.id,Math.min(state.open,Math.max(0,max)));if(!candidate.ok)return candidate;work=candidate.work;
 }
 const preview=await verified(candidate||cab,base.moduleId);if(!preview.ok)return preview;
 delete work.topo;
 return {ok:true,work,preview:{...preview,settings:cab.settings},rootPart,rootModule:base.moduleId};
}
/** 抽屜只改自己的位置；另一層及櫃體不動。 */
export async function planDrawer(source,boxId,hostId,open,column){
 const now=drawerState(source,source.comps.find(c=>c.id===boxId)?.moduleId);
 const r=seatDrawer(source,boxId,hostId,open,column??(now?.host.id===hostId?now.column:1));if(!r.ok)return r;
 const checked=await verified(r,source.comps.find(c=>c.id===hostId).moduleId);if(!checked.ok)return checked;
 const work={...r.work};delete work.topo;return {ok:true,work,preview:checked};
}

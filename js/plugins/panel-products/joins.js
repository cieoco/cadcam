/** Pure joins shared by the generators and the assembly view. Each returns {ok,work} or
 * {ok:false,reason} and never changes its input. Detaching stays with unmountModule. */
import {fail,fmt,fork,partOf,moduleOf,hostModule,subtree,size,relPose,place,placeAt,cutBox,setCuts,addSheet,label,boxUnit,productRoot,setProduct,upright,segmentFit,FLAT,UPRIGHT,FAR,EPS,ITEM_NAMES} from './common.js';
import {defaultFingerSegments} from '../box-maker/finger-geometry.js';
import {DEFAULTS as STACK,error as stackError} from './stack.js';
import {cabinetSize} from './cabinet.js';
import {rackSize,POSITIONS} from './rack.js';

const isLocator=c=>['locL','locR'].includes(c.boxPanel?.item);
const segments=s=>s.fingerSegments||defaultFingerSegments(s);
const productOf=(work,id,kind,name)=>{
 const root=partOf(work,id);
 return root?.boxPanel?.product?.kind===kind?{ok:true,root,settings:root.boxPanel.product.settings}:fail(`找不到這個${name}。`);
};
const childPart=(work,host,item)=>work.comps.find(c=>c.boxPanel?.item===item&&subtree(work,host.moduleId).has(c.moduleId));

/** Stack upperRoot on lowerRoot. `plates` reuses two loose locating plates [left,right];
 * plates already on the lower box are reused, otherwise two new ones are made. */
export function joinStack(source,{lowerRoot,upperRoot,plates,settings={},ids={}}){
 const work=fork(source);
 if(lowerRoot===upperRoot)return fail('請選兩個不同的整理盒。');
 const lower=boxUnit(work,lowerRoot,isLocator),upper=boxUnit(work,upperRoot);
 if(!lower.ok)return lower;if(!upper.ok)return upper;
 if(moduleOf(work,lower.base.moduleId).mount||moduleOf(work,upper.base.moduleId).mount)return fail('盒體已接在其他零件上，請先拆下。');
 const a=lower.settings,b=upper.settings,product=lower.base.boxPanel.product;
 if(product&&product.kind!=='stack')return fail('這個盒體屬於另一件作品。');
 for(const [k,name] of [['lengthMm','內長'],['widthMm','內寬'],['thicknessMm','板厚']])if(Math.abs(a[k]-b[k])>EPS)return fail(`上下盒${name}不同，差 ${fmt(Math.abs(a[k]-b[k]))} mm。`);
 if(a.divider||b.divider)return fail('有十字隔板的盒體暫不支援堆疊。');
 const p={...STACK,plateT:a.thicknessMm,...product?.settings,...settings,l:a.lengthMm,w:a.widthMm,t:a.thicknessMm,c:a.clearanceMm,h1:a.heightMm,h2:b.heightMm,upper:1},problem=stackError(p);
 if(problem)return fail(problem);
 const {l:L,w:W,t,c,o,d,y,plateT}=p,hw=(plateT+c)/2,fit=segmentFit(W,segments(b).width,c,y,hw);
 if(!fit.ok)return fail(fit.near===null?`榫齒段放不下 ${fmt(2*hw)} mm 的定位板槽，請減少板厚或分段。`:`定位板槽跨過榫齒段，最近可行位置 y=${fmt(fit.near)} mm。`);
 const zs=p.h1+t/2,xs=(L+t)/2,placed=place(work,upper.base,lower.base,FLAT,[0,0,p.h1+t]);
 if(!placed.ok)return placed;
 const root=partOf(work,lowerRoot);
 for(const [i,[item,role,sign]] of [['locL','left',-1],['locR','right',1]].entries()){
  const loose=plates&&partOf(work,plates[i]);
  let plate=childPart(work,root,item)||loose;
  if(plates&&!loose)return fail('找不到指定的定位板。');
  if(!plate){const made=addSheet(work,{item,l:t+2*o,w:2*d,t:plateT,ids,origin:{x:(lower.base.p1.x+lower.base.p2.x)/2,y:lower.base.p1.y},color:'#c0a060'});if(!made.ok)return made;plate=made.comp;}
  const s=size(plate);
  if(plate.boxPanel.role!=='sheet'||Math.abs(s.l-t-2*o)>EPS||Math.abs(s.w-2*d)>EPS||Math.abs(s.t-plateT)>EPS)return fail(`${ITEM_NAMES[item]}須為 ${fmt(t+2*o)}×${fmt(2*d)}×${fmt(plateT)} mm。`);
  const low=work.comps.find(q=>q.id===lower.parts[role].id),high=work.comps.find(q=>q.id===upper.parts[role].id);
  const mounted=placeAt(work,plate,low,root,UPRIGHT,[sign*xs,y,zs]);
  if(!mounted.ok)return mounted;
  label(work,plate,item);
  const seat=[y-hw,y+hw],across=[sign*xs-(t+c)/2,sign*xs+(t+c)/2],base=partOf(work,upperRoot);
  for(const [comp,cuts] of [
   [low,[cutBox(work,low,root,{y:seat,z:[zs-d/2,FAR]},plate.id)]],
   [high,[cutBox(work,high,root,{y:seat,z:[-FAR,zs+d/2]},plate.id)]],
   [base,[cutBox(work,base,root,{x:sign>0?[L/2-o-c/2,FAR]:[-FAR,-L/2+o+c/2],y:seat},plate.id)]],
   [plate,[cutBox(work,plate,root,{x:across,z:[-FAR,zs-d/2]},low.id),cutBox(work,plate,root,{x:across,z:[zs+d/2,FAR]},high.id)]]]){
   const done=setCuts(work,comp.id,cuts);if(!done.ok)return done;
  }
 }
 for(const c of work.comps.filter(q=>q.boxPanel?.rootPart===lowerRoot))label(work,c,'lower');
 for(const c of work.comps.filter(q=>q.boxPanel?.rootPart===upperRoot))label(work,c,'upper');
 upright(work,partOf(work,lowerRoot));
 setProduct(partOf(work,lowerRoot),'stack',{...p});
 return {ok:true,work};
}
/** Why a detach should be refused: a locating plate cannot leave before the upper box. */
export function detachReason(work,moduleId){
 const branch=subtree(work,moduleId);
 const held=work.comps.some(c=>branch.has(c.moduleId)&&isLocator(c)&&work.comps.some(o=>o.boxPanel?.item==='upper'&&!branch.has(o.moduleId)&&o.boxPanel.cuts?.some(q=>q.src===c.id)));
 return held?'請先提走上盒，再拆定位板。':'';
}

function cabinetParts(work,cabinetRoot){
 const cab=productOf(work,cabinetRoot,'cabinet','抽屜櫃');if(!cab.ok)return cab;
 const shelf=childPart(work,cab.root,'cabShelf');
 return {...cab,hosts:[cab.root,shelf],g:cabinetSize(cab.settings)};
}
const openProblem=(level,open,max)=>Number.isFinite(open)&&open>=-EPS&&open<=max+EPS?'':`第 ${level} 層拉出量 ${fmt(open)} mm 超出 0–${fmt(max)} mm（往前最多差 ${fmt(open<0?-open:open-max)} mm）。`;
/** Put a finger box on level 1 (cabinet floor) or 2 (middle shelf), pulled out by `open`. */
export function joinDrawer(source,{cabinetRoot,boxRoot,level,open=0}){
 const work=fork(source),cab=cabinetParts(work,cabinetRoot);if(!cab.ok)return cab;
 const box=boxUnit(work,boxRoot);if(!box.ok)return box;
 if(![1,2].includes(level))return fail('抽屜櫃只有第 1、2 層。');
 const host=cab.hosts[level-1],{g,settings:p}=cab;
 if(!host)return fail('中間層板已拆下，請先裝回。');
 if(moduleOf(work,box.base.moduleId).mount)return fail('這個盒體已接在其他零件上，請先拆下。');
 if(work.comps.some(c=>c.boxPanel?.role==='base'&&hostModule(work,c)===host.moduleId&&c.moduleId!==box.base.moduleId))return fail(`第 ${level} 層已有抽屜。`);
 for(const [gap,name] of [[g.inner-box.outer.width,'左右'],[g.level-box.outer.height,'上下'],[g.depth-box.outer.depth,'前後']])if(gap<-EPS)return fail(`第 ${level} 層${name}方向淨空不足，差 ${fmt(-gap)} mm。`);
 const max=box.outer.depth-p.r,problem=openProblem(level,open,max);if(problem)return fail(problem);
 const placed=place(work,box.base,host,FLAT,[0,g.depth/2-box.outer.depth/2+open,(g.T+box.settings.thicknessMm)/2]);if(!placed.ok)return placed;
 for(const c of work.comps.filter(q=>q.boxPanel?.rootPart===boxRoot))label(work,c,'drawer'+level);
 setProduct(partOf(work,cabinetRoot),'cabinet',{...p,drawers:1,['drawer'+level]:1});
 return {ok:true,work};
}
/** {level,open,max} read back from the mount, or null when the box is not in a cabinet. */
export function drawerState(work,boxRoot){
 const base=partOf(work,boxRoot),id=base&&hostModule(work,base);
 const host=id&&work.comps.find(c=>c.moduleId===id&&['cabBase','cabShelf'].includes(c.boxPanel?.item));
 const root=host&&productRoot(work,host);
 if(base?.boxPanel?.role!=='base'||root?.boxPanel.product.kind!=='cabinet')return null;
 const p=root.boxPanel.product.settings,g=cabinetSize(p),s=base.boxPanel.settings,depth=s.widthMm+2*s.thicknessMm;
 return {level:host.boxPanel.item==='cabBase'?1:2,open:Math.round((relPose(work,base,host).p[1]-g.depth/2+depth/2)*1e6)/1e6,max:depth-p.r,hostPart:host.id,cabinetRoot:root.id};
}
export function setDrawerOpen(source,{boxRoot,open}){
 const work=fork(source),state=drawerState(work,boxRoot);
 if(!state)return fail('這個盒體不在抽屜櫃內。');
 const problem=openProblem(state.level,open,state.max);if(problem)return fail(problem);
 const base=partOf(work,boxRoot),host=partOf(work,state.hostPart),at=relPose(work,base,host).p;
 at[1]+=open-state.open;
 const placed=place(work,base,host,FLAT,at);
 return placed.ok?{ok:true,work}:placed;
}
/** Which position an attachment currently takes on this rack. */
export function rackPosition(work,attachment,root){
 if(hostModule(work,attachment)!==root.moduleId)return null;
 const g=rackSize(root.boxPanel.product.settings),front=relPose(work,attachment,root).p[1]+size(attachment).w/2;
 return POSITIONS.find(k=>Math.abs(front-g.front[k])<.01)||null;
}
const isAttachment=c=>['rackBox','rackTray'].includes(c.boxPanel?.item)&&['base','sheet'].includes(c.boxPanel.role);
/** Put a box (its base panel id) or a tray (its sheet id) on position 'A' or 'B'; a part
 * already on this rack moves there with the same slots. */
export function joinRack(source,{rackRoot,moduleRoot,position}){
 const work=fork(source),rack=productOf(work,rackRoot,'rack','工具架');if(!rack.ok)return rack;
 if(!POSITIONS.includes(position))return fail('位置只能是 A 或 B。');
 const part=partOf(work,moduleRoot),p=rack.settings,g=rackSize(p),sheet=part?.boxPanel?.role==='sheet';
 let box;
 if(!sheet){box=boxUnit(work,moduleRoot);if(!box.ok)return box;}
 else if(!part.boxPanel.cuts?.every(q=>q.src===part.id||['rackL','rackR'].includes(partOf(work,q.src)?.boxPanel?.item))&&part.boxPanel.cuts)return fail('這片板已有其他接合，請先拆下。');
 else if(part.boxPanel.item&&part.boxPanel.item!=='rackTray')return fail('這片板屬於另一件作品。');
 const mount=moduleOf(work,part.moduleId).mount;
 if(mount&&mount.to.module!==rack.root.moduleId||part.id===rackRoot)return fail('這件附件已接在其他零件上，請先拆下。');
 const taken=work.comps.find(c=>c.id!==part.id&&isAttachment(c)&&rackPosition(work,c,rack.root)===position);
 if(taken)return fail(`${position} 位已裝上${ITEM_NAMES[taken.boxPanel.item]}。`);
 const s=sheet?size(part):{l:box.outer.width,w:box.outer.depth,t:box.settings.thicknessMm};
 for(const [over,name] of [[s.l-p.maxW,'寬'],[s.w-p.maxD,'深']])if(over>EPS)return fail(`${sheet?'托板':'整理盒'}超${name}，多出 ${fmt(over)} mm。`);
 const room=s.l/2-g.x-g.half;
 if(room<2-EPS)return fail(`附件寬度不足以跨過兩片支撐，還差 ${fmt(2*(2-room))} mm。`);
 if(!sheet){
  const fit=segmentFit(box.settings.lengthMm,segments(box.settings).length,box.settings.clearanceMm,g.x,g.half);
  if(!fit.ok)return fail(fit.near===null?'盒體前緣榫齒段放不下接口槽。':`接口槽跨過盒底榫齒段，最近可行支撐間距 ${fmt(2*fit.near)} mm。`);
 }
 const placed=place(work,part,rack.root,FLAT,[0,g.front[position]-s.w/2,g.step[position]+s.t/2]);if(!placed.ok)return placed;
 const front=g.front[position],z=g.step[position],base=partOf(work,moduleRoot);
 for(const item of ['rackL','rackR']){
  const support=childPart(work,rack.root,item);
  if(!support)return fail(`${ITEM_NAMES[item]}已拆下，請先裝回。`);
  const x=item==='rackL'?-g.x:g.x,xs=[x-g.half,x+g.half];
  const slot=cutBox(work,base,rack.root,{x:xs,y:[front-g.T,FAR]},support.id);
  if(sheet&&(base.boxPanel.cuts||[]).some(q=>q.src===base.id&&q.x<slot.x+slot.w+2&&slot.x<q.x+q.w+2&&q.y<slot.y+slot.h+2&&slot.y<q.y+q.h+2))return fail('工具槽撞到接口槽，請減少槽深、數量或寬度。');
  const done=setCuts(work,base.id,[slot]);if(!done.ok)return done;
  if(!sheet){const wall=partOf(work,box.parts.front.id),cut=setCuts(work,wall.id,[cutBox(work,wall,rack.root,{x:xs,z:[-FAR,z+p.t]},support.id)]);if(!cut.ok)return cut;}
 }
 for(const c of sheet?[partOf(work,moduleRoot)]:work.comps.filter(q=>q.boxPanel?.rootPart===moduleRoot))label(work,c,sheet?'rackTray':'rackBox');
 setProduct(partOf(work,rackRoot),'rack',{...p,[sheet?'tray':'box']:1,[sheet?'trayAt':'boxAt']:POSITIONS.indexOf(position)+1});
 return {ok:true,work};
}

/** Joins the unit holding this module can take now. `target` is the other party's root part
 * (lower box, cabinet, rack, box or tray). Only possible joins are returned; the reasons of the others
 * are collected in `failed` so the user can be told what to change. */
export function findJoins(work,moduleId,failed=[]){
 const own=work.comps.find(c=>c.moduleId===moduleId&&c.boxPanel);
 if(!own)return [];
 const rootOf=c=>c.boxPanel.role==='sheet'?c:partOf(work,c.boxPanel.rootPart);
 const roots=work.comps.filter(c=>c.boxPanel?.role==='base'&&c.boxPanel.rootPart===c.id);
 const trays=work.comps.filter(c=>c.boxPanel?.item==='rackTray');
 const product=productRoot(work,own),kind=product?.boxPanel.product.kind;
 const unit=kind==='cabinet'||kind==='rack'?product:rootOf(own),name=c=>moduleOf(work,c.moduleId)?.name||c.id;
 const out=[],free=c=>!moduleOf(work,c.moduleId).mount;
 const attempt=(result,entry)=>{if(result.ok)out.push(entry);else failed.push({label:entry.label,reason:result.reason});};
 const tryDrawer=(cab,box)=>{if(free(box))for(const level of [1,2])attempt(joinDrawer(work,{cabinetRoot:cab.id,boxRoot:box.id,level}),{kind:'drawer',target:(unit===cab?box:cab).id,level,label:`放入抽屜櫃第 ${level} 層（${name(unit===cab?box:cab)}）`});};
 const tryRack=(rack,part)=>{if(free(part))for(const position of POSITIONS)attempt(joinRack(work,{rackRoot:rack.id,moduleRoot:part.id,position}),{kind:'rack',target:(unit===rack?part:rack).id,position,label:`裝到工具架 ${position} 位（${name(unit===rack?part:rack)}）`});};
 const products=k=>work.comps.filter(c=>c.boxPanel?.product?.kind===k);
 if(kind==='cabinet'&&unit===product)roots.forEach(box=>tryDrawer(unit,box));
 else if(kind==='rack'&&unit===product)[...roots,...trays].forEach(part=>tryRack(unit,part));
 else if(unit){
  if(unit.boxPanel.role==='base'){
   if(free(unit))for(const other of roots)if(other!==unit&&free(other))attempt(joinStack(work,{lowerRoot:other.id,upperRoot:unit.id}),{kind:'stack',target:other.id,label:`堆疊到…（${name(other)}）`});
   products('cabinet').forEach(cab=>tryDrawer(cab,unit));
  }
  products('rack').forEach(rack=>tryRack(rack,unit));
 }
 return out;
}

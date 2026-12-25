/** Shared pure helpers for the panel products (SDD-PANEL-PRODUCT-LIBRARY 5b). A panel pose is
 * {R,p}: panel-centred coordinates -> the frame of a root panel. Loaded on demand only. */
import '../box-maker/panel-cuts.js';
import {normalizeBoxPanel,boxPanelSize} from '../box-maker/box-contract.js';
import {buildBox,boxRoles} from '../box-maker/box-generator.js';
import {BOX_NAMES} from '../box-maker/box-config.js';
import {buildFaceCandidate} from '../../blocks/face-candidate.js';
import {solveFaceMate} from '../../blocks/face-mate.js';

export const FAR=1e5,EPS=1e-6;
export const fail=reason=>({ok:false,reason});
export const fmt=n=>Number(n.toFixed(3));
export const ITEM_NAMES={lower:'下盒',upper:'上盒',locL:'左定位板',locR:'右定位板',cabBase:'櫃底板',cabTop:'櫃頂板',cabL:'櫃左側板',cabR:'櫃右側板',cabShelf:'中間層板',drawer1:'第 1 層抽屜',drawer2:'第 2 層抽屜',rackBase:'支架底板',rackBack:'支架背板',rackL:'左支撐',rackR:'右支撐',rackBox:'架上整理盒',rackTray:'工具托板',napBase:'餐巾架底板',napFront:'前側板',napBack:'後側板',napL:'左橫檔',napR:'右橫檔',toteBase:'提籃底板',toteFront:'提籃前板',toteBack:'提籃後板',toteL:'左端板',toteR:'右端板',binBase:'零件盒底板',binL:'左斜板',binR:'右斜板',binFront:'前擋板',binBack:'零件盒後板'};

/** Orientations: images of the panel's x, y, z axes (z = x × y). */
const basis=(x,y)=>{const z=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];return [0,1,2].map(i=>[x[i],y[i],z[i]]);};
export const FLAT=basis([1,0,0],[0,1,0]),LEFT=basis([0,1,0],[0,0,1]),RIGHT=basis([0,-1,0],[0,0,1]),UPRIGHT=basis([1,0,0],[0,0,1]);
const apply=(R,v)=>R.map(row=>row[0]*v[0]+row[1]*v[1]+row[2]*v[2]);
const transpose=R=>R[0].map((_,i)=>R.map(row=>row[i]));
const times=(A,B)=>transpose(transpose(B).map(col=>apply(A,col)));
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
const xyz=o=>[o.x,o.y,o.z];

/** Editable copy of a source work; params and modules always present. */
export function fork(source){
 const work=structuredClone(source);
 work.modules||=[];work.params=work.params||work.topo?.params||{};work.comps||=[];
 return work;
}
export const emptyWork=(t,counter=10)=>({kind:'blocks',v:1,counter,comps:[],modules:[],params:{},stockMm:t,exportSettings:{holeDiameterMm:3.4}});
export const partOf=(work,id)=>work.comps.find(c=>c.id===id);
export const moduleOf=(work,id)=>work.modules.find(m=>m.id===id);
export const hostModule=(work,comp)=>moduleOf(work,comp.moduleId)?.mount?.to.module;
/** The module and everything mounted on it. */
export function subtree(work,moduleId){
 const ids=new Set([moduleId]);
 for(let n=0;n!==ids.size;){n=ids.size;for(const m of work.modules)if(ids.has(m.mount?.to.module))ids.add(m.id);}
 return ids;
}
export const size=c=>{const {length,width}=boxPanelSize(c.boxPanel);return {l:length,w:width,t:c.stock.thicknessMm};};
const centre=c=>[(c.p1.x+c.p2.x)/2,c.p1.y,0];
function modulePose(work,id,seen=new Set()){
 const mount=moduleOf(work,id)?.mount;
 if(!mount?.face||seen.has(id))return {R:FLAT,T:[0,0,0]};
 seen.add(id);
 const host=modulePose(work,mount.to.module,seen);
 return {R:times(host.R,mount.face.rotation),T:add(apply(host.R,xyz(mount.face.translation)),host.T)};
}
function panelPose(work,c){const m=modulePose(work,c.moduleId);return {R:m.R,p:add(apply(m.R,centre(c)),m.T)};}
/** Pose of a panel in the frame of another panel. */
export function relPose(work,c,root){
 const a=panelPose(work,c),b=panelPose(work,root),inv=transpose(b.R);
 return {R:times(inv,a.R),p:apply(inv,sub(a.p,b.p))};
}

/** Face-mount `child` on `host` so that its pose in the host panel frame is {R,p}. Mutates work. */
export function place(work,child,host,R,p){
 const box=s=>({min:{x:-s.l/2,y:-s.w/2,z:-s.t/2},max:{x:s.l/2,y:s.w/2,z:s.t/2}}),hs=size(host),cs=size(child);
 for(const childFace of ['bottom','back','front','left','right','top'])for(let q=0;q<4;q++){
  const mate=solveFaceMate({hostBox:box(hs),childBox:box(cs),hostFace:'top',childFace,quarterTurns:q});
  if(mate.rotation.some((row,i)=>row.some((v,j)=>Math.abs(v-R[i][j])>EPS)))continue;
  const at=add(apply(R,xyz(mate.child.center)),p);
  const done=buildFaceCandidate(work,{childId:child.moduleId,hostEndpoint:{moduleId:host.moduleId,partId:host.id},childEndpoint:{partId:child.id},reselect:true,
   selection:{hostFace:'top',childFace,alignU:0,alignV:0,offsetU:at[0],offsetV:at[1],gap:0,quarterTurns:q,faceRelations:[{kind:'mate',hostFaces:['top'],childFaces:[childFace],offsetMm:at[2]-hs.t/2}]}});
  if(!done.ok)return done;
  work.modules=structuredClone(done.work.modules);
  return {ok:true};
 }
 return fail('無法以選面接合表示這個擺放方向。');
}

/** Face-mount with the pose given in the frame of a root panel. */
export function placeAt(work,child,host,root,R,p){
 const h=relPose(work,host,root),inv=transpose(h.R);
 return place(work,child,host,times(inv,R),apply(inv,sub(p,h.p)));
}

/** Cut rectangle from a box {x,y,z:[lo,hi]} given in the root panel frame. */
export function cutBox(work,comp,root,box,src){
 const {R,p}=relPose(work,comp,root),inv=transpose(R),{l,w}=size(comp);
 const ends=[0,1].map(end=>apply(inv,sub(['x','y','z'].map((k,i)=>box[k]?.[end]??p[i]+(end?FAR:-FAR)),p)));
 const range=(i,half)=>[Math.max(-half,Math.min(ends[0][i],ends[1][i])),Math.min(half,Math.max(ends[0][i],ends[1][i]))].map(v=>Math.round(v*1e6)/1e6);
 const [x0,x1]=range(0,l/2),[y0,y1]=range(1,w/2);
 return {x:x0,y:y0,w:Math.round((x1-x0)*1e6)/1e6,h:Math.round((y1-y0)*1e6)/1e6,src};
}
/** Replace the cuts that come from the given sources; an invalid outline rejects the whole join. */
export function setCuts(work,partId,cuts){
 const comp=partOf(work,partId),sources=new Set(cuts.map(q=>q.src));
 const boxPanel={...comp.boxPanel,cuts:[...(comp.boxPanel.cuts||[]).filter(q=>!sources.has(q.src)),...cuts.filter(q=>q.w>EPS&&q.h>EPS)]};
 if(!boxPanel.cuts.length)delete boxPanel.cuts;
 const out=normalizeBoxPanel(boxPanel);
 if(!out)return fail(`${moduleOf(work,comp.moduleId)?.name||partId} 的槽口會切斷板件或破壞外形，請調整尺寸或位置。`);
 comp.boxPanel=out;
 return {ok:true};
}
/** Give a loose panel its own outline and closed openings. */
export function setShape(work,partId,{shape,openings}){
 const comp=partOf(work,partId),out=normalizeBoxPanel({...comp.boxPanel,shape,openings});
 if(!out)return fail(`${moduleOf(work,comp.moduleId)?.name||partId}的外形或榫孔放不下，請調整尺寸。`);
 comp.boxPanel=out;
 return {ok:true};
}
/** Ids not yet used anywhere in the work. */
export function freshIds(work,key){
 const used=new Set();
 (function visit(v){if(typeof v==='string')used.add(v);else if(v&&typeof v==='object'){Object.keys(v).forEach(k=>used.add(k));Object.values(v).forEach(visit);}})(work);
 let part=key,n=1;
 const all=id=>({part:id,module:'M_'+id,p1:id+'A',p2:id+'B',param:id+'Length'});
 while(Object.values(all(part)).some(id=>used.has(id)))part=`${key}_${n++}`;
 return all(part);
}
export const label=(work,comp,item)=>{
 // A box that becomes part of another unit is no longer a product root of its own.
 const {product,...panel}=comp.boxPanel;
 comp.boxPanel={...panel,item};
 const m=moduleOf(work,comp.moduleId);
 if(m&&ITEM_NAMES[item])m.name=comp.boxPanel.role==='sheet'?ITEM_NAMES[item]:`${ITEM_NAMES[item]}・${BOX_NAMES[comp.boxPanel.role]}`;
};
/** One flat panel as its own design; `ids` keeps the identity across a rebuild. */
export function addSheet(work,{item,l,w,t,origin={x:0,y:0},ids={},color='#27ae60'}){
 // The part id must differ from the item label, or copying would rename the label with it.
 const id=ids[item]||freshIds(work,item+'_sheet'),x=origin.x-l/2;
 const comp={type:'bar',id:id.part,moduleId:id.module,p1:{id:id.p1,type:'fixed',x,y:origin.y},p2:{id:id.p2,type:'fixed',x:x+l,y:origin.y},lenParam:id.param,fixedLen:true,frameSeparate:true,snapLength:false,color,
  boxPanel:{v:1,role:'sheet',settings:{lengthMm:l,widthMm:w,thicknessMm:t},item},stock:{widthMm:w,thicknessMm:t,material:'unspecified'}};
 if(!normalizeBoxPanel(comp.boxPanel))return fail(`${ITEM_NAMES[item]||item}尺寸超出可製作範圍（${fmt(l)}×${fmt(w)}×${fmt(t)} mm）。`);
 work.comps.push(comp);work.params[id.param]=l;
 work.modules.push({id:id.module,name:ITEM_NAMES[item]||item,base:id.p1,outputs:[{id:'panel',name:ITEM_NAMES[item]||item,at:id.p1,body:{kind:'bar',id:id.part}}],mount:null});
 return {ok:true,comp};
}
export const fingerSettings=s=>({jointKind:'finger',lengthMm:s.l,widthMm:s.w,heightMm:s.h,thicknessMm:s.t,clearanceMm:s.c,panels:{lid:false,front:true,back:true,left:true,right:true}});
/** A finger box from the existing generator, labelled; returns its base panel. */
export function addBox(work,settings,item,{ids={},origin={x:0,y:0}}={}){
 const own={};
 for(const role of ['base','front','back','left','right'])own[role]=ids[item+':'+role]||freshIds(work,item+'_'+role);
 const built=buildBox(settings,{ids:own,origin});
 if(!built.ok)return built;
 work.comps.push(...structuredClone(built.work.comps));work.modules.push(...structuredClone(built.work.modules));Object.assign(work.params,built.work.params);
 for(const c of work.comps.filter(c=>c.boxPanel?.rootPart===own.base.part))label(work,c,item);
 return {ok:true,comp:partOf(work,own.base.part)};
}
/** A complete finger box: every panel present and still on its base, nothing foreign on it
 * (`guests` may stay on its walls). The base itself may be mounted on something else. */
export function boxUnit(work,rootPart,guests=()=>false){
 const base=partOf(work,rootPart);
 if(base?.boxPanel?.role!=='base'||base.boxPanel.rootPart!==rootPart||base.boxPanel.settings.jointKind!=='finger')return fail(`${rootPart} 不是指接榫整理盒。`);
 const s=base.boxPanel.settings,parts={};
 for(const role of boxRoles(s)){
  const found=work.comps.filter(c=>c.boxPanel?.rootPart===rootPart&&c.boxPanel.role===role);
  if(found.length!==1||role!=='base'&&hostModule(work,found[0])!==base.moduleId)return fail(`整理盒缺少或已拆下${BOX_NAMES[role]}，請先裝回完整盒體。`);
  parts[role]=found[0];
 }
 const own=new Set(Object.values(parts).map(c=>c.moduleId));
 const outside=work.comps.find(c=>!own.has(c.moduleId)&&own.has(hostModule(work,c))&&!guests(c));
 if(outside)return fail(`整理盒上還接著 ${moduleOf(work,outside.moduleId)?.name||outside.id}，請先拆下。`);
 return {ok:true,base,parts,settings:s,outer:{width:s.lengthMm+2*s.thicknessMm,depth:s.widthMm+2*s.thicknessMm,height:s.heightMm+s.thicknessMm}};
}
/** The product root that owns this part: the nearest ancestor carrying `product`. */
export function productRoot(work,comp){
 for(let id=comp?.moduleId,seen=new Set();id&&!seen.has(id);id=moduleOf(work,id)?.mount?.to.module){
  seen.add(id);
  const root=work.comps.find(c=>c.moduleId===id&&c.boxPanel?.product);
  if(root)return root;
 }
}
/** A product stands on its base: its root design uses the xy placement plane (3D shows z up). */
export const upright=(work,comp)=>{moduleOf(work,comp.moduleId).placementPlane||='xy';};
export function setProduct(root,kind,settings){root.boxPanel={...root.boxPanel,product:{kind,settings}};}
export const finite=(s,keys)=>keys.find(k=>typeof s[k]!=='number'||!Number.isFinite(s[k]));
/** Finger segment of a span (centred on 0) that holds [at-half,at+half] with 1 mm to spare. */
export function segmentFit(span,count,clearance,at,half){
 let near=null;
 for(let i=0;i<count;i++){
  const lo=-span/2+span*i/count+clearance/2+1+half,hi=-span/2+span*(i+1)/count-clearance/2-1-half;
  if(lo>hi+EPS)continue;
  const v=Math.min(hi,Math.max(lo,at));
  if(near===null||Math.abs(v-at)<Math.abs(near-at))near=v;
 }
 return {ok:near!==null&&Math.abs(near-at)<EPS,near};
}

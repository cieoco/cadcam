/** Product table, whole-product checks and atomic in-place changes (SDD 5b). */
import {buildStack,normalize as stackSettings,DEFAULTS as STACK} from './stack.js';
import {buildCabinet,normalize as cabinetSettings,cabinetSize,DEFAULTS as CABINET} from './cabinet.js';
import {buildRack,normalize as rackSettings,DEFAULTS as RACK,POSITIONS} from './rack.js';
import {buildNapkin,normalize as napkinSettings,DEFAULTS as NAPKIN} from './napkin.js';
import {buildTote,normalize as toteSettings,DEFAULTS as TOTE} from './tote.js';
import {buildBin,normalize as binSettings,DEFAULTS as BIN} from './bin.js';
import {drawerState,setDrawerOpen,rackPosition} from './joins.js';
import {fail,fork,partOf,moduleOf,hostModule,subtree,relPose,productRoot,ITEM_NAMES,EPS} from './common.js';
import {validateFaceCandidate,faceSourceRevision} from '../../blocks/face-candidate.js';
import {unmountModule,instantiateComposite,COMPOSITE_MAX_MODULES} from '../../blocks/module-operations.js';

const field=(key,label,min,max,step,group)=>({key,label,min,max,step,...(group?{group}:{})});
const boxFields=[field('l','內長',60,400,.5,'盒體'),field('w','內寬',60,400,.5,'盒體'),field('t','盒板厚',2.5,3.5,.1,'盒體'),field('c','配合總間隙',0,1,.05,'盒體')];
const fitFields=[field('t','板厚',2.5,3.5,.1,'板厚與配合'),field('c','配合總間隙',0,1,.05,'板厚與配合')];
export const PRODUCTS=Object.freeze([
 {kind:'stack',name:'可堆疊收納盒',defaults:STACK,fields:[...boxFields,field('h1','下盒內高',25,120,1),field('h2','上盒內高',25,120,1),
  field('o','定位板露出',3,40,1,'定位板'),field('d','跨入深度',8,60,1,'定位板'),field('y','定位板位置',-200,200,.5,'定位板'),field('plateT','定位板厚',2.5,3.5,.1,'定位板')]},
 {kind:'cabinet',name:'多層抽屜櫃',defaults:CABINET,fields:[...boxFields,field('h','抽屜內高',25,120,1,'盒體'),
  field('frameT','櫃板厚',2.5,3.5,.1,'櫃體'),field('s','左右側隙',0,50,.5,'櫃體'),field('u','頂隙',0,50,.5,'櫃體'),field('b','後方餘量',0,50,.5,'櫃體'),field('r','最小支承重疊',5,100,1,'櫃體')]},
 {kind:'rack',name:'模組化工具架',defaults:RACK,fields:[...boxFields,field('h','盒內高',25,120,1,'盒體'),
  field('frameT','支架板厚',2.5,3.5,.1,'支架'),field('span','支撐間距',20,400,1,'支架'),field('hA','A 位高度',8,100,1,'支架'),field('rise','階高差',8,100,1,'支架'),field('maxW','可放寬度',40,500,.5,'支架'),field('maxD','可放深度',40,500,.5,'支架'),
  field('toolCount','工具槽數量',0,12,1,'托板'),field('toolW','工具槽寬',1,60,.5,'托板'),field('toolDepth','工具槽深',1,80,1,'托板')]},
 {kind:'napkin',name:'餐巾架',defaults:NAPKIN,fields:[field('l','內長',80,300,1,'外形'),field('g','放置厚度',15,120,1,'外形'),field('h','側板高',50,200,1,'外形'),
  field('scoop','取用缺口深',0,60,1,'外形'),field('round','側板圓角',3,30,1,'外形'),field('bar','橫檔高',20,80,1,'橫檔'),field('lift','橫檔離底',4,100,1,'橫檔'),
  ...fitFields]},
 {kind:'tote',name:'雙耳提籃',defaults:TOTE,fields:[field('l','內長',100,380,1,'外形'),field('w','內寬',100,250,1,'外形'),field('h','側板高',35,150,1,'外形'),field('ear','提耳高',44,100,1,'外形'),
  field('foot','腳高',6,40,1,'端板'),field('round','提耳圓角',6,25,1,'端板'),...fitFields]},
 {kind:'bin',name:'斜口零件盒',defaults:BIN,fields:[field('w','內寬',40,300,1,'外形'),field('d','內深',70,300,1,'外形'),field('h','後板高',50,200,1,'外形'),field('lip','前擋高',26,180,1,'外形'),
  field('round','斜板圓角',3,15,1,'側板'),...fitFields]}
]);
const KINDS={stack:[buildStack,stackSettings],cabinet:[buildCabinet,cabinetSettings],rack:[buildRack,rackSettings],napkin:[buildNapkin,napkinSettings],tote:[buildTote,toteSettings],bin:[buildBin,binSettings]};
export function buildProduct(kind,settings={},options={}){
 if(!KINDS[kind])return fail('未知的作品種類。');
 return KINDS[kind][0](settings,options);
}
/** Full-work material check; a cabinet is also checked with each level moved on its own. */
async function check(work){
 const candidate={ok:true,work,sourceRevision:faceSourceRevision(work),selectionRevision:null,validation:{status:'not_checked',checks:[{status:'pass',code:'placement_valid'},{status:'not_checked',code:'fastener_not_requested'}]}};
 return validateFaceCandidate(candidate);
}
export async function checkedProduct(kind,settings={},options={}){
 const built=buildProduct(kind,settings,options);
 return built.ok?checkedWork(built):built;
}
async function checkedWork(built){
 const checked=await check(built.work),bad=reason=>({...checked,ok:false,saveable:false,reason});
 if(!checked.saveable||checked.validation.status!=='pass')return bad(checked.reason||'組立幾何未通過材料檢查。');
 const drawers=built.work.comps.filter(c=>c.boxPanel?.role==='base'&&/^drawer[12]$/.test(c.boxPanel.item||''));
 if(drawers.length){
  const max=drawerState(built.work,drawers[0].id).max,states=[[0,0],[max/2,max],[max,max/2]];
  for(const opens of states){
   let work=built.work;
   for(const [i,d] of drawers.entries()){const moved=setDrawerOpen(work,{boxRoot:d.id,open:opens[i]});if(!moved.ok)return bad(moved.reason);work=moved.work;}
   if((await check(work)).validation.status!=='pass')return bad('抽屜拉出時材料互相干涉。');
  }
 }
 return {...checked,ok:true,saveable:true,work:built.work,rootPart:built.rootPart,settings:built.settings};
}

const keyOf=c=>(c.boxPanel?.item||c.id)+(c.boxPanel?.role==='sheet'?'':':'+c.boxPanel?.role);
/** What is mounted now: removed attachments are not rebuilt. */
function stateOf(work,root,members){
 const {kind,settings}=root.boxPanel.product,has=key=>members.find(c=>keyOf(c)===key),out={...settings};
 if(kind==='stack'){
  out.upper=has('upper:base')?1:0;out.locators=has('locL')||has('locR')?1:0;
 }else if(kind==='cabinet'){
  for(const level of [1,2]){const d=has(`drawer${level}:base`),state=d&&drawerState(work,d.id);out['drawer'+level]=state?.level===level?1:0;out['open'+level]=state?.level===level?state.open:0;}
  out.drawers=out.drawer1||out.drawer2?1:0;
 }else if(kind==='rack')for(const [name,key] of [['box','rackBox:base'],['tray','rackTray']]){
  const part=has(key),at=part&&rackPosition(work,part,root);
  out[name]=part?1:0;if(at)out[name+'At']=POSITIONS.indexOf(at)+1;
 }
 return out;
}
/** Build the product in its current detach state (a lifted upper box leaves the plates behind). */
function shaped(kind,state,options){
 const {locators,...settings}=state,stacked=kind==='stack'&&(settings.upper||locators);
 const built=buildProduct(kind,stacked?{...settings,upper:1}:settings,options);
 if(!built.ok||!stacked||settings.upper)return built;
 const base=built.work.comps.find(c=>c.boxPanel.item==='upper'&&c.boxPanel.role==='base');
 const off=unmountModule(built.work.comps,built.work.modules,base.moduleId,built.work.params);
 const gone=subtree({modules:off.modules},base.moduleId);
 return {...built,work:{...built.work,comps:off.comps.filter(c=>!gone.has(c.moduleId)),modules:off.modules.filter(m=>!gone.has(m.id))}};
}
const near=(a,b)=>Array.isArray(a)?a.length===b.length&&a.every((v,i)=>near(v,b[i])):Math.abs(a-b)<1e-5;
/** Compare one actual panel with the freshly generated one, ignoring ids. */
function signature(work,c,root){
 const byId=id=>{const o=partOf(work,id);return o?keyOf(o):'?';},host=hostModule(work,c),{product,cuts=[],rootPart,shape,openings,...panel}=c.boxPanel,flat=r=>r.map(q=>[q.x,q.y,q.r||0].map(v=>Math.round(v*1e4)/1e4));
 const {R,p}=relPose(work,c,root);
 return {panel:JSON.stringify([panel.role,panel.settings,c.stock.thicknessMm,shape&&flat(shape),openings?.map(flat)]),host:host?byId(work.comps.find(o=>o.moduleId===host)?.id):'',R,p,
  cuts:cuts.map(q=>[byId(q.src),q.x,q.y,q.w,q.h]).sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]||a[2]-b[2])};
}
export function productAt(source,partId){
 const work=fork(source),root=productRoot(work,partOf(work,partId));
 if(!root)return null;
 const {kind}=root.boxPanel.product,ids=subtree(work,root.moduleId),members=work.comps.filter(c=>ids.has(c.moduleId)),settings=stateOf(work,root,members);
 const info=reason=>({kind,root:root.id,settings,complete:!reason,reason});
 const name=c=>moduleOf(work,c.moduleId)?.name||c.id;
 if(moduleOf(work,root.moduleId).mount)return info('整組接在其他零件上，請先拆下外部接合。');
 const actual=new Map(members.map(c=>[keyOf(c),c]));
 const twice=members.find(c=>actual.get(keyOf(c))!==c);
 if(twice)return info(`重複的零件：${name(twice)}。`);
 const built=shaped(kind,settings,{origin:{x:(root.p1.x+root.p2.x)/2,y:root.p1.y}});
 if(!built.ok)return info(built.reason);
 const expected=new Map(built.work.comps.map(c=>[keyOf(c),c])),base=partOf(built.work,built.rootPart);
 const extra=[...actual].find(([k,c])=>!expected.has(k)||!c.boxPanel);
 if(extra)return info(`另接了其他零件：${name(extra[1])}。`);
 const missing=[...expected.keys()].find(k=>!actual.has(k));
 if(missing){const [item]=missing.split(':');return info(`缺少${ITEM_NAMES[item]||item}的板件。`);}
 for(const [key,c] of actual){
  const a=signature(work,c,root),b=signature(built.work,expected.get(key),base);
  if(a.panel!==b.panel)return info(`${name(c)}的尺寸與整組設定不符。`);
  if(a.host!==b.host||!near(a.R,b.R)||!near(a.p,b.p))return info(`${name(c)}的接合位置已改過。`);
  if(a.cuts.length!==b.cuts.length||a.cuts.some((q,i)=>q[0]!==b.cuts[i][0]||!near(q.slice(1),b.cuts[i].slice(1))))return info(`${name(c)}的切口與整組設定不符。`);
 }
 return info('');
}
/** Add a product, or rebuild one in place keeping ids, names, materials, place and drawer travel. */
export async function planProductChange(source,settings,{kind,rootPart=null}={}){
 const original=source;source=fork(source);
 let info=null,options={},state={...settings};
 if(rootPart){
  info=productAt(source,rootPart);
  if(!info||info.root!==rootPart||kind&&info.kind!==kind)return fail('找不到這組作品，請重新開啟。');
  if(!info.complete)return fail(info.reason);
  kind=info.kind;
  const flags=['upper','locators','drawers','drawer1','drawer2','open1','open2','box','boxAt','tray','trayAt'];
  state={...info.settings,...settings,...Object.fromEntries(flags.filter(k=>k in info.settings).map(k=>[k,info.settings[k]]))};
  if(kind==='cabinet')for(const k of ['open1','open2'])if(!(state[k]<=cabinetSize(cabinetSettings(state)).maxOpen+EPS))state[k]=0;
  const root=partOf(source,rootPart),members=subtree(source,root.moduleId),prior=source.comps.filter(c=>members.has(c.moduleId));
  const ids=Object.fromEntries(prior.map(c=>[keyOf(c),{part:c.id,module:c.moduleId,p1:c.p1.id,p2:c.p2.id,param:c.lenParam}]));
  options={ids,origin:{x:(root.p1.x+root.p2.x)/2,y:root.p1.y}};
  if(Math.abs(root.p2.y-root.p1.y)>EPS||root.p2.x<=root.p1.x)return fail('作品基準已旋轉，請先還原基準方向再修改尺寸。');
 }
 if(!KINDS[kind])return fail('未知的作品種類。');
 const built=shaped(kind,state,options);
 if(!built.ok)return built;
 const need=built.work.modules.length,used=rootPart?subtree(source,partOf(source,rootPart).moduleId).size:0,free=COMPOSITE_MAX_MODULES-(source.modules.length-used);
 if(need>free)return fail(`作品最多 ${COMPOSITE_MAX_MODULES} 個設計；這組需要 ${need} 個，目前只剩 ${Math.max(0,free)} 個。`);
 const preview=await checkedWork(built);
 if(!preview.ok)return fail(preview.reason);
 let added=structuredClone({comps:built.work.comps,modules:built.work.modules,params:built.work.params,counter:source.counter||0});
 if(!rootPart){
  const tokens=new Set(),visit=v=>{if(typeof v==='string')tokens.add(v);else if(v&&typeof v==='object')Object.values(v).forEach(visit);};visit(source);
  const right=Math.max(0,...source.comps.flatMap(c=>[c.p1?.x,c.p2?.x,c.p3?.x].filter(Number.isFinite)));
  added=instantiateComposite({kind:'blocks-composite',...added},{counter:source.counter||0,existingTokens:tokens,place:{x:source.comps.length?right+200:0,y:0}});
 }else{
  added.comps=added.comps.map(c=>({...c,stock:{...c.stock,material:partOf(source,c.id)?.stock?.material||'unspecified'}}));
  // What the user already set on a design (name, placement plane) wins over the generated value.
  added.modules=added.modules.map(m=>{const old=moduleOf(source,m.id);return {...old,...m,name:old?.name||m.name,...(old?.placementPlane?{placementPlane:old.placementPlane}:{})};});
 }
 const merge=(list,next)=>[...list.map(x=>next.find(n=>n.id===x.id)||x),...next.filter(n=>!list.some(x=>x.id===n.id))];
 const work={...structuredClone(original),comps:merge(source.comps,added.comps),modules:merge(source.modules,added.modules),params:{...source.params,...added.params},counter:Math.max(source.counter||0,added.counter)};
 delete work.topo;
 if(Array.isArray(source.assemblyMembers))work.assemblyMembers=[...new Set([...source.assemblyMembers,...added.modules.map(m=>m.id)])];
 const at=built.work.comps.findIndex(c=>c.id===built.rootPart),root=added.comps[at];
 return {ok:true,work,preview,rootPart:root.id,rootModule:root.moduleId};
}

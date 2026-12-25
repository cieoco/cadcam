/** 由外框剝殼產生的櫃體：外框、拆掉的面、各層淨高與用途決定所有板片。 */
import {slotProblem} from '../../blocks/module-slots.js';
import {boxPanelSize,normalizeBoxSettings,FINGER_BOX_DEFAULTS} from './box-config.js';
import {SHELL_NAMES} from './cabinet-names.js';
import {normalizeShell,isShellRole,shellLevel,shellSize,shellWalls,shellWallClash,SHELL_LAYERS,SHELL_COLS,WALL_WEB} from './shell-geometry.js';
import {buildBox,boxRoles} from './box-generator.js';
import {isShell,drawerSpace,drawerOuter,drawerFit,drawerTravel,drawerState,seatDrawer} from './cabinet-generator.js';
import {buildFaceCandidate} from '../../blocks/face-candidate.js';
import {checkConnected} from './connected-check.js';
import {instantiateComposite} from '../../blocks/module-operations.js';

export {SHELL_NAMES,SHELL_LAYERS,SHELL_COLS,isShell};
export const SHELL_FACES=Object.freeze({front:'前面',back:'後面',top:'頂面',left:'左面',right:'右面',bottom:'底面'});
export const SHELL_DEFAULTS=Object.freeze({widthMm:134,depthMm:90,heightMm:121,thicknessMm:3,clearanceMm:.15,overlapMm:30});
const ROLES=['base','left','right','back',...Array.from({length:SHELL_LAYERS-1},(_,i)=>`shelf${i+1}`),'top',...Array.from({length:SHELL_LAYERS},(_,i)=>[1,2].map(j=>`wall${i+1}${j}`)).flat()],GAP={side:1,top:3,rear:4};
const fixed=v=>Math.round(v*1e6)/1e6,fmt=v=>Number(v.toFixed(2)),fail=reason=>({ok:false,reason});
export const shellRoles=s=>ROLES.filter(r=>isShellRole(s,r));

/** 拆掉的面決定形狀。不支援時說明原因與最接近的可用形狀，不替使用者改選擇。 */
export function shellShape(open){
 const has=f=>open.includes(f),key=['front','back','top'].filter(has).join('+');
 if(['left','right','bottom'].some(has))return {ok:false,reason:'左面、右面與底面要承接其他板，請先保留。要從側邊取物時，把那一面當成前面來設計。'};
 return {
  top:{ok:true,kind:'box',name:'開口盒'},
  'front+back':{ok:true,kind:'shell',back:false,top:true,name:'前後通的櫃'},
  'front+top':{ok:true,kind:'shell',back:true,top:false,name:'有背板的開頂架'},
  front:{ok:true,kind:'shell',back:true,top:true,name:'前開櫃'}
 }[key]||{ok:false,reason:{
  '':'六面全封閉就拿不到裡面，請至少拆掉前面或頂面。',
  back:'請改拆前面，把作品轉向即可。',
  'back+top':'請改拆前面與頂面，把作品轉向即可。',
  'front+back+top':'只剩底板與兩側板，左右容易歪斜。請裝回後面或頂面。'
 }[key]};
}
/** 各層淨高總和；分層數改變時平均分配。 */
export const shellClearTotal=(o,shape,n)=>fixed(o.heightMm-(n+(shape.top?1:0))*o.thicknessMm);
export const evenClears=(o,shape,n)=>Array.from({length:n},()=>fixed(shellClearTotal(o,shape,n)/n));
/** 一層的左右淨寬合計；格數改變時平均分配。 */
export const shellColTotal=(o,n)=>fixed(o.widthMm-(n+1)*o.thicknessMm);
export const evenCols=(o,n)=>Array.from({length:n},()=>fixed(shellColTotal(o,n)/n));
export function shellSettings(o,shape,clears,cols=null){
 const list=[...clears],diff=shellClearTotal(o,shape,list.length)-list.reduce((a,b)=>a+b,0);
 if(Math.abs(diff)<1e-3)list[list.length-1]=fixed(list.at(-1)+diff);
 return {jointKind:'shell',widthMm:o.widthMm,depthMm:o.depthMm,heightMm:o.heightMm,thicknessMm:o.thicknessMm,clearanceMm:o.clearanceMm,overlapMm:o.overlapMm,back:shape.back,top:shape.top,clears:list,...(cols?.some(l=>l.length>1)?{cols:cols.map(l=>{const v=[...l],d=shellColTotal(o,v.length)-v.reduce((a,b)=>a+b,0);if(Math.abs(d)<1e-3)v[v.length-1]=fixed(v.at(-1)+d);return v;})}:{})};
}
/** 開口盒：外框往內扣成整理盒的內尺寸。 */
export const shellBox=o=>({...FINGER_BOX_DEFAULTS,lengthMm:fixed(o.widthMm-2*o.thicknessMm),widthMm:fixed(o.depthMm-2*o.thicknessMm),heightMm:fixed(o.heightMm-o.thicknessMm),thicknessMm:o.thicknessMm});
export function shellProblem(s){
 if(normalizeShell(s))return '';
 const sum=s.clears?.reduce((a,b)=>a+b,0),total=fixed(s.heightMm-(s.clears.length+(s.top?1:0))*s.thicknessMm);
 if(s.clears.some(v=>!(v>=15)))return `每層淨高至少 15 mm。這個高度分 ${s.clears.length} 層後可分配 ${fmt(total)} mm，請減少層數或加高外框。`;
 if(Math.abs(sum-total)>=1e-4)return `各層淨高合計 ${fmt(sum)} mm，應為 ${fmt(total)} mm。`;
 if(s.cols){
  const i=s.cols.findIndex(l=>l.some(v=>!(v>=15)));if(i>=0)return `第 ${i+1} 層的格子淨寬至少 15 mm，請減少格數或加大外寬。`;
  const j=s.cols.findIndex(l=>Math.abs(l.reduce((a,b)=>a+b,0)-shellColTotal(s,l.length))>=1e-4);if(j>=0)return `第 ${j+1} 層各格淨寬合計應為 ${fmt(shellColTotal(s,s.cols[j].length))} mm。`;
  const c=shellWallClash(s);if(c)return `第 ${c.layer} 層與第 ${c.layer+1} 層的隔板只差 ${fmt(c.gap)} mm，槽口之間留料不足。請對齊，或錯開至少 ${fmt(s.thicknessMm+s.clearanceMm+WALL_WEB)} mm。`;
 }
 return '請輸入有效尺寸：外寬、外深 40–420，外高 20–420，板厚 2.5–3.5，插槽總間隙 0–0.5，最小留櫃量 20–200 mm。';
}
const spaceAt=(s,i,j=0)=>drawerSpace({boxPanel:{role:i?`shelf${i}`:'base',settings:s}},j+1);
/** 位置名稱：只有一格時不提左右。 */
export const cellName=(i,j,n)=>`第 ${i+1} 層${n<2?'':n===2?['左格','右格'][j]:['左格','中格','右格'][j]}`;
/** 由該層空間推算抽屜；放不下最小抽屜時說明差多少。 */
export function shellDrawer(s,i,thicknessMm=s.thicknessMm,j=0){
 const p=spaceAt(s,i,j),where=cellName(i,j,p.columns),t=thicknessMm,inner={lengthMm:fixed(p.lengthMm-2*GAP.side-2*t),widthMm:fixed(p.widthMm-GAP.rear-2*t),heightMm:fixed(p.heightMm-GAP.top-t)};
 for(const [k,name,min,max] of [['lengthMm','內寬',60,400],['widthMm','內深',60,400],['heightMm','內高',25,120]]){
  if(inner[k]<min)return fail(`${where}的抽屜${name}只剩 ${fmt(inner[k])} mm，至少要 ${min} mm，少 ${fmt(min-inner[k])} mm。請加大外框或改為開放。`);
  if(inner[k]>max)return fail(`${where}的抽屜${name}會是 ${fmt(inner[k])} mm，超過上限 ${max} mm。請縮小外框、增加分層或改為開放。`);
 }
 const settings=normalizeBoxSettings({...FINGER_BOX_DEFAULTS,...inner,thicknessMm:t});
 if(!settings)return fail(`${where}的抽屜尺寸無法使用。`);
 const bad=drawerFit(p,settings);return bad?fail(bad):{ok:true,settings};
}
const sameBox=(a,b)=>JSON.stringify(normalizeBoxSettings(a))===JSON.stringify(normalizeBoxSettings(b));

function join(work,child,host,selection){
 const r=buildFaceCandidate(work,{childId:child.moduleId,hostEndpoint:{moduleId:host.moduleId,outputId:'panel',partId:host.id},childEndpoint:{partId:child.id},selection:{alignU:0,alignV:0,offsetU:0,offsetV:0,gap:0,quarterTurns:0,...selection}});
 return r.ok?{...r,work:{...r.work}}:r;
}
export function buildShell(settings,{ids={},origin={x:0,y:0}}={}){
 const s=normalizeShell(settings);if(!s)return fail(shellProblem(settings));
 const rootPart=ids.base?.part||'ShellBase',t=s.thicknessMm,roles=shellRoles(s);
 let work={kind:'blocks',v:1,counter:10,comps:[],modules:[],params:{},stockMm:t,exportSettings:{holeDiameterMm:3.4}},last;
 for(const role of roles){
  const i=ids[role]||{},part=role==='base'?rootPart:i.part||`Shell${role}`,mod=i.module||`ShellMod${role}`,boxPanel={v:1,role,rootPart,settings:s},{length,width}=boxPanelSize(boxPanel),at=i.center||origin,x=at.x-length/2;
  const comp={type:'bar',id:part,moduleId:mod,p1:{id:i.p1||`${part}A`,type:'fixed',x,y:at.y},p2:{id:i.p2||`${part}B`,type:'fixed',x:x+length,y:at.y},lenParam:i.param||`${part}Length`,fixedLen:true,frameSeparate:true,color:['left','right','back'].includes(role)?'#9db7c9':'#c9a27a',boxPanel,stock:{widthMm:width,thicknessMm:t,material:'unspecified'}};
  work.comps.push(comp);work.params[comp.lenParam]=length;
  work.modules.push({id:mod,name:role==='base'?'外框作品・底板':SHELL_NAMES[role],base:comp.p1.id,outputs:[{id:'panel',name:SHELL_NAMES[role],at:comp.p1.id,body:{kind:'bar',id:part}}],mount:null,...(role==='base'?{placementPlane:'xy'}:{})});
 }
 const by=r=>work.comps.find(c=>c.boxPanel.role===r),u=(s.widthMm-t)/2,into=(h,c)=>[{kind:'mate',hostFaces:[h],childFaces:[c],offsetMm:-t}];
 const plate=(role,z)=>[role,'left',{hostFace:'top',childFace:'left',offsetU:-fixed((s.depthMm-shellSize(s,role).width)/2)||0,offsetV:fixed(z),quarterTurns:2,faceRelations:into('top','left')}];
 for(const [role,host,selection] of [
  ['left','base',{hostFace:'top',childFace:'back',offsetU:-u,quarterTurns:1,faceRelations:into('top','back')}],
  ['right','base',{hostFace:'top',childFace:'back',offsetU:u,quarterTurns:3,faceRelations:into('top','back')}],
  ...(s.back?[['back','base',{hostFace:'top',childFace:'back',offsetV:fixed((s.depthMm-t)/2)}]]:[]),
  ...s.clears.slice(1).map((_,i)=>plate(`shelf${i+1}`,shellLevel(s,i+1))),
  ...(s.top?[plate('top',(s.heightMm-t)/2)]:[]),
  // 隔板立在下方橫板上，下耳插入該板。
  ...s.clears.flatMap((_,i)=>shellWalls(s,i).map((x,j)=>{const host=i?`shelf${i}`:'base',r=`wall${i+1}${j+1}`;return [r,host,{hostFace:'top',childFace:'back',offsetU:x,offsetV:-fixed((shellSize(s,host).width-shellSize(s,r).length)/2)||0,quarterTurns:1,faceRelations:into('top','back')}];}))
 ]){last=join(work,by(role),by(host),selection);if(!last.ok)return last;work=last.work;}
 return {...last,settings:s,rootPart,work};
}
export const shellsInWork=work=>work.comps.filter(c=>isShell(c)&&c.boxPanel.role==='base'&&c.boxPanel.rootPart===c.id).map(c=>({id:c.id,moduleId:c.moduleId,name:work.modules.find(m=>m.id===c.moduleId)?.name||'外框作品',settings:c.boxPanel.settings}));
/** 目前各層：淨高與由左到右各格的用途。拆下的抽屜不算在格內。只有一格的層另把該格欄位放在層上。 */
export function shellCells(work,root){
 const s=work.comps.find(c=>c.id===root)?.boxPanel.settings;if(!s)return [];
 const states=work.modules.map(m=>drawerState(work,m.id)).filter(d=>d?.host.boxPanel.rootPart===root&&isShell(d.host));
 return s.clears.map((clearMm,i)=>{
  const cols=(s.cols?.[i]||[fixed(s.widthMm-2*s.thicknessMm)]).map((widthMm,j)=>{
   const d=states.find(d=>d.tier===i+1&&d.column===j+1);if(!d)return {widthMm,use:'open'};
   const own=d.box.boxPanel.settings,made=shellDrawer(s,i,own.thicknessMm,j);
   return {widthMm,use:'drawer',boxId:d.box.id,custom:!made.ok||!sameBox(made.settings,own),open:d.open};
  });
  const {widthMm,...only}=cols[0];
  return {clearMm,...(cols.length===1?only:{}),cols};
 });
}
const label=p=>{const {B,D,A}=drawerOuter(p);return `${fmt(B)} × ${fmt(D)} × ${fmt(A)}`;};

/** 各層用途展開成格：每層可寫 {use,boxId?} 或 {cols:[{use,boxId?},…]}。 */
const flat=cells=>cells.flatMap((c,i)=>(c.cols||[c]).map((v,j,all)=>({...v,i,j,n:all.length})));

/** 新增或修改。cells 由下往上、由左到右；boxId 指向保留的既有抽屜。 */
export async function planShell(source,settings,cells,{rootPart=null}={}){
 source={...source,modules:source.modules||[]};
 const s=normalizeShell(settings);if(!s)return fail(shellProblem(settings));
 if(cells.length!==s.clears.length||cells.some((c,i)=>(c.cols?.length||1)!==(s.cols?.[i].length||1)))return fail('分層資料不一致，請重新設定分層。');
 const params=source.params||source.topo?.params||{},mod=id=>source.modules.find(m=>m.id===id);
 const prior=rootPart?source.comps.filter(c=>isShell(c)&&c.boxPanel.rootPart===rootPart):[],base=prior.find(c=>c.id===rootPart);
 const now=rootPart?flat(shellCells(source,rootPart)):[],group=new Set(prior.map(c=>c.moduleId));
 if(rootPart){
  const expected=base&&shellRoles(base.boxPanel.settings);
  if(!base||prior.length!==expected.length||expected.some(r=>!prior.some(c=>c.boxPanel.role===r)))return fail('外框作品的板件已拆改，請建立新的外框作品。');
  if(prior.some(c=>c!==base&&!group.has(mod(c.moduleId)?.mount?.to.module)))return fail('櫃體板件已拆下，請先重新接合再修改。');
  if(mod(base.moduleId).mount)return fail('外框作品已裝在其他零件上；請先拆下外部接合，再修改。');
  if(Math.abs(base.p2.y-base.p1.y)>1e-6||base.p2.x<=base.p1.x)return fail('外框基準已旋轉，請先還原基準方向再修改。');
 }
 // 每個抽屜：沿用、重算、新增或移除。
 const drawers=[],changes=[];
 for(const cell of flat(cells)){
  if(cell.use!=='drawer')continue;const {i,j}=cell,where=cellName(i,j,cell.n);
  const old=now.find(c=>c.boxId&&c.boxId===cell.boxId),part=old&&source.comps.find(c=>c.id===old.boxId),own=part?.boxPanel.settings;
  if(cell.boxId&&!old)return fail('抽屜已拆下或移動，請重新開啟再修改。');
  if(old?.custom){const bad=drawerFit(spaceAt(s,i,j),own);if(bad)return fail(`${where}是您改過的抽屜。${bad}`);drawers.push({i,j,old,part,settings:own,keep:true});continue;}
  const made=shellDrawer(s,i,own?.thicknessMm===base?.boxPanel.settings.thicknessMm?s.thicknessMm:own?.thicknessMm??s.thicknessMm,j);if(!made.ok)return made;
  const keep=!!own&&sameBox(own,made.settings);
  if(own&&!keep)changes.push(`${where}抽屜外形 ${label(own)} → ${label(made.settings)} mm`);
  drawers.push({i,j,old,part,settings:made.settings,keep});
 }
 const removed=now.filter(c=>c.boxId&&!drawers.some(d=>d.old===c)).map(c=>c.boxId),parts=id=>source.comps.filter(c=>c.boxPanel?.rootPart===id);
 for(const id of removed)changes.push(`移除抽屜「${mod(source.comps.find(c=>c.id===id).moduleId)?.name||id}」`);
 const touched=new Set([...removed,...drawers.filter(d=>d.old&&!d.keep).map(d=>d.old.boxId)].flatMap(id=>parts(id).map(c=>c.moduleId)));
 const inside=new Set([...group,...now.filter(c=>c.boxId).flatMap(c=>parts(c.boxId).map(p=>p.moduleId))]);
 if(source.modules.some(m=>!inside.has(m.id)&&(group.has(m.mount?.to.module)||touched.has(m.mount?.to.module))))return fail('外框作品上還接有其他零件；請先拆下，再修改。');
 const gone=new Set([...group,...removed.flatMap(id=>parts(id).map(c=>c.moduleId)),...touched]);
 // 換掉的板片先扣除；櫃體一件，每個抽屜一件。
 const rest={comps:source.comps.filter(c=>!gone.has(c.moduleId)),modules:source.modules.filter(m=>!gone.has(m.id))},fresher=drawers.filter(d=>!d.keep);
 const full=slotProblem(rest,1+fresher.length,shellRoles(s).length+fresher.reduce((n,d)=>n+boxRoles(d.settings).length,0));if(full)return fail(full);
 const used=new Set();(function visit(v){if(typeof v==='string')used.add(v);else if(v&&typeof v==='object')Object.values(v).forEach(visit);})(source);
 const fresh=name=>{let id=name,n=1;while(used.has(id))id=`${name}_${n++}`;used.add(id);return id;};
 const idsFor=(roles,old,prefix)=>Object.fromEntries(roles.map(r=>{
  const c=old.find(c=>c.boxPanel.role===r);if(c)return [r,{part:c.id,module:c.moduleId,p1:c.p1.id,p2:c.p2.id,param:c.lenParam,center:{x:(c.p1.x+c.p2.x)/2,y:c.p1.y}}];
  const part=fresh(prefix+r);return [r,{part,module:fresh(`${prefix}Mod${r}`),p1:fresh(`${part}A`),p2:fresh(`${part}B`),param:fresh(`${part}Length`)}];
 }));
 const origin=base?{x:(base.p1.x+base.p2.x)/2,y:base.p1.y}:{x:0,y:0};
 const shell=buildShell(s,{ids:rootPart?idsFor(shellRoles(s),prior,'Shell'):{},origin});if(!shell.ok)return shell;
 // 以新的板片取代舊的同名板片，其餘零件原樣保留。
 const material=id=>source.comps.find(c=>c.id===id)?.stock?.material||'unspecified',merge=(work,made,rename=n=>n)=>{
  const c=made.comps.map(c=>({...c,stock:{...c.stock,material:material(c.id)}})),m=made.modules.map(m=>{const old=mod(m.id);return old?{...m,name:old.name,...(old.placementPlane?{placementPlane:old.placementPlane}:{}),outputs:[...m.outputs,...(old.outputs||[]).filter(o=>!m.outputs.some(n=>n.id===o.id))]}:{...m,name:rename(m.name)};});
  const put=(list,next)=>[...list.map(x=>next.find(n=>n.id===x.id)||x),...next.filter(n=>!list.some(x=>x.id===n.id))];
  return {...work,comps:put(work.comps,c),modules:put(work.modules,m),params:{...work.params,...made.params}};
 };
 const dropped=new Set([...prior.filter(c=>!shell.work.comps.some(n=>n.id===c.id)),...removed.flatMap(parts)].map(c=>c.moduleId)),lost=source.comps.filter(c=>dropped.has(c.moduleId));
 let work=rootPart?{...structuredClone(source),comps:source.comps.filter(c=>!dropped.has(c.moduleId)),modules:source.modules.filter(m=>!dropped.has(m.id)),params:Object.fromEntries(Object.entries(params).filter(([k])=>!lost.some(c=>c.lenParam===k)))}:{...shell.work,comps:[],modules:[],params:{}};
 delete work.topo;work=merge(work,shell.work);
 let built={...shell,work};
 const names=new Set(source.modules.map(m=>m.name));
 for(const d of drawers){
  let boxId=d.old?.boxId;
  if(!d.keep){
   let n=d.j?drawers.indexOf(d)+1:d.i+1;while(!d.old&&names.has(`抽屜 ${n}・底板`))n++;names.add(`抽屜 ${n}・底板`);
   const ids=idsFor(boxRoles(d.settings),d.old?parts(d.old.boxId):[],`Tier${d.i+1}${d.j?`Col${d.j+1}`:''}`),box=buildBox(d.settings,{ids,origin:d.part?ids.base.center:{x:origin.x,y:origin.y-(s.depthMm+s.heightMm+200*(drawers.indexOf(d)+1))}});if(!box.ok)return box;
   boxId=ids.base.part;
   work=merge(work,box.work,name=>name==='可調式整理盒・底板'?`抽屜 ${n}・底板`:`抽屜 ${n}・${name}`);
  }
  const host=work.comps.find(c=>isShell(c)&&c.boxPanel.rootPart===shell.rootPart&&c.boxPanel.role===(d.i?`shelf${d.i}`:'base'));
  const next=seatDrawer(work,boxId,host.id,Math.min(d.old?.open||0,Math.max(0,drawerTravel(spaceAt(s,d.i,d.j),d.settings))),d.j+1);if(!next.ok)return next;
  work=next.work;built={...next};
 }
 const root=work.comps.find(c=>c.id===shell.rootPart),checked=await checkConnected({...built,work},root.moduleId,'外框作品的組立幾何未通過材料檢查。');
 if(!checked.ok)return checked;
 const preview={...checked,settings:s};
 if(rootPart){
  const out={...checked.work};delete out.topo;
  if(Array.isArray(source.assemblyMembers)){
   const inShell=work.modules.filter(m=>drawerState(work,m.id)?.host.boxPanel.rootPart===shell.rootPart).map(m=>work.comps.find(c=>c.moduleId===m.id).id);
   out.assemblyMembers=[...new Set([...source.assemblyMembers.filter(id=>!dropped.has(id)),...shell.work.modules.map(m=>m.id),...work.comps.filter(c=>inShell.includes(c.boxPanel?.rootPart)).map(c=>c.moduleId)])];
  }
  return {ok:true,work:out,preview,changes,rootPart,rootModule:root.moduleId};
 }
 const right=Math.max(0,...source.comps.flatMap(c=>[c.p1?.x,c.p2?.x,c.p3?.x].filter(Number.isFinite)));
 const added=instantiateComposite({kind:'blocks-composite',comps:checked.work.comps,modules:checked.work.modules,params:checked.work.params,counter:source.counter||0},{counter:source.counter||0,existingTokens:used,place:{x:source.comps.length?right+100:0,y:0}});
 const out={...structuredClone(source),comps:[...source.comps,...added.comps],modules:[...source.modules,...added.modules],params:{...params,...added.params},counter:Math.max(source.counter||0,added.counter)};
 delete out.topo;
 if(Array.isArray(source.assemblyMembers))out.assemblyMembers=[...new Set([...source.assemblyMembers,...added.modules.map(m=>m.id)])];
 const newRoot=added.comps.find(c=>isShell(c)&&c.boxPanel.role==='base');
 return {ok:true,work:out,preview,changes,rootPart:newRoot.id,rootModule:newRoot.moduleId};
}

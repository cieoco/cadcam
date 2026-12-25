// SDD-PANEL-PRODUCT-LIBRARY 5b：堆疊盒、抽屜櫃、工具架的生成、接合、拆裝、重算與加工。
import {readFileSync} from 'node:fs';
import {check,report} from './_harness.mjs';
import {checkedProduct,buildProduct,productAt,planProductChange} from '../js/plugins/panel-products/products.js';
import {joinStack,joinDrawer,setDrawerOpen,drawerState,joinRack,findJoins,detachReason} from '../js/plugins/panel-products/joins.js';
import {buildBox} from '../js/plugins/box-maker/box-generator.js';
import {boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {unmountModule,instantiateComposite,moduleToTemplate,compositeToTemplate,normalizeTemplate} from '../js/blocks/module-operations.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {storedProject,readStoredProject} from '../js/blocks/project-envelope.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {buildNestedDxf,readDxf} from '../js/blocks/dxf-nest.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {PANEL_EXAMPLES,panelExample} from '../recipes/panel-products.mjs';

const clone=v=>structuredClone(v),json=v=>JSON.stringify(v);
const round=v=>Math.round(v*1e4)/1e4;

/* ---------- 獨立的 3D 盒交集：只讀存檔資料，不呼叫生成器的姿態函式 ---------- */
function solids(work){
 const mods=new Map(work.modules.map(m=>[m.id,m]));
 const world=(id,q)=>{const f=mods.get(id).mount?.face;if(!f)return q;const t=[f.translation.x,f.translation.y,f.translation.z];
  return world(mods.get(id).mount.to.module,f.rotation.map((row,i)=>row[0]*q[0]+row[1]*q[1]+row[2]*q[2]+t[i]));};
 return work.comps.map(c=>{
  const ring=boxPanelGeometry(c).outlines[0].map(p=>({x:p.x+c.p1.x,y:p.y+c.p1.y})),half=c.stock.thicknessMm/2;
  const uniq=k=>[...new Set(ring.map(p=>round(p[k])))].sort((a,b)=>a-b),xs=uniq('x'),ys=uniq('y'),boxes=[];
  for(let j=0;j+1<ys.length;j++)for(let i=0;i+1<xs.length;i++){
   const x=(xs[i]+xs[i+1])/2,y=(ys[j]+ys[j+1])/2;
   const inside=ring.filter((a,k)=>{const b=ring[(k+1)%ring.length];return (a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x;}).length%2;
   if(!inside)continue;
   const a=world(c.moduleId,[xs[i],ys[j],-half]),b=world(c.moduleId,[xs[i+1],ys[j+1],half]);
   boxes.push([0,1,2].map(k=>[Math.min(a[k],b[k]),Math.max(a[k],b[k])]));
  }
  return {id:c.id,boxes};
 });
}
function overlaps(work){
 const list=solids(work),out=[];
 for(const [i,a] of list.entries())for(const b of list.slice(i+1))
  if(a.boxes.some(p=>b.boxes.some(q=>[0,1,2].every(k=>Math.min(p[k][1],q[k][1])-Math.max(p[k][0],q[k][0])>1e-3))))out.push(a.id+'×'+b.id);
 return out;
}
const extent=(work,filter=()=>true)=>{const all=solids({...work}).filter(s=>filter(s.id)).flatMap(s=>s.boxes);return [0,1,2].map(k=>round(Math.max(...all.map(b=>b[k][1]))-Math.min(...all.map(b=>b[k][0]))));};
const part=(work,item,role='base')=>work.comps.find(c=>c.boxPanel.item===item&&(c.boxPanel.role===role||c.boxPanel.role==='sheet'));
const cutsOf=work=>Object.fromEntries(work.comps.map(c=>[c.id,(c.boxPanel.cuts||[]).map(q=>[q.src,round(q.x),round(q.y),round(q.w),round(q.h)].join(' ')).sort()]));
const shape=work=>Object.fromEntries(work.comps.map(c=>[(c.boxPanel.item||'')+':'+c.boxPanel.role,json(boxPanelGeometry(c).outlines[0].map(p=>[round(p.x),round(p.y)]))]));
const sameShape=(a,b)=>{const x=shape(a),y=shape(b);return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>x[k]===y[k]);};
const off=(work,moduleId)=>{const r=unmountModule(work.comps,work.modules,moduleId,work.params);if(!r.ok)throw Error(r.reason);return {...work,comps:r.comps,modules:r.modules};};
const get=async(kind,settings)=>{const r=await checkedProduct(kind,settings);if(!r.ok)throw Error(kind+'：'+r.reason);return r;};

/* ---------- 預設與變更參數 ---------- */
const COUNT={stack:12,cabinet:15,rack:10},built={};
for(const [kind,count] of Object.entries(COUNT)){
 built[kind]=await get(kind);
 const w=built[kind].work;
 check(`${kind}：${count} 片、零五金、材料干涉 pass`,w.comps.length===count&&w.modules.length===count&&built[kind].validation.status==='pass'&&
  !w.modules.some(m=>m.mount?.face?.selection.fastener||m.mount?.face?.selection.brackets)&&!w.comps.some(c=>c.holes?.length));
 check(`${kind}：獨立盒交集無重疊`,overlaps(w).length===0,overlaps(w).slice(0,4).join());
}
check('堆疊外包 146×86×106（含定位板露出）、盒身高 106',json(extent(built.stack.work))==='[146,86,106]'&&extent(built.stack.work,id=>!id.startsWith('loc'))[2]===106);
const cab=built.cabinet.work;
check('抽屜櫃外寬 134、深 90、高 121',json(extent(cab,id=>id.startsWith('cab')))==='[134,90,121]');
check('抽屜開度上限 56、預設關閉',json(['drawer1','drawer2'].map(i=>{const s=drawerState(cab,part(cab,i).id);return [s.level,s.open,s.max];}))==='[[1,0,56],[2,0,56]]');
check('工具架底板寬 126',extent(built.rack.work,id=>id===part(built.rack.work,'rackBase').id)[0]===126);
{
 const bare=clone(cab);for(const c of bare.comps)delete c.boxPanel.cuts;
 check('交集檢查器對未開槽的反例確實回報重疊',overlaps(bare).length>0);
}
for(const [kind,settings] of [['stack',{l:110}],['stack',{l:120.5}],['stack',{h2:70}],['stack',{t:3.2,plateT:3.2}],['cabinet',{l:110}],['cabinet',{l:120.5,frameT:3.2}],
 ['cabinet',{drawers:0}],['rack',{l:110,trayW:120,span:64.5}],['rack',{l:120.5,maxW:126.5,span:70.685,frameT:3.5,toolCount:4}],['rack',{box:0,tray:0}],['rack',{boxAt:2,trayAt:1}]]){
 const r=await checkedProduct(kind,settings);
 check(`${kind} ${json(settings)} 通過且無重疊`,r.ok&&overlaps(r.work).length===0,r.reason||overlaps(r.work||built[kind].work).slice(0,3).join());
}
check('上盒內高不同時總高跟著變',extent((await get('stack',{h2:70})).work)[2]===126);
for(const open of [0,28,56]){
 const w=(await get('cabinet',{open1:open})).work;
 check(`抽屜開度 ${open}：只有第 1 層移動、無重疊`,drawerState(w,part(w,'drawer1').id).open===open&&drawerState(w,part(w,'drawer2').id).open===0&&overlaps(w).length===0);
}
{
 const d=part(cab,'drawer1').id,before=json(cab),moved=setDrawerOpen(cab,{boxRoot:d,open:30});
 check('setDrawerOpen 不改輸入與切口',moved.ok&&json(cab)===before&&json(cutsOf(moved.work))===json(cutsOf(cab))&&drawerState(moved.work,d).open===30);
 const over=setDrawerOpen(cab,{boxRoot:d,open:57}),under=setDrawerOpen(cab,{boxRoot:d,open:-1});
 check('超程指出層、方向與差值',!over.ok&&/第 1 層拉出量 57 mm.*差 1 mm/.test(over.reason)&&!under.ok&&under.reason.includes('差 1 mm'),over.reason);
}
for(const [name,kind,settings,pattern] of [
 ['負側隙','cabinet',{s:-.5},/左右側隙小於 0，差 0\.5/],['負頂隙','cabinet',{u:-1},/頂隙小於 0/],
 ['托板超寬','rack',{trayW:130},/托板超寬，多出 4 mm/],['托板超深','rack',{trayD:90},/超深，多出 4 mm/],
 ['工具槽撞接口槽','rack',{toolCount:2,toolW:20,toolDepth:83},/工具槽撞到接口槽/],['工具槽放不下','rack',{toolCount:4,toolW:31},/還差/],
 ['同位重複','rack',{trayAt:1},/不可同位/],['定位板跨榫齒段','stack',{y:6},/跨過榫齒段，最近可行位置 y=/],
 ['跨入深度過大','stack',{d:60},/跨入深度/]]){
 const r=buildProduct(kind,settings);
 check(name+'被拒',!r.ok&&pattern.test(r.reason),r.reason||'未拒絕');
}

{
 const r=buildProduct('rack',{l:110});
 check('盒長改變後接口槽跨榫齒段時給出可行間距',!r.ok&&r.reason.includes('最近可行支撐間距 64.5 mm'),r.reason);
}

/* ---------- 先主體或先附件 ---------- */
const boxWork=(settings,prefix)=>{const ids=Object.fromEntries(['base','front','back','left','right'].map(r=>[r,{part:prefix+r,module:'M'+prefix+r,p1:prefix+r+'A',p2:prefix+r+'B',param:prefix+r+'L'}]));return buildBox(settings,{ids}).work;};
const merge=(a,b)=>clone({...a,comps:[...a.comps,...b.comps],modules:[...a.modules,...b.modules],params:{...a.params,...b.params}});
const finger={jointKind:'finger',lengthMm:120,widthMm:80,heightMm:50,thicknessMm:3,clearanceMm:.15,panels:{lid:false,front:true,back:true,left:true,right:true}};
for(const [kind,shellSettings] of [['cabinet',{drawers:0}],['rack',{box:0,tray:0}]]){
 const shell=buildProduct(kind,shellSettings),root=shell.rootPart;
 let w=merge(shell.work,boxWork(finger,'u'));
 if(kind==='cabinet'){
  w=merge(w,boxWork(finger,'v'));
  check('findJoins 列出兩層',json(findJoins(w,'Mubase').filter(j=>j.kind==='drawer').map(j=>j.level))==='[1,2]'&&findJoins(w,shell.work.modules[0].id).length===4);
  w=joinDrawer(w,{cabinetRoot:root,boxRoot:'vbase',level:2}).work;
  check('已占用層不列也不可重複放',findJoins(w,'Mubase').filter(j=>j.kind==='drawer').length===1&&/第 2 層已有抽屜/.test(joinDrawer(w,{cabinetRoot:root,boxRoot:'ubase',level:2}).reason));
  w=joinDrawer(w,{cabinetRoot:root,boxRoot:'ubase',level:1}).work;
 }else{
  check('findJoins 列出 A、B',json(findJoins(w,'Mubase').map(j=>j.position))==='["A","B"]');
  const tray=buildProduct('rack',{box:0,tray:1}).work.comps.find(c=>c.boxPanel.item==='rackTray');
  const loose={...tray,id:'tray',moduleId:'Mtray',p1:{...tray.p1,id:'tA'},p2:{...tray.p2,id:'tB'},lenParam:'tL',boxPanel:{v:1,role:'sheet',settings:tray.boxPanel.settings}};
  w=merge(w,{comps:[loose],modules:[{id:'Mtray',name:'托板',base:'tA',outputs:[],mount:null}],params:{tL:126}});
  w=joinRack(w,{rackRoot:root,moduleRoot:'tray',position:'B'}).work;
  check('已占用位置不列且拒絕',json(findJoins(w,'Mubase').map(j=>j.position))==='["A"]'&&/B 位已裝上/.test(joinRack(w,{rackRoot:root,moduleRoot:'ubase',position:'B'}).reason));
  w=joinRack(w,{rackRoot:root,moduleRoot:'ubase',position:'A'}).work;
 }
 check(`${kind}：後接附件與一次生成的幾何相同`,sameShape(w,built[kind].work)&&productAt(w,root).complete,productAt(w,root).reason);
}
{
 const lower=boxWork(finger,'u'),upper=boxWork(finger,'v'),before=json(merge(lower,upper));
 check('findJoins 提供堆疊',findJoins(merge(lower,upper),'Mubase').some(j=>j.kind==='stack'&&j.target==='vbase'));
 const source=merge(lower,upper),a=joinStack(source,{lowerRoot:'ubase',upperRoot:'vbase'}),b=joinStack(merge(upper,lower),{lowerRoot:'ubase',upperRoot:'vbase'});
 check('兩盒任一先建，堆疊結果與生成器相同且不改輸入',a.ok&&b.ok&&json(source)===before&&sameShape(a.work,b.work)&&sameShape(a.work,built.stack.work),a.reason||b.reason);
 check('不同內寬不可堆疊並指出差值',/內寬不同，差 1 mm/.test(joinStack(merge(lower,boxWork({...finger,widthMm:81},'w')),{lowerRoot:'ubase',upperRoot:'wbase'}).reason));
}

/* ---------- 拆裝 ---------- */
{
 const w=built.stack.work,upper=part(w,'upper'),loc=part(w,'locL'),plain=boxWork(finger,'p');
 check('定位板須在提走上盒後才拆',/先提走上盒/.test(detachReason(w,loc.moduleId))&&!detachReason(w,upper.moduleId));
 const lifted=off(w,upper.moduleId);
 check('提走上盒：定位板與下盒槽保留、上盒回復原輪廓',part(lifted,'locL').boxPanel.cuts.length===1&&part(lifted,'lower','left').boxPanel.cuts.length===1&&
  lifted.comps.filter(c=>c.boxPanel.item==='upper').every(c=>!c.boxPanel.cuts)&&productAt(lifted,part(lifted,'lower').id).complete,productAt(lifted,part(lifted,'lower').id).reason);
 const again=joinStack(lifted,{lowerRoot:part(w,'lower').id,upperRoot:upper.id});
 check('重新堆疊沿用定位板，切口不重複',again.ok&&again.work.comps.length===12&&json(cutsOf(again.work))===json(cutsOf(w)),again.reason);
 let bare=off(lifted,loc.moduleId);bare=off(bare,part(lifted,'locR').moduleId);
 check('拆定位板恢復盒壁輪廓且零件不遺失',bare.comps.length===12&&['left','right'].every(r=>json(boxPanelGeometry(part(bare,'lower',r)).outlines[0].map(p=>[p.x,p.y]))===json(boxPanelGeometry(plain.comps.find(c=>c.boxPanel.role===r)).outlines[0].map(p=>[p.x,p.y])))&&
  !part(bare,'locL').boxPanel.cuts);
}
{
 const w=buildProduct('rack',{tray:0}).work,rack=part(w,'rackBase').id,box=part(w,'rackBox').id,slots=x=>x.comps.filter(c=>c.boxPanel.item==='rackBox').map(c=>[c.id,cutsOf(x)[c.id]]);
 const direct=joinRack(w,{rackRoot:rack,moduleRoot:box,position:'B'}),removed=off(w,part(w,'rackBox').moduleId);
 check('拆下附件只清接口槽',removed.comps.length===w.comps.length&&removed.comps.filter(c=>c.boxPanel.item==='rackBox').every(c=>!c.boxPanel.cuts));
 const back=joinRack(removed,{rackRoot:rack,moduleRoot:box,position:'B'});
 check('A→B 附件切口不變、重接不重複',direct.ok&&back.ok&&json(slots(direct.work))===json(slots(w))&&json(slots(back.work))===json(slots(w))&&overlaps(back.work).length===0,direct.reason||back.reason);
}
{
 const d=part(cab,'drawer1'),away=off(cab,d.moduleId),info=productAt(away,part(cab,'cabBase').id);
 check('拉出抽屜後櫃體仍完整可重算',info.complete&&info.settings.drawer1===0&&drawerState(away,d.id)===null,info.reason);
}

/* ---------- 存讀與副本 ---------- */
for(const [kind,r] of Object.entries(built)){
 const stored=storedProject(clone(r.work)),loaded=normalizeSnapshot(JSON.parse(json(readStoredProject(JSON.parse(json(stored))))));
 check(`${kind}：envelope 與 normalizeSnapshot 來回`,stored.requires.includes('box-cuts-v1')&&loaded&&sameShape(loaded,r.work)&&productAt(loaded,r.rootPart).complete,loaded&&productAt(loaded,r.rootPart).reason);
}
{
 const empty={kind:'blocks',v:1,comps:[],modules:[],params:{},counter:0};
 const rack=await planProductChange(empty,{},{kind:'rack'}),small=await planProductChange(empty,{},{kind:'cabinet'});
 const over=await planProductChange(small.work,{},{kind:'rack'}),frozen=json(small.work);
 check('第 17 件整筆不寫入並說明需要與剩餘',rack.ok&&small.ok&&!over.ok&&!over.work&&/需要 10 個，目前只剩 1 個/.test(over.reason)&&json(small.work)===frozen,over.reason);
 // 兩份完整作品會超過 16 設計上限，副本獨立以托板＋支架（5 件）驗證。
 const first=await planProductChange(empty,{box:0},{kind:'rack'});
 const t=compositeToTemplate(first.work.comps,first.work.modules,first.work.params,first.rootModule),n=normalizeTemplate(storedProject(t));
 const copy=instantiateComposite(n.template,{counter:first.work.counter,existingTokens:new Set(first.work.comps.flatMap(c=>[c.id,c.p1.id,c.p2.id,c.lenParam]))});
 const two={...first.work,comps:[...first.work.comps,...copy.comps],modules:[...first.work.modules,...copy.modules],params:{...first.work.params,...copy.params},counter:copy.counter};
 const copyRoot=copy.comps.find(c=>c.boxPanel.product).id;
 check('跨作品加入：副本完整且 src 各自引用',n.ok&&productAt(two,first.rootPart).complete&&productAt(two,copyRoot).complete&&copy.comps.every(c=>(c.boxPanel.cuts||[]).every(q=>copy.comps.some(o=>o.id===q.src))),productAt(two,copyRoot).reason);
 const changed=await planProductChange(two,{toolCount:4},{rootPart:copyRoot});
 check('修改一份副本不影響另一份',changed.ok&&json(changed.work.comps.filter(c=>first.work.comps.some(o=>o.id===c.id)))===json(first.work.comps),changed.reason);
}

/* ---------- 原地修改 ---------- */
for(const [kind,change] of [['stack',{l:110,t:3.2,plateT:3.2}],['cabinet',{l:120.5,frameT:3.2}],['rack',{frameT:3.5,toolCount:4}]]){
 const source=clone(built[kind].work),root=built[kind].rootPart;
 source.modules[0].name='我的名稱';source.comps[0].stock.material='plywood';
 const before=json(source),r=await planProductChange(source,change,{kind,rootPart:root});
 check(`${kind}：原地重算沿用 id、名稱、材質與位置`,r.ok&&json(source)===before&&json(r.work.comps.map(c=>[c.id,c.moduleId,c.p1.id]))===json(source.comps.map(c=>[c.id,c.moduleId,c.p1.id]))&&
  r.work.modules[0].name==='我的名稱'&&r.work.comps[0].stock.material==='plywood'&&r.rootPart===root&&overlaps(r.work).length===0&&productAt(r.work,root).complete,r.reason);
}
{
 const open=setDrawerOpen(cab,{boxRoot:part(cab,'drawer1').id,open:40}).work,root=built.cabinet.rootPart;
 const keep=await planProductChange(open,{l:110},{rootPart:root}),reset=await planProductChange(open,{r:60},{rootPart:root});
 check('重算保留仍合法的開度，否則歸零',keep.ok&&drawerState(keep.work,part(keep.work,'drawer1').id).open===40&&reset.ok&&drawerState(reset.work,part(reset.work,'drawer1').id).open===0,keep.reason||reset.reason);
 const missing={...clone(cab),comps:cab.comps.filter(c=>c!==part(cab,'cabTop'))},m=await planProductChange(missing,{l:110},{rootPart:root});
 check('缺片拒絕且作品不變',!m.ok&&!m.work&&/缺少櫃頂板/.test(m.reason)&&missing.comps.length===14,m.reason);
 const extra=merge(cab,boxWork(finger,'z'));
 extra.modules.find(x=>x.id==='Mzbase').mount={...clone(cab.modules.find(x=>x.id===part(cab,'cabTop').moduleId).mount),to:{module:part(cab,'cabTop').moduleId,output:'panel'}};
 const frozen=json(extra),e=await planProductChange(extra,{l:110},{rootPart:root});
 check('外接其他零件拒絕且作品不變',!e.ok&&/另接了其他零件/.test(e.reason)&&json(extra)===frozen,e.reason);
 const edited=clone(cab);part(edited,'cabL').boxPanel.cuts.pop();
 check('切口被改過即視為不相符',!productAt(edited,root).complete&&/切口/.test(productAt(edited,root).reason));
 const lifted=off(built.stack.work,part(built.stack.work,'upper').moduleId),low=await planProductChange(lifted,{h1:60},{rootPart:built.stack.rootPart});
 check('上盒提走後只重算下盒與定位板，不動上盒',low.ok&&low.work.comps.length===12&&json(low.work.comps.filter(c=>c.boxPanel.item==='upper'))===json(lifted.comps.filter(c=>c.boxPanel.item==='upper')),low.reason);
}

/* ---------- 存成模組時去掉指向組外的切口 ---------- */
{
 const rb=built.rack.work,box=part(rb,'rackBox');
 const one=moduleToTemplate(rb.comps,rb.modules,rb.params,box.moduleId),group=compositeToTemplate(rb.comps,rb.modules,rb.params,box.moduleId);
 check('moduleToTemplate／compositeToTemplate 不留組外 src',[one,group].every(t=>t.comps.every(c=>!c.boxPanel.cuts)&&normalizeTemplate(storedProject(t)).ok)&&rb.comps.some(c=>c.boxPanel.cuts&&c.boxPanel.item==='rackBox'));
 const side=part(cab,'cabL'),solo=moduleToTemplate(cab.comps,cab.modules,cab.params,side.moduleId);
 check('單一櫃側板模組可再載入',!solo.comps[0].boxPanel.cuts&&normalizeTemplate(storedProject(solo)).ok);
}

/* ---------- 範例檔與三種加工 ---------- */
const files=work=>prepareScopedExport({...work,topo:{params:work.params},fabrication:clone(FABRICATION_DEFAULTS),assemblyMembers:work.modules.map(m=>m.id)},{scope:'assembly'},'dxf').files;
const METHODS=[{method:'cnc',toolDiameterMm:3.175},{method:'cnc',toolDiameterMm:2},{method:'laser'}];
for(const id of Object.keys(PANEL_EXAMPLES)){
 const saved=JSON.parse(readFileSync(new URL(`../examples/${id}.json`,import.meta.url)));
 check(`${id}：範例檔與腳本輸出一致`,json(saved)===json(JSON.parse(json(await panelExample(id)))));
 const work=normalizeSnapshot(readStoredProject(saved)),exported=files(work);
 for(const options of METHODS){
  let nested,message;
  try{nested=buildNestedDxf(exported,options);}catch(e){message=e.message;}
  const layer=options.method==='cnc'?'CNC_ONLINE':'CUT',thick=[...new Set(work.comps.map(c=>c.stock.thicknessMm))].sort();
  check(`${id} ${options.method} ${options.toolDiameterMm||''}：${work.comps.length} 片、按板厚分板`,!!nested&&nested.parts.length===work.comps.length&&!nested.fallback.length&&
   json(nested.thicknesses)===json(thick)&&readDxf(nested.text).entities.filter(e=>e.layer===layer&&e.type==='LWPOLYLINE').length===work.comps.length+(options.method==='cnc'?work.comps.reduce((n,c)=>n+(c.boxPanel.openings?.length||0),0):0),message);
 }
}
for(const [kind,r] of Object.entries(built)){
 if(kind==='rack')continue;
 let message='';
 try{buildNestedDxf(files(r.work),METHODS[0]);}catch(e){message=e.message;}
 check(`${kind}：3 mm 組合配 3.175 刀擋下，訊息含板名、槽寬、刀徑`,(kind==='stack'?/下盒・左板（刀徑/:/櫃左側板（刀徑/).test(message)&&message.includes('槽寬 3.15 mm')&&message.includes('刀徑 3.175 mm'),message);
}
report('panel-products');

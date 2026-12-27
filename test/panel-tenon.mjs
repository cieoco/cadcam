// SDD-PANEL-TENON：自由外形、板內榫孔、刀路避空與餐巾架。佔位與掃掠由存檔資料另算，不用生成器的函式。
import {readFileSync} from 'node:fs';
import {check,report} from './_harness.mjs';
import {checkedProduct,buildProduct,productAt,planProductChange} from '../js/plugins/panel-products/products.js';
import {normalizeBoxPanel,boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {shapeCut} from '../js/plugins/box-maker/shape-cut.js';
import {roundRing} from '../js/plugins/box-maker/panel-shape.js';
import {productFile} from '../js/plugins/panel-products/product-files.js';
import {readDxf,buildNestedDxf} from '../js/blocks/dxf-nest.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {storedProject,readStoredProject} from '../js/blocks/project-envelope.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {moduleToTemplate,compositeToTemplate,normalizeTemplate} from '../js/blocks/module-operations.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {validateFaceCandidate,faceSourceRevision} from '../js/blocks/face-candidate.js';
import {panelExample} from '../recipes/panel-products.mjs';

const clone=v=>structuredClone(v),json=v=>JSON.stringify(v);
const inRing=(p,r)=>r.reduce((h,a,i)=>{const b=r[(i+1)%r.length];return (a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x?!h:h;},false);
const toSeg=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,k=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-k*dx,p.y-a.y-k*dy);};
const toRing=(p,r)=>Math.min(...r.map((a,i)=>toSeg(p,a,r[(i+1)%r.length])));
const box=(x,y,w,h)=>[{x:x-w/2,y:y-h/2},{x:x+w/2,y:y-h/2},{x:x+w/2,y:y+h/2},{x:x-w/2,y:y+h/2}];

/* ---------- 3D 佔位：每片板取樣點換到其他板的座標 ---------- */
function solids(work){
 const mods=new Map(work.modules.map(m=>[m.id,m])),chain=id=>{const out=[];for(let f;(f=mods.get(id).mount);id=f.to.module)out.push(f.face);return out;};
 return work.comps.map(c=>{
  const g=boxPanelGeometry(c),faces=chain(c.moduleId),t=c.stock.thicknessMm/2,at={x:c.p1.x,y:c.p1.y};
  const world=q=>faces.reduce((v,f)=>f.rotation.map((r,i)=>r[0]*v[0]+r[1]*v[1]+r[2]*v[2]+[f.translation.x,f.translation.y,f.translation.z][i]),[q[0]+at.x,q[1]+at.y,q[2]]);
  const local=w=>{const v=[...faces].reverse().reduce((q,f)=>{const d=[q[0]-f.translation.x,q[1]-f.translation.y,q[2]-f.translation.z];return [0,1,2].map(i=>f.rotation[0][i]*d[0]+f.rotation[1][i]*d[1]+f.rotation[2][i]*d[2]);},w);return [v[0]-at.x,v[1]-at.y,v[2]];};
  const solid=p=>inRing(p,g.outlines[0])&&!g.cutouts.some(o=>inRing(p,o.points));
  const xs=g.outlines[0].map(p=>p.x),ys=g.outlines[0].map(p=>p.y),points=[];
  for(let x=Math.min(...xs)+.04;x<Math.max(...xs);x+=.8)for(let y=Math.min(...ys)+.04;y<Math.max(...ys);y+=.8)if(solid({x,y}))for(const z of [-t+.03,0,t-.03])points.push(world([x,y,z]));
  return {id:c.boxPanel.item,points,has:w=>{const q=local(w);return Math.abs(q[2])<t-.01&&solid({x:q[0],y:q[1]});}};
 });
}
function overlaps(work){
 const list=solids(work),out=[];
 for(const a of list)for(const b of list)if(a!==b&&a.points.some(b.has))out.push(a.id+'×'+b.id);
 return out;
}
const span=(work,ids)=>{const pts=solids(work).filter(s=>ids.includes(s.id)).flatMap(s=>s.points);return [0,1,2].map(i=>Math.round(pts.reduce((m,p)=>Math.max(m,p[i]),-1e9)-pts.reduce((m,p)=>Math.min(m,p[i]),1e9)));};

const base=await checkedProduct('napkin'),w=base.work,part=item=>w.comps.find(c=>c.boxPanel.item===item);
check('餐巾架五片、零五金、干涉檢查 pass',base.ok&&w.comps.length===5&&base.validation.status==='pass'&&!w.modules.some(m=>m.mount?.face?.selection.fastener)&&!w.comps.some(c=>c.holes?.length),base.reason);
check('獨立取樣：各板互不重疊',overlaps(w).length===0,overlaps(w).join());
{
 const solid=clone(w);delete solid.comps.find(c=>c.boxPanel.item==='napBase').boxPanel.openings;
 const hits=overlaps(solid),formal=await validateFaceCandidate({ok:true,work:solid,sourceRevision:faceSourceRevision(solid),selectionRevision:null,validation:{status:'not_checked',checks:[{status:'pass',code:'placement_valid'},{status:'not_checked',code:'fastener_not_requested'}]}});
 check('反例：底板沒有榫孔時，取樣與正式檢查都回報互撞',hits.some(h=>h.includes('napBase'))&&formal.validation.status!=='pass',hits.join());
}
{
 const all=['napBase','napFront','napBack','napL','napR'],[x,y,z]=span(w,all);
 check('外包約 160×66×83，榫頭不超出底板底面',Math.abs(x-160)<=1&&Math.abs(y-66)<=1&&Math.abs(z-83)<=1,[x,y,z].join('×'));
 const s=solids(w),ys=id=>s.find(q=>q.id===id).points.map(p=>p[1]),lo=id=>ys(id).reduce((a,b)=>Math.min(a,b)),hi=id=>ys(id).reduce((a,b)=>Math.max(a,b));
 check('橫檔榫頭貫穿兩片側板並與外面齊平',Math.abs(hi('napL')-hi('napFront'))<1&&Math.abs(lo('napL')-lo('napBack'))<1,[hi('napL'),hi('napFront')].join());
}
for(const s of [{l:165,h:100},{scoop:0},{g:80,bar:40},{l:80,g:15,h:50,lift:4,bar:20,scoop:10,round:10},{l:300,g:120,h:200,scoop:60},{t:2.5},{t:3.5,c:0}]){
 const r=await checkedProduct('napkin',s);
 check(`${json(s)} 通過且無重疊`,r.ok&&overlaps(r.work).length===0,r.reason);
}
for(const [name,s,pattern] of [['橫檔頂到圓角',{bar:50},/橫檔太高，超出 4 mm/],['缺口過深',{scoop:60},/取用缺口深/],['板厚越界',{t:4},/板厚/],['圓角過小',{round:1},/圓角/],['空值',{l:NaN},/有效數值/]]){
 const r=buildProduct('napkin',s);check(name+'被拒並說明',!r.ok&&pattern.test(r.reason),r.reason);
}

/* ---------- 刀路：掃掠不切進板件，榫頭四角放得進榫孔 ---------- */
const geometry=c=>{const g=boxPanelGeometry(c);return {outline:g.outlines[0],openings:g.cutouts.map(o=>o.points)};};
for(const d of [3.175,2])for(const c of w.comps){
 const g=geometry(c),cut=shapeCut(g.outline,g.openings,d),r=d/2;
 if(!cut.ok){check(`${c.boxPanel.item} 刀徑 ${d}`,false,cut.error);continue;}
 const paths=[cut.path,...cut.openings.map(o=>o.path)],edges=[g.outline,...g.openings];
 const reach=p=>Math.min(...paths.map(q=>toRing(p,q)));
 let missed=0,bitten=0;
 // 輪廓上每一點（含直角）都要被刀刃碰到：對手件的直角才放得進去。
 for(const ring of edges)ring.forEach((a,i)=>{const b=ring[(i+1)%ring.length],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.25);for(let k=0;k<n;k++){const p={x:a.x+(b.x-a.x)*k/n,y:a.y+(b.y-a.y)*k/n};if(reach(p)>r+.02)missed++;}});
 // 板內離邊超過一個刀半徑的地方不能被掃到（避空最深一個半徑）。
 const xs=g.outline.map(p=>p.x),ys=g.outline.map(p=>p.y);
 for(let x=Math.min(...xs);x<=Math.max(...xs);x+=1.3)for(let y=Math.min(...ys);y<=Math.max(...ys);y+=1.3){const p={x,y};
  if(inRing(p,g.outline)&&!g.openings.some(o=>inRing(p,o))&&Math.min(...edges.map(e=>toRing(p,e)))>r+.02&&reach(p)<r)bitten++;}
 check(`${c.boxPanel.item} 刀徑 ${d}：全部邊與直角切得到、不傷板內、留料 ≥1 mm`,!missed&&!bitten&&(cut.minWeb===Infinity||cut.minWeb>=1),`漏切 ${missed}、誤切 ${bitten}、留料 ${cut.minWeb.toFixed(2)}`);
}
{
 const plate=roundRing(box(0,0,100,60).map(p=>({...p,r:6})));
 const at=(h,d=3.175)=>shapeCut(plate,[box(0,0,24.15,h)],d);
 check('窄於刀徑的榫孔拒絕並說明差值',/槽寬 3\.15 mm 小於刀徑 3\.175 mm，差 0\.025 mm/.test(at(3.15).error),at(3.15).error);
 check('等於刀徑、窄槽、寬槽、方孔都有刀路',[3.175,3.35,4.4,4.6,12].every(h=>at(h).ok));
 check('窄槽避空只往長度方向加深，寬度不變',(()=>{const o=at(3.35).openings[0].outline,ys=o.map(p=>p.y),xs=o.map(p=>p.x);return Math.abs(Math.max(...ys)-1.675)<1e-6&&Math.abs(Math.max(...xs)-12.075-1.5875)<1e-3;})());
 check('內側圓角小於刀具半徑時拒絕',/小於刀具半徑/.test(shapeCut(roundRing([{x:-40,y:-30},{x:40,y:-30},{x:40,y:30},{x:20,y:30},{x:20,y:0,r:1},{x:-20,y:0,r:1},{x:-20,y:30},{x:-40,y:30}]),[],3.175).error||''));
 check('避空後留料不足時拒絕',/只剩/.test(shapeCut(plate,[box(36,0,24.15,3.35)],3.175).error||''),shapeCut(plate,[box(36,0,24.15,3.35)],3.175).error);
}

/* ---------- 提籃與斜口零件盒：同一套獨立檢查 ---------- */
const sweep=(c,d)=>{const g=geometry(c),cut=shapeCut(g.outline,g.openings,d),r=d/2;if(!cut.ok)return cut.error;
 const paths=[cut.path,...cut.openings.map(o=>o.path)],edges=[g.outline,...g.openings],reach=p=>Math.min(...paths.map(q=>toRing(p,q)));
 for(const ring of edges)for(const [i,a] of ring.entries()){const b=ring[(i+1)%ring.length],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.5);for(let k=0;k<n;k++)if(reach({x:a.x+(b.x-a.x)*k/n,y:a.y+(b.y-a.y)*k/n})>r+.02)return '有切不到的邊';}
 const xs=g.outline.map(p=>p.x),ys=g.outline.map(p=>p.y);
 for(let x=Math.min(...xs);x<=Math.max(...xs);x+=2.1)for(let y=Math.min(...ys);y<=Math.max(...ys);y+=2.1){const p={x,y};if(inRing(p,g.outline)&&!g.openings.some(o=>inRing(p,o))&&Math.min(...edges.map(e=>toRing(p,e)))>r+.02&&reach(p)<r)return '刀具切進板內';}
 return cut.minWeb>=1?'':'留料不足';};
const NEW={tote:{size:[226,142,135],items:['toteBase','toteFront','toteBack','toteL','toteR'],paths:19,
  more:[{w:100},{w:103,ear:44},{l:380,w:250,h:150,ear:100},{l:100,h:35,foot:6,round:25},{t:2.5}],
  bad:[['內寬放不下手孔',{w:90},/內寬須為 100–250/],['提耳太低',{ear:40},/提耳高須為 44/],['腳太短',{foot:3},/腳高/]]},
 bin:{size:[122,166,93],items:['binBase','binL','binR','binFront','binBack'],paths:13,
  more:[{w:40,d:70,h:50,lip:26},{w:300,d:300,h:200,lip:180},{h:200,d:70,lip:26,round:15},{lip:70},{t:3.5,c:0}],
  bad:[['前擋接近後板',{lip:75},/前擋高須為 26–70/],['後板太低',{h:40},/後板高/]]}};
for(const [kind,q] of Object.entries(NEW)){
 const r=await checkedProduct(kind),x=r.work;
 check(`${kind}：五片、零五金、兩種干涉檢查都通過`,r.ok&&x.comps.length===5&&!x.modules.some(m=>m.mount?.face?.selection.fastener)&&overlaps(x).length===0,r.reason||overlaps(x).join());
 const box3=span(x,q.items);check(`${kind}：外包 ${q.size.join('×')}（取樣誤差 1 mm）`,box3.every((v,i)=>Math.abs(v-q.size[i])<=1.2),box3.join('×'));
 for(const s of q.more){const m=await checkedProduct(kind,s);check(`${kind} ${json(s)} 通過且無重疊`,m.ok&&overlaps(m.work).length===0,m.reason);}
 for(const [name,s,pattern] of q.bad){const b=buildProduct(kind,s);check(`${kind} ${name}被拒並說明`,!b.ok&&pattern.test(b.reason),b.reason);}
 for(const d of [3.175,2]){const bad=x.comps.map(c=>[c.boxPanel.item,sweep(c,d)]).filter(v=>v[1]);check(`${kind} 刀徑 ${d}：五片都切得到、不傷板內`,!bad.length,bad.join());}
 const dxf=readDxf(productFile(x,'dxf',{method:'cnc',toolDiameterMm:3.175}));check(`${kind} CNC 共 ${q.paths} 條刀心路徑`,dxf.entities.filter(e=>e.layer==='CNC_ONLINE').length===q.paths,dxf.entities.filter(e=>e.layer==='CNC_ONLINE').length);
 const info=productAt(x,r.rootPart),grown=await planProductChange(x,{h:info.settings.h+10},{rootPart:r.rootPart});
 check(`${kind} 可辨識並改高度，零件識別不變`,info.complete&&grown.ok&&grown.work.comps.map(c=>c.id).join()===x.comps.map(c=>c.id).join()&&productAt(grown.work,r.rootPart).complete,grown.reason);
}
{
 // 提籃的重量由榫頭承接：底板與長板兩端都要穿到端板外面。
 const x=(await checkedProduct('tote')).work,s=solids(x),reach=id=>s.find(q=>q.id===id).points.reduce((m,p)=>Math.max(m,p[0]),-1e9),out=reach('toteR');
 check('提籃底板與長板的榫頭都貫穿端板',['toteBase','toteFront','toteBack'].every(id=>Math.abs(reach(id)-out)<1),[out,reach('toteBase')].join());
 const cut=clone(x);delete cut.comps.find(c=>c.boxPanel.item==='toteR').boxPanel.openings;check('反例：端板沒有榫孔時回報互撞',overlaps(cut).some(h=>h.includes('toteR')));
 const b=(await checkedProduct('bin')).work,side=b.comps.find(c=>c.boxPanel.item==='binL'),g=geometry(side),near=(x0,x1)=>Math.max(...g.outline.filter(p=>p.x>=x0&&p.x<=x1).map(p=>p.y));
 const xs=g.outline.map(p=>p.x);check('斜口盒前低後高，高低差等於後板高減前擋高',Math.abs(near(Math.min(...xs),Math.min(...xs)+40)-near(Math.max(...xs)-9,Math.max(...xs))-55)<.01);
}

/* ---------- 存檔契約 ---------- */
const sheet=extra=>normalizeBoxPanel({v:1,role:'sheet',settings:{lengthMm:100,widthMm:60,thicknessMm:3.2},...extra});
const full=box(0,0,100,60);
check('合法外形與開口保留圓角',sheet({shape:full.map(p=>({...p,r:5})),openings:[box(0,0,20,4)]})?.shape[0].r===5);
for(const [name,extra] of [['外形沒填滿板件尺寸',{shape:box(0,0,90,60)}],['外形自相交',{shape:[full[0],full[2],full[1],full[3]]}],['圓角放不下',{shape:full.map(p=>({...p,r:31}))}],
 ['開口超出板邊',{openings:[box(50,0,20,4)]}],['開口離邊不足 2 mm',{openings:[box(39,0,20,4)]}],['開口相疊',{openings:[box(0,0,20,4),box(5,0,20,4)]}],['開口包住開口',{openings:[box(0,0,40,20),box(0,0,20,4)]}],
 ['與板邊槽口混用',{openings:[box(0,0,20,4)],cuts:[{x:-50,y:0,w:5,h:5,src:'A'}]}],['非數值',{shape:[{x:0,y:0},{x:'1',y:0},{x:1,y:1}]}],['空清單',{openings:[]}]])check(name+'整片拒絕',sheet(extra)===null);
{
 const example=JSON.parse(readFileSync(new URL('../examples/napkin-holder.json',import.meta.url))),fresh=await panelExample('napkin-holder');
 check('範例檔可由配方重現',json(example)===json(fresh));
 for(const id of ['two-ear-tote','slope-front-bin'])check(id+' 範例檔可由配方重現',readFileSync(new URL(`../examples/${id}.json`,import.meta.url),'utf8').replace(/\r\n/g,'\n')===JSON.stringify(await panelExample(id),null,2)+'\n');
 const read=readStoredProject(example),loaded=normalizeSnapshot(read);
 check('存檔要求新能力，讀回後仍是完整作品',example.requires.includes('panel-shape-v1')&&productAt(loaded,loaded.comps.find(c=>c.boxPanel.product).id).complete);
 let blocked=false;try{blocked=!readStoredProject({...example,requires:[...example.requires,'panel-shape-v9']});}catch{blocked=true;}
 check('不認得的能力拒絕開啟',blocked);
 check('沒有新外形的作品不要求新能力',!storedProject((await checkedProduct('rack')).work).requires.includes('panel-shape-v1'));
}

/* ---------- 重算、混加、模組 ---------- */
{
 const same=productAt(w,base.rootPart);
 check('辨識為完整餐巾架',same.kind==='napkin'&&same.complete,same.reason);
 const named=clone(w);named.modules.find(m=>m.id===part('napFront').moduleId).name='自訂名稱';
 const r=await planProductChange(named,{g:60},{rootPart:base.rootPart}),ids=x=>x.comps.map(c=>c.id).join();
 check('改放置厚度：零件識別與自訂名稱保留，仍完整',r.ok&&ids(r.work)===ids(w)&&r.work.modules.some(m=>m.name==='自訂名稱')&&productAt(r.work,base.rootPart).settings.g===60&&overlaps(r.work).length===0,r.reason);
 const bent=clone(w);bent.comps.find(c=>c.boxPanel.item==='napBase').boxPanel.openings[0].forEach(p=>{p.y+=1;});
 check('榫孔被改過時不當成完整作品',!productAt(bent,base.rootPart).complete);
 const other=(await checkedProduct('rack')).work,mixed=await planProductChange(other,{},{kind:'napkin'});
 check('加入已有工具架的作品，兩組都完整',mixed.ok&&productAt(mixed.work,mixed.rootPart).complete&&productAt(mixed.work,other.comps.find(c=>c.boxPanel.product).id).complete,mixed.reason);
 const group=compositeToTemplate(w.comps,w.modules,w.params,part('napBase').moduleId),single=moduleToTemplate(w.comps,w.modules,w.params,part('napFront').moduleId);
 check('單片與整組範本保留外形和榫孔',[group,single].every(t=>t&&normalizeTemplate(storedProject(t)).ok)&&single.comps[0].boxPanel.openings.length===2);
}

/* ---------- 匯出 ---------- */
for(const method of ['cnc','laser']){
 const dxf=readDxf(productFile(w,'dxf',{method,toolDiameterMm:3.175})),on=l=>dxf.entities.filter(e=>e.layer===l&&e.type==='LWPOLYLINE');
 if(method==='cnc')check('CNC：五片外形加八個榫孔共 13 條刀心路徑，榫孔先切',on('CNC_ONLINE').length===13&&on('PART_REF').length===13&&!on('PANEL_SLOT').length&&(()=>{
  const size=e=>Math.max(...e.points.map(p=>p.x))-Math.min(...e.points.map(p=>p.x));return size(on('CNC_ONLINE')[0])<25;})(),on('CNC_ONLINE').length);
 else check('雷射：五條外形、八個榫孔，未另加避空',on('CUT').length===5&&on('PANEL_SLOT').length===8&&on('PANEL_SLOT').every(e=>e.points.length===4));
}
{
 let message='';try{productFile((await checkedProduct('napkin',{t:3})).work,'dxf',{method:'cnc',toolDiameterMm:3.175});}catch(e){message=e.message;}
 check('3 mm 板配 3.175 刀擋下並指出板名與差值',/餐巾架底板.*差 0\.025 mm/.test(message),message);
}
{
 const saved=normalizeSnapshot(readStoredProject(await panelExample('napkin-holder'))),out=prepareScopedExport({...saved,topo:{params:saved.params||saved.topo.params},fabrication:clone(FABRICATION_DEFAULTS),assemblyMembers:saved.modules.map(m=>m.id)},{scope:'assembly'},'dxf');
 const files=out.files.filter(f=>/\.dxf$/.test(f.name)),nested=buildNestedDxf(files,{method:'cnc',toolDiameterMm:3.175});
 check('一般匯出入口也切出 13 條刀心路徑',files.length===5&&readDxf(nested.text).entities.filter(e=>e.layer==='CNC_ONLINE').length===13,files.length);
}
report('panel-tenon');

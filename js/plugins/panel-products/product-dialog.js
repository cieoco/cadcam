/** One settings window for the stack, the drawer cabinet and the tool rack (SDD 5b). Loaded on demand. */
import {PRODUCTS,planProductChange,productAt} from './products.js';
import {rackSize,normalize as rackSettings} from './rack.js';
import {productLayout,productFile} from './product-files.js';
import {BOX_STYLE} from '../box-maker/box-dialog.js';
import {numericField} from '../../blocks/numeric-field.js';
import {dimensionHandle} from '../../blocks/dimension-handle.js';
import {normalizeFabricationProfile,planFabricationProfile} from '../../blocks/fabrication-profile.js';
import {candidateMaterialFaces} from '../../blocks/face-candidate-view.js';

const MAIN={stack:['l','w','h1','h2'],cabinet:['l','w','h'],rack:['l','w','h','span','hA','rise'],napkin:['l','g','h','scoop'],tote:['l','w','h','ear'],bin:['w','d','h','lip']};
/** Through-tenon products: the settings that grow along x and y. */
const SPAN={napkin:['l','g'],tote:['l','w'],bin:['w','d']};
const BODY_ONLY={cabinet:['drawers'],rack:['box','tray']};

export function openProductDialog({source,kind,rootPart=null,problem='',onConfirm,onKind}){
 const product=PRODUCTS.find(p=>p.kind===kind),fields=product?.fields || [],main=MAIN[kind] || [];
 const info=rootPart?productAt(source,rootPart):null;
 const dialog=document.createElement('dialog');dialog.className='box-maker product-maker';
 dialog.innerHTML=`<style>${BOX_STYLE}
 .product-maker .box-stage{max-height:360px;overflow:auto;border-radius:var(--r);background:var(--s0)}
 .product-maker button.nf-reset{width:44px;height:44px;flex:none}
 @media(max-width:700px){.product-maker .box-stage{max-height:300px;flex:none}.product-maker .box-body>section{flex:none}}
 </style><header><h2></h2><button type="button" data-close aria-label="關閉作品設定">關閉</button></header>
 <div class="box-body"><section class="box-visual"><div class="box-tabs"><button type="button" data-view="assembled" aria-pressed="true">組合預覽</button><button type="button" data-view="flat" aria-pressed="false">展開圖</button></div><div class="box-stage"><svg data-product-svg role="img" aria-label="作品預覽"></svg></div><p data-summary></p><p data-panel-list hidden></p></section>
 <section><label data-work hidden>作品<select data-product aria-label="作品"><option value="organizer">整理盒</option></select></label><p>拖曳圖上的圓點可改尺寸（1 mm），數值欄保留小數。單位 mm。</p><label class="box-check" data-body hidden><input type="checkbox" data-body-only aria-label="只建本體"><span></span></label><div class="box-fields" data-basic></div><details data-more><summary>板厚、配合與其他尺寸</summary><div data-advanced></div></details><p data-status role="status" aria-live="polite"></p><details open data-make><summary>製作與下載</summary><label>加工方式<select data-method aria-label="加工方式"><option value="cnc">CNC 銑削</option><option value="laser">雷射切割</option></select></label><label data-tool-label>刀徑（mm）<input type="number" min="0.5" max="12" step="0.001" inputmode="decimal" data-tool aria-label="刀徑（mm）"></label><p data-fabrication role="status" aria-live="polite"></p><div class="box-files"><button type="button" data-file="svg" disabled>下載 SVG</button><button type="button" data-file="dxf" disabled>下載 DXF</button></div><p>板厚、接合及加工配合請先試切核對；承載未驗證。</p></details></section></div>
 <footer><button type="button" data-close>取消</button><button type="button" class="box-confirm" disabled></button></footer>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),svg=q('[data-product-svg]'),stage=q('.box-stage'),status=q('[data-status]'),confirm=q('.box-confirm'),method=q('[data-method]'),tool=q('[data-tool]'),fabStatus=q('[data-fabrication]'),bodyOnly=q('[data-body-only]');
 q('h2').textContent=product?.name || '修改作品';confirm.textContent=rootPart?'套用修改':'加入作品';
 tool.value=normalizeFabricationProfile(source.fabrication).profile?.cnc.toolDiameterMm ?? 3.175;
 const pick=q('[data-product]');for(const p of PRODUCTS)pick.add(new Option(p.name,p.kind));
 pick.value=kind;q('[data-work]').hidden=!!rootPart||!product;pick.onchange=()=>{close();onKind(pick.value);};
 if(!rootPart&&BODY_ONLY[kind]){q('[data-body]').hidden=false;q('[data-body] span').textContent=kind==='cabinet'?'只建櫃體（不含抽屜）':'只建支架（不含整理盒與托板）';bodyOnly.onchange=()=>schedule();}
 const inputs={},start={...product?.defaults,...info?.settings};
 let group='',host;
 for(const f of fields){
  const box=document.createElement('div');box.className='box-field';
  if(main.includes(f.key))q('[data-basic]').append(box);
  else{
   if(f.group!==group){group=f.group;host=document.createElement('fieldset');host.className='box-group';const legend=document.createElement('legend');legend.textContent=group;const list=document.createElement('div');list.className='box-fields';host.append(legend,list);q('[data-advanced]').append(host);}
   host.lastChild.append(box);
  }
  const count=f.key==='toolCount';
  inputs[f.key]=numericField(box,{id:`product-${f.key}`,label:f.label,ariaLabel:count?f.label:`${f.label}（mm）`,min:f.min,max:f.max,step:count?1:.01,sliderStep:f.step,defaultValue:product.defaults[f.key],unit:count?'個':'mm'}).input;
  inputs[f.key].value=start[f.key];inputs[f.key].dispatchEvent(new Event('change'));
  inputs[f.key].addEventListener('input',()=>schedule());
 }
 if(!product)for(const s of ['[data-more]','[data-make]','.box-visual'])q(s).hidden=true;
 let timer,serial=0,plan=null,exportOptions=null,view='assembled',closed=false;
 const read=key=>inputs[key].value.trim()===''?NaN:Number(inputs[key].value);
 const setStatus=(text,error=false)=>{status.textContent=text;status.classList.toggle('box-error',error);};
 const setEnabled=on=>{confirm.disabled=!on;dialog.querySelectorAll('[data-file]').forEach(b=>b.disabled=!on);};
 function close(){if(closed)return;closed=true;serial++;clearTimeout(timer);resize?.disconnect();dialog.close();dialog.remove();}
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 function values(){
  const out=Object.fromEntries(fields.map(f=>[f.key,read(f.key)]));
  if(!rootPart&&BODY_ONLY[kind])for(const key of BODY_ONLY[kind])out[key]=bodyOnly.checked?0:1;
  return out;
 }
 /** Debounced; an older, slower result never replaces a newer one. The preview stays while typing. */
 function schedule(){
  if(!product)return;
  const at=++serial;clearTimeout(timer);plan=null;exportOptions=null;setEnabled(false);fabStatus.textContent='';setStatus('正在檢查尺寸與接合…');
  timer=setTimeout(async()=>{
   try{
    const empty=fields.find(f=>!Number.isFinite(read(f.key)));
    const result=empty?{ok:false,reason:`請輸入${empty.label}。`}:await planProductChange(source,values(),{kind,rootPart});
    if(closed||at!==serial)return;
    if(!result.ok){svg.replaceChildren();q('[data-summary]').textContent='';q('[data-panel-list]').textContent='';setStatus(result.reason,true);return;}
    plan=result;setEnabled(true);setStatus('幾何檢查通過；實物配合與承載待驗證。');updateFabrication();render();
   }catch(e){if(!closed&&at===serial)setStatus(`無法產生作品：${e.message}`,true);}
  },200);
 }
 const draft=fabrication=>{plan={...plan,work:{...plan.work,fabrication},preview:{...plan.preview,work:{...plan.preview.work,fabrication}}};};
 function updateFabrication(){
  exportOptions=null;dialog.querySelectorAll('[data-file]').forEach(b=>b.disabled=true);
  q('[data-tool-label]').hidden=method.value!=='cnc';
  q('[data-file="svg"]').textContent=method.value==='cnc'?'下載 SVG（輪廓參考）':'下載 SVG';
  fabStatus.textContent='';fabStatus.classList.remove('box-error');
  if(!plan)return;
  const edited=planFabricationProfile(source.fabrication,'cnc','toolDiameterMm',tool.value.trim()===''?NaN:Number(tool.value));
  // Invalid or cleared input cannot silently persist an earlier previewed diameter.
  draft(edited.ok?edited.profile:source.fabrication);
  if(method.value==='cnc'&&!edited.ok){fabStatus.textContent=edited.message;fabStatus.classList.add('box-error');return;}
  const options={method:method.value,toolDiameterMm:edited.ok?edited.profile.cnc.toolDiameterMm:undefined};
  try{
   productFile(plan.preview.work,'dxf',options);exportOptions=options;
   fabStatus.textContent=method.value==='cnc'?'CNC 加工幾何已檢查。SVG 為成品輪廓參考，DXF 含刀心路徑。剩料強度與配合待試切。':'雷射輪廓未補切縫；由雷射端依試片補償一次。';
   dialog.querySelectorAll('[data-file]').forEach(b=>b.disabled=false);
  }catch(e){
   fabStatus.textContent=e.message+(/槽寬/.test(e.message)?' 實測板厚不同時，可在「板厚、配合與其他尺寸」修改。':'');fabStatus.classList.add('box-error');
   // CNC SVG is only a nominal reference; it remains available on machining failure.
   if(method.value==='cnc'){exportOptions=options;q('[data-file="svg"]').disabled=false;}
  }
 }
 method.onchange=updateFabrication;tool.addEventListener('input',updateFabrication);
 function node(tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text)el.textContent=text;svg.append(el);return el;}
 const path=r=>r.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')+'Z';
 const mm=v=>Number(v.toFixed(2));
 function render(){
  svg.replaceChildren();svg.style.height='';q('[data-panel-list]').hidden=view!=='flat';if(!plan)return;
  const work=plan.preview.work,all=work.comps.filter(c=>c.boxPanel);
  q('[data-summary]').textContent=`${all.length} 片板 · 板厚 ${[...new Set(all.map(c=>c.stock.thicknessMm))].join('／')} mm`;
  if(view==='flat'){
   const layout=productLayout(work,null,stage.clientWidth<500?340:560);
   svg.setAttribute('viewBox',`-6 -6 ${layout.width+12} ${layout.height+12}`);
   svg.style.height=`${Math.max(200,stage.clientWidth*(layout.height+12)/(layout.width+12))}px`;
   q('[data-panel-list]').textContent=layout.panels.map(p=>`${p.name}：${mm(p.width)} × ${mm(p.height)} mm`).join('；');
   for(const p of layout.panels){
    node('path',{d:[...p.outlines,...p.cutouts.map(c=>c.points)].map(path).join(' '),fill:'#efcc9e',stroke:'#476775','stroke-width':.6,'fill-rule':'evenodd'});
    node('text',{x:p.x,y:p.y+p.height+9,'font-size':8,fill:'#294451'},p.name);
   }
   return;
  }
  const project=p=>({x:.7*p.x-.7*p.y,y:.35*p.x+.35*p.y-.85*p.z}),faces=candidateMaterialFaces(plan.preview.model);
  const points=faces.flatMap(f=>f.rings.flat()),flat=points.map(project);
  const range=(list,key)=>[Math.min(...list.map(p=>p[key])),Math.max(...list.map(p=>p[key]))];
  const [x0,x1]=range(flat,'x'),[y0,y1]=range(flat,'y'),w=x1-x0,h=y1-y0,pad=Math.max(w,h)*.16;
  svg.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}`);
  faces.sort((a,b)=>{const depth=f=>f.rings.flat().reduce((n,p)=>n+p.x+p.y+p.z,0)/f.rings.flat().length;return depth(a)-depth(b);}).forEach(f=>node('path',{d:f.rings.map(r=>path(r.map(project))).join(' '),fill:f.color || '#d7b17b',stroke:'#476775','stroke-width':.35,'fill-rule':'evenodd','fill-opacity':.85}));
  drawHandles(project,{x:range(points,'x'),y:range(points,'y'),z:range(points,'z')},values());
 }
 /** Each handle moves along the direction its dimension grows, per millimetre of the value. */
 function drawHandles(project,box,p){
  const mid=k=>(box[k][0]+box[k][1])/2,[x0,x1]=box.x,[y0,y1]=box.y,[z0,z1]=box.z;
  const along={x:{x:.35,y:.175},y:{x:-.35,y:.175},z:{x:0,y:-.85}},up=k=>({x:0,y:-.85*k});
  const list=[];
  if(kind==='rack'){
   const root=plan.preview.work.comps.find(c=>c.id===plan.preview.rootPart),at={x:(root.p1.x+root.p2.x)/2,y:root.p1.y};
   const g=rackSize(rackSettings({...info?.settings,...p}));
   // The box keeps its front edge on its step: it grows sideways, backwards and up.
   if(plan.preview.work.comps.some(c=>c.boxPanel.item==='rackBox')){
    const half=p.l/2+p.t,front=at.y+g.front.A,back=front-p.w-2*p.t,top=g.zA+p.t+p.h;
    list.push(['l',along.x,{x:at.x+half,y:front,z:g.zA}],['w',{x:.7,y:-.35},{x:at.x+half,y:back,z:top}],['h',up(1),{x:at.x-half,y:back,z:top}]);
   }
   list.push(['span',along.x,{x:at.x-g.x,y:at.y+g.depth/2,z:0}],['hA',up(1),{x:at.x-g.x,y:at.y+g.yA,z:g.zA}],['rise',up(1),{x:at.x+g.x,y:at.y-g.depth/2,z:g.zB}]);
  }else if(SPAN[kind])list.push([SPAN[kind][0],along.x,{x:x1,y:mid('y'),z:z0}],[SPAN[kind][1],along.y,{x:mid('x'),y:y1,z:z0}],['h',up(1),{x:x0,y:kind==='bin'?y0:y1,z:z1}]);
  else{
   list.push(['l',along.x,{x:x1,y:mid('y'),z:z0}],['w',along.y,{x:mid('x'),y:y1,z:z0}]);
   if(kind==='stack')list.push(['h1',up(1),{x:x0,y:y1,z:mid('z')}],['h2',up(1),{x:x0,y:y1,z:z1}]);
   else list.push(['h',up(2),{x:x1,y:y0,z:z1}]);
  }
  // Grab spots are at least 44 screen px apart, so a finger never takes the wrong dimension.
  const apart=45/(svg.getScreenCTM()?.a || 1),taken=[];
  const free=at=>{const out={...at};for(let n=0;n<list.length&&taken.some(o=>Math.hypot(o.x-out.x,o.y-out.y)<apart);n++)out.y+=apart/2;taken.push(out);return out;};
  const spots=list.map(([,,point])=>free(project(point))),low=Math.max(...spots.map(q=>q.y))+apart/3,[vx,vy,vw,vh]=svg.getAttribute('viewBox').split(' ').map(Number);
  // Handles pushed below the model must stay inside the picture.
  if(low>vy+vh)svg.setAttribute('viewBox',`${vx} ${vy} ${vw} ${low-vy}`);
  for(const [i,[key,direction]] of list.entries()){
   const f=fields.find(f=>f.key===key),value=p[key],input=inputs[key],set=v=>{input.value=v;input.dispatchEvent(new Event('change'));};
   dimensionHandle(svg,{key:'product-'+key,label:f.label,point:spots[i],direction,value,min:f.min,max:f.max,activate:()=>input.focus(),
    preview:v=>{set(v);setEnabled(false);},cancel:()=>{set(value);schedule();},commit:v=>{set(v);schedule();}});
  }
 }
 dialog.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;dialog.querySelectorAll('[data-view]').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));render();});
 dialog.querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>{if(!plan||!exportOptions)return;try{const format=b.dataset.file,text=productFile(plan.preview.work,format,exportOptions),url=URL.createObjectURL(new Blob([text],{type:format==='svg'?'image/svg+xml':'application/dxf'})),a=document.createElement('a');a.href=url;a.download=`${kind}-panels.${format}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setStatus(e.message,true);}});
 confirm.onclick=async()=>{if(!plan||confirm.disabled)return;setEnabled(false);try{const error=await onConfirm(plan);if(error){setStatus(error,true);setEnabled(true);updateFabrication();return;}close();}catch(e){setStatus(e.message,true);setEnabled(true);updateFabrication();}};
 // Chrome ignores touch-action on SVG children: keep a finger on a handle from scrolling the window.
 svg.addEventListener('touchstart',e=>{if(e.target.closest('[data-dimension-handle]'))e.preventDefault();},{passive:false});
 let width=0;
 const resize=new ResizeObserver(()=>{if(plan&&Math.abs(stage.clientWidth-width)>1){width=stage.clientWidth;render();}});resize.observe(stage);
 dialog.showModal();
 if(problem||info&&!info.complete)setStatus(problem||info.reason,true);else schedule();
 return {close};
}

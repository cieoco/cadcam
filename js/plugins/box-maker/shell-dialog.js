/** 由外框開始：定最大長寬高、拆面、分層、給用途。點選、拖曳與數值改的是同一個候選，確認才寫入。 */
import {dimensionHandle} from '../../blocks/dimension-handle.js';
import {candidateMaterialFaces} from '../../blocks/face-candidate-view.js';
import {normalizeFabricationProfile} from '../../blocks/fabrication-profile.js';
import {SHELL_LAYERS,SHELL_DEFAULTS,SHELL_FACES,shellsInWork,shellShape,shellClearTotal,evenClears,shellSettings,shellProblem,shellBox,shellCells,planShell} from './shell-generator.js';
import {readText,briefClears,briefPrompt} from './shell-brief.js';
import {drawerOuter,drawerTravel,drawerState} from './cabinet-generator.js';
import {planBoxChange} from './box-operations.js';
import {cabinetFile} from './cabinet-files.js';

const fmt=v=>Number(v.toFixed(2)),fixed=v=>Math.round(v*1e6)/1e6,MIN=15;
const OUTER=[['widthMm','外寬'],['depthMm','外深'],['heightMm','外高'],['thicknessMm','板厚']],MORE=[['clearanceMm','插槽總間隙'],['overlapMm','抽屜最小留櫃量']];
const RANGE={widthMm:[40,420],depthMm:[40,420],heightMm:[20,420]};
export function openShellDialog({source,initialRoot='',onConfirm,onInner=null}){
 const current=shellsInWork(source).find(c=>c.id===initialRoot),dialog=document.createElement('dialog');dialog.className='shell-maker';
 const field=([key,label])=>`<label>${label}（mm）<input type="number" step="0.01" inputmode="decimal" data-shell="${key}" aria-label="${label}（mm）"></label>`;
 dialog.innerHTML=`<style>
 .shell-maker{box-sizing:border-box;width:min(1040px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid #ccd8dd;border-radius:14px;color:#294451;background:#fff}.shell-maker *{box-sizing:border-box}
 .shell-maker[open]{display:flex;flex-direction:column}.shell-maker::backdrop{background:#18384966}.shell-maker [hidden]{display:none!important}
 .shell-maker header,.shell-maker footer{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none}.shell-maker footer{border-top:1px solid #dbe3e5;justify-content:flex-end}.shell-maker h2{font-size:18px;margin:0;flex:1}
 .shell-maker button{min-height:44px;border:1px solid #bfced3;border-radius:8px;background:#fff;color:#294451;padding:6px 12px;font-size:14px;cursor:pointer}.shell-maker button:disabled{opacity:.5;cursor:default}.shell-maker .shell-confirm{background:#267366;color:#fff;border-color:#267366}
 .shell-maker .shell-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,350px);gap:16px;padding:0 12px 12px;overflow:auto;min-height:0}.shell-maker svg{display:block;width:100%;background:#f0f6f5;border-radius:10px;touch-action:none}
 .shell-maker .shell-views{display:grid;grid-template-columns:3fr 2fr;gap:8px}.shell-maker .shell-views svg{height:340px}.shell-maker figure{margin:0;min-width:0}.shell-maker figcaption{font-size:13px;margin:4px 0}
 .shell-maker fieldset{border:1px solid #dbe3e5;border-radius:10px;margin:0 0 10px;padding:8px 10px;min-width:0}.shell-maker legend{font-size:14px;font-weight:600}.shell-maker .shell-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.shell-maker label{font-size:13px}
 .shell-maker .shell-brief{grid-column:1/-1;display:grid;grid-template-columns:1fr auto;gap:0 10px;align-items:end;padding-top:2px}.shell-maker .shell-brief p{grid-column:1/-1;margin:4px 0}.shell-maker textarea{display:block;width:100%;min-height:52px;font:16px/1.4 inherit;border:1px solid #bfced3;border-radius:8px;padding:8px;resize:vertical}
 .shell-maker input,.shell-maker select{min-height:44px;width:100%;min-width:0;font-size:16px;border:1px solid #bfced3;border-radius:8px;padding:6px}.shell-maker .shell-faces{display:flex;flex-wrap:wrap;gap:6px}.shell-maker [data-face][aria-pressed=true]{background:#fff3e6;border:2px dashed #c0702a}
 .shell-maker .shell-row{display:grid;grid-template-columns:auto 1fr 1fr 44px;gap:6px;align-items:center;margin:6px 0;font-size:14px}.shell-maker .shell-row button{padding:0}
 .shell-maker p{font-size:13px;line-height:1.5;margin:8px 0}.shell-maker .shell-error{color:#a52e2e}.shell-maker summary{padding:10px 0;font-size:14px;cursor:pointer}
 @media(max-width:700px){.shell-maker .shell-brief{grid-template-columns:1fr;gap:6px}.shell-maker .shell-body{display:flex;flex-direction:column;gap:8px;padding:0 10px 8px}.shell-maker .shell-views svg{height:clamp(180px,28dvh,240px)}.shell-maker header button{padding:6px 8px}}
 </style><header><h2>${current?'修改外框作品':'由外框開始'}</h2><button type="button" data-inner hidden>改用內部尺寸</button><button type="button" data-close aria-label="關閉外框視窗">關閉</button></header>
 <div class="shell-body"><section class="shell-brief"><label>用一句話描述，或貼上 AI 的回覆<textarea data-brief rows="2" placeholder="例：寬 30 公分、深 20 公分、高 36 公分，三個抽屜，前面打開"></textarea></label><div class="shell-faces"><button type="button" data-read>讀取</button><button type="button" data-copy>複製給 AI</button></div><p data-brief-note role="status" aria-live="polite"></p></section>
 <section><div class="shell-views"><figure><svg data-iso role="img" aria-label="外框預覽"></svg><figcaption>點面拆掉或裝回</figcaption></figure><figure><svg data-front role="img" aria-label="正面分層"></svg><figcaption data-front-note>拖層線；點一層切換用途</figcaption></figure></div><p data-summary></p><p data-status role="status" aria-live="polite"></p></section><section>
 <fieldset><legend>1 外框（成品最大外形）</legend><div class="shell-grid">${OUTER.map(field).join('')}</div></fieldset>
 <fieldset><legend>2 拆掉的面</legend><div class="shell-faces">${['front','back','top'].map(f=>`<button type="button" data-face="${f}" aria-pressed="false">${SHELL_FACES[f]}</button>`).join('')}</div><p data-shape></p></fieldset>
 <fieldset data-layers><legend>3 分層與用途</legend><div data-rows></div><button type="button" data-add>加一層</button></fieldset>
 <details><summary>間隙與行程</summary><div class="shell-grid">${MORE.map(field).join('')}</div></details>
 <fieldset><legend>加工檢查</legend><div class="shell-grid"><label>加工方式<select data-method aria-label="加工方式"><option value="cnc">CNC 銑削</option><option value="laser">雷射切割</option></select></label><label data-tool-label>刀徑（mm）<input type="number" step="0.001" min="0.1" data-tool aria-label="刀徑（mm）"></label></div><p data-fabrication></p><button type="button" data-file="dxf" disabled>下載全部板件 DXF</button></fieldset>
 </section></div><footer><button type="button" data-close>取消</button><button type="button" class="shell-confirm" disabled>${current?'套用修改':'加入作品'}</button></footer>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),iso=q('[data-iso]'),front=q('[data-front]'),status=q('[data-status]'),fab=q('[data-fabrication]'),confirm=q('.shell-confirm'),method=q('[data-method]'),tool=q('[data-tool]');
 const inputs=Object.fromEntries(Array.from(dialog.querySelectorAll('[data-shell]'),i=>[i.dataset.shell,i])),num=i=>i.value.trim()===''?NaN:Number(i.value);
 const read=()=>Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,num(i)]));
 const open=new Set(current?['front',...(current.settings.back?[]:['back']),...(current.settings.top?[]:['top'])]:['front','back']);
 let cells=current?shellCells(source,current.id):[{use:'drawer'},{use:'drawer'}],clears=null,custom=false,plan=null,serial=0,timer,closed=false;
 for(const [k,v] of Object.entries(current?.settings||SHELL_DEFAULTS))if(inputs[k])inputs[k].value=v;
 if(current){clears=cells.map(c=>c.clearMm);custom=clears.some(v=>Math.abs(v-clears[0])>1e-3);}
 tool.value=normalizeFabricationProfile(source.fabrication).profile?.cnc.toolDiameterMm??3.175;
 const say=(el,text,error=false)=>{el.textContent=text;el.classList.toggle('shell-error',error);};
 const shape=()=>shellShape([...open]);
 /** 外框或層數改變後重分配：未手動調過就平均，否則按原比例。 */
 function fitClears(){
  const o=read(),sh=shape();if(!sh.ok||sh.kind!=='shell'||!Number.isFinite(o.heightMm)||!Number.isFinite(o.thicknessMm))return;
  if(!custom||!clears||clears.length!==cells.length){clears=evenClears(o,sh,cells.length);custom=false;return;}
  const total=shellClearTotal(o,sh,cells.length),sum=clears.reduce((a,b)=>a+b,0);
  if(Math.abs(total-sum)>1e-6)clears=clears.map(v=>fixed(v*total/sum));
 }
 /** 改第 i 層淨高，差額由上一層吸收；最上層則由下一層吸收。 */
 function setClear(i,v){const j=i+1<cells.length?i+1:i-1;if(j<0)return;const both=clears[i]+clears[j];clears=[...clears];clears[i]=v;clears[j]=fixed(both-v);custom=true;}
 function close(){if(closed)return;closed=true;serial++;clearTimeout(timer);dialog.close();dialog.remove();}
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 const inner=q('[data-inner]');inner.hidden=!onInner||!!current;inner.onclick=()=>{close();onInner();};
 function panel(){
  const sh=shape(),layered=sh.ok&&sh.kind==='shell',rows=q('[data-rows]');
  dialog.querySelectorAll('[data-face]').forEach(b=>{const f=b.dataset.face,on=open.has(f);b.setAttribute('aria-pressed',String(on));b.textContent=SHELL_FACES[f]+(on?'：已拆':'：保留');});
  say(q('[data-shape]'),sh.ok?`形狀：${sh.name}`:sh.reason,!sh.ok);
  q('[data-layers]').hidden=!layered;front.parentElement.hidden=!layered;
  if(!layered||!clears)return;
  rows.replaceChildren(...cells.map((c,i)=>{
   const row=document.createElement('div'),name=document.createElement('span'),height=document.createElement('input'),use=document.createElement('select'),drop=document.createElement('button');row.className='shell-row';row.dataset.layer=String(i+1);
   name.textContent=`第 ${i+1} 層`;height.type='number';height.step='0.01';height.value=fmt(clears[i]);height.disabled=cells.length<2;height.setAttribute('aria-label',`第 ${i+1} 層淨高（mm）`);
   height.onchange=()=>{const v=num(height),j=i+1<cells.length?i+1:i-1,max=fixed(clears[i]+clears[j]-MIN);if(!(v>=MIN&&v<=max)){height.value=fmt(clears[i]);say(status,`第 ${i+1} 層淨高可用 ${MIN}–${fmt(max)} mm。`,true);return;}setClear(i,v);schedule();};
   for(const [v,t] of [['drawer','抽屜'],['open','開放']])use.add(new Option(t,v));use.value=c.use;use.setAttribute('aria-label',`第 ${i+1} 層用途`);use.onchange=()=>toggle(i,use.value);
   drop.type='button';drop.textContent='✕';drop.disabled=cells.length<2;drop.setAttribute('aria-label',`移除第 ${i+1} 層`);drop.onclick=()=>{cells=cells.filter((_,k)=>k!==i);clears=null;schedule();};
   row.append(name,height,use,drop);return row;
  }).reverse());
  q('[data-add]').disabled=cells.length>=SHELL_LAYERS;
 }
 // 切到開放再切回來，沿用原本的抽屜。
 function toggle(i,use){cells=cells.map((c,k)=>k===i?{...c,use}:c);schedule();}
 function face(f){
  if(!['front','back','top'].includes(f)){say(status,shellShape([f]).reason,true);return;}
  open.has(f)?open.delete(f):open.add(f);schedule();
 }
 dialog.querySelectorAll('[data-face]').forEach(b=>b.onclick=()=>face(b.dataset.face));
 q('[data-add]').onclick=()=>{cells=[...cells,{use:'open'}];clears=null;schedule();};
 function schedule(keep=false){
  const at=++serial;clearTimeout(timer);plan=null;confirm.disabled=true;q('[data-file]').disabled=true;say(fab,'');q('[data-summary]').textContent='';
  fitClears();panel();if(!keep)render();say(status,'正在產生板片…');timer=setTimeout(()=>update(at),keep?40:180);
 }
 async function update(at){
  const sh=shape(),o=read();
  if(!sh.ok){say(status,'請先調整拆掉的面。',true);return;}
  try{
   let r;
   if(sh.kind==='box'){
    if(current){say(status,'櫃體不能直接改成開口盒；請取消後另建新的作品。',true);return;}
    const p=shellBox(o);r=await planBoxChange(source,p);
    if(!r.ok)r={ok:false,reason:`外框扣掉板厚後，內部是 ${[p.lengthMm,p.widthMm,p.heightMm].map(fmt).join(' × ')} mm。${r.reason}`};
   }else{
    const s=shellSettings(o,sh,clears||evenClears(o,sh,cells.length)),bad=shellProblem(s);
    r=bad?{ok:false,reason:bad}:await planShell(source,s,cells.map(c=>({use:c.use,boxId:c.boxId})),{rootPart:current?.id||null});
   }
   if(closed||at!==serial)return;
   if(!r.ok){say(status,r.reason,true);render();return;}
   plan=r;confirm.disabled=false;
   q('[data-summary]').textContent=summary(o,sh);
   say(status,`${r.changes?.length?`套用後：${r.changes.join('；')}。`:''}整組干涉檢查通過；配合、防脫與承重待實物驗證。`);fabrication();render();
  }catch(e){if(!closed&&at===serial)say(status,'無法產生外框作品：'+e.message,true);}
 }
 function summary(o,sh){
  const n=plan.preview.work.comps.filter(c=>c.boxPanel&&mine(c)).length,head=`${n} 片板，外形 ${fmt(o.widthMm)} × ${fmt(o.depthMm)} × ${fmt(o.heightMm)} mm，內寬 ${fmt(o.widthMm-2*o.thicknessMm)} mm。`;
  if(sh.kind==='box')return head;
  const w=plan.preview.work;
  return head+w.modules.map(m=>drawerState(w,m.id)).filter(d=>d&&mine(d.box)).sort((a,b)=>a.tier-b.tier).map(d=>{const {B,D,A}=drawerOuter(d.box.boxPanel.settings);return `第 ${d.tier} 層抽屜 ${fmt(B)} × ${fmt(D)} × ${fmt(A)}，最多拉出 ${fmt(d.max)} mm。`;}).join('');
 }
 /** 屬於這組外框作品的板片（櫃體與層內抽屜）。 */
 function mine(c){
  if(!current)return true;
  if(c.boxPanel?.rootPart===current.id)return true;
  const w=plan.preview.work,box=w.comps.find(b=>b.id===c.boxPanel?.rootPart);
  return !!box&&drawerState(w,box.moduleId)?.host.boxPanel.rootPart===current.id;
 }
 const group=()=>{const w=plan.preview.work,comps=w.comps.filter(mine),ids=new Set(comps.map(c=>c.moduleId));return {...w,comps,modules:w.modules.filter(m=>ids.has(m.id))};};
 const options=()=>({method:method.value,toolDiameterMm:method.value==='cnc'?num(tool):undefined});
 function fabrication(){
  q('[data-tool-label]').hidden=method.value!=='cnc';q('[data-file]').disabled=true;if(!plan)return;
  try{const r=cabinetFile(group(),options());q('[data-file]').disabled=false;say(fab,`${r.parts.length} 片板的${method.value==='cnc'?'刀具路徑':'輪廓'}已檢查。配合待試切。`);}
  catch(e){say(fab,e.message,true);}
 }
 method.onchange=fabrication;tool.addEventListener('input',fabrication);
 function node(svg,tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el);return el;}
 const path=r=>r.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')+'Z';
 function render(){renderIso();renderFront();}
 function renderIso(){
  iso.replaceChildren();const {widthMm:W,depthMm:D,heightMm:H}=read();if(![W,D,H].every(v=>Number.isFinite(v)&&v>0))return;
  // 底板中心在原點；外框自底面 z0 往上 H。
  const project=p=>({x:.7*p.x+.7*p.y,y:.35*p.x-.35*p.y-.85*p.z}),faces=plan?candidateMaterialFaces(plan.preview.model):[],all=faces.flatMap(f=>f.rings.flat()),range=k=>all.length?[Math.min(...all.map(p=>p[k])),Math.max(...all.map(p=>p[k]))]:[0,0];
  // 抽屜可能朝前拉出，深度以後緣對齊。
  const z0=range('z')[0],cx=(range('x')[0]+range('x')[1])/2,cy=all.length?range('y')[1]-D/2:0;
  const at=(x,y,z)=>project({x:cx+x*W/2,y:cy+y*D/2,z:z0+z*H}),corner=[at(-1,-1,0),at(1,-1,0),at(1,1,0),at(-1,1,0),at(-1,-1,1),at(1,-1,1),at(1,1,1),at(-1,1,1)];
  const xs=corner.map(p=>p.x),ys=corner.map(p=>p.y),x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0,pad=.14*Math.max(w,h);
  iso.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}`);
  const depth=f=>{const r=f.rings.flat();return r.reduce((n,p)=>n+p.x-p.y+p.z,0)/r.length;};
  faces.sort((a,b)=>depth(a)-depth(b)).forEach(f=>node(iso,'path',{d:f.rings.map(r=>path(r.map(project))).join(' '),fill:f.color||'#d7b17b',stroke:'#476775','stroke-width':.35,'fill-rule':'evenodd','fill-opacity':.88}));
  const solid=!faces.length,sides={front:[0,1,5,4],right:[1,2,6,5],top:[4,5,6,7]};
  for(const [f,ring] of Object.entries(sides)){
   const el=node(iso,'path',{d:path(ring.map(i=>corner[i])),fill:solid?(open.has(f)?'#fff3e6':'#c9dbe3'):'#ffffff','fill-opacity':solid?.9:.01,stroke:open.has(f)?'#c0702a':'#8aa3ae','stroke-width':Math.max(w,h)/220,'stroke-dasharray':open.has(f)?`${h/40} ${h/60}`:'none',cursor:'pointer','data-iso-face':f});
   node(el,'title',{},`${SHELL_FACES[f]}：${open.has(f)?'已拆，點一下裝回':'點一下拆掉'}`);el.onclick=()=>face(f);
  }
  const spots={widthMm:[{x:.35,y:.175},{x:x0+w*(W/(W+D))/2,y:y0+h-h*.06}],depthMm:[{x:.35,y:-.175},{x:x0+w-w*(D/(W+D))/2+pad*.3,y:y0+h-h*.06}],heightMm:[{x:0,y:-.85},{x:corner[4].x,y:corner[4].y-pad*.35}]};
  for(const [key,[direction,point]] of Object.entries(spots)){
   const label=OUTER.find(f=>f[0]===key)[1],value=read()[key];
   dimensionHandle(iso,{key:'shell-'+key,label,point,direction,value,min:RANGE[key][0],max:RANGE[key][1],step:1,activate:()=>inputs[key].focus(),preview:v=>{inputs[key].value=v;confirm.disabled=true;say(status,`${label} ${v} mm`);},cancel:()=>{inputs[key].value=value;schedule(true);},commit:v=>{inputs[key].value=v;schedule(true);}});
  }
 }
 function renderFront(){
  front.replaceChildren();const sh=shape(),{widthMm:W,heightMm:H,thicknessMm:t}=read();
  if(!sh.ok||sh.kind!=='shell'||!clears||![W,H,t].every(v=>v>0)||clears.some(v=>!(v>0)))return;
  const pad=Math.max(W,H)*.12;front.setAttribute('viewBox',`${-pad} ${-pad} ${W+2*pad} ${H+2*pad}`);
  node(front,'rect',{x:0,y:0,width:W,height:H,fill:'#c9a27a',stroke:'#476775','stroke-width':.6});
  let z=t;const size=Math.max(6,Math.min(W,H)*.11),lines=[];
  clears.forEach((v,i)=>{
   const y=H-z-v,use=cells[i].use,el=node(front,'rect',{x:t,y,width:W-2*t,height:v,fill:use==='drawer'?'#f3a94f':'#f0f6f5',stroke:'#476775','stroke-width':.5,cursor:'pointer','data-cell':i+1,role:'button',tabindex:0,'aria-label':`第 ${i+1} 層，${use==='drawer'?'抽屜':'開放'}，點一下切換`});
   const flip=()=>toggle(i,cells[i].use==='drawer'?'open':'drawer');el.onclick=flip;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();flip();}};
   node(front,'text',{x:W*.32,y:y+v/2,'text-anchor':'middle','dominant-baseline':'middle','font-size':Math.min(size,v*.6),fill:'#294451','pointer-events':'none'},`${use==='drawer'?'抽屜':'開放'} ${fmt(v)}`);
   z+=v;if(i+1<clears.length){lines.push([i,H-z-t/2]);z+=t;}
  });
  for(const [i,y] of lines){
   const value=clears[i],both=value+clears[i+1],bar=node(front,'line',{x1:t,x2:W-t,y1:y,y2:y,stroke:'#087f8c','stroke-width':t,'pointer-events':'none'});
   dimensionHandle(front,{key:'shell-line-'+(i+1),label:`層線 ${i+1}`,point:{x:W*.8,y},direction:{x:0,y:-1},value,min:MIN,max:fixed(both-MIN),step:1,activate:()=>q(`[data-layer="${i+1}"] input`)?.focus(),
    preview:v=>{const at=y-(v-value);bar.setAttribute('y1',at);bar.setAttribute('y2',at);confirm.disabled=true;say(status,`第 ${i+1} 層 ${fmt(v)}、第 ${i+2} 層 ${fmt(both-v)} mm`);},
    cancel:()=>schedule(true),commit:v=>{setClear(i,v);schedule(true);}});
  }
 }
 // 文字只轉成目前這個候選的欄位，照樣經過板片生成與干涉檢查，仍要使用者按加入。
 const text=q('[data-brief]'),note=q('[data-brief-note]');
 function apply(){
  const r=readText(text.value);
  if(!r.ok){say(note,`沒有套用：${r.errors.join('；')}`,true);return;}
  const b=r.brief,outer={...read(),...Object.fromEntries(['widthMm','depthMm','heightMm','thicknessMm'].filter(k=>b[k]!==undefined).map(k=>[k,b[k]]))},faces=b.open||[...open],sh=shellShape(faces);
  let next=cells,heights=null;
  if(b.layers&&sh.kind==='shell'){
   const split=briefClears(outer,sh,b.layers);if(!split.ok){say(note,`沒有套用：${split.errors.join('；')}`,true);return;}
   next=b.layers.map((l,i)=>({...(cells[i]?.boxId?{boxId:cells[i].boxId}:{}),use:l.use}));heights=split.clears;
  }
  for(const k of Object.keys(inputs))if(outer[k]!==undefined)inputs[k].value=outer[k];
  open.clear();faces.forEach(f=>open.add(f));cells=next;
  if(heights){clears=heights;custom=b.layers.some(l=>l.clearMm!==undefined);}
  say(note,r.reply?'已讀取 AI 的回覆，請核對下方尺寸與分層。':`讀到：${r.found.join('；')}。${r.assumed.length?`替您假設：${r.assumed.join('；')}。`:''}`);schedule();
 }
 q('[data-read]').onclick=apply;
 text.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();apply();}});
 q('[data-copy]').onclick=async()=>{
  const {clearanceMm,overlapMm,...outer}=read(),sh=shape(),words=text.value.includes('{')?'':text.value,prompt=briefPrompt(words,{...outer,open:[...open],...(sh.kind==='shell'?{layers:cells.map((c,i)=>({use:c.use,clearMm:fmt(clears?.[i]??0)}))}:{})});
  try{await navigator.clipboard.writeText(prompt);say(note,`已複製${words.trim()?'':'提示（您還沒寫需求，貼上後請補上）'}。貼到您用的 AI，再把它的回覆貼回上面的框，按「讀取」。`);}
  catch{text.value=prompt;text.focus();text.select();say(note,'瀏覽器不允許自動複製，提示已放在上面的框，請手動複製。');}
 };
 for(const i of Object.values(inputs))i.addEventListener('input',()=>schedule());
 q('[data-file]').onclick=()=>{try{const url=URL.createObjectURL(new Blob([cabinetFile(group(),options()).text],{type:'application/dxf'})),a=document.createElement('a');a.href=url;a.download='envelope-panels.dxf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){say(fab,e.message,true);}};
 confirm.onclick=async()=>{if(!plan||confirm.disabled)return;confirm.disabled=true;try{const error=await onConfirm(plan);if(error){say(status,error,true);confirm.disabled=false;return;}close();}catch(e){say(status,e.message,true);confirm.disabled=false;}};
 dialog.showModal();schedule();return {close};
}

/** 撿球車視窗：定球徑與最大外形、分區，圖上拖曳與欄位改的是同一個候選；確認才交給呼叫端寫入。 */
import {planCar,carSize,plateMm,BALL_CAR_DEFAULTS,CAR_HEIGHT,CELLS} from './ball-car.js';
import {planCarWork,carsInWork} from './car-plan.js';
import {dimensionHandle} from '../dimension-handle.js';
import {candidateMaterialFaces} from '../face-candidate-view.js';
import {orderIsoFaces} from '../../plugins/box-maker/iso-order.js';

const fmt=v=>Number(v.toFixed(2)),up=v=>Math.ceil(v*100-1e-6)/100;
const FIELDS=[['ballMm','球徑'],['lengthMm','最大車長'],['widthMm','最大車寬'],['heightMm','最大車高']];
// 分區：欄位名、標題、選項代表的實際尺寸、拖曳時的間距
const PARTS={cols:['底盤板長',n=>plateMm(n),8],rows:['車寬',n=>plateMm(n)+64,8],cells:['進料寬',n=>16*n+8,16]};
const CSS=`
.car-maker{box-sizing:border-box;width:min(1040px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid #ccd8dd;border-radius:14px;color:#294451;background:#fff}.car-maker *{box-sizing:border-box}
.car-maker[open]{display:flex;flex-direction:column}.car-maker::backdrop{background:#18384966}.car-maker [hidden]{display:none!important}
.car-maker header,.car-maker footer{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none}.car-maker footer{border-top:1px solid #dbe3e5;justify-content:flex-end}.car-maker h2{font-size:18px;margin:0;flex:1}
.car-maker button{min-height:44px;border:1px solid #bfced3;border-radius:8px;background:#fff;color:#294451;padding:6px 12px;font-size:14px;cursor:pointer}.car-maker button:disabled{opacity:.5;cursor:default}.car-maker .car-confirm{background:#267366;color:#fff;border-color:#267366}
.car-maker .car-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(290px,340px);gap:16px;padding:0 12px 12px;overflow:auto;min-height:0}.car-maker section{min-width:0}
.car-maker svg{display:block;width:100%;background:#f0f6f5;border-radius:10px;touch-action:none}.car-maker [data-iso]{height:300px}.car-maker figure{margin:0 0 8px}.car-maker figcaption{font-size:13px;margin:4px 0}
.car-maker fieldset{border:1px solid #dbe3e5;border-radius:10px;margin:0 0 10px;padding:8px 10px;min-width:0}.car-maker legend{font-size:14px;font-weight:600}.car-maker .car-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.car-maker label{font-size:13px}
.car-maker input,.car-maker select{display:block;min-height:44px;width:100%;min-width:0;font-size:16px;border:1px solid #bfced3;border-radius:8px;padding:6px;background:#fff;color:inherit}.car-maker [aria-invalid=true]{border:2px solid #a52e2e}
.car-maker p{font-size:13px;line-height:1.5;margin:8px 0}.car-maker footer p{flex:1;margin:0}.car-maker footer button{flex:none}.car-maker .car-error{color:#a52e2e}
/* 手機：先任務與分區，再看圖 */@media(max-width:700px){.car-maker .car-body>section:last-child{order:-1}.car-maker .car-body{display:flex;flex-direction:column;gap:4px;padding:0 10px 8px}.car-maker section{flex:none}.car-maker [data-iso]{height:240px}}`;

export async function openCarDialog({source,initialCar='',onConfirm}){
 const dialog=document.createElement('dialog');dialog.className='car-maker';
 dialog.innerHTML=`<style>${CSS}</style><header><h2>撿球車</h2><button type="button" data-new hidden>另加一台</button><button type="button" data-close aria-label="關閉撿球車視窗">關閉</button></header>
 <div class="car-body"><section><figure><svg data-top role="img" aria-label="上視分區"></svg><figcaption>上視（右邊是車頭），虛線是最大外形；拖圓點改分區</figcaption></figure><figure><svg data-side role="img" aria-label="側視分區"></svg><figcaption>側視</figcaption></figure><p data-summary></p></section>
 <section><p data-note hidden>作品裡的撿球車已逐片改過，不自動重算；這裡會另加一台。</p>
 <fieldset><legend>1 任務與最大外形</legend><div class="car-grid">${FIELDS.map(([k,t])=>`<label>${t}（mm）<input type="number" step="0.01" inputmode="decimal" data-car="${k}" aria-label="${t}（mm）"></label>`).join('')}</div></fieldset>
 <fieldset><legend>2 分區</legend><div class="car-grid">${Object.entries(PARTS).map(([k,[t]])=>`<label>${t}<select data-part="${k}" aria-label="${t}"><option value="">自動（最大）</option></select></label>`).join('')}</div></fieldset>
 <figure><svg data-iso role="img" aria-label="整車預覽"></svg><figcaption>整車預覽</figcaption></figure></section></div><footer><p data-status role="status" aria-live="polite"></p><button type="button" data-close>取消</button><button type="button" class="car-confirm" disabled>加入作品</button></footer>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),top=q('[data-top]'),side=q('[data-side]'),iso=q('[data-iso]'),status=q('[data-status]'),confirm=q('.car-confirm');
 const inputs=Object.fromEntries(FIELDS.map(([k])=>[k,q(`[data-car="${k}"]`)])),selects=Object.fromEntries(Object.keys(PARTS).map(k=>[k,q(`[data-part="${k}"]`)]));
 let choice={},last='',replace='',current=null,plan=null,result=null,message=['',false],serial=0,timer,closed=false,loaded=false,busy=false;
 const paint=()=>{status.textContent=message[0];status.classList.toggle('car-error',message[1]);confirm.disabled=busy||!result;};
 const say=(text,error=false)=>{message=[text,error];paint();};
 const outer=()=>Object.fromEntries(Object.entries(inputs).map(([k,i])=>[k,i.value.trim()===''?NaN:Number(i.value)]));
 function close(){if(closed)return;closed=true;clearTimeout(timer);removeEventListener('resize',draw);dialog.close();dialog.remove();}
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.addEventListener('close',close);

 /** 指定的分區和新外形衝突時，退回自動：先退少的，剛改的那一項最後才退。 */
 function solve(o){
  const first=planCar({...o,...choice});if(first.ok)return first;
  const keys=Object.keys(choice).sort((a,b)=>(a===last)-(b===last));
  const drops=[...keys.map(k=>[k]),...keys.flatMap((a,i)=>keys.slice(i+1).map(b=>[a,b])),keys];
  for(const drop of drops){
   const kept=Object.fromEntries(Object.entries(choice).filter(([k])=>!drop.includes(k))),r=planCar({...o,...kept});
   if(r.ok){choice=kept;return r;}
  }
  return first;
 }
 function options(o){
  const cells=Array.from({length:CELLS[1]-CELLS[0]+1},(_,i)=>CELLS[0]+i).filter(c=>planCar({...o,...(choice.rows?{rows:choice.rows}:{}),cells:c}).ok);
  return {cols:plan.colsOptions,rows:plan.rowsOptions,cells};
 }
 function fill(){
  const lists=plan?options(outer()):{};
  for(const [k,el] of Object.entries(selects)){
   const mm=PARTS[k][1],list=lists[k]||(choice[k]?[choice[k]]:[]),auto=plan&&!choice[k]?`自動（${fmt(mm(plan.spec[k]))} mm）`:'自動（最大）';
   el.replaceChildren(new Option(auto,''),...list.map(n=>new Option(`${fmt(mm(n))} mm`,n)));el.value=choice[k]??'';
  }
 }
 function refresh(){
  const at=++serial;clearTimeout(timer);result=null;
  const o=outer(),r=solve(o);plan=r.ok?r:null;
  for(const el of [...Object.values(inputs),...Object.values(selects)])el.removeAttribute('aria-invalid');
  fill();draw();
  const s=plan?.size;
  q('[data-summary]').textContent=s?`外形 ${fmt(s.lengthMm)} × ${fmt(s.widthMm)} × ${fmt(s.heightMm)} mm，進料寬 ${fmt(s.intakeMm)} mm，滾輪 Ø${fmt(s.rollerMm)}，裸切間隙 ${fmt(s.gapMm)} mm；滾輪外緣要貼約 3 mm 軟墊才夾得到球。`:'';
  if(!plan){iso.replaceChildren();(inputs[r.field]||selects[r.field])?.setAttribute('aria-invalid','true');say(r.reason,true);return;}
  say('正在產生整車…');
  timer=setTimeout(async()=>{
   try{
    const made=await planCarWork(source,{...o,...choice},{replace});
    if(closed||at!==serial)return;
    if(!made.ok){iso.replaceChildren();say(made.reason,true);return;}
    result=made;renderIso(made.preview.model);
    say(`${made.changes?.length?`套用後：${made.changes.join('；')}。`:''}整車逐件干涉檢查通過；抓取、行走與承重待實物驗證。`);
   }catch(e){if(!closed&&at===serial){iso.replaceChildren();say('無法產生整車：'+e.message,true);}}
  },200);
 }

 function node(svg,tag,attrs,text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el);return el;}
 /** 依畫面寬度定比例，讓文字固定約 12px；回傳每 px 對應的 mm。 */
 function frame(svg,x0,x1,y0,y1,[left,right,above,below]){
  const unit=(x1-x0)/Math.max(60,(svg.clientWidth||360)-left-right);
  svg.replaceChildren();svg.setAttribute('viewBox',`${x0-left*unit} ${y0-above*unit} ${x1-x0+(left+right)*unit} ${y1-y0+(above+below)*unit}`);return unit;
 }
 function draw(){
  top.replaceChildren();side.replaceChildren();if(!plan)return;
  const o=outer(),s=plan.size,{cols,cells,ballMm}=plan.spec,rear=-(10+s.plateMm),nose=s.lengthMm+rear,W=s.widthMm,H=CAR_HEIGHT;
  const x1=Math.max(rear+o.lengthMm,nose),half=Math.max(o.widthMm,W)/2,line={stroke:'#476775','vector-effect':'non-scaling-stroke'},dash={fill:'none',stroke:'#8aa3ae','stroke-dasharray':'6 4','vector-effect':'non-scaling-stroke'};
  const text=(svg,u,x,y,t,size=12)=>node(svg,'text',{x,y,'font-size':size*u,fill:'#294451','text-anchor':'middle','dominant-baseline':'middle','pointer-events':'none'},t);
  let u=frame(top,rear,x1,-half,half,[48,8,30,30]);
  node(top,'rect',{x:rear,y:-o.widthMm/2,width:o.lengthMm,height:o.widthMm,...dash});
  node(top,'rect',{x:rear,y:-W/2,width:-rear,height:W,fill:'#d3e8f4',...line});
  node(top,'rect',{x:0,y:-s.intakeMm/2,width:nose,height:s.intakeMm,fill:'#fdf0df',...line});
  for(const y of [-cells*4,cells*4])node(top,'circle',{cx:s.holdMm,cy:y,r:s.rollerMm/2,fill:'#f3a94f',...line});
  node(top,'circle',{cx:ballMm/2,cy:0,r:ballMm/2,fill:'#fff36b',...line});
  text(top,u,ballMm/2,0,'停球',Math.min(11,ballMm/u/2.4));
  text(top,u,nose/2,-s.intakeMm/2+10*u,'進料');
  text(top,u,rear/2,-W/4,'底盤');
  const room=-rear/u;
  if(room>=190)text(top,u,rear/2,W/4,'電池與控制板空間（不產生零件）',11);
  else if(room>=100)['電池與控制板空間','（不產生零件）'].forEach((t,i)=>text(top,u,rear/2,W/4+i*14*u,t,11));
  handle('rows',{x:rear*.4,y:-W/2},{x:0,y:-.5});
  handle('cols',{x:rear,y:0},{x:-1,y:0});
  // 進料寬的字放在把手下方，避開滾輪。
  handle('cells',{x:nose*.5,y:s.intakeMm/2},{x:0,y:.5})?.querySelector('text').setAttribute('y',s.intakeMm/2+22*u);
  u=frame(side,rear,x1,-Math.max(o.heightMm,H),0,[48,8,10,10]);
  node(side,'rect',{x:rear,y:-o.heightMm,width:o.lengthMm,height:o.heightMm,...dash});
  node(side,'rect',{x:rear,y:-H,width:-rear,height:H-12,fill:'#d3e8f4',...line});
  node(side,'rect',{x:0,y:-H,width:nose,height:H-12,fill:'#fdf0df',...line});
  for(const x of [rear+32.5,-32.5])node(side,'circle',{cx:x,cy:-32.5,r:32.5,fill:'#c9d3d8','fill-opacity':.85,...line});
  node(side,'circle',{cx:ballMm/2,cy:-ballMm/2,r:ballMm/2,fill:'#fff36b',...line});
  node(side,'line',{x1:rear-40*u,x2:x1,y1:0,y2:0,...line,'stroke-width':2});
  text(side,u,ballMm/2,-ballMm/2,'停球',Math.min(11,ballMm/u/2.4));
  text(side,u,nose/2,-(H+ballMm)/2,'進料',Math.min(12,(H-ballMm)/u*.7));
  text(side,u,rear/2,-H+14*u,'底盤');
 }
 /** 圖上把手：吸附到可選的尺寸，拖曳中只顯示文字，放開才重算。 */
 function handle(key,point,direction){
  const [label,mm,step]=PARTS[key],list=options(outer())[key],value=mm(plan.spec[key]);
  const nearest=v=>list.reduce((a,n)=>Math.abs(mm(n)-v)<Math.abs(mm(a)-v)?n:a,list[0]);
  return dimensionHandle(top,{key:'car-'+key,label,point,direction,value,min:mm(list[0]),max:mm(list.at(-1)),step,quantize:v=>mm(nearest(v)),
   activate:()=>selects[key].focus(),preview:v=>{confirm.disabled=true;status.classList.remove('car-error');status.textContent=`${label} ${fmt(mm(nearest(v)))} mm`;},cancel:paint,
   commit:v=>{
    let n=nearest(v);   // 方向鍵：間距比一步大時，仍往該方向換到下一個。
    if(mm(n)===value&&v!==value)n=(v>value?list.find(m=>mm(m)>value):list.findLast(m=>mm(m)<value))??n;
    if(mm(n)!==value)pick(key,n);
   }});
 }
 function renderIso(model){
  iso.replaceChildren();const faces=candidateMaterialFaces(model);if(!faces.length)return;
  // 視線由 +x（車頭）、−y、+z 看回來。
  const project=p=>({x:.7*p.x+.7*p.y,y:.35*p.x-.35*p.y-.85*p.z}),all=faces.flatMap(f=>f.rings.flat().map(project));
  const xs=all.map(p=>p.x),ys=all.map(p=>p.y),x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0,pad=.05*Math.max(w,h);
  iso.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}`);
  for(const f of orderIsoFaces(faces))node(iso,'path',{d:f.rings.map(r=>r.map(project).map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')+'Z').join(' '),fill:f.color||'#d7b17b',stroke:'#476775','stroke-width':.35,'fill-rule':'evenodd'});
 }
 function pick(key,n){if(n)choice[key]=n;else delete choice[key];last=key;refresh();}
 function start(car){
  current=car;replace=car?.id||'';choice=car?{cols:car.spec.cols,rows:car.spec.rows,cells:car.spec.cells}:{};
  const values=car?{ballMm:car.spec.ballMm,lengthMm:up(car.size.lengthMm),widthMm:up(car.size.widthMm),heightMm:up(car.size.heightMm)}:BALL_CAR_DEFAULTS;
  for(const [k,i] of Object.entries(inputs))i.value=values[k];
  q('h2').textContent=car?'修改撿球車':'撿球車';q('[data-new]').hidden=!car;confirm.textContent=car?'套用修改':'加入作品';refresh();
 }
 for(const i of Object.values(inputs))i.addEventListener('input',()=>{if(loaded)refresh();});
 for(const [k,el] of Object.entries(selects))el.onchange=()=>pick(k,Number(el.value));
 q('[data-new]').onclick=()=>start(null);
 confirm.onclick=async()=>{
  if(!result||busy)return;busy=true;paint();
  try{const error=await onConfirm(result);busy=false;if(error)say(error,true);else close();}
  catch(e){busy=false;say(e.message,true);}
 };
 dialog.showModal();say('正在讀取作品…');
 const fields=dialog.querySelectorAll('fieldset');fields.forEach(f=>f.disabled=true);
 carsInWork(source).catch(()=>[]).then(cars=>{
  if(closed)return;
  const car=cars.find(c=>c.ids.includes(initialCar))||(cars.length===1?cars[0]:null),editable=car&&!car.edited&&car.spec;
  q('[data-note]').hidden=!car||!!editable;loaded=true;fields.forEach(f=>f.disabled=false);start(editable?car:null);addEventListener('resize',draw);
 });
 return {close};
}

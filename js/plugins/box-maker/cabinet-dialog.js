/** 抽屜櫃尺寸視窗：拖曳與數值共用同一候選，確認才寫入作品。 */
import {dimensionHandle} from '../../blocks/dimension-handle.js';
import {candidateMaterialFaces} from '../../blocks/face-candidate-view.js';
import {normalizeFabricationProfile} from '../../blocks/fabrication-profile.js';
import {FINGER_BOX_DEFAULTS,normalizeBoxSettings} from './box-config.js';
import {cabinetsInWork,cabinetFor,cabinetOuter,cabinetProblem,drawerOuter,drawerFit,drawerTravel,drawerState,planCabinetChange} from './cabinet-generator.js';
import {cabinetFile} from './cabinet-files.js';

const fmt=v=>Number(v.toFixed(2));
const CABINET_FIELDS=[['lengthMm','櫃內寬'],['widthMm','櫃深'],['heightMm','每格淨高'],['thicknessMm','櫃板厚'],['clearanceMm','插槽總間隙'],['overlapMm','最小留櫃量']];
const DRAWER_FIELDS=[['lengthMm','抽屜內寬'],['widthMm','抽屜內深'],['heightMm','抽屜內高'],['thicknessMm','抽屜板厚']];
export function openCabinetDialog({source,initialRoot='',onConfirm}){
 const current=cabinetsInWork(source).find(c=>c.id===initialRoot),dialog=document.createElement('dialog');dialog.className='cabinet-maker';
 const field=(group,[key,label])=>`<label>${label}（mm）<input type="number" step="0.01" inputmode="decimal" data-${group}="${key}" aria-label="${label}（mm）"></label>`;
 dialog.innerHTML=`<style>
 .cabinet-maker{box-sizing:border-box;width:min(1000px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid #ccd8dd;border-radius:14px;color:#294451;background:#fff}.cabinet-maker *{box-sizing:border-box}
 .cabinet-maker[open]{display:flex;flex-direction:column}.cabinet-maker::backdrop{background:#18384966}.cabinet-maker [hidden]{display:none!important}
 .cabinet-maker header,.cabinet-maker footer{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none}.cabinet-maker footer{border-top:1px solid #dbe3e5;justify-content:flex-end}.cabinet-maker h2{font-size:18px;margin:0;flex:1}
 .cabinet-maker button{min-height:44px;border:1px solid #bfced3;border-radius:8px;background:#fff;color:#294451;padding:6px 12px;font-size:14px;cursor:pointer}.cabinet-maker button:disabled{opacity:.5;cursor:default}.cabinet-maker .cabinet-confirm{background:#267366;color:#fff;border-color:#267366}
 .cabinet-maker .cabinet-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(270px,340px);gap:16px;padding:0 12px 12px;overflow:auto;min-height:0}.cabinet-maker svg{display:block;width:100%;height:360px;background:#f0f6f5;border-radius:10px}
 .cabinet-maker fieldset{border:1px solid #dbe3e5;border-radius:10px;margin:0 0 10px;padding:8px 10px}.cabinet-maker legend{font-size:14px;font-weight:600}.cabinet-maker .cabinet-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cabinet-maker label{font-size:13px}
 .cabinet-maker input,.cabinet-maker select{min-height:44px;width:100%;min-width:0;font-size:16px;border:1px solid #bfced3;border-radius:8px;padding:6px}.cabinet-maker .cabinet-check{display:flex;align-items:center;gap:8px;min-height:44px;font-size:14px}.cabinet-maker .cabinet-check input{width:20px;min-height:20px}
 .cabinet-maker p{font-size:13px;line-height:1.5;margin:8px 0}.cabinet-maker .cabinet-error{color:#a52e2e}
 @media(max-width:700px){.cabinet-maker .cabinet-body{display:flex;flex-direction:column;gap:8px;padding:0 10px 8px}.cabinet-maker svg{height:clamp(190px,30dvh,260px);flex:none}}
 </style><header><h2>${current?'修改抽屜櫃':'兩層抽屜櫃'}</h2><button type="button" data-close aria-label="關閉抽屜櫃">關閉</button></header>
 <div class="cabinet-body"><section><svg role="img" aria-label="抽屜櫃預覽"></svg><p data-summary></p><p data-status role="status" aria-live="polite"></p></section><section>
 <fieldset data-drawer-group${current?' hidden':''}><legend>抽屜</legend><label class="cabinet-check"><input type="checkbox" data-with-drawers checked><span>附兩個抽屜（指接榫整理盒）</span></label><div class="cabinet-grid" data-drawer-fields>${DRAWER_FIELDS.map(f=>field('drawer',f)).join('')}</div></fieldset>
 <fieldset><legend>櫃體</legend><div class="cabinet-grid">${CABINET_FIELDS.map(f=>field('cabinet',f)).join('')}</div><p><button type="button" data-fit>依抽屜推算櫃體</button></p></fieldset>
 <fieldset><legend>加工檢查</legend><div class="cabinet-grid"><label>加工方式<select data-method aria-label="加工方式"><option value="cnc">CNC 銑削</option><option value="laser">雷射切割</option></select></label><label data-tool-label>刀徑（mm）<input type="number" step="0.001" min="0.1" data-tool aria-label="刀徑（mm）"></label></div><p data-fabrication></p><button type="button" data-file="dxf" disabled>下載全部板件 DXF</button></fieldset>
 </section></div><footer><button type="button" data-close>取消</button><button type="button" class="cabinet-confirm" disabled>${current?'套用修改':'加入作品'}</button></footer>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),svg=q('svg'),status=q('[data-status]'),fab=q('[data-fabrication]'),confirm=q('.cabinet-confirm'),method=q('[data-method]'),tool=q('[data-tool]'),withDrawers=q('[data-with-drawers]');
 const inputs=g=>Object.fromEntries(Array.from(dialog.querySelectorAll(`[data-${g}]`),i=>[i.dataset[g],i])),cab=inputs('cabinet'),box=inputs('drawer');
 const num=i=>i.value.trim()===''?NaN:Number(i.value),read=g=>Object.fromEntries(Object.entries(g).map(([k,i])=>[k,num(i)]));
 const fill=(g,v)=>{for(const k in g)g[k].value=v[k];};
 const installed=current?source.modules.map(m=>drawerState(source,m.id)).filter(s=>s?.host.boxPanel.rootPart===current.id).map(s=>s.box.boxPanel.settings):[];
 const drawer=()=>normalizeBoxSettings({...FINGER_BOX_DEFAULTS,...read(box)});
 const drawers=()=>current?installed:withDrawers.checked&&drawer()?[drawer()]:[];
 let touched=!!current,plan=null,serial=0,timer,closed=false;
 const say=(el,text,error=false)=>{el.textContent=text;el.classList.toggle('cabinet-error',error);};
 function fit(){
  const list=drawers();if(!list.length)return;
  const thicknessMm=num(cab.thicknessMm)||3,clearanceMm=Number.isFinite(num(cab.clearanceMm))?num(cab.clearanceMm):.15;
  fill(cab,cabinetFor(list,{side:1,top:3,rear:4,overlap:num(cab.overlapMm)||30},{thicknessMm,clearanceMm}));
 }
 fill(box,FINGER_BOX_DEFAULTS);tool.value=normalizeFabricationProfile(source.fabrication).profile?.cnc.toolDiameterMm??3.175;
 if(current)fill(cab,current.settings);else fit();
 function close(){if(closed)return;closed=true;serial++;clearTimeout(timer);dialog.close();dialog.remove();}
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 function schedule(keep=false){
  const at=++serial;clearTimeout(timer);plan=null;confirm.disabled=true;q('[data-file]').disabled=true;say(fab,'');
  if(!keep)svg.replaceChildren();
  q('[data-fit]').disabled=!drawers().length;q('[data-drawer-fields]').hidden=!withDrawers.checked;
  say(status,'正在檢查尺寸與干涉…');timer=setTimeout(()=>update(at),keep?40:180);
 }
 async function update(at){
  const settings={jointKind:'cabinet',...read(cab)},bad=cabinetProblem(settings);
  q('[data-summary]').textContent='';
  if(bad){say(status,bad,true);return;}
  if(!current&&withDrawers.checked&&!drawer()){say(status,'抽屜請輸入有效尺寸：內寬、內深 60–400，內高 25–120，板厚 2.5–3.5 mm。',true);return;}
  const o=cabinetOuter(settings),list=drawers();
  const gaps=list.map(d=>{const {B,D,A}=drawerOuter(d);return `每側間隙 ${fmt((settings.lengthMm-B)/2)}、頂隙 ${fmt(settings.heightMm-A)}、後方餘量 ${fmt(settings.widthMm-D)}、最多拉出 ${fmt(drawerTravel(settings,d))} mm`;});
  q('[data-summary]').textContent=`櫃外 寬 ${fmt(o.width)} × 深 ${fmt(o.depth)} × 高 ${fmt(o.height)} mm。${[...new Set(gaps)].join('；')}`;
  const misfit=list.map(d=>drawerFit(settings,d)).find(Boolean);
  if(misfit){say(status,misfit,true);return;}
  try{
   const r=await planCabinetChange(source,settings,{rootPart:current?.id||null,drawer:withDrawers.checked?drawer():null});
   if(closed||at!==serial)return;
   if(!r.ok){say(status,r.reason,true);return;}
   plan=r;confirm.disabled=false;say(status,'整櫃干涉檢查通過；滑動手感、防脫與承重待實物驗證。');fabrication();render();
  }catch(e){if(!closed&&at===serial)say(status,'無法產生抽屜櫃：'+e.message,true);}
 }
 const options=()=>({method:method.value,toolDiameterMm:method.value==='cnc'?num(tool):undefined});
 function group(){
  // 修改既有櫃體時，只下載這座櫃體與櫃內抽屜。
  if(!current)return plan.preview.work;
  const roots=new Set([current.id,...source.modules.map(m=>drawerState(source,m.id)).filter(s=>s?.host.boxPanel.rootPart===current.id).map(s=>s.box.id)]);
  const comps=plan.work.comps.filter(c=>roots.has(c.boxPanel?.rootPart)),ids=new Set(comps.map(c=>c.moduleId));
  return {...plan.work,comps,modules:plan.work.modules.filter(m=>ids.has(m.id))};
 }
 function fabrication(){
  q('[data-tool-label]').hidden=method.value!=='cnc';q('[data-file]').disabled=true;if(!plan)return;
  try{const r=cabinetFile(group(),options());q('[data-file]').disabled=false;say(fab,`${r.parts.length} 片板的${method.value==='cnc'?'刀具路徑':'輪廓'}已檢查${r.thicknesses.length>1?'，依板厚分板':''}。配合待試切。`);}
  catch(e){say(fab,e.message,true);}
 }
 method.onchange=fabrication;tool.addEventListener('input',fabrication);
 function render(){
  svg.replaceChildren();if(!plan)return;
  const node=(tag,attrs)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));svg.append(el);return el;};
  const project=p=>({x:.7*p.x+.7*p.y,y:.35*p.x-.35*p.y-.85*p.z}),faces=candidateMaterialFaces(plan.preview.model),pts=faces.flatMap(f=>f.rings.flat()).map(project),xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  const x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0,pad=.12*Math.max(w,h);
  svg.setAttribute('viewBox',`${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}`);
  const depth=f=>{const r=f.rings.flat();return r.reduce((n,p)=>n+p.x-p.y+p.z,0)/r.length;};
  faces.sort((a,b)=>depth(a)-depth(b)).forEach(f=>node('path',{d:f.rings.map(r=>r.map(project).map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')+'Z').join(' '),fill:f.color||'#d7b17b',stroke:'#476775','stroke-width':.35,'fill-rule':'evenodd','fill-opacity':.88}));
  const s=read(cab);
  for(const [key,label,direction,point] of [
   ['lengthMm','櫃內寬',{x:.35,y:.175},{x:x0+w*.82,y:y0+h}],['widthMm','櫃深',{x:-.35,y:.175},{x:x0+w*.18,y:y0+h}],['heightMm','每格淨高',{x:0,y:-1.7},{x:x0+w/2,y:y0}]
  ]){
   const value=s[key],range={lengthMm:[62,410],widthMm:[62,420],heightMm:[28,130]}[key],set=v=>{cab[key].value=v;touched=true;};
   dimensionHandle(svg,{key:'cabinet-'+key,label,point,direction,value,min:range[0],max:range[1],step:1,activate:()=>cab[key].focus(),
    preview:v=>{set(v);const bad=drawers().map(d=>drawerFit({...s,[key]:v},d)).find(Boolean);confirm.disabled=true;say(status,bad||'正在預覽尺寸…',!!bad);},
    cancel:()=>{cab[key].value=value;schedule(true);},commit:v=>{set(v);schedule(true);}});
  }
 }
 for(const i of Object.values(cab))i.addEventListener('input',()=>{touched=true;schedule();});
 for(const i of Object.values(box))i.addEventListener('input',()=>{if(!touched&&drawer())fit();schedule();});
 withDrawers.onchange=()=>schedule();
 q('[data-fit]').onclick=()=>{touched=false;fit();schedule();};
 q('[data-file]').onclick=()=>{try{const url=URL.createObjectURL(new Blob([cabinetFile(group(),options()).text],{type:'application/dxf'})),a=document.createElement('a');a.href=url;a.download='drawer-cabinet-panels.dxf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){say(fab,e.message,true);}};
 confirm.onclick=async()=>{if(!plan||confirm.disabled)return;confirm.disabled=true;try{const error=await onConfirm(plan);if(error){say(status,error,true);confirm.disabled=false;return;}close();}catch(e){say(status,e.message,true);confirm.disabled=false;}};
 dialog.showModal();schedule();return {close};
}

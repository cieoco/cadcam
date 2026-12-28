import {dimensionHandle} from '../../blocks/dimension-handle.js';
import {BOX_DEFAULTS,FINGER_BOX_DEFAULTS,BOX_NAMES,BOX_BOUNDS,normalizeBoxSettings} from './box-config.js';
import {hangSlots} from './stack-geometry.js';
import {segmentSuggestion} from './box-machining.js';
import {defaultFingerSegments} from './finger-geometry.js';
import {defaultDivider,dividerError,dividerCells} from './divider-geometry.js';
import {numericField} from '../../blocks/numeric-field.js';
import {boxesInWork,boxJointSummary} from './box-generator.js';
import {planBoxChange} from './box-operations.js';
import {boxLayout,boxFile} from './box-files.js';
import {normalizeFabricationProfile,planFabricationProfile} from '../../blocks/fabrication-profile.js';
import {candidateMaterialFaces} from '../../blocks/face-candidate-view.js';

/** Shared with the panel products window. */
export const BOX_STYLE=`
 .box-maker{box-sizing:border-box;width:min(1040px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid var(--l1);border-radius:var(--r);color:var(--t1);background:var(--s1)}
 .box-maker::backdrop{background:#000a}.box-maker[open]{display:flex;flex-direction:column}.box-maker *{box-sizing:border-box}
 .box-maker header,.box-maker footer{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none}.box-maker h2{font-size:18px;margin:0;flex:1}.box-maker button{min-height:44px;border:1px solid var(--l2);border-radius:var(--r);background:var(--s2);color:var(--t1);padding:6px 12px;font-size:14px;cursor:pointer}.box-maker button:disabled{opacity:.5;cursor:default}
 .box-maker .box-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(280px,360px);gap:16px;padding:0 12px 12px;overflow:auto;min-height:0}.box-maker .box-visual{min-width:0}.box-maker svg{display:block;width:100%;height:330px;background:#f0f6f5;border-radius:var(--r)}.box-maker .box-fields{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}.box-maker label{font-size:14px;overflow-wrap:anywhere}.box-maker input,.box-maker select{min-height:44px;min-width:0;width:100%;font-size:16px;border:1px solid var(--l2);border-radius:var(--r);background:var(--s0);color:var(--t1);padding:6px}.box-maker p{font-size:13px;line-height:1.5;margin:8px 0}.box-maker summary{padding:12px 0;cursor:pointer;font-size:14px}.box-maker .box-tabs{display:flex;gap:6px;margin-bottom:6px}.box-maker .box-tabs [aria-pressed=true]{background:var(--sel);border-color:var(--ac)}.box-maker .box-error{color:var(--bd)}.box-maker footer{border-top:1px solid var(--l1);justify-content:flex-end;padding-bottom:max(8px,env(safe-area-inset-bottom))}.box-maker .box-confirm{background:var(--ac);color:var(--on)}.box-maker .box-files{display:flex;gap:6px;flex-wrap:wrap}.box-maker .box-group{margin:10px 0 0;padding:0;border:0;min-width:0}.box-maker .box-group legend{font-size:14px;padding:0 0 4px}.box-maker .box-checks{display:flex;gap:6px;flex-wrap:wrap}.box-maker .box-check{display:flex;align-items:center;gap:6px;min-height:44px;padding:0 10px;border:1px solid var(--l2);border-radius:var(--r);background:var(--s0);color:var(--t1)}.box-maker .box-check input{width:20px;min-height:20px;margin:0}.box-maker .box-check input:disabled+span{opacity:.7}.box-maker [hidden]{display:none!important}.box-maker .box-joints{display:grid;grid-template-columns:minmax(0,1fr) 110px;gap:6px 8px;align-items:center;margin-top:6px}
 @media(max-width:700px){.box-maker .box-body{display:flex;flex-direction:column;gap:8px}.box-maker svg{height:clamp(170px,27dvh,240px)}.box-maker header{padding:6px 10px}.box-maker .box-body{padding:0 10px 8px}}
 .box-maker [data-divider-preview]{margin-bottom:8px}.box-maker [data-divider-preview] svg{height:clamp(220px,34dvh,310px)}
 `;

export function openBoxDialog({source,initialRoot='',onConfirm,onKind,onCabinet,onRack}){
 const dialog=document.createElement('dialog');dialog.className='box-maker';
 dialog.innerHTML=`<style>${BOX_STYLE}</style><header><h2>卡榫盒子</h2><button type="button" data-cabinet hidden>指接抽屜櫃</button><button type="button" data-rack hidden>雙托板工具架</button><button type="button" data-close aria-label="關閉卡榫盒子">關閉</button></header>
 <div class="box-body"><section class="box-visual"><div class="box-tabs"><button type="button" data-view="assembled" aria-pressed="true">組合預覽</button><button type="button" data-view="flat" aria-pressed="false">展開圖</button></div><div data-divider-preview hidden><p>底板俯視 · 拖曳兩個隔板把手</p><svg data-divider-svg role="img" aria-label="隔板位置"></svg></div><svg data-box-svg role="img" aria-label="盒體預覽"></svg><p data-summary></p><p data-panel-list hidden></p></section>
 <section><label data-work hidden>作品<select data-product aria-label="作品"><option value="organizer">整理盒</option><option value="stack">可堆疊收納盒</option><option value="cabinet">多層抽屜櫃</option><option value="rack">模組化工具架</option><option value="napkin">餐巾架</option><option value="tote">雙耳提籃</option><option value="bin">斜口零件盒</option></select></label><label>編輯盒體<select aria-label="編輯盒體"></select></label><label>接合方式<select data-joint-kind aria-label="接合方式"><option value="finger">指接榫整理盒（五片）</option><option value="m3">M3 螺絲卡榫盒</option></select></label><p>尺寸以盒內可用空間計算，單位 mm。</p><div class="box-fields" data-basic></div><fieldset class="box-group" data-wall-group><legend>掛件長槽</legend><div data-walls class="box-tabs"></div><small>供 6 mm 掛件使用。展開圖可查看可用槽位。</small></fieldset><fieldset class="box-group" data-divider-group><legend>內部分隔</legend><label class="box-check"><input type="checkbox" data-divider aria-label="十字隔板"><span>十字隔板</span></label><div data-divider-fields hidden><p>在展開圖的底板俯視圖拖曳隔板把手，或輸入距離。</p><div class="box-fields"><label>距左板內面 x（mm）<input type="number" data-divider-value="x" step="0.01" inputmode="decimal"></label><label>距前板內面 y（mm）<input type="number" data-divider-value="y" step="0.01" inputmode="decimal"></label></div><p data-divider-cells></p><button type="button" data-divider-center>隔板置中</button><details><summary>隔板板厚與配合</summary><div class="box-fields"><label>隔板厚度（mm）<input type="number" data-divider-value="thicknessMm" step="0.01" inputmode="decimal"></label><label>插槽總間隙（mm）<input type="number" data-divider-value="clearanceMm" step="0.01" inputmode="decimal"></label><label>兩端各留空（mm）<input type="number" data-divider-value="endGapMm" step="0.01" inputmode="decimal"></label><label>頂部留空（mm）<input type="number" data-divider-value="topGapMm" step="0.01" inputmode="decimal"></label></div><p>兩片隔板先交插，再放入盒內。靠盒底支承、可取出，與盒壁留端隙。</p></details></div></fieldset><fieldset class="box-group" data-m3><legend>面板（底板一定有）</legend><div class="box-checks" data-panels></div></fieldset><fieldset class="box-group" data-m3><legend>卡榫組數（每條邊）</legend><div class="box-joints"><label>組數方式<select data-joint-mode aria-label="卡榫組數方式"><option value="auto">自動</option><option value="manual">手動</option></select></label><input type="number" min="1" max="6" step="1" inputmode="numeric" data-joint-count aria-label="每邊組數（1–6）" hidden></div></fieldset><p data-joints></p><details><summary>接頭與底板設定</summary><div class="box-fields" data-advanced></div><p data-m3>每組含 M3 螺絲、螺母與墊片各 1 顆。自動：邊長扣兩端 15 mm 後，每 80 mm 內至少一組（可改最大間距）。底板外伸不計入內部尺寸。</p><div data-finger><p>指接榫由互補分段組成，共八條接合邊。分段數須為奇數，留空時以約 10 mm 一段計算。</p><div class="box-fields"><label>長邊分段數<input type="number" data-segment="length" min="3" max="99" step="2" inputmode="numeric"></label><label>寬邊分段數<input type="number" data-segment="width" min="3" max="99" step="2" inputmode="numeric"></label><label>立邊分段數<input type="number" data-segment="height" min="3" max="99" step="2" inputmode="numeric"></label></div></div></details><p data-status role="status" aria-live="polite"></p><details open><summary>製作與下載</summary><label>加工方式<select data-method aria-label="加工方式"><option value="cnc">CNC 銑削</option><option value="laser">雷射切割</option></select></label><label data-tool-label>刀徑（mm）<input type="number" min="0.5" max="12" step="0.001" inputmode="decimal" data-tool aria-label="刀徑（mm）"></label><p data-fabrication role="status" aria-live="polite"></p><p data-m3>側板以雙榫及 M3 螺絲鎖到底板；有上蓋時側板上緣再以同樣的卡榫鎖上蓋。角落貼合，底板與上蓋外伸保留料寬。</p><div class="box-files"><button type="button" data-file="svg" disabled>下載 SVG</button><button type="button" data-file="dxf" disabled>下載 DXF</button></div><p>板厚、接合及加工配合請先試切核對。</p></details></section></div>
 <footer><button type="button" data-close>取消</button><button type="button" class="box-confirm" disabled>加入作品</button></footer>`;
 document.body.append(dialog);
 const q=s=>dialog.querySelector(s),svg=q('[data-box-svg]'),dividerSvg=q('[data-divider-svg]'),status=q('[data-status]'),confirm=q('.box-confirm'),select=q('[aria-label="編輯盒體"]'),kind=q('[data-joint-kind]'),method=q('[data-method]'),tool=q('[data-tool]'),fabStatus=q('[data-fabrication]');
 const initialProfile=normalizeFabricationProfile(source.fabrication);tool.value=initialProfile.profile?.cnc.toolDiameterMm ?? 3.175;
 const options=[{id:'',name:'＋ 新增盒體'},...boxesInWork(source)];for(const item of options){const o=document.createElement('option');o.value=item.id;o.textContent=item.name;select.append(o);}select.value=options.some(o=>o.id===initialRoot)?initialRoot:'';
 const definitions=[['lengthMm','內部長度',false],['widthMm','內部寬度',false],['heightMm','內部高度',false],['thicknessMm','板材厚度',false],['flangeMm','底板外伸',true],['tabWidthMm','榫寬',true],['tabPitchMm','雙榫中心距',true],['clearanceMm','插槽總間隙',true],['screwLengthMm','螺絲長度',true],['maxJointSpacingMm','最大間距（自動組數用）',true]],fields={};
 // 共用數值欄：輸入框＋滑桿＋↺＋範圍。輸入框仍是資料來源，滑桿與 ↺ 送出 input 事件，沿用原本的檢查與提示。
 for(const [key,label,advanced] of definitions){const host=document.createElement('div'),[min,max]=BOX_BOUNDS[key];host.className='box-field';if(advanced&&key!=='clearanceMm')host.dataset.m3='';q(advanced?'[data-advanced]':'[data-basic]').append(host);const fine=['thicknessMm','clearanceMm'].includes(key);fields[key]=numericField(host,{id:`box-${key}`,label,ariaLabel:`${label}（mm）`,min,max,step:.01,sliderStep:fine?.05:1,defaultValue:BOX_DEFAULTS[key],unit:'mm'}).input;fields[key].addEventListener('input',schedule);}
 const dividerToggle=q('[data-divider]'),dividerFields=Object.fromEntries(Array.from(dialog.querySelectorAll('[data-divider-value]'),i=>[i.dataset.dividerValue,i]));
 const dimensions=()=>Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,readNumber(i)]));
 const setDivider=d=>{for(const [k,input] of Object.entries(dividerFields))input.value=d[k];};
 const showDivider=()=>{q('[data-divider-fields]').hidden=!dividerToggle.checked;};
 dividerToggle.onchange=()=>{if(dividerToggle.checked&&dividerFields.x.value==='')setDivider(defaultDivider(dimensions()));showDivider();schedule();};
 q('[data-divider-center]').onclick=()=>{const d=defaultDivider(dimensions());dividerFields.x.value=d.x;dividerFields.y.value=d.y;schedule();};
 Object.values(dividerFields).forEach(i=>i.addEventListener('input',schedule));
 const walls=new Map();
 // A new 6 mm box uses the workshop cutter unless a tool has been chosen.
 let toolChosen=!!source.comps.length||Number(tool.value)!==3.175;
 tool.addEventListener('input',()=>{toolChosen=true;});
 fields.thicknessMm.addEventListener('input',()=>{
  if(!toolChosen&&!select.value)tool.value=Number(fields.thicknessMm.value)===6?5:3.175;
 });
 for(const [face,name] of Object.entries({front:'前板',back:'後板',left:'左板',right:'右板'})){
  const label=document.createElement('label'),input=document.createElement('input');
  input.type='checkbox';input.setAttribute('aria-label',name+'掛槽');
  label.className='box-check';label.append(input,name);q('[data-walls]').append(label);
  input.onchange=()=>{view='flat';dialog.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));schedule();};
  walls.set(face,input);
 }
 const checks={};
 for(const [role,name] of [['base','底板（固定）'],['lid','上蓋'],['front','前板'],['back','後板'],['left','左板'],['right','右板']]){const l=document.createElement('label'),box=document.createElement('input'),span=document.createElement('span');l.className='box-check';box.type='checkbox';box.checked=true;box.disabled=role==='base';span.textContent=name;box.setAttribute('aria-label',name);l.append(box,span);q('[data-panels]').append(l);checks[role]=box;if(role!=='base')box.addEventListener('change',schedule);}
 const segments=Array.from(dialog.querySelectorAll('[data-segment]'));segments.forEach(i=>i.addEventListener('input',schedule));
 const mode=q('[data-joint-mode]'),count=q('[data-joint-count]');mode.onchange=()=>{count.hidden=mode.value!=='manual';schedule();};count.addEventListener('input',schedule);
 let timer,serial=0,plan=null,view='assembled',closed=false,base=BOX_DEFAULTS,exportOptions=null,processed=null,clearances={},lastKind='finger';
 const setStatus=(text,error=false)=>{status.textContent=text;status.classList.toggle('box-error',error);};
 const setEnabled=on=>{confirm.disabled=!on;dialog.querySelectorAll('[data-file]').forEach(b=>b.disabled=!on);};
 const readNumber=i=>i.value.trim()===''?NaN:Number(i.value);
 function syncKind(){const finger=kind.value==='finger';q('h2').textContent=finger?'可調式整理盒':'卡榫盒子';dialog.querySelectorAll('[data-m3]').forEach(el=>el.hidden=finger);q('[data-finger]').hidden=!finger;q('[data-divider-group]').hidden=!finger;q('[data-wall-group]').hidden=!finger;}
 function setDraftFabrication(fabrication){plan={...plan,work:{...plan.work,fabrication},preview:{...plan.preview,work:{...plan.preview.work,fabrication}}};}
 function updateFabrication(){
  exportOptions=null;processed=null;dialog.querySelectorAll('[data-file]').forEach(b=>b.disabled=true);
  q('[data-tool-label]').hidden=method.value!=='cnc';
  q('[data-file="svg"]').textContent=method.value==='cnc'?'下載 SVG（輪廓參考）':'下載 SVG';
  fabStatus.textContent='';fabStatus.classList.remove('box-error');
  if(!plan)return;
  const diameter=readNumber(tool);
  const edited=planFabricationProfile(source.fabrication,'cnc','toolDiameterMm',diameter);
  // Invalid or cleared input cannot silently persist an earlier previewed diameter.
  if(!edited.ok)setDraftFabrication(source.fabrication);
  if(method.value==='cnc'&&!edited.ok){fabStatus.textContent=edited.message;fabStatus.classList.add('box-error');return;}
  if(edited.ok){
   const thickness=plan.preview.work.comps[0].boxPanel.settings.thicknessMm;
   const stock=planFabricationProfile(edited.profile,'cnc','stockThicknessMm',thickness);
   setDraftFabrication(!source.comps.length&&stock.ok?stock.profile:edited.profile);
  }
  const opts={method:method.value,toolDiameterMm:edited.ok?edited.profile.cnc.toolDiameterMm:undefined};
  try{
   processed=boxLayout(plan.preview.work,opts);boxFile(plan.preview.work,'dxf',opts);exportOptions=opts;
   fabStatus.textContent=method.value==='cnc'?'CNC 加工幾何已檢查。指接展開圖的橘色虛線為成品輪廓；SVG 為輪廓參考，DXF 含加工圖層。剩料強度與配合待試切。':'雷射輪廓未補切縫；由雷射端依試片補償一次。';
   q('[data-file="dxf"]').disabled=false;q('[data-file="svg"]').disabled=false;
  }catch(e){
   fabStatus.textContent=e.message;fabStatus.classList.add('box-error');
   const suggestion=method.value==='cnc'&&segmentSuggestion(plan.preview.work.comps[0].boxPanel.settings,diameter);
   if(suggestion){
    const use=document.createElement('button');use.type='button';
    use.textContent='預覽長、寬、高分段 '+[suggestion.length,suggestion.width,suggestion.height].join('／');
    use.onclick=()=>{for(const i of segments)i.value=suggestion[i.dataset.segment];schedule();};
    fabStatus.append(use);
   }
   // CNC SVG is only a nominal reference; it remains available on machining failure.
   if(method.value==='cnc'){exportOptions=opts;q('[data-file="svg"]').disabled=false;}
  }
 }
 method.onchange=()=>{updateFabrication();render();};
 tool.addEventListener('input',()=>{updateFabrication();render();});
 kind.onchange=()=>{clearances[lastKind]=fields.clearanceMm.value;lastKind=kind.value;fields.clearanceMm.value=clearances[kind.value];fields.clearanceMm.dispatchEvent(new Event('change'));syncKind();schedule();};
 function close(){if(closed)return;closed=true;serial++;clearTimeout(timer);resize.disconnect();dialog.close();dialog.remove();}
 dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 function reset(){const p=normalizeBoxSettings(options.find(o=>o.id===select.value)?.settings) || FINGER_BOX_DEFAULTS;base=p;for(const [face,i] of walls)i.checked=!!p.hangFaces?.includes(face);kind.value=select.value?(p.jointKind==='finger'?'finger':'m3'):'finger';lastKind=kind.value;clearances={finger:FINGER_BOX_DEFAULTS.clearanceMm,m3:BOX_DEFAULTS.clearanceMm,[lastKind]:p.clearanceMm};syncKind();for(const [k,input] of Object.entries(fields)){input.value=p[k]??BOX_DEFAULTS[k];input.dispatchEvent(new Event('change'));}for(const [role,box] of Object.entries(checks))box.checked=role==='base'||p.panels[role];mode.value=(p.jointsPerEdge??'auto')==='auto'?'auto':'manual';count.value=mode.value==='auto'?1:p.jointsPerEdge;segments.forEach(i=>i.value=p.fingerSegments?.[i.dataset.segment]??'');count.hidden=mode.value!=='manual';dividerToggle.checked=!!p.divider;if(p.divider)setDivider(p.divider);else for(const i of Object.values(dividerFields))i.value='';showDivider();confirm.textContent=select.value?'套用修改':'加入作品';q('[data-work]').hidden=!onKind||!!select.value;schedule();}
 select.onchange=reset;
 q('[data-product]').onchange=e=>{close();onKind(e.target.value);};
 const toCabinet=q('[data-cabinet]');toCabinet.hidden=!onCabinet;toCabinet.onclick=()=>{close();onCabinet();};
 const toRack=q('[data-rack]');toRack.hidden=!onRack;toRack.onclick=()=>{close();onRack();};
 function schedule(keepPreview=false){const at=++serial;clearTimeout(timer);plan=null;processed=null;exportOptions=null;setEnabled(false);fabStatus.textContent='';if(keepPreview!==true){svg.replaceChildren();dividerSvg.replaceChildren();}q('[data-summary]').textContent='';q('[data-joints]').textContent='';q('[data-panel-list]').textContent='';q('[data-divider-cells]').textContent='';setStatus('正在檢查尺寸與接合…');timer=setTimeout(()=>update(at),keepPreview===true?40:180);}
 async function update(at){
  const finger=kind.value==='finger';
  const p={...base,...Object.fromEntries(Object.entries(fields).map(([k,i])=>[k,readNumber(i)])),jointsPerEdge:mode.value==='auto'?'auto':count.value.trim()===''?NaN:Number(count.value),panels:Object.fromEntries(Object.entries(checks).filter(([r])=>r!=='base').map(([r,b])=>[r,b.checked]))};
  delete p.divider;
  delete p.hangFaces;
  const enabled=[...walls.keys()].filter(face=>walls.get(face).checked);
  if(finger&&enabled.length){
   if(p.thicknessMm!==6){setStatus('長槽掛件請使用 6 mm 盒板，或取消勾選掛槽。',true);return;}
   p.hangFaces=enabled;
  }
  if(finger){
   p.jointKind='finger';
   if(dividerToggle.checked){
    p.divider=Object.fromEntries(Object.entries(dividerFields).map(([k,i])=>[k,readNumber(i)]));
    const error=dividerError(p);
    if(error){setStatus(error,true);return;}
   }
   p.fingerSegments=defaultFingerSegments(p);
   for(const input of segments){
    if(input.value.trim()==='')continue;
    const n=readNumber(input);
    if(!Number.isInteger(n)||n<3||n>99||n%2!==1){setStatus('指接分段數須為 3–99 的奇數。',true);return;}
    p.fingerSegments[input.dataset.segment]=n;
   }
   for(const [k,,advanced] of definitions)if(advanced&&k!=='clearanceMm')p[k]=BOX_DEFAULTS[k];
   p.panels={lid:false,front:true,back:true,left:true,right:true};p.jointsPerEdge='auto';p.jointEndMarginMm=BOX_DEFAULTS.jointEndMarginMm;
  }else{delete p.jointKind;delete p.fingerSegments;p.jointEndMarginMm=base.jointEndMarginMm??BOX_DEFAULTS.jointEndMarginMm;}
  try{const result=await planBoxChange(source,p,{rootPart:select.value || null});if(closed||at!==serial)return;
   if(!result.ok){setStatus(result.reason,true);return;}
  for(const face of p.hangFaces||[]){
   if(!hangSlots({role:face,settings:result.preview.work.comps[0].boxPanel.settings}).length){
    setStatus(BOX_NAMES[face]+'沒有可用掛槽，請增加尺寸或取消該面。',true);return;
   }
  }
  plan=result;setEnabled(true);setStatus('幾何檢查通過；實物配合與承載待驗證。');updateFabrication();render();
  }catch(e){if(!closed&&at===serial)setStatus(`無法產生盒體：${e.message}`,true);}
 }
 function node(tag,attrs,text,target=svg){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text)el.textContent=text;target.append(el);return el;}
 function render(){
  svg.replaceChildren();dividerSvg.replaceChildren();q('[data-divider-preview]').hidden=true;q('[data-panel-list]').hidden=view!=='flat';if(!plan)return;
  const p=plan.preview.settings || plan.preview.work.comps[0].boxPanel.settings;
  if(p.divider){
   const {left,right,front,back}=dividerCells(p),fmt=v=>Number(v.toFixed(2));
   q('[data-divider-cells]').textContent=`格內淨長 左 ${fmt(left)}／右 ${fmt(right)} mm；淨寬 前 ${fmt(front)}／後 ${fmt(back)} mm`;
  }
  q('[data-joints]').textContent=boxJointSummary(p);if(p.fingerSegments)segments.forEach(i=>i.placeholder=String(p.fingerSegments[i.dataset.segment]));const outer=p.jointKind==='finger'?` · 外部 ${Number((p.lengthMm+2*p.thicknessMm).toFixed(2))} × ${Number((p.widthMm+2*p.thicknessMm).toFixed(2))} × ${Number((p.heightMm+p.thicknessMm).toFixed(2))} mm`:'';q('[data-summary]').textContent=`內部 ${p.lengthMm} × ${p.widthMm} × ${p.heightMm} mm · ${plan.preview.work.comps.length} 片板 · 板厚 ${p.thicknessMm} mm${outer}`;
  const path=r=>r.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' ')+'Z';
  if(view==='flat'){
   const nominal=boxLayout(plan.preview.work),layout=processed || nominal,maxX=Math.max(...layout.panels.map(p=>p.x+p.width)),maxY=Math.max(...layout.panels.map(p=>p.y+p.height));svg.setAttribute('viewBox',`-10 -10 ${maxX+90} ${maxY+30}`);
   q('[data-panel-list]').textContent=nominal.panels.map(p=>`${p.name}：${Number(p.width.toFixed(2))} × ${Number(p.height.toFixed(2))} mm`).join('；');
   for(const p of layout.panels){node('path',{d:[...p.outlines,...p.cutouts.map(c=>c.points)].map(path).join(' '),fill:p.role==='base'?'#a8d8f1':'#efcc9e',stroke:'#476775','stroke-width':.5,'fill-rule':'evenodd'});for(const h of p.holes)node('circle',{cx:h.x,cy:h.y,r:h.r,fill:'#f0f6f5',stroke:'#476775','stroke-width':.4});node('text',{x:p.x+p.width+3,y:p.y+p.height/2,'font-size':7,fill:'#294451'},`${BOX_NAMES[p.role]} ${Number(p.width.toFixed(2))}×${Number(p.height.toFixed(2))}`);}
   if(processed&&method.value==='cnc'&&p.jointKind==='finger'){
    for(const panel of layout.panels){
     const original=nominal.panels.find(part=>part.role===panel.role);
     if(original)node('path',{d:original.outlines.map(path).join(' '),transform:`translate(${panel.x-original.x} ${panel.y-original.y})`,fill:'none',stroke:'#a35327','stroke-width':.45,'stroke-dasharray':'1.5 1','pointer-events':'none'});
    }
   }
   const basePanel=layout.panels.find(panel=>panel.role==='base'),side=layout.panels.find(panel=>panel.role==='front')||layout.panels.find(panel=>panel.role!=='base'&&panel.role!=='lid');
   const axes=[['lengthMm','底板・內長',{x:1,y:0},{x:basePanel.x+basePanel.width,y:basePanel.y+basePanel.height/2}],['widthMm','底板・內寬',{x:0,y:1},{x:basePanel.x+basePanel.width/2,y:basePanel.y+basePanel.height}]];
   if(side)axes.push(['heightMm',side.name+'・內高',{x:0,y:1},{x:side.x+side.width/2,y:side.y+side.height}]);
   drawHandles(axes,p);
   if(p.divider)drawDividerHandles(p);
  }else{
   const project=p=>({x:.7*p.x-.7*p.y,y:.35*p.x+.35*p.y-.85*p.z}),faces=candidateMaterialFaces(plan.preview.model),all=faces.flatMap(f=>f.rings.flat()).map(project),xs=all.map(p=>p.x),ys=all.map(p=>p.y),loX=Math.min(...xs),loY=Math.min(...ys),w=Math.max(...xs)-loX,h=Math.max(...ys)-loY;svg.setAttribute('viewBox',`${loX-12} ${loY-12} ${w+24} ${h+24}`);
   faces.sort((a,b)=>{const depth=f=>f.rings.flat().reduce((n,p)=>n+p.x+p.y+p.z,0)/f.rings.flat().length;return depth(a)-depth(b);}).forEach(f=>node('path',{d:f.rings.map(r=>path(r.map(project))).join(' '),fill:f.color || '#d7b17b',stroke:'#476775','stroke-width':.35,'fill-rule':'evenodd','fill-opacity':.85}));
   const axes=[['lengthMm','長度',{x:.35,y:.175},{x:.35*p.lengthMm,y:.175*p.lengthMm}],['widthMm','寬度',{x:-.35,y:.175},{x:-.35*p.widthMm,y:.175*p.widthMm}],['heightMm','高度',{x:0,y:-.85},{x:0,y:-.85*(p.heightMm+p.thicknessMm)}]];
   drawHandles(axes,p);
  }
 }
 function drawDividerHandles(p){
   q('[data-divider-preview]').hidden=false;
   const d=p.divider,left=0,front=p.widthMm;
   const pad=Math.max(p.lengthMm,p.widthMm)*.22;
   dividerSvg.setAttribute('viewBox',`${-pad} ${-pad} ${p.lengthMm+2*pad} ${p.widthMm+2*pad}`);
   const mark=(tag,attrs,label)=>node(tag,attrs,label,dividerSvg);
   mark('rect',{x:-p.thicknessMm,y:-p.thicknessMm,width:p.lengthMm+2*p.thicknessMm,height:p.widthMm+2*p.thicknessMm,fill:'#a8d8f1',stroke:'#476775','stroke-width':.5});
   const right=left+p.lengthMm,back=front-p.widthMm;
   const short=mark('line',{x1:left+d.x,x2:left+d.x,y1:back+d.endGapMm,y2:front-d.endGapMm,stroke:'#087f8c','stroke-width':d.thicknessMm,'stroke-opacity':.7,'pointer-events':'none'});
   const long=mark('line',{x1:left+d.endGapMm,x2:right-d.endGapMm,y1:front-d.y,y2:front-d.y,stroke:'#087f8c','stroke-width':d.thicknessMm,'stroke-opacity':.7,'pointer-events':'none'});
   mark('text',{x:left,y:front-2,'font-size':5,fill:'#294451','pointer-events':'none'},'左前');
   for(const [key,label,point,direction,max,line,attrs] of [
    ['x','短隔板・距左',{x:left+d.x,y:back-pad*.28},{x:1,y:0},p.lengthMm,short,['x1','x2']],
    ['y','長隔板・距前',{x:left-pad*.28,y:front-d.y},{x:0,y:-1},p.widthMm,long,['y1','y2']]
   ]){
    const value=d[key],input=dividerFields[key],draw=v=>{for(const attr of attrs)line.setAttribute(attr,key==='x'?left+v:front-v);},valid=v=>!dividerError({...p,divider:{...d,[key]:v}});
    dimensionHandle(dividerSvg,{key:'box-divider-'+key,label,point,direction,value,min:0,max,step:1,activate:()=>input.focus(),
     preview:v=>{input.value=v;draw(v);setEnabled(false);setStatus(valid(v)?'正在預覽隔板位置…':dividerError({...p,divider:{...d,[key]:v}}),!valid(v));},
     cancel:()=>{input.value=value;draw(value);schedule(true);},
     commit:v=>{input.value=v;schedule(true);}
    });
   }
 }
 function drawHandles(axes,p){
   for(const [key,label,direction,point]of axes){const value=p[key],[min,max]=BOX_BOUNDS[key];dimensionHandle(svg,{key:'box-'+key,label,point,direction,value,min,max,activate:()=>fields[key].focus(),preview:v=>{fields[key].value=v;fields[key].dispatchEvent(new Event('change'));schedule(true);},cancel:()=>{fields[key].value=value;fields[key].dispatchEvent(new Event('change'));schedule(true);},commit:v=>{fields[key].value=v;fields[key].dispatchEvent(new Event('input'));}});}
 }
 dialog.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;dialog.querySelectorAll('[data-view]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===b)));render();});
 dialog.querySelectorAll('[data-file]').forEach(b=>b.onclick=()=>{if(!plan||!exportOptions)return;try{const format=b.dataset.file,text=boxFile(plan.preview.work,format,exportOptions),url=URL.createObjectURL(new Blob([text],{type:format==='svg'?'image/svg+xml':'application/dxf'})),a=document.createElement('a');a.href=url;a.download=`open-box-${format==='svg'?'panels.svg':'panels.dxf'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){setStatus(e.message,true);}});
 confirm.onclick=async()=>{if(!plan||confirm.disabled)return;setEnabled(false);try{const error=await onConfirm(plan);if(error){setStatus(error,true);setEnabled(true);updateFabrication();return;}close();}catch(e){setStatus(e.message,true);setEnabled(true);updateFabrication();}};
 const resize=new ResizeObserver(()=>{if(plan)render();});resize.observe(svg);
 dialog.showModal();reset();return {close};
}

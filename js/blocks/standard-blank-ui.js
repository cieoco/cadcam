import {makeSheet} from './free-sheet.js';
/** One live creation candidate for canvas dimensions and exact fields. */
import {SHEET,makeStandardBlank,BLANK_SPAN_LIMIT} from './standard-blank.js';
import {dimensionHandle} from './dimension-handle.js';
import * as View from './view.js';
import {sheetMode,setSheet} from './mobile-workspace.js';
import {confirmEditorKey} from './editor-confirm-key.js';

SHEET.make=makeSheet;
/** big：自己設計要裝到車上的機構，第一片板先給裝得上馬達、立得起來的大小。 */
export function openStandardBlank(kind,{start,update,confirm,cancel,big=false}){
 const [cols,rows]=big&&kind==='plate'?[11,7]:[kind==='bar'?8:6,4];
 if(kind==='arms')return import('./arm-blank-ui.js').then(m=>m.openArmBlank({start,update,confirm,cancel}));
 let panel=document.getElementById('standardBlankPanel');
 if(!panel){panel=document.createElement('section');panel.id='standardBlankPanel';document.querySelector('.creation-sections').before(panel);}
 panel.replaceChildren();panel.hidden=false;
 const title=document.createElement('strong');title.textContent=kind==='bar'?'桿件':kind==='plate'?'板材':'L型件（同平面）';panel.append(title);
 const fields={},exact={};
 const row=(parent,map,key,text,value,min=2)=>{
  const label=document.createElement('label'),input=document.createElement('input');label.textContent=text;input.type='number';input.value=value;input.setAttribute('aria-label',text);
  if(map===fields){input.min=min;input.max=BLANK_SPAN_LIMIT/8+1;input.step=1;input.dataset.blankField=key;}else{input.step='any';input.dataset.blankMm=key;}
  label.append(input);map[key]=input;parent.append(label);
 };
 row(panel,fields,'columns',kind==='l'?'橫臂孔數':'長向孔數',cols);
 if(kind!=='bar')row(panel,fields,'rows',kind==='l'?'直臂孔數':'寬向孔數',rows);
 if(kind==='l')row(panel,fields,'armRows','臂寬孔列數',1,1);
 if(kind==='bar'){const two=document.createElement('button');two.type='button';two.className='tool-btn';two.dataset.blankTwoHole='';two.textContent='點兩孔放置';two.title='依序點兩個孔（或從孔拉到空白處），孔數依距離決定；放好後用插銷連接';two.onclick=()=>{cancel();if(sheetMode())setSheet('collapsed');window.blocks.startDrawStandardBar();};panel.append(two);}
 const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='特殊毫米尺寸';details.append(summary);panel.append(details);
 for(const[key,text,value]of[['originX','位置 X mm',0],['originY','位置 Y mm',0],['lengthMm','長向孔距 mm',(cols-1)*8],...(kind!=='bar'?[['heightMm','直向孔距 mm',(rows-1)*8]]:[]),...(kind==='l'?[['armWidthMm','臂寬 mm',13]]:[])])row(details,exact,key,text,value);
 const plain=document.createElement('input');plain.type='checkbox';
 if(kind==='plate'){
  const label=document.createElement('label');label.append(plain,'無孔自由板');panel.insertBefore(label,fields.columns.parentElement);
  row(details,exact,'thicknessMm','板厚 mm',3);exact.thicknessMm.parentElement.hidden=true;
  plain.onchange=()=>{
   const on=plain.checked;
   for(const i of Object.values(fields))i.parentElement.hidden=on;
   for(const [k,name] of [['lengthMm','長'],['heightMm','寬']]){
    const i=exact[k],text=on?name+'度 mm':(k==='lengthMm'?'長向':'直向')+'孔距 mm';
    i.setAttribute('aria-label',text);i.parentElement.firstChild.textContent=text;
   }
   exact.thicknessMm.parentElement.hidden=!on;details.open=on;note.hidden=on;
   const v=options();show(v);update(v);
  };
 }
 const note=document.createElement('p');note.textContent='孔距8 mm・板厚3 mm・密集格孔自動簡化顯示，放大可看細孔。';details.append(note);
 const status=document.createElement('p');status.setAttribute('role','status');panel.append(status);
 const actions=document.createElement('footer');panel.append(actions);
 const button=(text,click)=>{const b=document.createElement('button');b.type='button';b.className='tool-btn';b.textContent=text;b.onclick=click;actions.append(b);return b;};
 const add=button('放到畫布',()=>{if(add.disabled)return;if(!sheetMode())return confirm();setSheet('collapsed');status.textContent='點畫布放置；拖本體或尺寸把手，放開即新增。';});add.dataset.blankPlace='';add.classList.add('primary');
 button('取消',cancel);
 const number=n=>n.value.trim()===''?NaN:Number(n.value);
 const options=()=>({kind,sheet:plain.checked,...Object.fromEntries(Object.entries(exact).filter(([k])=>!k.startsWith('origin')).map(([k,n])=>[k,number(n)])),origin:{x:number(exact.originX),y:number(exact.originY)}});
 const show=opts=>{
  for(const[k,n]of Object.entries(exact))if(document.activeElement!==n)n.value=k==='originX'?opts.origin.x:k==='originY'?opts.origin.y:opts[k];
  const r=makeStandardBlank(opts);
  if(opts.sheet){add.disabled=!r.ok;status.textContent=r.ok?'無孔板 '+opts.lengthMm+' × '+opts.heightMm+' × '+opts.thicknessMm+' mm。每片放在獨立設計，再到組立選十字插接。':r.message;return;}
  if(r.ok){const c=r.comp,holes=[{u:0,v:0},{u:opts.lengthMm,v:0},...(kind==='bar'?[]:[{u:0,v:opts.heightMm}]),...c.holes];fields.columns.value=new Set(holes.map(h=>h.u)).size;if(fields.rows)fields.rows.value=new Set(holes.map(h=>h.v)).size;if(fields.armRows)fields.armRows.value=Math.floor((opts.armWidthMm-13)/8)+1;}
  add.disabled=!r.ok;status.textContent=r.ok?`${r.holeCount}孔；外形${opts.lengthMm+13} × ${kind==='bar'?13:opts.heightMm+13} × 3 mm。點畫布放置，拖曳放開即新增。`:r.message;
 };
 const fromFields=key=>{const valid=Object.values(fields).every(n=>Number.isInteger(Number(n.value))&&Number(n.value)>=Number(n.min)&&Number(n.value)<=Number(n.max));if(!valid){add.disabled=true;status.textContent='孔數請填範圍內整數。';return;}if(key==='columns')exact.lengthMm.value=(Number(fields.columns.value)-1)*8;if(key==='rows')exact.heightMm.value=(Number(fields.rows.value)-1)*8;if(key==='armRows')exact.armWidthMm.value=(Number(fields.armRows.value)-1)*8+13;const opts=options();show(opts);update(opts);};
 Object.entries(fields).forEach(([key,n])=>n.oninput=()=>fromFields(key));
 Object.values(exact).forEach(n=>n.oninput=()=>{const opts=options();show(opts);update(opts);});
 const escape=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Escape'){e.preventDefault();cancel();}else confirmEditorKey(e,panel,()=>{if(!add.disabled)confirm();});};
 const closed=()=>{panel.hidden=true;document.removeEventListener('keydown',escape);};
 const draw=({svg,draft,update:change})=>{
  const s=View.getScale(),a=draft.origin,L=draft.lengthMm,H=draft.heightMm;
  const handle=(key,label,field,p,direction,value,min,max,quantize,snap=8,offset=13,right=0)=>dimensionHandle(svg,{key:'blank-create-'+key,label,offset,right,stack:1,point:{x:View.TX(p.x),y:View.TY(p.y)},direction,value,min,max,snap,quantize,step:snap,
   activate:()=>{if(sheetMode())setSheet('half');draft.sheet?exact[field].focus():fields[field==='lengthMm'?'columns':field==='heightMm'?'rows':'armRows'].focus();},
   preview:v=>change({[field]:v}),cancel:()=>change({[field]:value}),commit:v=>{change({[field]:v});confirm();}});
  const matrix=svg.getScreenCTM(),gap=32/(Math.hypot(matrix.a,matrix.b)*s);
  if(draft.sheet){
   handle('length','長','lengthMm',{x:a.x+L+gap,y:a.y+H/2},{x:s,y:0},L,8,BLANK_SPAN_LIMIT,Math.round,1);
   handle('height','寬','heightMm',{x:a.x+L/2,y:a.y+H+gap},{x:0,y:-s},H,8,BLANK_SPAN_LIMIT,Math.round,1);return;
  }
  const nm=kind==='l'?['橫臂','直臂']:['長','寬'],tag=' · 外形';
  handle('length',`${nm[0]} ${fields.columns.value}孔${tag}`,'lengthMm',{x:a.x+L+gap,y:a.y+(kind==='bar'?0:H*.5)},{x:s,y:0},L,8,BLANK_SPAN_LIMIT,undefined,8,13,1);
  if(kind!=='bar')handle('height',`${nm[1]} ${fields.rows.value}孔${tag}`,'heightMm',{x:a.x+(kind==='l'?0:L*.5),y:a.y+H+gap},{x:0,y:-s},H,8,BLANK_SPAN_LIMIT,undefined,8,13);
  if(kind==='l')handle('arm',`臂寬 ${fields.armRows.value}孔列${tag}`,'armWidthMm',{x:a.x+L*.5,y:a.y+draft.armWidthMm-6.5},{x:0,y:-s},draft.armWidthMm,13,13+8*(Math.ceil(Math.min(L,H)/8)-1),raw=>13+8*Math.round((raw-13)/8),8,0);
 };
 if(sheetMode())setSheet('half');
 start(options(),{changed:show,closed,draw,canPlace:()=>!add.disabled});panel.hidden=false;document.addEventListener('keydown',escape);show(options());panel.tabIndex=-1;panel.focus({preventScroll:true});panel.title='Enter 放置目前預覽；Esc 取消';
}

import {assemblyWork} from './assembly-membership.js';
import {hangAttachments,hangTargets,planHangChange,planStackChange} from '../plugins/box-maker/stack-plan.js';

const faces={front:'前壁',back:'後壁',left:'左壁',right:'右壁'};
const types={A:'A 單掛鉤',B:'B 雙掛鉤',C:'C 加長掛鉤',D:'D 掛式收納盒'};
const svgNs='http://www.w3.org/2000/svg';
const hasSlots=c=>faces[c.boxPanel?.role]&&c.boxPanel.settings.hangFaces?.includes(c.boxPanel.role);

export function stackWallOptions(panel,mod,S,h,btn,own){
 const active=assemblyWork(S.comps,S.modules,S.topo);
 const part=active.comps.find(c=>c.moduleId===mod.id&&c.boxPanel);
 if(!part)return;
 const {role,rootPart}=part.boxPanel;
 const base=active.comps.find(c=>c.id===rootPart&&c.boxPanel?.role==='base');
 const note=(text='')=>{const p=document.createElement('p');p.className='bench-note';p.textContent=text;return p;};
 const source=()=>({comps:S.comps,modules:S.modules,params:S.topo.params,assemblyMembers:S.topo.assemblyMembers,fabrication:S.fabrication,exportSettings:S.fabrication?.export,counter:S.counter});
 const signature=()=>JSON.stringify(source());
 let openForm;
 function operation(label,plan,request,message){
  const button=btn(label,'',()=>{
   const {form,review,cancel}=editor(button,plan,request,message);
   form.append(review.status,review.confirm,cancel);
   review.refresh();
  });
  panel.append(button);
 }
 function editor(button,plan,request,message){
  openForm?.();
  button.hidden=true;
  const form=document.createElement('div');panel.append(form);
  const status=note();status.setAttribute('role','status');
  let serial=0,result,at;
  const close=()=>{serial++;form.remove();button.hidden=false;openForm=null;ownership.release();};
  const started=signature(),ownership=own(close,()=>form.isConnected&&started===signature());
  openForm=close;
  const cancel=btn('取消','',close);
  const confirm=btn('確認','primary',()=>{
   if(!result||at!==signature()){status.textContent='作品已變更，請重新預覽。';confirm.disabled=true;return;}
   ownership.clear();
   if(h.apply(result.work,message)!==false&&form.isConnected)close();
  });
  const discard=()=>{serial++;result=null;confirm.disabled=true;status.textContent='';ownership.clear();};
  async function refresh(summary=''){
   discard();const n=serial;at=signature();status.textContent='正在核對位置與干涉…';
   try{
    const draft=await plan(source(),request());
    if(n!==serial||!form.isConnected)return;
    if(at!==signature()){status.textContent='作品已變更，請重新選取。';return;}
    if(!draft.ok){status.textContent=draft.reason;return;}
    ownership.show(draft.work);
    result=draft;confirm.disabled=false;status.textContent=summary||'位置已核對，可以確認。';
   }catch(error){if(n===serial){ownership.clear();status.textContent=error.message;}}
  }
  return {form,review:{status,confirm,refresh,discard},cancel};
 }
 function selectField(form,title,options){
  const label=document.createElement('label'),select=document.createElement('select');
  label.textContent=title;label.style.display='block';select.style.cssText='width:100%;min-height:44px';
  for(const [value,text] of options)select.add(new Option(text,value));
  label.append(select);form.append(label);return select;
 }
 function numberField(form,title,value){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=title;input.type='number';input.step='1';input.min='1';input.value=value;
  label.style.display='block';input.style.cssText='width:100%;min-height:44px';
  label.append(input);form.append(label);return input;
 }
 function stackOptions(){
  const stackable=c=>c?.boxPanel?.role==='base'&&c.boxPanel.settings.jointKind==='finger'&&c.boxPanel.settings.thicknessMm===6&&!c.boxPanel.settings.hangBin;
  if(!stackable(base))return;
  const others=active.comps.filter(c=>c.id!==base.id&&stackable(c));
  const baseModule=active.modules.find(m=>m.id===base.moduleId);
  const parent=others.find(c=>c.moduleId===baseModule?.mount?.to?.module);
  const guides=active.comps.filter(c=>c.boxPanel?.role==='guide'&&c.boxPanel.rootPart===base.id&&active.modules.find(m=>m.id===c.moduleId)?.mount);
  const stack=(label,action,lowerRoot,upperRoot,guideId)=>operation(label,planStackChange,()=>({action,lowerRoot,upperRoot,guideId}),label);
  if(parent){stack('提起上盒','lift',parent.id,base.id);return;}
  if(role==='guide'){
   if(mod.mount)stack('拆下這片定位板','remove-guides',base.id,undefined,part.id);
   else stack('裝上定位板','attach-guides',base.id);
   return;
  }
  if(guides.length)stack('拆下定位板','remove-guides',base.id);
  if(guides.length<2)stack('裝上定位板','attach-guides',base.id);
  const uppers=others.filter(c=>!active.modules.find(m=>m.id===c.moduleId)?.mount);
  if(!uppers.length)return;
  const button=btn('放上另一個盒體','',()=>{
   const {form,review,cancel}=editor(button,planStackChange,()=>({action:'stack',lowerRoot:base.id,upperRoot:upper.value}),'已放上盒體');
   const upper=selectField(form,'上盒',uppers.map(c=>[c.id,h.displayName(c.moduleId)]));
   form.append(review.status,review.confirm,cancel);
   upper.onchange=()=>review.refresh();review.refresh();
  });
  panel.append(button);
 }
 function hangEditor(button,initial={}){
  const walls=active.comps.filter(hasSlots);
  if(!walls.length)return;
  const {form,review,cancel}=editor(button,planHangChange,()=>({
   action:initial.rootPart?'move':'attach',rootPart:wall().boxPanel.rootPart,
   face:wall().boxPanel.role,type:type.value,col:col.valueAsNumber,row:row.valueAsNumber,
   spacing:spacing.valueAsNumber,moduleId:initial.moduleId
  }),initial.rootPart?'已移動掛件':'已接上掛件');
  const wallField=selectField(form,'插槽立面',walls.map(c=>[c.id,`${h.displayName(active.comps.find(p=>p.id===c.boxPanel.rootPart)?.moduleId)}・${faces[c.boxPanel.role]}`]));
  const wall=()=>walls.find(c=>c.id===wallField.value);
  const defaultWall=walls.find(c=>c.boxPanel.rootPart===initial.rootPart&&c.boxPanel.role===initial.face)||walls.find(c=>c.id===part.id);
  if(defaultWall)wallField.value=defaultWall.id;
  const type=selectField(form,'掛件',Object.entries(types));
  type.value=initial.type||'A';type.disabled=!!initial.moduleId;
  const graph=document.createElementNS(svgNs,'svg');
  graph.setAttribute('role','img');graph.setAttribute('aria-label','盒外正視插槽圖，可點選或拖曳');
  graph.style.cssText='width:100%;height:126px;display:block;touch-action:none;cursor:crosshair';
  form.append(note('點選或拖曳至插槽，也可輸入列與行。灰色格位受限，褐色格位已占用。'),graph);
  const col=numberField(form,'列（向右）',initial.col||1);
  const row=numberField(form,'行（向上）',initial.row||1);
  const spacing=numberField(form,'雙鉤中心距（mm）',initial.spacing||32);
  spacing.step='16';spacing.min='16';
  form.append(review.status,review.confirm,cancel);
  let slots=[],drag=null;
  function slotsForWall(){
   slots=hangTargets(source(),{rootPart:wall().boxPanel.rootPart,face:wall().boxPanel.role});
  }
  function draw(){
   const across=type.value==='D'?64:type.value==='B'?spacing.valueAsNumber:0;
   spacing.parentElement.hidden=type.value!=='B';
   graph.replaceChildren();
   const {settings:p,role:side}=wall().boxPanel;
   const width=(side==='front'||side==='back'?p.lengthMm:p.widthMm)+2*p.thicknessMm,height=p.heightMm+p.thicknessMm;
   graph.setAttribute('viewBox',`0 0 ${width} ${height}`);
   rect(0,0,width,height,'#e8edf4');
   for(const slot of slots){
    const {x,y}=center(slot),selected=slot.row===row.valueAsNumber&&(slot.col===col.valueAsNumber||(across>0&&slot.col===col.valueAsNumber+across/16));
    const cell=rect(x-slot.width/2,height-y-slot.height/2,slot.width,slot.height,slot.moduleId?'#985a29':slot.available?'#28785f':'#8b96a2');
    cell.dataset.col=slot.col;cell.dataset.row=slot.row;
    if(selected){cell.setAttribute('stroke','#093878');cell.setAttribute('stroke-width','1.5');}
    if(slot.reason){const title=document.createElementNS(svgNs,'title');title.textContent=slot.reason;cell.append(title);}
   }
  }
  function rect(x,y,w,height,fill){
   const r=document.createElementNS(svgNs,'rect');
   for(const [k,v] of Object.entries({x,y,width:w,height,fill}))r.setAttribute(k,v);
   graph.append(r);return r;
  }
  function center(slot){return {x:16+(slot.col-1)*16,y:16+(slot.row-1)*24};}
  function preview(){
   draw();
   review.refresh(`${faces[wall().boxPanel.role]} · 第 ${col.value} 列、第 ${row.value} 行 · 水平插入後向下落座`);
  }
  function chooseDefault(){
   const first=slots.find(s=>s.available);
   if(first){col.value=first.col;row.value=first.row;}
  }
  wallField.onchange=()=>{slotsForWall();chooseDefault();preview();};
  type.onchange=col.oninput=row.oninput=spacing.oninput=preview;
  function pick(event){
   const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(graph.getScreenCTM().inverse());
   const localY=graph.viewBox.baseVal.height-p.y;
   const c=Math.round((p.x-16)/16)+1,r=Math.round((localY-16)/24)+1;
   if(!slots.some(s=>s.col===c&&s.row===r))return;
   col.value=c;row.value=r;draw();
  }
  graph.onpointerdown=e=>{if(drag)return;drag={id:e.pointerId,col:col.value,row:row.value};graph.setPointerCapture(e.pointerId);review.discard();pick(e);};
  graph.onpointermove=e=>{if(drag?.id===e.pointerId)pick(e);};
  graph.onpointerup=e=>{if(drag?.id===e.pointerId){pick(e);drag=null;preview();}};
  graph.onpointercancel=e=>{if(drag?.id===e.pointerId){col.value=drag.col;row.value=drag.row;drag=null;preview();}};
  slotsForWall();if(initial.col===undefined)chooseDefault();preview();
 }
 const attachment=hangAttachments(source()).find(a=>a.moduleId===mod.id);
 const detachedType=role==='base'&&part.boxPanel.settings.hangBin?'D':role==='hangerA'?'A':role==='hangerC'?'C':null;
 if(attachment){
  const move=btn('移動掛件','',()=>hangEditor(move,{...attachment,moduleId:mod.id}));
  panel.append(move);
  operation('拔除掛件',planHangChange,()=>({action:'remove',moduleId:mod.id}),'已拔除掛件');
 }else if(detachedType){
  if(active.comps.some(hasSlots)){
   const attach=btn('掛件接合','primary',()=>hangEditor(attach,{type:detachedType,moduleId:mod.id}));panel.append(attach);
  }else panel.append(note('先在盒體設定啟用一面插槽。'));
 }else if(role==='base'||role==='guide')stackOptions();
 else if(faces[role]&&base?.boxPanel.settings.jointKind==='finger'&&part.boxPanel.settings.thicknessMm===6){
  const enabled=hasSlots(part);
  if(enabled){
   const add=btn('掛件接合','primary',()=>hangEditor(add));panel.append(add);
  }
  const label=enabled?'移除此面掛槽':'開設此面掛槽';
  operation(label,planHangChange,()=>({action:'configure',rootPart,face:role,enabled:!enabled}),label);
 }
}

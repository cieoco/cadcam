/** Assembly actions of the panel products: join, take out as one unit, pull a drawer. Loaded on demand. */
import {findJoins,joinStack,joinDrawer,joinRack,drawerState,setDrawerOpen,rackPosition} from './joins.js';
import {partOf,subtree,productRoot} from './common.js';
import {validateFaceCandidate,faceSourceRevision} from '../../blocks/face-candidate.js';
import {assemblyWork} from '../../blocks/assembly-membership.js';
import {detachAssembly} from '../../blocks/mate-connect.js?v=20261007_8_final';

export function joinOptions(root,mod,S,active,h,btn){
 const own=S.comps.find(c=>c.moduleId===mod.id&&c.boxPanel);
 if(!own)return;
 const work=()=>({kind:'blocks',v:1,counter:S.counter,comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication,stockMm:Number(S.fabrication?.cnc?.stockThicknessMm)||3,exportSettings:S.fabrication?.export||{holeDiameterMm:3.4}});
 const snapshot=()=>JSON.stringify([S.comps,S.modules,S.topo.params]);
 const box=document.createElement('div');root.append(box);
 const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 const status=text('p','');status.setAttribute('role','status');status.dataset.joinStatus='';
 const action=(label,cls,click)=>{const b=btn(label,cls,click);b.style.minHeight='44px';box.append(b);return b;};

 /** Validate the joined work, then commit it as one undo step. */
 async function commit(result,message){
  if(!result.ok){status.textContent=result.reason;return;}
  const before=snapshot(),known=new Set(S.modules.map(m=>m.id)),next=result.work;
  const members=S.topo.assemblyMembers&&[...S.topo.assemblyMembers,...next.modules.filter(m=>!known.has(m.id)).map(m=>m.id)];
  const scope={...next,...assemblyWork(next.comps,next.modules,{assemblyMembers:members})};
  status.textContent='正在檢查材料與接合…';
  const checked=await validateFaceCandidate({ok:true,work:scope,sourceRevision:faceSourceRevision(scope),selectionRevision:null,validation:{status:'not_checked',checks:[{status:'pass',code:'placement_valid'},{status:'not_checked',code:'fastener_not_requested'}]}});
  // A redraw may replace this panel meanwhile; only a changed work cancels the action.
  if(before!==snapshot())return;
  if(!checked.saveable||checked.validation.status!=='pass'){status.textContent=checked.reason||'材料互相干涉，未套用。';return;}
  h.apply({comps:next.comps,modules:next.modules,params:next.params,members},message);
 }
 function takeOut(label,moduleId){
  action(label,'',()=>{
   const r=detachAssembly(S.comps,S.modules,moduleId,S.topo.params,h.motorState(),'branch');
   if(!r.ok){status.textContent=r.reason;return;}
   h.apply({comps:r.comps,modules:r.modules},`${label}完成；可按復原還原。`);
  });
 }

 const source=work(),product=productRoot(source,own),kind=product?.boxPanel.product.kind;
 const unit=own.boxPanel.role==='sheet'?own:partOf(source,own.boxPanel.rootPart);
 if(kind==='stack'){
  const branch=subtree(source,product.moduleId),upper=S.comps.find(c=>branch.has(c.moduleId)&&c.boxPanel?.item==='upper'&&c.boxPanel.role==='base');
  if(upper&&S.modules.find(m=>m.id===upper.moduleId)?.mount)takeOut('提走上盒',upper.moduleId);
 }
 const drawer=unit&&drawerState(source,unit.id);
 if(drawer){
  drawerControl(unit.id,drawer);
  takeOut('取出抽屜',unit.moduleId);
 }
 if(kind==='rack'&&unit){
  const at=rackPosition(source,unit,product);
  if(at){
   const to=at==='A'?'B':'A';
   action(`換到 ${to} 位`,'primary',()=>commit(joinRack(work(),{rackRoot:product.id,moduleRoot:unit.id,position:to}),`已換到 ${to} 位`));
   takeOut('從工具架取下',unit.moduleId);
  }
 }
 // Only offer what is already in the assembly; new locating plates get ids unused by the whole work.
 const inAssembly=new Set(active.comps.map(c=>c.id)),failed=[];
 const joins=findJoins(source,mod.id,failed).filter(j=>inAssembly.has(j.target));
 for(const join of joins){
  const self=unit.id,cabinet=kind==='cabinet'?product.id:join.target,rack=kind==='rack'?product.id:join.target;
  const target=partOf(source,join.target).moduleId;
  action(join.label.replace(/（.*）$/,()=>`（${h.displayName(target)}）`),'primary',()=>commit(
   join.kind==='stack'?joinStack(work(),{lowerRoot:join.target,upperRoot:self}):
   join.kind==='drawer'?joinDrawer(work(),{cabinetRoot:cabinet,boxRoot:kind==='cabinet'?join.target:self,level:join.level}):
   joinRack(work(),{rackRoot:rack,moduleRoot:kind==='rack'?join.target:self,position:join.position}),
   join.kind==='stack'?'堆疊完成':join.label.replace(/（.*/,'')+'完成'));
 }
 if(!joins.length&&!drawer)for(const reason of new Set(failed.map(f=>`${f.label}：${f.reason}`)))box.append(text('p',reason));
 box.append(status);

 function drawerControl(boxRoot,state){
  const max=state.max,label=text('label',`拉出量（0–${Number(max.toFixed(2))} mm）`);
  const slider=document.createElement('input'),number=document.createElement('input');
  slider.type='range';slider.min=0;slider.max=max;slider.step=1;slider.value=state.open;
  slider.setAttribute('aria-label','拉出抽屜');
  number.type='number';number.step='any';number.min=0;number.max=max;number.value=state.open;number.inputMode='decimal';
  number.setAttribute('aria-label','拉出量（mm）');
  for(const input of [slider,number])input.style.cssText='display:block;width:100%;min-height:44px;font-size:16px';
  label.style.display='block';label.append(slider,number);box.append(label);
  let shown=false;
  const clear=()=>{if(shown){h.deps.setCandidate(null);h.deps.draw();shown=false;}};
  const pull=v=>setDrawerOpen(work(),{boxRoot,open:v});
  // Feasible positions are shown while dragging; only the release is saved.
  // One preview per frame: a busy page makes the browser take a finger drag over as scrolling.
  slider.style.touchAction='pan-y';
  let frame=0;
  const preview=()=>{
   frame=0;
   const r=pull(Number(slider.value));status.textContent=r.ok?'':r.reason;
   if(r.ok){h.deps.setCandidate({comps:r.work.comps,modules:r.work.modules});h.deps.draw();shown=true;}
  };
  // An expiring message redraws the panel; data-pulling keeps the slider under the finger until it is let go.
  const hold=()=>{slider.dataset.pulling='';},letGo=()=>{delete slider.dataset.pulling;};
  for(const type of ['pointerdown','touchstart'])slider.addEventListener(type,hold,{passive:true});
  for(const type of ['pointerup','pointercancel','touchend','touchcancel','blur','change'])slider.addEventListener(type,letGo);
  slider.oninput=()=>{number.value=slider.value;frame||=requestAnimationFrame(preview);};
  const release=input=>{
   cancelAnimationFrame(frame);frame=0;clear();
   const v=input.value.trim()===''?NaN:Number(input.value);
   if(v===state.open){status.textContent='';return;}
   commit(pull(v),`抽屜已拉出 ${v} mm`);
  };
  slider.onchange=()=>release(slider);number.onchange=()=>release(number);
  number.oninput=()=>{const r=pull(Number(number.value));status.textContent=r.ok?'':r.reason;};
 }
}

/** 組立面板：拉開櫃內抽屜，或把拆下的整理盒放進指定的一層。 */
import {drawerState,drawerRoot,drawerSpaces,isCabinet,isShell,planDrawer,drawerFit} from './cabinet-generator.js';
const place=s=>`第 ${s.tier} 層${s.columns===2?['左格','右格'][s.column-1]:s.columns===3?['左格','中格','右格'][s.column-1]:''}`;
export function drawerOptions(root,mod,S,active,h,btn){
 sizeButton(root,mod,S,btn);
 // 點抽屜的任何一片板（通常是前板）都控制整個抽屜。
 const picked=S.comps.find(c=>c.moduleId===mod.id&&c.boxPanel),box=picked&&!isCabinet(picked)&&!isShell(picked)&&S.comps.find(c=>c.id===picked.boxPanel.rootPart&&c.boxPanel?.role==='base');if(!box)return;
 const boxMod=S.modules.find(m=>m.id===box.moduleId);
 const source=()=>({comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication,assemblyMembers:S.topo.assemblyMembers}),stamp=()=>JSON.stringify([S.comps,S.modules,S.topo.params]);
 const text=(tag,value)=>{const t=document.createElement(tag);t.textContent=value;return t;},status=text('p','');status.setAttribute('role','status');
 let busy=false;
 const move=async(host,open,done,column)=>{
  if(busy)return false;busy=true;const before=stamp();
  try{
   const r=await planDrawer(source(),box.id,host,open,column);
   if(!root.isConnected||stamp()!==before)return false;
   if(!r.ok){status.textContent=r.reason;return false;}
   h.apply(structuredClone(r.work),done);return true;
  }catch(e){status.textContent=e.message;return false;}finally{busy=false;}
 };
 const state=drawerState(source(),box.moduleId);
 if(state){
  const max=Math.floor(state.max*100)/100,panel=document.createElement('div');panel.className='bench-section';panel.dataset.drawer=String(state.tier);
  const label=text('label',`${place(state)} · 拉出量（mm）`),number=document.createElement('input'),range=document.createElement('input');
  for(const [i,type] of [[number,'number'],[range,'range']]){i.type=type;i.min='0';i.max=String(max);i.step=type==='range'?'1':'any';i.value=String(state.open);i.style.cssText='width:100%;min-height:44px;font-size:16px';}
  number.setAttribute('aria-label','抽屜拉出量（mm）');range.setAttribute('aria-label','拖曳拉出抽屜');
  const reset=()=>{number.value=range.value=String(state.open);};
  const commit=async v=>{if(Math.abs(v-state.open)<1e-6)return;if(!await move(state.host.id,v,v?`抽屜拉出 ${Number(v.toFixed(2))} mm`:'抽屜已關上'))reset();};
  range.oninput=()=>{number.value=range.value;};range.onchange=()=>commit(Number(range.value));
  number.onchange=()=>commit(number.value.trim()===''?NaN:Number(number.value));
  const row=document.createElement('div');row.className='bench-row';row.append(btn('關上','',()=>commit(0)),btn('拉到底','',()=>commit(max)));
  label.append(number);panel.append(label,range,row,text('p',`最多 ${max} mm。這是模擬限制，實物防脫另驗。`),status);
  // 放在「拆下」之前，手機不必捲過其他操作。
  const detach=root.parentElement?.querySelector('#mateDetach')?.parentElement;detach?detach.before(panel):root.prepend(panel);
  return;
 }
 if(boxMod?.mount||box.boxPanel.settings.jointKind!=='finger')return;
 const list=[];
 for(const host of active.comps){
  for(const space of drawerSpaces(host)){
   const used=S.modules.some(m=>m.mount?.to.module===host.moduleId&&drawerState(source(),m.id)?.column===space.column);
   list.push({space,host,used});
  }
 }
 if(!list.length)return;
 const row=document.createElement('div');row.className='bench-row';
 for(const {space,host,used} of list.sort((a,b)=>a.space.tier-b.space.tier||a.space.column-b.space.column)){
  const b=btn(used?`${place(space)}已有抽屜`:`放入${place(space)}`,'primary',()=>move(host.id,0,`已放入${place(space)}`,space.column)),bad=drawerFit(space,box.boxPanel.settings);
  b.disabled=used||!!bad;if(bad)status.textContent=bad;row.append(b);
 }
 root.append(row,status);
}
/** 直接開啟整組的尺寸視窗；櫃內抽屜開的是櫃體，因為抽屜在櫃內時由櫃體決定位置。 */
function sizeButton(root,mod,S,btn){
 const picked=S.comps.find(c=>c.moduleId===mod.id&&c.boxPanel);if(!picked)return;
 const drawer=drawerRoot(S,mod.id),target=drawer?drawerState(S,drawer).host:picked;
 const b=btn('修改整組尺寸','',()=>{S.selectedTriangleId=null;S.selectedLinkId=target.id;window.blocks.openBoxMaker();});b.id='boxGroupEdit';
 const detach=root.parentElement?.querySelector('#mateDetach')?.parentElement;detach?detach.before(b):root.append(b);
}

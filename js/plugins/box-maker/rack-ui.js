/** 組立面板：把托板移到 A／B 位或互換；拆下的收納盒可放回盒用托板。 */
import {isRack,plateState,planPlate,racksInWork,rackBoxes,rackFit,planBox,RACK_NAMES,RACK_PLATES,RACK_POSITIONS} from './rack-generator.js';
export function rackOptions(root,mod,S,active,h,btn){
 const picked=S.comps.find(c=>c.moduleId===mod.id&&c.boxPanel);if(!picked)return;
 const source=()=>({comps:S.comps,modules:S.modules,params:S.topo.params,fabrication:S.fabrication,assemblyMembers:S.topo.assemblyMembers}),stamp=()=>JSON.stringify([S.comps,S.modules,S.topo.params]);
 const text=(tag,value)=>{const t=document.createElement(tag);t.textContent=value;return t;},panel=document.createElement('div'),status=text('p',''),row=document.createElement('div');
 status.setAttribute('role','status');panel.className='bench-section';row.className='bench-row';let busy=false;
 const run=async(plan,done)=>{
  if(busy)return;busy=true;const before=stamp();
  try{
   const r=await plan();if(!root.isConnected||stamp()!==before)return;
   if(!r.ok){status.textContent=r.reason;return;}
   h.apply(structuredClone(r.work),done);
  }catch(e){status.textContent=e.message;}finally{busy=false;}
 };
 const show=()=>{const detach=root.parentElement?.querySelector('#mateDetach')?.parentElement;detach?detach.before(panel):root.append(panel);};
 if(isRack(picked)&&RACK_PLATES.includes(picked.boxPanel.role)){
  const st=plateState(source(),mod.id);if(!st||st.mounted&&st.index===null)return;
  panel.dataset.rackPlate=st.index===null?'':RACK_POSITIONS[st.index];
  panel.append(text('div',st.index===null?'選擇插入位置（A 在下、B 在上）':`目前在 ${RACK_POSITIONS[st.index]} 位（A 在下、B 在上）`));
  for(const [i,name] of RACK_POSITIONS.entries()){
   const other=st.occupied[i],label=st.index===i?`${name} 位（目前）`:other?st.index===null?`${name} 位已有${RACK_NAMES[other.boxPanel.role]}`:`移到 ${name} 位，與${RACK_NAMES[other.boxPanel.role]}互換`:`${st.index===null?'插入':'移到'} ${name} 位`;
   const b=btn(label,'primary',()=>run(()=>planPlate(source(),mod.id,i),other?`${RACK_NAMES[picked.boxPanel.role]}已換到 ${name} 位`:`已插入 ${name} 位`));
   b.disabled=st.index===i||!!other&&st.index===null;row.append(b);
  }
  panel.append(row,status);show();return;
 }
 // 拆下的整理盒：放回空的盒用托板。
 const box=!isRack(picked)&&S.comps.find(c=>c.id===picked.boxPanel.rootPart&&c.boxPanel?.role==='base'&&c.boxPanel.settings.jointKind==='finger');
 if(!box||S.modules.find(m=>m.id===box.moduleId)?.mount)return;
 for(const rack of racksInWork(active)){
  const carrier=S.comps.find(c=>isRack(c)&&c.boxPanel.rootPart===rack.id&&c.boxPanel.role==='carrier');
  if(!carrier)continue;
  const used=rackBoxes(source(),rack.id).length>0,bad=rackFit(rack.settings,box.boxPanel.settings);
  const b=btn(used?'盒用托板已有收納盒':'放上盒用托板','primary',()=>run(()=>planBox(source(),box.id,carrier.id),'已放上盒用托板'));
  b.disabled=used||!!bad;if(bad)status.textContent=bad;row.append(b);
 }
 if(row.children.length){panel.append(row,status);show();}
}

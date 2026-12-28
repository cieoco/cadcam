import {placementViewportInsets} from './placement-viewport.js';
import {buildLivePlacementCandidate,livePlacementCandidateModel} from './live-placement-candidate.js';
import {prepareDrop,inferDropMount,resolveDropHits,movedCollisions,unmountedOccurrence} from './drop-mount.js';
import {FACE_NAME,withModules} from './drop-hover.js';
import {partLabel} from './part-labels.js';
import {validateFaceCandidate} from './face-candidate.js';

// This panel occupies the existing assembly inspector. The only write to the
// project is made by the caller when close receives a confirmed candidate.
export function createLivePlacement({id,point,viewer,selected,source,pose,current,notify,close,sourceModel,displayName=x=>x}){
  const panel=document.getElementById('benchPanel'),tree=document.getElementById('benchList');
  const camera=viewer.getCameraPose(),hit=point && viewer.pickPlacementSurface(point.clientX,point.clientY);
  const included=m=>!source.topo.assemblyMembers || source.topo.assemblyMembers.includes(m.id);
  const base=source.modules.find(m=>included(m) && !m.mount && !m.designInstance);
  const targetModuleId=source.comps.find(c=>c.id===hit?.partId)?.moduleId || selected || base?.id;
  const root=document.createElement('section');root.id='livePlacement';
  const heading=document.createElement('strong');
  heading.textContent='放入'+(source.modules.find(m=>m.id===id)?.name || '設計');
  const directions=document.createElement('div'),actions=document.createElement('div');
  for(const row of [directions,actions])row.style.cssText='display:flex;gap:4px;margin-top:5px';
  const sourceId=source.modules.find(m=>m.id===id)?.designInstance?.sourceId || id;
  const isRepeat=!unmountedOccurrence(source,sourceId)&&source.modules.some(m=>included(m)&&(m.designInstance?.sourceId || m.id)===sourceId);
  // 直接操作：放開或點到底座板面就定位；方向按鈕只在不接板時使用。
  const hint=document.createElement('p');hint.id='livePlacementHint';hint.style.cssText='margin:4px 0 0;font-size:13px;color:var(--a2)';
  hint.textContent=isRepeat?'這個設計已安裝，放上會新增共用尺寸的新一件；若只想改原本的，請先在清單選它按「拆下」。':'點底座的板面，直接接上；或選放置方向先放著。';
  // 重疊的板或多片固定板：就地列出選項，滑過或聚焦時高亮對應的板。
  const choiceBox=document.createElement('div');choiceBox.id='livePlacementChoices';choiceBox.style.cssText='display:flex;flex-direction:column;gap:4px;margin-top:5px';
  const flipRow=document.createElement('div');flipRow.style.cssText='display:flex;gap:4px;margin-top:5px';
  root.append(heading,hint,choiceBox,flipRow,directions,actions);
  const buttons=new Map();
  function button(row,label,fn){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.className='bench-btn';b.style.cssText='flex:1 1 auto;min-height:44px;padding:3px;font-size:13px';
    b.onclick=fn;row.append(b);return b;
  }
  for(const [plane,label] of [['xy','平放（XY）'],['xz','直立・前後（XZ）'],['yz','直立・左右（YZ）']]){
    const b=button(directions,label,()=>choose(plane));b.dataset.placementPlane=plane;buttons.set(plane,b);
  }
  // 換面向（轉 180°）：放上之前就能切換，拖曳時按 F 的選擇也帶進來；手動指定不被自動方向覆蓋。
  let flip=!!point?.flip;
  const flipButton=button(flipRow,'',()=>{flip=!flip;syncFlip();if(lastHit)mountAt(lastHit);});flipButton.id='livePlacementFlip';
  const syncFlip=()=>{flipButton.textContent=flip?'⇄ 已換面向（再按換回）':'⇄ 換面向';flipButton.setAttribute('aria-pressed',String(flip));};syncFlip();
  // 撞到或還沒有可放的位置時不要無聲關掉：留在面板並說明。
  const confirm=join=>candidate?finish(true,join):(hint.textContent=`目前的位置不能放入${/撞|無法|固定/.test(hint.textContent)?'：'+hint.textContent:'；請點底座的板面，或選放置方向。'}`);
  button(actions,'確認放入',()=>confirm(false));
  button(actions,'放入並開始接合',()=>confirm(true));
  button(actions,'取消',()=>finish(false));
  let candidate,model,targetKey,observer,frame,closed=false,prepared=null,serial=0,tap=null,previewMember=null,lastHit=null,childPart=null;
  const target=h=>h&&(h.moduleId?h:{...h,moduleId:sourceModel?.materialParts?.find(p=>p.pickKey===h.key)?.moduleId});
  const ready=()=>prepared ||= prepareDrop(source,{id,plane:source.modules.find(m=>m.id===id)?.placementPlane || 'xz',pose});
  function showChoices(title,rows){
   choiceBox.replaceChildren();const t=document.createElement('strong');t.textContent=title;t.style.fontSize='13px';choiceBox.append(t);
   for(const row of rows){const b=button(choiceBox,row.label,()=>{viewer.setHighlight?.([]);choiceBox.replaceChildren();row.run();});
    if(row.key){const on=()=>viewer.setHighlight?.([row.key]),off=()=>viewer.setHighlight?.([]);b.onpointerenter=on;b.onfocus=on;b.onpointerleave=off;b.onblur=off;}}
   viewer.setHighlight?.(rows.map(r=>r.key).filter(Boolean));
  }
  /** 一個落點：射線上重疊的有效承接面要使用者選，其餘直接定位。 */
  function dropAt(clientX,clientY){
   if(closed)return false;
   const hits=withModules(viewer.pickPlacementSurfaces(clientX,clientY),sourceModel);
   if(!hits.length)return false;
   // A new target supersedes the pending check even when it needs a choice.
   ++serial;lastHit=null;choiceBox.replaceChildren();viewer.setHighlight?.([]);
   const pick=resolveDropHits(source,{id,hits,prepared:ready(),pose});
   if(pick.code==='ambiguous_host'){hint.textContent=pick.reason;
    showChoices('接哪一面？',pick.choices.map(c=>({key:c.hit.key,label:`${displayName(c.hostId)}・${partLabel(c.partId,source.comps,source.modules)}・${FACE_NAME[c.face]}`,run:()=>mountAt(c.hit)})));return false;}
   if(!pick.ok){hint.textContent=pick.reason;return false;}
   return mountAt(pick.hit);
  }
  /** 落點 → 定位候選 → 驗證；只提交最後一次有效的候選，驗證期間仍可取消。 */
  async function mountAt(h){
   if(closed||!h)return false;
   if(!current()){notify('作品已變更，請重新加入');finish(false);return false;}
   const at=++serial;lastHit=h;choiceBox.replaceChildren();
   const r=inferDropMount(source,{id,hit:target(h),pose,prepared:ready(),keep:{flip,...(childPart?{childPart}:{})}});
   if(r.code==='ambiguous_child'){hint.textContent=r.reason;showChoices('接哪一片固定板？',r.choices.map(c=>({label:c.partId==='frame'?`${source.modules.find(m=>m.id===id)?.name || '這組'}的機架板（由固定孔生成）`:partLabel(c.partId,source.comps,source.modules),run:()=>{childPart=c.partId;mountAt(h);}})));return false;}
   if(!r.ok){hint.textContent=r.reason;return false;}
   hint.textContent='正在檢查位置…';
   let checked;try{checked=await validateFaceCandidate(r.candidate,pose);}catch(e){checked={saveable:false,reason:e.message};}
   if(closed||at!==serial)return false;
   if(!current()){notify('作品已變更，請重新加入');finish(false);return false;}
   const hitsMine=checked.saveable&&checked.validation?.status==='fail'?movedCollisions(checked,r.moduleId).length:0;
   if(!checked.saveable||hitsMine){
    if(checked.model){model=checked.model;candidate=null;previewMember=r.moduleId;targetKey=h.key;fit();}
    // 加工孔跨出材料（如齒輪輸出孔超過齒根）時指出零件，學生才知道回設計改哪裡。
    const edge=(checked.validation?.coverage?.notSupported || []).find(x=>x.reason==='hole_crosses_material_edge'&&x.partId);
    const why=edge?`「${partLabel(edge.partId,source.comps,source.modules)}」有孔跨出材料邊緣（例如齒輪輸出孔超過齒根），請回設計縮小孔距或孔徑。`:checked.reason;
    hint.textContent=(hitsMine?'這個位置會撞到其他零件，請換一個面或位置。':(why || '這個位置無法接上，請換一個面。'))+(r.note?' '+r.note:'');
    return false;
   }
   candidate={moduleId:r.moduleId,work:structuredClone(checked.work),mounted:{hostId:r.hostId,centered:r.centered,reused:r.reused,repeated:r.repeated}};
   notify(r.repeated?'已新增共用尺寸副本並定位（尚未固定）；若只想改原本的，請按復原後先在清單選它按「拆下」。':'已定位，尚未固定；可直接選雙榫＋M3 或金屬角碼。');finish(true);return true;
  }
  const down=e=>{tap=e.isPrimary!==false?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;};
  const move=e=>{if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap=null;};
  const up=e=>{const start=tap;tap=null;if(start&&start.id===e.pointerId)dropAt(e.clientX,e.clientY);};
  const cancelTap=()=>{tap=null;};
  function finish(commit,join=false){
    if(closed)return;
    if(commit && !current()){notify('作品已變更，請重新加入');commit=false;}
    closed=true;observer?.disconnect();cancelAnimationFrame(frame);root.remove();tree.inert=false;
    const canvas=viewer.canvas;canvas?.removeEventListener('pointerdown',down);canvas?.removeEventListener('pointermove',move);canvas?.removeEventListener('pointerup',up);canvas?.removeEventListener('pointercancel',cancelTap);
    viewer.setHighlight?.([]);viewer.clearPlacementPreview();close(commit?candidate:null,join,camera);
  }
  function fit(){
    if(closed || !model)return;
    const inset=placementViewportInsets(viewer.canvas,panel,tree);
    viewer.updatePlacementPreview(model,{memberId:candidate?.moduleId || previewMember,targetKey,targetNormal:hit?.worldNormal,...inset});
  }
  function choose(plane){
    if(!current()){notify('作品已變更，請重新加入');finish(false);return;}
    ++serial;lastHit=null;choiceBox.replaceChildren();viewer.setHighlight?.([]);
    const next=buildLivePlacementCandidate(source,{id,plane,targetModuleId,pose});
    const scene=next.ok && livePlacementCandidateModel(next,pose);
    if(!scene?.model){hint.textContent=next.reason || '目前無法解出放置姿態，請點底座的板面或換方向。';return;}
    candidate=next;model=scene.model;previewMember=null;
    const parts=model.materialParts.filter(p=>p.moduleId!==next.moduleId);
    targetKey=hit?.key || (parts.find(p=>p.moduleId===targetModuleId) || parts[0])?.pickKey;
    for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(plane===key));b.style.backgroundColor=plane===key?'var(--okb)':'';}
    fit();
  }
  return {
    open(){
      panel.replaceChildren(root);tree.inert=true;
      if(!hit)choose('xy');
      if(closed)return;
      const canvas=viewer.canvas;canvas?.addEventListener('pointerdown',down);canvas?.addEventListener('pointermove',move);canvas?.addEventListener('pointerup',up);canvas?.addEventListener('pointercancel',cancelTap);
      if(hit){
        const result=dropAt(point.clientX,point.clientY),attempt=serial;
        Promise.resolve(result).then(done=>{if(attempt===serial&&!done&&!closed&&!model&&!choiceBox.childElementCount)choose(hit.plane || 'xy');});
      }
      observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(fit);});
      observer.observe(viewer.canvas.parentElement);observer.observe(panel);
    },
    cancel:()=>finish(false),
    mountAt,
    debug:()=>({memberId:candidate?.moduleId,plane:candidate?.plane,hint:hint.textContent,view:viewer.placementPreviewBounds()})
  };
}

import {placementViewportInsets} from './placement-viewport.js';
import {buildLivePlacementCandidate,livePlacementCandidateModel} from './live-placement-candidate.js';
import {prepareDrop,inferDropMount} from './drop-mount.js';
import {validateFaceCandidate} from './face-candidate.js';

// This panel occupies the existing assembly inspector. The only write to the
// project is made by the caller when close receives a confirmed candidate.
export function createLivePlacement({id,point,viewer,selected,source,pose,current,notify,close,sourceModel}){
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
  // 直接操作：放開或點到底座板面就定位；方向按鈕只在不接板時使用。
  const hint=document.createElement('p');hint.id='livePlacementHint';hint.style.cssText='margin:4px 0 0;font-size:13px;color:#33536b';
  hint.textContent='點底座的板面，直接接上；或選放置方向先放著。';
  root.append(heading,hint,directions,actions);
  const buttons=new Map();
  function button(row,label,fn){
    const b=document.createElement('button');b.type='button';b.textContent=label;
    b.className='bench-btn';b.style.cssText='flex:1 1 auto;min-height:44px;padding:3px;font-size:13px';
    b.onclick=fn;row.append(b);return b;
  }
  for(const [plane,label] of [['xy','平放（XY）'],['xz','直立・前後（XZ）'],['yz','直立・左右（YZ）']]){
    const b=button(directions,label,()=>choose(plane));b.dataset.placementPlane=plane;buttons.set(plane,b);
  }
  button(actions,'確認放入',()=>finish(true));
  button(actions,'放入並開始接合',()=>finish(true,true));
  button(actions,'取消',()=>finish(false));
  let candidate,model,targetKey,observer,frame,closed=false,prepared=null,serial=0,tap=null,previewMember=null;
  const target=h=>h&&{...h,moduleId:sourceModel?.materialParts?.find(p=>p.pickKey===h.key)?.moduleId};
  /** 落點 → 定位候選 → 驗證；只提交最後一次有效的候選，驗證期間仍可取消。 */
  async function mountAt(h){
   if(closed||!h)return false;
   if(!current()){notify('作品已變更，請重新加入');finish(false);return false;}
   prepared ||= prepareDrop(source,{id,plane:source.modules.find(m=>m.id===id)?.placementPlane || 'xz',pose});
   const r=inferDropMount(source,{id,hit:target(h),pose,prepared});
   if(!r.ok){hint.textContent=r.reason;return false;}
   const at=++serial;hint.textContent='正在檢查位置…';
   let checked;try{checked=await validateFaceCandidate(r.candidate,pose);}catch(e){checked={saveable:false,reason:e.message};}
   if(closed||at!==serial)return false;
   if(!current()){notify('作品已變更，請重新加入');finish(false);return false;}
   if(!checked.saveable||checked.validation?.status==='fail'){
    if(checked.model){model=checked.model;candidate=null;previewMember=r.moduleId;targetKey=h.key;fit();}
    hint.textContent=checked.validation?.status==='fail'?'這個位置會撞到其他零件，請換一個面或位置。':(checked.reason || '這個位置無法接上，請換一個面。');
    return false;
   }
   candidate={moduleId:r.moduleId,work:structuredClone(checked.work),mounted:{hostId:r.hostId,centered:r.centered,reused:r.reused}};
   notify('已定位，尚未固定；可直接選雙榫＋M3 或金屬角碼。');finish(true);return true;
  }
  const down=e=>{tap=e.isPrimary!==false?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;};
  const move=e=>{if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap=null;};
  const up=e=>{const start=tap;tap=null;if(start&&start.id===e.pointerId)mountAt(viewer.pickPlacementSurface(e.clientX,e.clientY));};
  const cancelTap=()=>{tap=null;};
  function finish(commit,join=false){
    if(closed)return;
    if(commit && !current()){notify('作品已變更，請重新加入');commit=false;}
    closed=true;observer?.disconnect();cancelAnimationFrame(frame);root.remove();tree.inert=false;
    const canvas=viewer.canvas;canvas?.removeEventListener('pointerdown',down);canvas?.removeEventListener('pointermove',move);canvas?.removeEventListener('pointerup',up);canvas?.removeEventListener('pointercancel',cancelTap);
    viewer.clearPlacementPreview();close(commit?candidate:null,join,camera);
  }
  function fit(){
    if(closed || !model)return;
    const inset=placementViewportInsets(viewer.canvas,panel,tree);
    viewer.updatePlacementPreview(model,{memberId:candidate?.moduleId || previewMember,targetKey,targetNormal:hit?.worldNormal,...inset});
  }
  function choose(plane){
    if(!current()){notify('作品已變更，請重新加入');finish(false);return;}
    const next=buildLivePlacementCandidate(source,{id,plane,targetModuleId,pose});
    const scene=next.ok && livePlacementCandidateModel(next,pose);
    if(!scene?.model){notify(next.reason || '目前無法解出放置姿態');if(!candidate)finish(false);return;}
    candidate=next;model=scene.model;previewMember=null;
    const parts=model.materialParts.filter(p=>p.moduleId!==next.moduleId);
    targetKey=hit?.key || (parts.find(p=>p.moduleId===targetModuleId) || parts[0])?.pickKey;
    for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(plane===key));b.style.backgroundColor=plane===key?'#d7ede7':'';}
    fit();
  }
  return {
    open(){
      panel.replaceChildren(root);tree.inert=true;
      if(!hit)choose('xy');
      if(closed)return;
      const canvas=viewer.canvas;canvas?.addEventListener('pointerdown',down);canvas?.addEventListener('pointermove',move);canvas?.addEventListener('pointerup',up);canvas?.addEventListener('pointercancel',cancelTap);
      if(hit)mountAt(hit).then(done=>{if(!done&&!closed&&!model)choose(hit.plane || 'xy');});
      observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(fit);});
      observer.observe(viewer.canvas.parentElement);observer.observe(panel);
    },
    cancel:()=>finish(false),
    mountAt,
    debug:()=>({memberId:candidate?.moduleId,plane:candidate?.plane,hint:hint.textContent,view:viewer.placementPreviewBounds()})
  };
}

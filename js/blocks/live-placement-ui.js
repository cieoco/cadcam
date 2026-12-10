import {buildLivePlacementCandidate,livePlacementCandidateModel} from './live-placement-candidate.js';

// This panel occupies the existing assembly inspector. The only write to the
// project is made by the caller when close receives a confirmed candidate.
export function createLivePlacement({id,point,viewer,selected,source,pose,current,notify,close}){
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
  root.append(heading,directions,actions);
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
  let candidate,model,targetKey,observer,frame,closed=false;
  function finish(commit,join=false){
    if(closed)return;
    if(commit && !current()){notify('作品已變更，請重新加入');commit=false;}
    closed=true;observer?.disconnect();cancelAnimationFrame(frame);root.remove();tree.inert=false;
    viewer.clearPlacementPreview();close(commit?candidate:null,join,camera);
  }
  function fit(){
    if(closed || !model)return;
    const rect=viewer.canvas.getBoundingClientRect(),mobile=matchMedia('(max-width:640px)').matches;
    const inset={insetBottom:0,insetTop:0,insetLeft:0,insetRight:0};
    for(const [element,side] of [[panel,mobile?'Bottom':'Right'],[tree,mobile?'Top':'Left'],[document.querySelector('.controls'),'Bottom']]){
      const r=element?.getBoundingClientRect();
      if(!r || !r.width || !r.height || r.bottom<=rect.top || r.top>=rect.bottom || r.right<=rect.left || r.left>=rect.right)continue;
      const size={Top:r.bottom-rect.top,Bottom:rect.bottom-r.top,Left:r.right-rect.left,Right:rect.right-r.left};
      inset['inset'+side]=Math.max(inset['inset'+side],size[side]);
    }
    viewer.updatePlacementPreview(model,{memberId:candidate.moduleId,targetKey,targetNormal:hit?.worldNormal,...inset});
  }
  function choose(plane){
    if(!current()){notify('作品已變更，請重新加入');finish(false);return;}
    const next=buildLivePlacementCandidate(source,{id,plane,targetModuleId,pose});
    const scene=next.ok && livePlacementCandidateModel(next,pose);
    if(!scene?.model){notify(next.reason || '目前無法解出放置姿態');if(!candidate)finish(false);return;}
    candidate=next;model=scene.model;
    const parts=model.materialParts.filter(p=>p.moduleId!==next.moduleId);
    targetKey=hit?.key || (parts.find(p=>p.moduleId===targetModuleId) || parts[0])?.pickKey;
    for(const [key,b] of buttons){b.setAttribute('aria-pressed',String(plane===key));b.style.backgroundColor=plane===key?'#d7ede7':'';}
    fit();
  }
  return {
    open(){
      panel.replaceChildren(root);tree.inert=true;
      choose(hit?.plane || 'xy');
      if(closed)return;
      observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(fit);});
      observer.observe(viewer.canvas.parentElement);observer.observe(panel);
    },
    cancel:()=>finish(false),
    debug:()=>({memberId:candidate?.moduleId,plane:candidate?.plane,view:viewer.placementPreviewBounds()})
  };
}

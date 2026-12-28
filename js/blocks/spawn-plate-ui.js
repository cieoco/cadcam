import {slotProblem} from './module-slots.js';
import {spawnPlateSurfaces,spawnPlateDefaults,buildSpawnPlateCandidate} from './spawn-plate-from-face.js';
import {matchesSurfacePart} from './face-surface-pick.js';
import {placedModuleAxes} from './face-placement-direction.js';
import {applyMatrix4} from '../blocks3d/orthogonal-3d.js';
import {boxFaces} from './face-mate.js';
import {placementViewportInsets} from './placement-viewport.js';

const faceLabels={front:'前側邊',back:'後側邊',left:'左側邊',right:'右側邊',top:'上寬面',bottom:'下寬面'};
const format=n=>Number(n.toFixed(2));
function element(tag,text){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  return el;
}
function button(text,activate){
  const el=element('button',text);el.type='button';el.className='bench-btn';el.onclick=activate;return el;
}
function select(id,label,options,change){
  const el=element('select');el.id=id;el.setAttribute('aria-label',label);
  for(const [key,text] of options){const option=element('option',text);option.value=key;el.append(option);}
  el.onchange=change;return el;
}

// Transform the picked triangle's normal into the host module basis. Only
// exterior planar walls of the material outline count as straight edges.
function faceAt(surface,part,hit,axes){
  const m=part.pose.matrix,n=hit.normal;
  const world=[m[0]*n.x+m[4]*n.y+m[8]*n.z,m[1]*n.x+m[5]*n.y+m[9]*n.z,m[2]*n.x+m[6]*n.y+m[10]*n.z];
  const [x,y,z]=axes.map(axis=>axis.reduce((sum,value,i)=>sum+value*world[i],0));
  const face=boxFaces(surface.box).find(f=>f.n.x*x+f.n.y*y+f.n.z*z>.999);
  if(!face)return null;
  if(['top','bottom'].includes(face.id))return face.id;
  if(!surface.straightFaces.includes(face.id))return null;
  const project=p=>p.x*n.x+p.y*n.y;
  const outer=part.geometry.outlines.reduce((max,ring)=>ring.reduce((v,p)=>Math.max(v,project(p)),max),-Infinity);
  return Math.abs(outer-project(hit.point))<.1?face.id:null;
}

// A parallel plate can sit inside a closed chassis. Trace the actual outer
// material ring through occluding neighbors so the placement remains legible.
function previewOutline(viewer){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3';
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('fill','none');path.setAttribute('stroke','#66ffd3');path.setAttribute('stroke-width','2');
  path.setAttribute('stroke-dasharray','5 3');svg.append(path);
  let rings=[];
  function draw(){
    if(!rings.length)return;
    const rect=svg.getBoundingClientRect();
    path.setAttribute('d',rings.map(ring=>{
      const pts=viewer.projectPoints(ring);
      return pts.every(Boolean)?pts.map((p,i)=>(i?'L':'M')+(p.x-rect.left)+','+(p.y-rect.top)).join(' ')+'Z':'';
    }).join(' '));
  }
  const unsubscribe=viewer.subscribeProjection(draw);
  return {
    set(part){
      rings=part.geometry.outlines.map(r=>r.map(p=>applyMatrix4(part.pose.matrix,{...p,z:part.geometry.thicknessMm})));
      viewer.canvas.parentElement.append(svg);draw();
    },
    clear(){rings=[];svg.remove();},
    dispose(){unsubscribe();svg.remove();}
  };
}

export function createSpawnPlate({id,viewer,source,sourceModel,hostName,pose,current,notify,close}){
  const panel=document.getElementById('benchPanel'),tree=document.getElementById('benchList'),canvas=viewer.canvas;
  const camera=viewer.getCameraPose(),axes=placedModuleAxes({...source,params:source.topo.params},id);
  const surfaces=spawnPlateSurfaces(source,id);
  const root=element('section');root.id='spawnPlatePanel';
  const heading=element('strong','在'+(hostName || source.modules.find(m=>m.id===id)?.name || '組立面')+'建立新板');
  const fallback=element('details'),summary=element('summary','從清單選面');fallback.append(summary);
  const controls=element('div'),dimensions=element('p'),status=element('p'),actions=element('div');
  controls.className='spawn-controls';actions.className='spawn-actions';status.setAttribute('role','status');
  const style=element('style');
  style.textContent=`
    #spawnPlatePanel {display:grid;gap:5px;font:14px system-ui}
    #spawnPlatePanel p {margin:0;line-height:1.4}
    #spawnPlatePanel summary {cursor:pointer;color:var(--a2);padding:4px 0}
    #spawnPlatePanel button,#spawnPlatePanel select,#spawnPlatePanel input[type=number] {font:inherit;min-height:38px}
    #spawnPlatePanel button {margin:0;padding:3px 8px}
    #spawnPlatePanel .spawn-controls,#spawnPlatePanel .spawn-actions {display:flex;gap:5px;flex-wrap:wrap;align-items:center}
    #spawnPlatePanel .spawn-actions {display:flex;gap:4px;align-items:center;justify-content:flex-end}
    #spawnPlatePanel header {display:flex;justify-content:space-between;align-items:center;gap:5px}
    #spawnPlatePanel header strong {flex:1}
    #spawnPlatePanel header button {flex:none}
    #spawnPlatePanel .spawn-count {display:inline-flex;align-items:center;gap:3px}
    #spawnPlatePanel input[type=number] {width:4ch;box-sizing:content-box;border:1px solid var(--l2);border-radius:var(--r);text-align:center;appearance:textfield;padding:0 2px}
    #spawnPlatePanel input::-webkit-inner-spin-button {appearance:none}
    #spawnPlatePanel select {max-width:100%;border:1px solid var(--l2);border-radius:var(--r);background:var(--s1)}
    #spawnPlatePanel [hidden] {display:none}
    #spawnPlatePanel [data-spawn-face] {display:inline-block}
    @media(max-width:640px){body:has(#spawnPlatePanel) #benchList {display:none}
      body:has(#spawnPlatePanel).mate-wizard #view3d {top:0}
      body:has(#spawnPlatePanel).mate-wizard #benchPanel {max-height:min(48%,310px)}
      #spawnPlatePanel button,#spawnPlatePanel select {min-height:44px}
      #spawnPlatePanel input[type=number] {min-height:42px}
      #spawnPlatePanel .spawn-count button {min-width:35px}
    }`;
  let surface,face,candidate,displayModel,sequence=0,closed=false,observer,fitFrame;
  const abort=new AbortController(),outline=previewOutline(viewer);
  const counts={};
  for(const [key,name,label] of [['columns','Columns','長向孔數'],['rows','Rows','寬向孔數']]){
    const wrap=element('div'),field=element('input'),caption=element('label',label);
    wrap.className='spawn-count';field.type='number';field.inputMode='numeric';field.min=key==='columns'?'3':'2';field.step='1';
    field.id='spawnPlate'+name;caption.htmlFor=field.id;counts[key]=field;
    const step=delta=>{field.value=String(Number(field.value)+delta);refresh();};
    const minus=button('−',()=>step(-1)),plus=button('＋',()=>step(1));
    minus.setAttribute('aria-label','減少'+label);plus.setAttribute('aria-label','增加'+label);
    field.oninput=refresh;wrap.append(caption,minus,field,plus);controls.append(wrap);
  }
  const mode=select('spawnPlateMode','放置方式',[['upright','垂直立起'],['parallel','平行貼合']],refresh);
  const align=select('spawnPlateAlign','對齊方式',[['center','置中對齊'],['start','靠起點齊'],['end','靠終點齊']],refresh);
  const flipLabel=element('label'),flip=element('input');flip.id='spawnPlateFlip';flip.type='checkbox';flip.onchange=refresh;flipLabel.append(flip,'翻側');
  controls.append(mode,align,flipLabel);
  const confirm=button('確認建立',()=>finish(true));
  const cancel=button('取消',()=>finish(false));
  const header=element('header');
  actions.append(cancel,confirm);header.append(heading,actions);root.append(style,header,fallback,controls,dimensions,status);
  for(const s of surfaces){
    const group=element('div');group.append(element('div',s.name));
    for(const f of [...s.straightFaces,'top','bottom']){
      const b=button(faceLabels[f],()=>choose(s,f));b.dataset.spawnFace=f;group.append(b);
    }
    fallback.append(group);
  }

  function fit(){
    if(closed || !displayModel || !candidate)return;
    const plate=displayModel.materialParts.find(p=>p.partId===candidate.partId);
    const m=plate?.pose.matrix;
    const targetNormal=m && mode.value==='parallel'?{x:m[8],y:m[9],z:m[10]}:null;
    viewer.updatePlacementPreview(displayModel,{memberId:candidate.moduleId,targetNormal,
      targetKey:displayModel.materialParts.find(p=>matchesSurfacePart(surface,p))?.pickKey,
      ...placementViewportInsets(canvas,panel,tree)});
  }
  function clearGhost(){
    outline.clear();
    if(!displayModel)return;
    viewer.clearPlacementPreview();viewer.update(sourceModel);displayModel=null;
  }
  function stale(){
    if(current())return false;
    notify('作品已變更，請重新選面建立新板');finish(false);return true;
  }
  async function refresh(){
    if(closed || stale())return;
    const revision=++sequence;
    candidate=null;confirm.disabled=true;dimensions.textContent='';status.textContent='檢查板材與接合位置…';
    const request={surface,face,mode:mode.value,align:align.value,flip:flip.checked,
      columns:counts.columns.valueAsNumber,rows:counts.rows.valueAsNumber};
    let next;
    try{next=await buildSpawnPlateCandidate(source,request,pose);}
    catch(error){next={ok:false,reason:error.message};}
    if(closed || revision!==sequence || stale())return;
    if(!next.ok || !next.model || next.saveable===false){clearGhost();status.textContent=next.reason || '無法建立這個接合位置';return;}
    candidate=next;displayModel=next.model;confirm.disabled=false;
    dimensions.textContent=`外長 ${format(next.lengthMm)} × 寬 ${format(next.widthMm)} mm，首末孔距 ${format(next.spanMm)} × ${format(next.widthSpanMm)} mm`;
    const material=next.validation?.material;
    const check=material?.findings?.length?`目前姿態有 ${material.findings.length} 處材料干涉`
      :material?.status==='pass'?'目前姿態已核對材料干涉':'目前姿態僅部分材料可核對';
    const planar=next.validation?.checks?.find(c=>c.code==='in_plane_interference')?.findings?.length || 0;
    status.textContent=faceLabels[face]+' · '+check+(planar?'；平面干涉 '+planar+' 處':'');
    fit();
    const plate=displayModel.materialParts.find(p=>p.partId===next.partId);
    if(plate)outline.set(plate);
  }
  function choose(s,f,hit){
    if(closed || stale())return;
    surface=s;face=f;fallback.open=false;
    const options=spawnPlateDefaults(source,s,f);
    for(const [key,field] of Object.entries(counts))field.value=String(options[key]);
    mode.value=options.mode;align.value=options.align;flip.checked=options.flip;
    viewer.setSurfacePickFocus(null);viewer.highlightSurface(hit || null);
    controls.hidden=false;confirm.hidden=false;
    refresh();
  }
  function finish(commit){
    if(closed)return;
    if(commit && (!candidate || stale()))return;
    closed=true;++sequence;abort.abort();outline.dispose();observer?.disconnect();cancelAnimationFrame(fitFrame);
    viewer.highlightSurface(null);viewer.setSurfacePickFocus(null);viewer.clearPlacementPreview();
    root.remove();tree.inert=false;close(commit?candidate:null,false,camera);
  }
  let tap=null;
  function pointerDown(e){tap=e.isPrimary!==false && e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;}
  function pointerMove(e){if(tap && Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap=null;}
  function pointerUp(e){
    const start=tap;tap=null;
    if(!start || e.pointerId!==start.id || Math.hypot(e.clientX-start.x,e.clientY-start.y)>6 || stale())return;
    const hit=viewer.pickSurface(e.clientX,e.clientY);
    const part=(displayModel || sourceModel)?.materialParts.find(p=>p.pickKey===hit?.key);
    const s=surfaces.find(item=>matchesSurfacePart(item,part));
    const f=s && faceAt(s,part,hit,axes);
    if(!f){notify('請點選此成員的直線板邊或寬面');return;}
    choose(s,f,hit);
  }
  return {
    open(){
      const full=slotProblem(source);
      if(full || !surfaces.length){
        notify(full?full:'僅支援從直線板面／板邊建立新板');finish(false);return;
      }
      controls.hidden=true;confirm.hidden=true;confirm.disabled=true;
      status.textContent='在車體上點選板邊或寬面';tree.inert=true;
      panel.replaceChildren(root);panel.scrollTop=0;
      // A canvas pick must stop at foreground material, including another member or a screw.
      // The folded face list remains available for intentionally selecting hidden faces.
      viewer.setSurfacePickFocus(null);
      for(const [name,handler] of [['pointerdown',pointerDown],['pointermove',pointerMove],['pointerup',pointerUp],['pointercancel',()=>{tap=null;}]])
        canvas.addEventListener(name,handler,{signal:abort.signal});
      observer=new ResizeObserver(()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(fit);});
      observer.observe(canvas.parentElement);observer.observe(panel);
    },
    cancel:()=>finish(false),
    debug:()=>({ready:!!candidate,phase:face?'preview':'pick',memberId:candidate?.moduleId,hostId:id,
      partId:surface?.compId || surface?.framePartId,face,mode:mode.value,view:viewer.placementPreviewBounds()})
  };
}

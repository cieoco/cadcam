/** 拖放與拖本體時，在 3D 畫面上方畫承接面的兩條中心線與接觸邊。只是畫面提示，不影響作品。 */
import {boxFaces} from './face-mate.js';
import {candidateHostFace,candidateSurfacePoint} from './face-candidate-view.js';

const NS='http://www.w3.org/2000/svg';
/** 承接面兩條中心線、接觸面外框的世界座標；scene 來自 faceCandidateModel。 */
export function guideSegments(candidate,scene,selection){
 const c={...candidate,model:scene.model,hostReference:scene.hostReference,childReference:scene.childReference};
 const host=boxFaces(candidate.hostSurface.box).find(f=>f.id===selection.hostFace),frame=candidateHostFace(c,selection.hostFace);
 if(!host||!frame)return null;
 const at=(u,v)=>({x:frame.center.x+frame.u.x*u+frame.v.x*v,y:frame.center.y+frame.u.y*u+frame.v.y*v,z:frame.center.z+frame.u.z*u+frame.v.z*v});
 const w=host.width/2,h=host.height/2;
 const child=boxFaces(candidate.childSurface.box).find(f=>f.id===selection.childFace);
 const corner=(a,b)=>candidateSurfacePoint(c,{x:child.center.x+child.u.x*a+child.v.x*b,y:child.center.y+child.u.y*a+child.v.y*b,z:child.center.z+child.u.z*a+child.v.z*b},'child');
 const contact=child&&[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>corner(a*child.width/2,b*child.height/2));
 return {u:[at(-w,0),at(w,0)],v:[at(0,-h),at(0,h)],contact:contact?.every(Boolean)?contact:null};
}

export function createDropGuides(viewer){
 const host=viewer?.canvas?.parentElement;
 let svg=null;
 const line=(pts,{color,width,dash=''})=>{const q=pts.map(p=>viewer.project(p));if(q.some(p=>!p))return;const r=svg.getBoundingClientRect();
  const el=document.createElementNS(NS,'polyline');el.setAttribute('points',q.map(p=>`${p.x-r.left},${p.y-r.top}`).join(' '));
  el.setAttribute('fill','none');el.setAttribute('stroke',color);el.setAttribute('stroke-width',width);if(dash)el.setAttribute('stroke-dasharray',dash);svg.append(el);};
 return {
  show(segments,centered={u:false,v:false}){
   if(!host)return;
   if(!svg){svg=document.createElementNS(NS,'svg');svg.id='dropGuides';svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4';host.append(svg);}
   svg.replaceChildren();if(!segments)return;
   // 置中時該條中心線變實線、綠色；沒置中為虛線。
   for(const k of ['u','v'])line(segments[k],centered[k]?{color:'#22c55e',width:3}:{color:'#e2e8f0',width:1.5,dash:'6 5'});
   if(segments.contact)line([...segments.contact,segments.contact[0]],{color:'#f59e0b',width:3});
  },
  clear(){svg?.remove();svg=null;}
 };
}

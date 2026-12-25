/** 組立 3D 中直接拖動「已定位、尚未固定」的組件本體：沿目前的承接面移動，保留抓取點，放開才寫入（一筆復原）。
 *  與數字偏移共用 adjustMountCandidate／checkedMountAdjust，拖曳與輸入同值得到相同姿態。換板請用「修改定位」。 */
import {DROP_SNAP_MM} from './drop-mount.js';
import {faceCandidateModel} from './face-candidate.js';
import {candidateHostFace} from './face-candidate-view.js';
import {canAdjustMount,adjustMountCandidate,checkedMountAdjust} from './mount-adjust.js';
import {opsSource,opsPose} from './direct-ops.js';
import {drawerRoot} from '../plugins/box-maker/cabinet-generator.js';
import {createDropGuides,guideSegments} from './drop-guides.js';

const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const installed=new WeakSet();
/** 每個 3D 畫面只掛一次；每次按下時才判斷是否抓到選取中的組件。 */
export function installMountDrag(ops){
 const host=ops.viewer?.canvas?.parentElement;
 if(!host||installed.has(host))return;installed.add(host);
 host.addEventListener('pointerdown',e=>begin(e,ops),true);
}
/** 指標射線與承接面所在平面的交點，換成面內 U／V（mm）。 */
export function faceCoords(camera,canvas,frame,clientX,clientY){
 const r=canvas.getBoundingClientRect(),V=camera.position.constructor;
 const far=new V((clientX-r.left)/r.width*2-1,-(clientY-r.top)/r.height*2+1,.5).unproject(camera),o=camera.position;
 const d={x:far.x-o.x,y:far.y-o.y,z:far.z-o.z},den=dot(d,frame.n);
 if(Math.abs(den)<1e-9)return null;
 const t=dot({x:frame.center.x-o.x,y:frame.center.y-o.y,z:frame.center.z-o.z},frame.n)/den;if(t<=0)return null;
 const p={x:o.x+t*d.x-frame.center.x,y:o.y+t*d.y-frame.center.y,z:o.z+t*d.z-frame.center.z};
 return {u:dot(p,frame.u)/dot(frame.u,frame.u),v:dot(p,frame.v)/dot(frame.v,frame.v)};
}

function begin(e,ops){
 const {S,bench,viewer}=ops;
 if(S.mode!=='bench'||e.button>0||e.isPrimary===false||bench.inCandidate())return;
 // 抓抽屜的任何一片板都拖動整個抽屜。
 const picked=bench.selectedMember(),id=drawerRoot(S,picked)||picked,mod=S.modules.find(m=>m.id===id);
 if(!canAdjustMount(mod))return;
 const model=bench.materialModel(),hit=viewer.pickSurface(e.clientX,e.clientY);
 const grabbed=model?.materialParts?.find(p=>p.pickKey===hit?.key)?.moduleId;
 if(grabbed!==id&&drawerRoot(S,grabbed)!==id)return;
 const sel=mod.mount.face.selection,source=opsSource(ops),pose=opsPose(ops),revision=ops.revision();
 const now=adjustMountCandidate(source,id,{});if(!now.ok)return;
 const scene=faceCandidateModel(now,pose),frame=scene.model&&candidateHostFace({...now,model:scene.model,hostReference:scene.hostReference},sel.hostFace);
 const at=(x,y)=>frame&&faceCoords(viewer.camera,viewer.canvas,frame,x,y),start=at(e.clientX,e.clientY);
 if(!start)return;
 // 抓到本體：不讓相機轉動，改成移動組件；之後的點選略過自己。
 e.stopPropagation();e.preventDefault();
 if(viewer.controls)viewer.controls.enabled=false;
 viewer.updatePlacementPreview(model,{memberId:id,fit:false});
 const grab={u:start.u-sel.offsetU,v:start.v-sel.offsetV};
 const offsets=(x,y)=>{const c=at(x,y);if(!c)return null;let u=Math.round(c.u-grab.u),v=Math.round(c.v-grab.v);if(Math.abs(u)<=DROP_SNAP_MM)u=0;if(Math.abs(v)<=DROP_SNAP_MM)v=0;return {offsetU:u,offsetV:v};};
 let pending=null,busy=false,done=false,dragging=false,shown='';
 const guides=createDropGuides(viewer);
 async function run(){
  if(busy)return;busy=true;
  while(pending&&!done){
   await new Promise(r=>requestAnimationFrame(r));
   if(done)break;
   const p=pending;pending=null;const o=offsets(p.x,p.y),key=JSON.stringify(o);if(!o||key===shown)continue;
   const c=adjustMountCandidate(source,id,o);if(done||pending)continue;
   if(!c.ok){ops.say(c.reason);continue;}
   const sc=faceCandidateModel(c,pose),m=sc.model;if(done||pending)continue;
   if(m){viewer.updatePlacementPreview(m,{memberId:id,fit:false});shown=key;guides.show(guideSegments(c,sc,{...sel,...o}),{u:o.offsetU===0,v:o.offsetV===0});}
  }
  busy=false;
 }
 const move=ev=>{
  if(ev.pointerId!==e.pointerId)return;
  if(!dragging&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<=4)return;
  dragging=true;
  pending={x:ev.clientX,y:ev.clientY};run();};
 const stop=async(ev,cancel)=>{
  if(ev.pointerId!==e.pointerId||done)return;done=true;
  window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',off,true);
  if(viewer.controls)viewer.controls.enabled=true;guides.clear();
  const restore=()=>{viewer.clearPlacementPreview();ops.draw();bench.syncUI(true,false);};
  const o=cancel||!dragging?null:offsets(ev.clientX,ev.clientY);
  if(!o||(o.offsetU===sel.offsetU&&o.offsetV===sel.offsetV)){restore();return;}
  const r=await checkedMountAdjust(source,id,o,pose);
  if(ops.revision()!==revision){restore();ops.say('作品已變更，請再拖一次');return;}
  if(!r.ok){restore();ops.say(r.reason);return;}
  viewer.clearPlacementPreview();
  ops.pushUndo();const {comps,modules,topo,counter}=r.work;Object.assign(ops.S,{comps,modules,topo,counter});ops.rebuild();ops.draw();bench.select(id);
 };
 const up=ev=>stop(ev,false),off=ev=>stop(ev,true);
 window.addEventListener('pointermove',move,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',off,true);
}

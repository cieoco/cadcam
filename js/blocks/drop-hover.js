/** 拖曳設計經過組立畫面時的預覽：與放開時用同一個推斷，只畫預覽、不寫入作品。 */
import {prepareDrop,inferDropMount,resolveDropHits} from './drop-mount.js';
import {faceCandidateModel} from './face-candidate.js';
import {opsSource,opsPose} from './direct-ops.js';
import {createDropGuides,guideSegments} from './drop-guides.js';

export const FACE_NAME={top:'上面',bottom:'下面',front:'前面',back:'後面',left:'左面',right:'右面'};
export function dropHoverText(r,hostName){
 if(!r)return null;
 if(r.code==='ambiguous_host')return `放開後選接哪一面（${r.choices.length} 片重疊）`;
 if(!r.ok)return r.reason;
 const at=r.centered.u&&r.centered.v?'置中':`偏移 ${r.selection.offsetU} / ${r.selection.offsetV} mm`;
 return `放開：${r.repeated?'新增共用尺寸副本，':''}接到 ${hostName(r.hostId)}・${FACE_NAME[r.selection.hostFace]}（${at}${r.flipped?'・已換面向':''}）・按 F ${r.flipped?'換回':'換面向'}`;
}
/** 命中清單補上所屬設計，供承接面判斷（板框沒有零件編號）。 */
export const withModules=(hits,model)=>hits.map(h=>({...h,moduleId:model?.materialParts?.find(p=>p.pickKey===h.key)?.moduleId}));

/** ops 來自 app 的 directOps()：組立模式、3D 已開且沒有其他候選時才預覽。 */
export function dropHoverDeps(ops){
 const {S,bench,viewer}=ops;
 if(!viewer||S.mode!=='bench'||bench.inCandidate())return null;
 return {viewer,readSource:()=>opsSource(ops),readPose:()=>opsPose(ops),sourceModel:()=>bench.materialModel(),hostName:id=>bench.displayName(id),restore:()=>{ops.draw();bench.syncUI(true,false);}};
}
export function createDropHover({viewer,readSource,readPose,sourceModel,hostName=id=>id,restore=()=>{}}){
 let id=null,prepared=null,lastKey='',lastPoint=null,pending=null,busy=false,shown=false,text=null,listener=()=>{},ended=false,flip=false;
 const guides=createDropGuides(viewer);
 const say=t=>{if(t!==text){text=t;listener(t);}};
 function clear(){guides.clear();viewer.setHighlight?.([]);if(shown){viewer.clearPlacementPreview();viewer.highlightSurface?.(null);shown=false;restore();}}
 // 桌機拖曳時按 F 換面向（轉 180°），預覽立即更新；放開時沿用。
 const key=e=>{if(e.key==='f'||e.key==='F'){e.preventDefault();flip=!flip;if(lastPoint){lastKey='';pending={point:lastPoint};run();}}};
 window.addEventListener('keydown',key,true);
 async function run(){
  if(busy||ended)return;busy=true;
  try{
   while(pending&&!ended){
    await new Promise(r=>requestAnimationFrame(r));
    const {point}=pending;pending=null;
    const source=readSource(),pose=readPose();
    prepared ||= prepareDrop(source,{id,plane:source.modules.find(m=>m.id===id)?.placementPlane || 'xz',pose});
    const hits=withModules(viewer.pickPlacementSurfaces(point.clientX,point.clientY),sourceModel());
    const pick=resolveDropHits(source,{id,hits,prepared,pose});
    if(ended||pending)continue;
    if(!pick.ok){clear();if(pick.choices)viewer.setHighlight?.(pick.choices.map(c=>c.hit.key));say(dropHoverText(pick,hostName));continue;}
    const hit=pick.hit,r=inferDropMount(source,{id,hit,pose,prepared,keep:{flip}});
    if(ended||pending)continue;
    if(!r.ok){clear();say(dropHoverText(r,hostName));continue;}
    const scene=faceCandidateModel(r.candidate,pose);
    if(ended||pending)continue;
    if(scene.model){
     viewer.setHighlight?.([]);viewer.updatePlacementPreview(scene.model,{memberId:r.moduleId,targetKey:hit.key,fit:false});
     const face=viewer.pickSurface?.(point.clientX,point.clientY);viewer.highlightSurface?.(face?.key===hit.key?face:null);shown=true;
     guides.show(guideSegments(r.candidate,scene,r.selection),r.centered);
    }
    say(dropHoverText(r,hostName));
   }
  }catch(e){console.error('拖放預覽失敗',e);say(null);}
  finally{busy=false;}
 }
 return {
  /** point=null 表示離開畫面；回傳目前的說明文字（可能稍後才更新）。 */
  move(nextId,point){
   if(ended)return text;
   if(nextId!==id){id=nextId;prepared=null;lastKey='';}
   const hit=point&&viewer.pickPlacementSurface(point.clientX,point.clientY);
   if(!hit){lastKey='';lastPoint=null;pending=null;clear();say(null);return text;}
   lastPoint=point;
   // 同一面、落點變化不到 4 mm 就不重算。
   const k=[hit.key,...['x','y','z'].map(k=>Math.round(hit.worldNormal[k])),...['x','y','z'].map(k=>Math.round(hit.world[k]/4))].join('|');
   if(k!==lastKey){lastKey=k;pending={point};run();}
   return text;
  },
  get flip(){return flip;},
  onText(fn){listener=fn;},
  end(){ended=true;pending=null;window.removeEventListener('keydown',key,true);clear();}
 };
}
/** 測試用：各板件上表面中心在螢幕上的位置，供以真實指標拖放到指定板面。 */
export function partTops({viewer,bench}){
 const model=bench.materialModel();
 const out={};
 for(const p of model?.materialParts || []){
  const ring=p.geometry?.outlines?.[0];if(!ring?.length||!viewer)continue;
  const c=ring.reduce((s,q)=>({x:s.x+q.x/ring.length,y:s.y+q.y/ring.length}),{x:0,y:0}),m=p.pose.matrix,z=p.geometry.thicknessMm;
  out[p.partId]=viewer.project({x:m[0]*c.x+m[4]*c.y+m[8]*z+m[12],y:m[1]*c.x+m[5]*c.y+m[9]*z+m[13],z:m[2]*c.x+m[6]*c.y+m[10]*z+m[14]});
 }
 return out;
}

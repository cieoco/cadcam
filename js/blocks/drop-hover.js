/** 拖曳設計經過組立畫面時的預覽：與放開時用同一個推斷，只畫預覽、不寫入作品。 */
import {prepareDrop,inferDropMount} from './drop-mount.js';
import {faceCandidateModel} from './face-candidate.js';
import {opsSource,opsPose} from './direct-ops.js';

const FACE_NAME={top:'上面',bottom:'下面',front:'前面',back:'後面',left:'左面',right:'右面'};
export function dropHoverText(r,hostName){
 if(!r)return null;
 if(!r.ok)return r.reason;
 const at=r.centered.u&&r.centered.v?'置中':`偏移 ${r.selection.offsetU} / ${r.selection.offsetV} mm`;
 return `放開：接到 ${hostName(r.hostId)}・${FACE_NAME[r.selection.hostFace]}（${at}）`;
}

/** ops 來自 app 的 directOps()：組立模式、3D 已開且沒有其他候選時才預覽。 */
export function dropHoverDeps(ops){
 const {S,bench,viewer}=ops;
 if(!viewer||S.mode!=='bench'||bench.inCandidate())return null;
 return {viewer,readSource:()=>opsSource(ops),readPose:()=>opsPose(ops),sourceModel:()=>bench.materialModel(),hostName:id=>bench.displayName(id),restore:()=>{ops.draw();bench.syncUI(true,false);}};
}
export function createDropHover({viewer,readSource,readPose,sourceModel,hostName=id=>id,restore=()=>{}}){
 let id=null,prepared=null,lastKey='',pending=null,busy=false,shown=false,text=null,listener=()=>{},ended=false;
 const say=t=>{if(t!==text){text=t;listener(t);}};
 function clear(){if(shown){viewer.clearPlacementPreview();viewer.highlightSurface?.(null);shown=false;restore();}}
 async function run(){
  if(busy||ended)return;busy=true;
  try{
   while(pending&&!ended){
    await new Promise(r=>requestAnimationFrame(r));
    const {hit,point}=pending;pending=null;
    const source=readSource(),pose=readPose();
    prepared ||= prepareDrop(source,{id,plane:source.modules.find(m=>m.id===id)?.placementPlane || 'xz',pose});
    const moduleId=sourceModel()?.materialParts?.find(p=>p.pickKey===hit.key)?.moduleId;
    const r=inferDropMount(source,{id,hit:{...hit,moduleId},pose,prepared});
    if(ended||pending)continue;
    if(!r.ok){clear();say(dropHoverText(r,hostName));continue;}
    const scene=faceCandidateModel(r.candidate,pose);
    if(ended||pending)continue;
    if(scene.model){viewer.updatePlacementPreview(scene.model,{memberId:r.moduleId,targetKey:hit.key,fit:false});const face=viewer.pickSurface?.(point.clientX,point.clientY);viewer.highlightSurface?.(face?.key===hit.key?face:null);shown=true;}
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
   if(!hit){lastKey='';pending=null;clear();say(null);return text;}
   // 同一面、落點變化不到 4 mm 就不重算。
   const key=[hit.key,...['x','y','z'].map(k=>Math.round(hit.worldNormal[k])),...['x','y','z'].map(k=>Math.round(hit.world[k]/4))].join('|');
   if(key!==lastKey){lastKey=key;pending={hit,point};run();}
   return text;
  },
  onText(fn){listener=fn;},
  end(){ended=true;pending=null;clear();}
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

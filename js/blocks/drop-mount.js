/** 放開落點 → 定位候選。沿用「放入組立」與「選面接合」的同一建構，不另寫幾何；結果只在呼叫端確認後寫入作品。 */
import {buildLivePlacementCandidate} from './live-placement-candidate.js';
import {buildFaceCandidate,faceCandidateModel} from './face-candidate.js';
import {selectableMountSurfaces} from './mount-surfaces.js';
import {placedModuleAxes,placedFaceSelection} from './face-placement-direction.js';
import {boxFaces} from './face-mate.js';
import {pointCoords} from './model.js';
import {isFixedMountPart} from './part-types.js';
import {candidateHostFace} from './face-candidate-view.js';
import {assemblyWork} from './assembly-membership.js';
import {matchesSurfacePart} from './face-surface-pick.js';
import {guideSegments} from './drop-guides.js';

/** 落點離承接面中心在這個距離內就置中；超過則保留使用者的偏移（取整到 1 mm）。 */
export const DROP_SNAP_MM=12;
/** 同一條射線上深度差在這之內的兩個承接面視為重疊，交給使用者選。 */
export const DROP_TIE_MM=0.6;
/** 靠邊吸附時接觸面外緣離承接板邊的距離：與內建四輪底盤側板相同，留出榫槽與 M3 螺帽的材料。 */
export const EDGE_INSET_MM=10;
const BROAD=new Set(['top','bottom']);
const fail=(code,reason,extra={})=>({ok:false,code,reason,...extra});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
/** 接觸面中心必須落在承接面上；完全懸空的位置不算接上（只有偏移定位時適用）。reach：子件接觸面半寬，給了就改成「兩面有重疊」。 */
export function overHost(candidate,{hostFace,offsetU=0,offsetV=0},reach={u:0,v:0}){
 const face=candidate?.hostSurface&&boxFaces(candidate.hostSurface.box).find(f=>f.id===hostFace);
 return !!face&&Math.abs(offsetU)<=face.width/2+(reach.u || 0)+1e-6&&Math.abs(offsetV)<=face.height/2+(reach.v || 0)+1e-6;
}
const membersOf=work=>new Set(assemblyWork(work.comps,work.modules,work.topo).modules.map(m=>m.id));

/** 同一來源已放入、尚未安裝且沒有其他組件掛在它上面的用件：接合原件，不新增共用尺寸的副本。 */
export function unmountedOccurrence(source,sourceId){
 const members=membersOf(source);
 return source.modules.find(m=>members.has(m.id)&&(m.designInstance?.sourceId || m.id)===sourceId&&!m.mount&&!source.modules.some(x=>x.mount?.to?.module===m.id)&&source.comps.some(c=>c.moduleId===m.id))?.id || null;
}

/** 點到的實體 → 承接模組、承接面與世界座標下的面方向。 */
export function dropHost(work,{partId,moduleId,worldNormal},childFamily){
 const members=membersOf(work);
 const comp=work.comps.find(c=>c.id===partId);
 const hostId=comp?.moduleId || moduleId;
 if(!hostId||!members.has(hostId))return fail('no_host','這裡沒有已放入組立的板件。');
 if(childFamily.has(hostId))return fail('self','不能接到自己身上。');
 const params=work.topo?.params || work.params;
 const surfaces=selectableMountSurfaces({comps:work.comps,modules:work.modules,params,moduleId:hostId,thicknessMm:Number(work.stockMm) || 3,drilling:true});
 const surface=surfaces.find(s=>matchesSurfacePart(s,{moduleId:hostId,partId}));
 if(!surface)return fail('unsupported_host','此零件不能當承接板，請放到連桿或板件上。');
 if(surface.blockedReason)return fail('blocked_host',surface.blockedReason);
 if(!worldNormal)return {ok:true,hostId,surface};
 const axes=placedModuleAxes({comps:work.comps,modules:work.modules,params},hostId),n=[worldNormal.x,worldNormal.y,worldNormal.z];
 const local=axes.map(a=>a.reduce((s,v,i)=>s+v*n[i],0));
 const face=boxFaces(surface.box).sort((a,b)=>(b.n.x*local[0]+b.n.y*local[1]+b.n.z*local[2])-(a.n.x*local[0]+a.n.y*local[1]+a.n.z*local[2]))[0];
 return {ok:true,hostId,surface,face:face.id,axes};
}

/** 模組唯一可用的固定座板；滑塊、剪刀臂、馬達輸出端不算。有兩片以上時交給使用者選，不猜。 */
export function dropChildPlate(work,childId){
 const params=work.topo?.params || work.params;
 const surfaces=selectableMountSurfaces({comps:work.comps,modules:work.modules,params,moduleId:childId,thicknessMm:Number(work.stockMm) || 3,drilling:true});
 const fixed=surfaces.filter(s=>!s.blockedReason&&(s.kind==='frame' || isFixedMountPart(work.comps.find(c=>c.id===s.compId))));
 if(!fixed.length)return fail('no_fixed_plate','這組沒有可固定的座板，請先在設計裡指定固定板。');
 if(fixed.length>1)return fail('ambiguous_child','這組有兩片以上固定板，請選要接哪一片。',{choices:fixed.map(s=>({partId:s.kind==='frame'?'frame':s.compId,name:s.name}))});
 // 只剩固定孔生成的機架板，但組內有板只固定一個角：多半是漏固定，提醒回設計（機架板外形不同於實體板，常會撞）。
 const loose=fixed[0].kind==='frame'&&work.comps.find(c=>c.moduleId===childId&&c.type==='triangle'&&c.standardBlank&&[c.p1,c.p2,c.p3].filter(p=>p?.type==='fixed').length===1);
 return {ok:true,surface:fixed[0],...(loose?{note:`「${loose.name || '板材'}」只固定了一個角，不算固定板；若要用它接合，請回設計把第二個角也固定在底座。`}:{})};
}

/**
 * 板邊接板面時，用機構重心決定接觸邊：機構往遠離接觸邊的方向伸出。
 * 重心只算機構的點（座板自己的三個角會把重心拉向 A 角，不算）；偏移以板的半尺寸正規化。
 * 機構沒有明顯偏向一側（如左右對稱裝兩顆馬達的側板）時，用長邊著地站穩；兩條長邊平手取 back。
 */
const CLEAR_SIDE=.15;
export function contactFace(work,childId,surface,hostFace){
 if(!BROAD.has(hostFace))return 'bottom';
 // 板在設計裡把 A、B 兩角「固定在底座」：A–B 邊就是貼底座的邊。外框與 A 點同在設計座標，比較外框上下緣離 A–B 邊哪一側近（板可能畫在任何高度）。
 const plate=surface.kind!=='frame'&&work.comps.find(c=>c.id===surface.compId&&c.type==='triangle');
 if(plate&&plate.p1?.type==='fixed'&&plate.p2?.type==='fixed'){const y=(plate.p1.y+plate.p2.y)/2;return Math.abs(surface.box.min.y-y)<=Math.abs(surface.box.max.y-y)?'back':'front';}
 const own=surface.kind==='frame'?null:surface.compId;
 const pts=Object.values(pointCoords(work.comps.filter(c=>c.moduleId===childId&&c.id!==own)));
 const {min,max}=surface.box,center={x:(min.x+max.x)/2,y:(min.y+max.y)/2,z:0},half={x:(max.x-min.x)/2 || 1,y:(max.y-min.y)/2 || 1,z:1};
 const g=pts.length?{x:pts.reduce((s,p)=>s+p.x,0)/pts.length,y:pts.reduce((s,p)=>s+p.y,0)/pts.length,z:0}:center,d=sub(g,center);
 const edges=boxFaces(surface.box).filter(f=>!BROAD.has(f.id)).map(f=>({id:f.id,area:f.width*f.height,s:dot(f.n,{x:d.x/half.x,y:d.y/half.y,z:0})}));
 const clear=edges.slice().sort((a,b)=>a.s-b.s)[0];
 if(clear.s<-CLEAR_SIDE)return clear.id;
 const long=Math.max(...edges.map(e=>e.area));
 return edges.filter(e=>e.area>long-1e-6).sort((a,b)=>a.s-b.s || (b.id==='back')-(a.id==='back'))[0].id;
}

/**
 * 從拖放或點選的落點建立「已定位、尚未固定」的候選。
 * hit：{partId, moduleId?, world:{x,y,z}, worldNormal:{x,y,z}}；keep：使用者已手動指定的 childFace／quarterTurns／offset，自動推斷不覆蓋。
 * 回傳 {ok, moduleId, candidate, selection, centered, flip}；candidate.work 是要寫入的完整作品。
 */
/** 放入組立（或沿用未安裝的原件）只做一次；拖曳途中換目標時重用。 */
export function prepareDrop(source,{id,plane='xz',pose={}}={}){
 const sourceId=source.modules.find(m=>m.id===id)?.designInstance?.sourceId || id;
 const reuse=unmountedOccurrence(source,sourceId);
 let work,moduleId,repeated=false;
 if(reuse){work=structuredClone(source);moduleId=reuse;}
 else{
  const placed=buildLivePlacementCandidate(source,{id:sourceId,plane,pose,layout:false});
  if(!placed.ok)return fail('placement_failed',placed.reason);
  work=placed.work;moduleId=placed.moduleId;repeated=!!placed.repeated;
 }
 work={...work,params:work.topo.params,fabrication:work.fabrication || source.fabrication,exportSettings:work.exportSettings || source.exportSettings,stockMm:work.stockMm || source.stockMm,joint:work.joint || source.joint};
 return {ok:true,work,moduleId,reused:!!reuse,repeated,frames:new Map()};
}

/** 落在桿件末端這個範圍（mm）內，視為接在臂端；接觸面與桿件重疊 BAR_END_OVERLAP_MM，機構伸出桿端之外。 */
export const BAR_END_MM=24,BAR_END_OVERLAP_MM=20;
/**
 * 臂端規則：座板平放在桿件長邊上時，A–B 邊（兩角固定的安裝邊）壓在桿上、機構朝桿端外伸出，左右置中。
 * 回傳 {quarterTurns, offsetU, offsetV:0}；桿太短、不是兩角固定的板、或方向對不出來時回 null，沿用一般規則。
 */
function barEndPose(work,moduleId,{host,child,childFace,frame,along,build}){
 if(work.comps.find(c=>c.id===host.surface.compId)?.type!=='bar'||BROAD.has(host.face)||!BROAD.has(childFace))return null;
 const plate=work.comps.find(c=>c.id===child.surface.compId&&c.type==='triangle'),face=boxFaces(host.surface.box).find(f=>f.id===host.face);
 if(!plate||plate.p1?.type!=='fixed'||plate.p2?.type!=='fixed'||!face)return null;
 const half=face.width/2,x=along(frame.u);
 if(half<=BAR_END_MM||half-Math.abs(x)>BAR_END_MM)return null;
 const s=Math.sign(x),box=child.surface.box,depth=box.max.y-box.min.y,out=contactFace(work,moduleId,child.surface,'top')==='back'?1:-1;
 const mount=r=>r.ok?r.work.modules.find(m=>m.id===moduleId).mount.face:null;
 const a=mount(build(0,0,0)),b=mount(build(1,0,0));if(!a||!b)return null;
 const u=['x','y','z'].map(k=>b.translation[k]-a.translation[k]);
 for(let q=0;q<4;q++){
  const f=mount(build(0,0,q));if(!f)continue;
  if(f.rotation.reduce((n,row,i)=>n+row[1]*out*u[i],0)*s>.999)return {quarterTurns:q,offsetU:Math.round(s*(half-BAR_END_OVERLAP_MM+depth/2)*10)/10,offsetV:0};
 }
 return null;
}

export function inferDropMount(source,{id,hit,pose={},plane='xz',keep={},snapMm=DROP_SNAP_MM,prepared}={}){
 if(!hit?.partId)return fail('no_target','請放到底座的板面上。');
 const ready=prepared || prepareDrop(source,{id,plane,pose});if(!ready.ok)return ready;
 const {work,moduleId,reused,repeated}=ready,reuse=reused;
 const family=new Set([moduleId]);for(let n=0;n!==family.size;){n=family.size;for(const m of work.modules)if(family.has(m.mount?.to?.module))family.add(m.id);}
 const host=dropHost(work,hit,family);if(!host.ok)return host;
 const child=keep.childPart?{ok:true,surface:selectableMountSurfaces({comps:work.comps,modules:work.modules,params:work.params,moduleId,thicknessMm:Number(work.stockMm) || 3,drilling:true}).find(s=>(s.kind==='frame'?'frame':s.compId)===keep.childPart)}:dropChildPlate(work,moduleId);
 if(!child.ok)return {...child,moduleId,reused:!!reuse};
 if(!child.surface)return fail('no_fixed_plate','指定的固定板已不存在。');
 const childFace=keep.childFace || contactFace(work,moduleId,child.surface,host.face);
 // 換面向（轉 180°）是使用者手動指定的，套在自動方向上，之後不被推斷覆蓋。
 const auto=Number.isInteger(keep.quarterTurns)?keep.quarterTurns:placedFaceSelection(host.axes,placedModuleAxes(work,moduleId),host.face,childFace)?.quarterTurns ?? 0;
 let quarterTurns=keep.flip?(auto+2)%4:auto;
 const hostEndpoint=host.surface.kind==='frame'?{moduleId:host.hostId,frame:{edge:host.surface.edges?.[0]?.edge}}:{moduleId:host.hostId,partId:host.surface.compId};
 const childEndpoint={partId:child.surface.kind==='frame'?'frame':child.surface.compId};
 const build=(offsetU,offsetV,turns=quarterTurns)=>buildFaceCandidate(work,{childId:moduleId,hostEndpoint,childEndpoint,selection:{hostFace:host.face,childFace,alignU:0,alignV:0,gap:0,offsetU,offsetV,quarterTurns:turns}});
 let offsetU=Number(keep.offsetU) || 0,offsetV=Number(keep.offsetV) || 0,centered={u:!('offsetU' in keep),v:!('offsetV' in keep)};
 let candidate=build(offsetU,offsetV),reach={u:0,v:0};
 if(!candidate.ok)return {...fail('candidate_invalid',candidate.reason),moduleId,reused:!!reuse};
 // 由落點換算面內偏移：靠近中心吸附置中，靠邊保留偏移。只換算使用者沒有手動指定的方向。
 if(hit.world&&(centered.u || centered.v)){
  // 承接面在世界中的位置與偏移無關，同一目標只算一次。
  const key=[hostEndpoint.partId || 'frame',host.face,childFace,quarterTurns].join('|');
  let frame=ready.frames?.get(key);
  if(!frame){
   const scene=faceCandidateModel(candidate,pose);frame=scene.model&&candidateHostFace({...candidate,model:scene.model,hostReference:scene.hostReference},host.face);
   // 接觸面（置中時）在承接面 u／v 方向的半寬，用來算「齊邊」的偏移。
   const contact=frame&&guideSegments(candidate,scene,{hostFace:host.face,childFace})?.contact;
   if(frame&&contact){const reach=a=>Math.max(...contact.map(p=>Math.abs(dot(sub(p,frame.center),a)/Math.sqrt(dot(a,a) || 1))));frame={...frame,reach:{u:reach(frame.u),v:reach(frame.v)}};}
   // 其他已組立零件的重心（各件外形中心的平均）：子件比承接面寬時往這一側伸出，例如上板蓋在側板上緣時伸向另一片側板。
   const others=(scene.model?.materialParts || []).filter(p=>p.moduleId&&!family.has(p.moduleId)&&p.geometry?.outlines?.[0]?.length&&p.pose?.matrix).map(p=>{const r=p.geometry.outlines[0],m=p.pose.matrix,c=r.reduce((s,q)=>({x:s.x+q.x/r.length,y:s.y+q.y/r.length}),{x:0,y:0}),z=(p.geometry.thicknessMm || 0)/2;return {x:m[0]*c.x+m[4]*c.y+m[8]*z+m[12],y:m[1]*c.x+m[5]*c.y+m[9]*z+m[13],z:m[2]*c.x+m[6]*c.y+m[10]*z+m[14]};});
   if(frame&&others.length){const g=others.reduce((s,q)=>({x:s.x+q.x/others.length,y:s.y+q.y/others.length,z:s.z+q.z/others.length}),{x:0,y:0,z:0}),d=sub(g,frame.center),at=a=>dot(d,a)/Math.sqrt(dot(a,a) || 1);frame={...frame,inward:{u:at(frame.u),v:at(frame.v)}};}
   if(frame)ready.frames?.set(key,frame);
  }
  if(frame){
   reach=frame.reach || reach;
   const d=sub(hit.world,frame.center),along=v=>dot(d,v)/(dot(v,v) || 1),face=boxFaces(host.surface.box).find(f=>f.id===host.face);
   // 使用者沒有手動指定方向或偏移時，桿件末端先套臂端規則；換面向後回到一般規則。
   const end=!Object.keys(keep).some(k=>['quarterTurns','flip','offsetU','offsetV'].includes(k)&&keep[k]!==undefined&&keep[k]!==false)&&barEndPose(work,moduleId,{host,child,childFace,frame,along,build});
   if(end){
    const placed=build(end.offsetU,end.offsetV,end.quarterTurns);
    if(placed.ok)return {ok:true,moduleId,reused:!!reuse,repeated:!!repeated,candidate:placed,barEnd:true,hostId:host.hostId,hostPart:hostEndpoint.partId,childPart:childEndpoint.partId,
     selection:{hostFace:host.face,childFace,...end},centered:{u:false,v:true},flip:(end.quarterTurns+2)%4,flipped:false};
   }
   // 落點在靠邊位置 snapMm 之內：吸到接觸面外緣內縮 EDGE_INSET_MM（如側板沿底板長邊站立）。更外面照舊保留偏移。
   // 子件比承接面寬（如上板蓋在 3 mm 側板上緣）且落點在面上：往其他零件那側伸出，承接面離子件外緣 EDGE_INSET_MM。
   const edge=(x,half,reach,inward)=>{
    if(!(reach>=0)||!(half>0))return x;
    if(reach>half+EDGE_INSET_MM){const over=Math.round((reach-half-EDGE_INSET_MM)*10)/10;return Math.abs(x)<=half&&Math.abs(inward)>half+1?Math.sign(inward)*over:x;}
    if(!(half>reach+EDGE_INSET_MM))return x;const flush=Math.round((half-reach-EDGE_INSET_MM)*10)/10;return Math.abs(Math.abs(x)-flush)<=snapMm?Math.sign(x)*flush:x;};
   const u=edge(Math.round(along(frame.u)),face?.width/2,frame.reach?.u,frame.inward?.u),v=edge(Math.round(along(frame.v)),face?.height/2,frame.reach?.v,frame.inward?.v);
   if(centered.u&&Math.abs(u)>snapMm){offsetU=u;centered.u=false;}
   if(centered.v&&Math.abs(v)>snapMm){offsetV=v;centered.v=false;}
   if(!centered.u || !centered.v){const moved=build(offsetU,offsetV);if(moved.ok&&overHost(moved,{hostFace:host.face,offsetU,offsetV},frame.reach))candidate=moved;else{offsetU=offsetV=0;centered={u:true,v:true};}}
  }
 }
 if(!overHost(candidate,{hostFace:host.face,offsetU,offsetV},reach))return {...fail('off_host','這個位置會讓組件離開承接板。'),moduleId,reused:!!reuse};
 return {ok:true,moduleId,reused:!!reuse,repeated:!!repeated,candidate,...(child.note?{note:child.note}:{}),hostId:host.hostId,hostPart:hostEndpoint.partId || 'frame',childPart:childEndpoint.partId,
  selection:{hostFace:host.face,childFace,quarterTurns,offsetU,offsetV},centered,flip:(quarterTurns+2)%4,flipped:!!keep.flip};
}

/**
 * 一條射線上的命中（近到遠）→ 要接的面。
 * 只有一個有效承接面、或最近的明顯在前：{ok,hit}；深度幾乎相同的有效面有兩個以上：{ok:false,code:'ambiguous_host',choices}。
 * 被擋住、屬於自己、或不能承接的面都略過；choices 依距離排序，含 hostId／partId／face 供畫面命名。
 */
export function resolveDropHits(source,{id,hits=[],prepared,pose={},plane='xz',tieMm=DROP_TIE_MM}={}){
 const ready=prepared || prepareDrop(source,{id,plane,pose});if(!ready.ok)return ready;
 const {work,moduleId}=ready,family=new Set([moduleId]);
 for(let n=0;n!==family.size;){n=family.size;for(const m of work.modules)if(family.has(m.mount?.to?.module))family.add(m.id);}
 const valid=[];let reason=null;
 for(const hit of hits){
  const host=dropHost(work,hit,family);
  if(!host.ok){reason ||= host.reason;continue;}
  if(valid.length&&hit.distance-valid[0].hit.distance>tieMm)break;
  valid.push({hit,hostId:host.hostId,partId:host.surface.compId || 'frame',face:host.face});
 }
 if(!valid.length)return fail('no_host',reason || '這裡沒有已放入組立的板件。');
 if(valid.length===1)return {ok:true,hit:valid[0].hit};
 return fail('ambiguous_host','這裡有兩片以上的板重疊，請選要接哪一面。',{choices:valid});
}

/**
 * 驗證結果裡，牽涉這次移動組件（含掛在它上面的）的干涉。作品原本就有、與它無關的干涉不擋這次的定位，
 * 但仍留在檢查摘要裡。material 以 3D 零件所屬設計判斷；同平面檢查以零件編號判斷。
 */
export function movedCollisions(checked,moduleId){
 const modules=checked.work?.modules || [],family=new Set([moduleId]);
 for(let n=0;n!==family.size;){n=family.size;for(const m of modules)if(family.has(m.mount?.to?.module))family.add(m.id);}
 const owner=new Map((checked.model?.materialParts || []).map(p=>[p.partId,p.moduleId]));
 const comps=new Set((checked.work?.comps || []).filter(c=>family.has(c.moduleId)).map(c=>c.id));
 const mine=id=>family.has(owner.get(id))||comps.has(id)||[...family].some(f=>String(id).startsWith(f+'/'));
 const checks=checked.validation?.checks || [];
 const material=(checks.find(c=>c.code==='material_interference')?.findings || []).filter(f=>(f.partIds || []).some(mine));
 const plane=(checks.find(c=>c.code==='in_plane_interference')?.findings || []).filter(f=>(f.parts || []).some(mine));
 return [...material,...plane];
}

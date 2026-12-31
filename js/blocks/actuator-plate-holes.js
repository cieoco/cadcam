import {syringeClampFrameNodes} from './syringe-shape.js';
import {ringDistance} from './tab-nut-geometry.js';
import {attachmentPoint} from '../core/syringe.js';
/** Restore/repartition real standard-board holes for one existing mounting candidate. No mutation.
 * The 1 mm web is a geometric prototype check, not a strength/manufacturing claim. */
import {deriveMotorMounts} from './build-plan-core.js';
import {inspectLinkExport,inspectPlateExport,motorMountFeatures} from './exporters.js';
import {holeWorld,idCounts} from '../core/local-holes.js';
import {pointKeysFor} from './part-types.js';
import {blankGeometry,isOutputBlank} from './standard-blank.js';
import {FABRICATION_DEFAULTS,actuatorMountSettings} from './fabrication-profile.js';
import {faceBracketPlans} from './face-bracket-extras.js';
import {FACE_BRACKET_SPEC} from './face-bracket-geometry.js?v=20261008_bracket3d';
const distance=(p,a,b)=>{const x=b.x-a.x,y=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));return Math.hypot(p.x-a.x-t*x,p.y-a.y-t*y);};
const edge=(p,r)=>Math.min(...r.map((a,i)=>distance(p,a,r[(i+1)%r.length])));
const inside=(p,r)=>{let h=false;for(let i=0,j=r.length-1;i<r.length;j=i++)if((r[i].y>p.y)!==(r[j].y>p.y)&&p.x<(r[j].x-r[i].x)*(p.y-r[i].y)/(r[j].y-r[i].y)+r[i].x)h=!h;return h;};
// 2026-11-28 標準板材上的角碼孔：旁邊格孔停用（在去掉未用格孔的副本上規劃）。
const lattice=h=>/_H\d+_\d+$/.test(h.id);
function bracketFeatures(source,comps,fabrication){
 const out=new Map(),mods=(source.modules||[]).filter(m=>m.mount?.face?.selection?.brackets?.enabled);
 const std=new Set(comps.filter(c=>c.standardBlank&&c.type==='triangle').map(c=>c.id));
 if(!mods.length||!std.size)return out;
 const bare=comps.map(c=>std.has(c.id)?{...c,holes:(c.holes||[]).filter(h=>!lattice(h))}:c),K=FACE_BRACKET_SPEC;
 const plans=faceBracketPlans(bare,source.modules,source.params,{stockMm:fabrication.cnc?.stockThicknessMm,joint:fabrication.joint,exportSettings:fabrication.export});
 for(const m of mods){
  const r=plans.get(m.id);
  if(!r?.ok)continue;
  for(const [s,hs] of [[r.host,r.hostHoles],[r.child,r.childHoles]])if(std.has(s?.compId))out.set(s.compId,[...(out.get(s.compId)||[]),...hs.map(h=>({x:h.x,y:h.y,r:(h.r||K.diameter/2)+K.web-1}))]);
 }
 return out;
}
// Used = another part or module mentions the hole id, or a syringe end sits on it (geometric occupied() stays below).
const usedPoint=(comps,modules,owner,h,params,seen={})=>(seen.ids||=idCounts(comps.filter(c=>c!==owner),modules)).has(h.id)||comps.some(c=>c.type==='syringe'&&['a','b'].some(k=>{const r=c[k],p=r?.componentId===owner.id&&attachmentPoint(r,comps,params),q=holeWorld(owner,h);return p&&Math.hypot(p.x-q.x,p.y-q.y)<.001;}));
// Assembly may retain motor-only fabrication issues, never used/fixed/drilled-hole conflicts.
// The default strict result remains the manufacturing gate; issues are derived, not saved.
export function planActuatorPlateHoles(source,{assembly=false}={}){
 const isDrivenPlate=c=>c?.isInput&&c.type==='triangle'&&c.standardBlank?.kind==='plate';
 const relevant=source.comps.some(c=>c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode)&&source.comps.some(h=>h.id===c.a?.componentId&&h.standardBlank)||isOutputBlank(c)||isDrivenPlate(c)||c.standardBlank?.mountHoles?.length||c.holes?.some(h=>h.manufactured)||c.motorMount?.frameBody&&source.comps.some(h=>h.id===c.motorMount.frameBody&&h.standardBlank))||(source.modules||[]).some(m=>m.mount?.face?.selection?.brackets?.enabled)&&source.comps.some(c=>c.standardBlank&&c.type==='triangle');if(!relevant)return {ok:true,comps:source.comps,reports:[]};
 const comps=structuredClone(source.comps),fabrication=source.fabrication || FABRICATION_DEFAULTS,reports=[],issues=[];
 // Shared-instance token maps are identity records, not physical hole uses.
 const physicalModules=(source.modules||[]).map(({designInstance,...m})=>m);
 const mounts=deriveMotorMounts(comps).map(m=>({...m,settings:actuatorMountSettings(fabrication,m.kind)})),brackets=bracketFeatures(source,comps,fabrication);
 for(const host of comps.filter(c=>c.standardBlank&&['bar','triangle'].includes(c.type)&&!isOutputBlank(c)&&!isDrivenPlate(c))){
  const pool=[...(host.holes || []),...(host.standardBlank.mountHoles || [])].sort((a,b)=>a.v-b.v||a.u-b.u),attached=mounts.filter(m=>m.frameBody===host.id);
  const clamps=comps.filter(c=>c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode)&&c.a?.componentId===host.id);
  if(!attached.length&&!clamps.length&&!brackets.has(host.id)&&!host.standardBlank.mountHoles?.length&&!pool.some(h=>h.manufactured))continue;
  const pending=message=>{if(!assembly)return false;if(!issues.some(i=>i.hostId===host.id&&i.message===message))issues.push({hostId:host.id,message});return true;};
  const ring=blankGeometry(host,pointKeysFor(host).map(k=>host[k]).filter(Boolean))||inspectLinkExport({...host,holes:[]},source.params[host.lenParam],fabrication.export).outlines[0].map(p=>{const a=host.p1,b=host.p2,L=Math.hypot(b.x-a.x,b.y-a.y);return {x:a.x+(p.x*(b.x-a.x)-p.y*(b.y-a.y))/L,y:a.y+(p.x*(b.y-a.y)+p.y*(b.x-a.x))/L};}),centers=new Set(attached.map(m=>m.pointId)),features=[];
  for(const mount of attached){const ref=pool.find(h=>h.id===mount.pointId),primary=pointKeysFor(host).map(k=>host[k]).find(p=>p?.id===mount.pointId),axis=ref?holeWorld(host,ref):primary;if(!axis||Math.hypot(axis.x-mount.center.x,axis.y-mount.center.y)>.0001)return {ok:false,message:'馬達軸心需保持在所選座板格位；請回安裝選孔，不能單獨搬移軸心。'};const f=motorMountFeatures(mount);if(!f)return {ok:false,message:'這個型號尚無可核對的標準板安裝孔，請保留模擬或選已支援的型號。'};
   for(const h of f.holes)if((!inside(h,ring)||edge(h,ring)<h.r+1)&&!pending('座板無法容納馬達安裝孔，請加大板材或移動軸心。'))return {ok:false,message:'座板無法容納馬達安裝孔，請加大板材或移動軸心。'};
   for(const c of f.cutouts)if(c.points.some(p=>!inside(p,ring)||edge(p,ring)<1)&&!pending('座板無法容納馬達穿板槽，請加大板材或移動軸心。'))return {ok:false,message:'座板無法容納馬達穿板槽，請加大板材或移動軸心。'};
   features.push({holes:f.holes.map(h=>({...h,motor:true})),cutouts:f.cutouts.map(c=>({...c,motor:true}))});
  }
  const clampNodes=syringeClampFrameNodes([...comps.filter(c=>c.type!=='syringe'),...clamps],pointKeysFor(host).map(k=>host[k]).filter(Boolean));
  for(const n of clampNodes){const h={x:n.x,y:n.y,r:n.holeDiameterMm/2};if(!inside(h,ring)||edge(h,ring)<h.r+1-1e-6)return {ok:false,message:'板材無法容納固定環孔及1 mm留邊，請加寬板材或調整安裝。'};features.push({holes:[h],cutouts:[]});}
  for(const h of brackets.get(host.id)||[])features.push({holes:[h],cutouts:[]});
  for(const h of pool.filter(h=>h.manufactured)){
   const p=holeWorld(host,h),r=(h.diameter||3.2)/2;
   if(!inside(p,ring)||edge(p,ring)<r+1-1e-6)return {ok:false,message:'已鑽孔離板邊不足1 mm，請保留原板或更換板件。'};
   if(!clampNodes.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<.001&&Math.abs(q.holeDiameterMm-2*r)<.001))features.push({holes:[{...p,r,manufactured:true}],cutouts:[]});
  }
  const holes=features.flatMap(f=>f.holes),cuts=features.flatMap(f=>f.cutouts);
  const clash='專用孔、已鑽孔與孔／槽重疊或材料不足1 mm；請核對安裝方向與作品的孔槽規格。';
  for(let i=0;i<holes.length;i++){const h=holes[i];
   for(const q of holes.slice(i+1))if(Math.hypot(h.x-q.x,h.y-q.y)<h.r+q.r+1&&!(h.motor&&q.motor&&pending(clash)))return {ok:false,message:clash};
   for(const c of cuts)if((inside(h,c.points)||edge(h,c.points)<h.r+1)&&!(h.motor&&c.motor&&pending(clash)))return {ok:false,message:clash};
  }
  for(let i=0;i<cuts.length;i++)for(const q of cuts.slice(i+1))if(ringDistance(cuts[i].points,q.points)<1&&!(cuts[i].motor&&q.motor&&pending('同板的馬達穿板槽互相重疊或留邊不足1 mm，請分開軸心。')))return {ok:false,message:'同板的馬達穿板槽互相重疊或留邊不足1 mm，請分開軸心。'};
  const occupied=(p,r)=>features.some(f=>f.holes.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<r+q.r+1-1e-6)||f.cutouts.some(c=>inside(p,c.points)||edge(p,c.points)<r+1-1e-6));
  if(comps.some(c=>c.type==='syringe'&&!clamps.includes(c)&&['a','b'].some(k=>{const r=c[k],p=r?.componentId===host.id&&attachmentPoint(r,comps,source.params);return p&&occupied(p,1.6);})))return {ok:false,message:'馬達安裝特徵占用既有針筒接合位置，請換位置。'};
  for(const k of pointKeysFor(host))if(host[k]&&!centers.has(host[k].id)&&!clampNodes.some(h=>Math.hypot(h.x-host[k].x,h.y-host[k].y)<.001)&&!pool.some(h=>h.manufactured&&Math.hypot(holeWorld(host,h).x-host[k].x,holeWorld(host,h).y-host[k].y)<.001)&&occupied(host[k],1.6))return {ok:false,message:'安裝特徵占用板材主孔，請改用較大座板或另一個軸心孔。'};
  const seen={},used=h=>usedPoint(comps,physicalModules,host,h,source.params,seen);
  const available=[],parked=[];
  for(const h of pool){const world=holeWorld(host,h);if(h.manufactured){available.push(h);continue;}if(occupied(world,(h.diameter || 3.2)/2)){if(!centers.has(h.id)&&(h.manufactured||h.type==='fixed'||used(h)))return {ok:false,message:h.manufactured?'新孔與已鑽孔重疊或留邊不足，請換位置或換板。':'安裝特徵會占用已固定或已連接的格孔，請先解除或換位置。'};parked.push(h);}else available.push(h);}
  host.holes=available;if(parked.length)host.standardBlank.mountHoles=parked;else delete host.standardBlank.mountHoles;
  reports.push({hostId:host.id,available:available.length,occupied:parked.length});
 }
 for(const out of comps.filter(isOutputBlank)){
  if(comps.some(c=>c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode)&&c.a?.componentId===out.id))return {ok:false,message:'軸接頭輸出板請先改為一般板材，再安裝固定環。'};
  const pool=[...(out.holes || []),...(out.standardBlank.mountHoles || [])].sort((a,b)=>a.v-b.v||a.u-b.u),L=source.params[out.lenParam],active=out.isInput&&(['mg995','tt'].includes(out.motorType || 'tt')||out.motorType==='n20'&&fabrication.drive?.n20Spec===1),g=inspectLinkExport({...out,holes:[]},L,{...fabrication.export,drive:fabrication.drive}),special=g.holes.filter(h=>/^(MG995_HORN|TT_HUB|N20_HUB)/.test(h.layer));
  const direct=(out.motorType || 'tt')==='tt'&&out.ttOutput==='shaft',cuts=g.cutouts.filter(c=>c.layer==='TT_SHAFT_FLAT');
  const screws=special.filter(h=>/^(MG995_HORN|TT_HUB|N20_HUB)_SCREW$/.test(h.layer)).length;if(active&&!direct&&screws<2)return {ok:false,message:'輸出板至少需要2顆有效軸接頭固定螺絲，請調整板寬或孔規格。'};
  const occupied=(p,r)=>special.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<r+q.r+1-1e-6)||cuts.some(c=>inside(p,c.points)||edge(p,c.points)<r+1-1e-6);
  const available=[],parked=[],seen={},used=h=>usedPoint(comps,physicalModules,out,h,source.params,seen);
  if(comps.some(c=>c.type==='syringe'&&['a','b'].some(k=>c[k]?.componentId===out.id&&occupied({x:c[k].u,y:c[k].v},1.6))))return {ok:false,message:'軸接頭孔會占用針筒接合位置，請換接法。'};
  for(const h of pool){if(occupied({x:h.u,y:h.v},(h.diameter || 3.2)/2)){if(h.manufactured||h.type==='fixed'||used(h))return {ok:false,message:'軸接頭孔會占用已固定或已連接格孔，請先解除或換接法。'};parked.push(h);}else available.push(h);}
  out.holes=available;if(parked.length)out.standardBlank.mountHoles=parked;else delete out.standardBlank.mountHoles;
  const full=inspectLinkExport(out,L,{...fabrication.export,drive:fabrication.drive}),ring=full.outlines[0];for(let i=0;i<full.holes.length;i++){const h=full.holes[i];if(!inside(h,ring)||edge(h,ring)<h.r+1-1e-6||full.holes.slice(i+1).some(q=>Math.hypot(h.x-q.x,h.y-q.y)<h.r+q.r+1-1e-6))return {ok:false,message:'輸出板工作孔／軸接頭孔重疊或材料不足1 mm，請加長、加寬或修正孔規格。'};}
  for(let i=0;i<full.cutouts.length;i++){const r=full.cutouts[i].points;if(r.some(p=>!inside(p,ring)||edge(p,ring)<1-1e-6)||full.holes.some(h=>inside(h,r)||edge(h,r)<h.r+1-1e-6)||full.cutouts.slice(i+1).some(c=>ringDistance(r,c.points)<1-1e-6))return {ok:false,message:'輸出板扁軸孔與孔／槽重疊或材料不足1 mm，請調整板材或孔規格。'};}
  reports.push({outputId:out.id,available:available.length,occupied:parked.length,effectiveScrews:screws});
 }
 for(const out of comps.filter(isDrivenPlate)){
  const pool=[...(out.holes || []),...(out.standardBlank.mountHoles || [])].sort((a,b)=>a.v-b.v||a.u-b.u);
  const pts=[out.p1,out.p2,out.p3],active=['mg995','tt'].includes(out.motorType || 'tt')||out.motorType==='n20'&&fabrication.drive?.n20Spec===1;
  const bare={...out,holes:[],standardBlank:{...out.standardBlank,mountHoles:pool}};
  const g=inspectPlateExport(bare,pts,{...fabrication.export,drive:fabrication.drive}),ring=g.outlines[0];
  const special=g.holes.filter(h=>/^(MG995_HORN|TT_HUB|N20_HUB)/.test(h.layer)),cuts=g.cutouts.filter(c=>c.layer==='TT_SHAFT_FLAT');
  const direct=(out.motorType || 'tt')==='tt'&&out.ttOutput==='shaft',screws=special.filter(h=>/^(MG995_HORN|TT_HUB|N20_HUB)_SCREW$/.test(h.layer)).length;
  if(active&&!direct&&screws<2)return {ok:false,message:'輸出板至少需要2顆有效軸接頭固定螺絲，請調整板材或孔規格。'};
  for(const h of special)if(!inside(h,ring)||edge(h,ring)<h.r+1-1e-6)return {ok:false,message:'軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。'};
  for(const c of cuts)if(c.points.some(p=>!inside(p,ring)||edge(p,ring)<1-1e-6))return {ok:false,message:'輸出板扁軸孔超出板材或留邊不足1 mm，請加大板材或移入軸心。'};
  const occupied=(p,r)=>special.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<r+q.r+1-1e-6)||cuts.some(c=>inside(p,c.points)||edge(p,c.points)<r+1-1e-6);
  const centerId=out.motorMount?.center,available=[],parked=[],seen={},used=h=>usedPoint(comps,physicalModules,out,h,source.params,seen);
  for(const k of pointKeysFor(out))if(out[k]&&out[k].id!==centerId&&occupied(out[k],1.6))return {ok:false,message:'軸接頭孔占用板材主孔，請加大板材或換軸心孔。'};
  for(const h of pool){const w=holeWorld(out,h);if(occupied(w,(h.diameter || 3.2)/2)){if(h.id!==centerId&&(h.manufactured||h.type==='fixed'||used(h)))return {ok:false,message:'軸接頭孔會占用已固定或已連接格孔，請先解除或換位置。'};parked.push(h);}else available.push(h);}
  out.holes=available;if(parked.length)out.standardBlank.mountHoles=parked;else delete out.standardBlank.mountHoles;
  reports.push({outputId:out.id,available:available.length,occupied:parked.length,effectiveScrews:screws});
 }
 return {ok:true,comps,reports,issues};
}

import {inspectGearExport} from './exporters.js';
import {actuatorMountSettings} from './fabrication-profile.js';
import {pointKeysFor} from './part-types.js';
import {syringeAttachmentHole} from '../core/syringe.js';
/** Compare fabrication interfaces in part-local coordinates, never screen or animation coordinates.
 * Existing geometry producers remain the authority; this module owns only the edit decision.
 */
import {buildPartGeometryCatalog} from './part-geometry.js';
import {readConnectionDescriptor} from './connection-descriptor.js';
import {buildMotorMounts,buildMotorExportMounts} from './motor-mounts.js';
import {motorPointIds,pointCoords,frameNodeIds,sliderMountInfo,isHiddenSliderRailPoint} from './model.js';
import {motorTypeAt} from './motor-tools.js';
import {motorRecords} from './motor-roles.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';
import {prepareConnectionWork} from './connection-work.js';

const work=s=>({...s,comps:s.comps||[],modules:s.modules||[],params:s.params||s.topo?.params||{},fabrication:s.fabrication||FABRICATION_DEFAULTS});
function interfaces(s){
  const motorOf=new Map(motorRecords(s.comps).map(r=>[r.ownerId,r])),result=new Map(),add=(id,label,parts)=>{const r={id,label,parts:parts.filter(Boolean)};result.set(id,r);return r;};
  for(const c of s.comps){
    if(c.type==='syringe'&&['fixed-axis','pivot'].includes(c.mountMode))add(`syringe:${c.id}`,'針筒固定環',[c.a?.componentId,c.b?.componentId,'frame']);
    const rec=motorOf.get(c.id),center=rec?.centerId;
    // A motor keeps its identity when the user chooses a different output body.
    const motor=rec?.sources.motor==='default'?undefined:rec?.motor;
    if(center&&((c.type==='bar'||c.type==='triangle')&&c.isInput||['gear','pulley'].includes(c.type)))add(`motor:${c.moduleId||'#root'}:${motor||center}`,'馬達固定座',[c.id,c.motorMount?.frameBody||c.motorCarrier||'frame',c.moduleId?`${c.moduleId}-frame`:null]);
    if(c.type==='rack'&&c.framePins?.length)add(`rack:${c.id}`,'齒條導銷',[c.id,'frame',c.moduleId?`${c.moduleId}-frame`:null]);
    if(c.type==='gear')for(const other of s.comps.filter(o=>['bar','triangle'].includes(o.type))){
      const ids=pointKeysFor(other).map(k=>other[k]?.id);
      if(ids.includes(c.p1.id)&&ids.includes(c.p2.id))add(`gear:${c.id}:${other.id}`,'齒輪與桿件兩孔',[c.id,other.id]).pointIds=[c.p1.id,c.p2.id];
    }
  }
  for(const m of s.modules){
    if(!m.mount)continue;
    const d=readConnectionDescriptor({...s,childId:m.id});
    const part=endpoint=>endpoint?.partId==='frame'?`${endpoint.moduleId}-frame`:endpoint?.partId;
    add(`connection:${m.id}`,m.mount.face?.selection?.fastener?'榫槽接合':'板件接合',[part(d.host),part(d.child)]);
  }
  return result;
}
function catalog(s){
  s=structuredClone(s);
  s.modules=prepareConnectionWork(s.comps,s.modules,{...(s.topo||{}),params:s.params},{exportSettings:s.fabrication.export||{},stockMm:s.fabrication.cnc?.stockThicknessMm||3}).modules;
  const pts=pointCoords(s.comps),motorIds=new Set(motorPointIds(s.comps)),type=id=>motorTypeAt(s.comps,id);
  const planned=buildMotorMounts({motorIds,groundIds:frameNodeIds(s.comps),staticPoints:pts,comps:s.comps,compiledSteps:[],sliderMountInfo:id=>sliderMountInfo(s.comps,id),isHiddenSliderRailPoint:id=>isHiddenSliderRailPoint(s.comps,id),motorTypeForCenter:type});
  const mounts=buildMotorExportMounts({comps:s.comps,pts,motorCenterIds:motorIds,motorMounts:planned,typeForCenter:type,ttSettings:s.fabrication.ttMount,n20Settings:actuatorMountSettings(s.fabrication,'n20'),mg995Settings:s.fabrication.mg995Mount});
  return buildPartGeometryCatalog({...s,mounts});
}
function partFor(catalog,id){
  return catalog.parts[id] || Object.values(catalog.parts).find(p=>p.sourceIds.includes(id)) || Object.values(catalog.parts).find(p=>p.binding.framePointIds&&(id==='frame'?!p.moduleId:id===`${p.moduleId}-frame`)) || (id.endsWith('-frame')&&catalog.parts.frame?.sourceModuleIds?.includes(id.slice(0,-6))?catalog.parts.frame:null);
}
function footprint(part,s,relation,catalog){
  let local=p=>({x:p.x,y:p.y});
  if(['frame','module-frame'].includes(part.binding.kind)||part.binding.framePointIds){
    const nodes=s.comps.filter(c=>part.moduleId==null?!c.moduleId:c.moduleId===part.moduleId).flatMap(c=>pointKeysFor(c).map(k=>c[k])).filter(p=>p&&['fixed','motor'].includes(p.type));
    const owned=new Set(s.comps.filter(c=>c.frameHole).map(c=>c.p1.id));
    const unique=[...new Map(nodes.filter(p=>!owned.has(p.id)).map(p=>[p.id,p])).values()].sort((a,b)=>a.id.localeCompare(b.id));
    const a=unique[0],b=unique.find(p=>a&&Math.hypot(p.x-a.x,p.y-a.y)>.001);
    if(a){const angle=b?Math.atan2(b.y-a.y,b.x-a.x):0,c=Math.cos(angle),t=Math.sin(angle);
      const host=part.binding.framePointIds&&s.comps.find(c=>c.id===part.id),h=host?Math.atan2(host.p2.y-host.p1.y,host.p2.x-host.p1.x):0;
      local=p=>{if(host)p={x:host.p1.x+p.x*Math.cos(h)-p.y*Math.sin(h),y:host.p1.y+p.x*Math.sin(h)+p.y*Math.cos(h)};return {x:(p.x-a.x)*c+(p.y-a.y)*t,y:-(p.x-a.x)*t+(p.y-a.y)*c};};}
  }
  // A tenon slot is the panel's own shape, rebuilt together with its tenon; it is not a mounting hole.
  let holes=part.holes.filter(h=>!String(h.id).startsWith('rack-tool-')),cutouts=part.cutouts.filter(c=>c.layer!=='PANEL_SLOT');
  if(relation.id.startsWith('syringe:')){
    const prefix=`${relation.id.slice(8)}_clamp_`;
    holes=holes.filter(h=>h.id?.startsWith(prefix)||h.mountIds?.some(id=>id.startsWith(prefix)));cutouts=[];
  }else if(relation.id.startsWith('motor:')){
    const motorFeature=f=>/^(TT_|MG995_|N20_)/.test(f.layer||f.purpose||'');
    holes=holes.filter(motorFeature);cutouts=cutouts.filter(motorFeature);
    // Shaft at p2: measure from it.
    const o=s.comps.find(c=>c.id===part.id),dx=o?.isInput&&o.p2?.id===motorRecords(s.comps).find(r=>r.ownerId===o.id)?.centerId?Number(s.params[o.lenParam])||0:0;
    if(dx){const f=local;local=p=>({...f(p),x:f(p).x-dx});}
  }else if(relation.pointIds){
    // Only the paired mounting holes; changing a jaw tip is not a mounting edit.
    if(part.binding.kind==='gear')holes=holes.filter(h=>h.layer==='PIN_HOLE'||Math.hypot(h.x,h.y)<.01);
    else{
      const points=catalog.homePoints,a=points[part.binding.pointIds?.[0]],b=points[part.binding.pointIds?.[1]];
      if(a&&b){const angle=Math.atan2(b.y-a.y,b.x-a.x),cs=Math.cos(angle),sn=Math.sin(angle);
        const targets=relation.pointIds.map(id=>points[id]).filter(Boolean).map(p=>({x:(p.x-a.x)*cs+(p.y-a.y)*sn,y:-(p.x-a.x)*sn+(p.y-a.y)*cs}));
        holes=holes.filter(h=>targets.some(p=>Math.hypot(h.x-p.x,h.y-p.y)<.01));
      }
    }
    cutouts=cutouts.filter(c=>c.layer==='TT_SHAFT_FLAT');
  }
  return {holes:holes.map(h=>({...local(h),r:h.r})),cutouts:cutouts.map(c=>c.points.map(local))};
}
const near=(a,b)=>Math.abs(a-b)<=.01;
function same(a,b){
  if(typeof a==='number'&&typeof b==='number')return near(a,b);
  if(Array.isArray(a))return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i]));
  if(a&&typeof a==='object')return b&&Object.keys(a).every(k=>same(a[k],b[k]));
  return a===b;
}
/** Legacy files use their currently saved geometry as the approved baseline. No new saved format. */
export function inspectMountingChange(before,after){
  const a=work(before),b=work(after),old=interfaces(a),next=interfaces(b),relations=[...old.values()].filter(r=>next.has(r.id));
  for (const gear of b.comps.filter(c => c.type === 'gear' && c.holes?.length)) {
    const holes = inspectGearExport(gear, b.params, {...b.fabrication.export,drive:b.fabrication.drive}, b.comps).holes;
    const root = b.params[gear.radiusParam] * (1 - 2.5 / gear.teeth);
    for (const h of holes.filter(h => h.layer === 'MOUNT_HOLE')) {
      const nearEdge = Math.hypot(h.x,h.y) + h.r + 1.6 > root;
      const overlap = holes.some(p => p !== h && Math.hypot(h.x-p.x,h.y-p.y) < h.r+p.r+1);
      if (nearEdge || overlap) return {ok:false, changes:[], issues:[nearEdge ? '連桿固定孔太靠近齒根，請增加齒數或模數。' : '連桿固定孔與其他安裝孔太近。']};
    }
  }
  if(!relations.length)return {ok:true,changes:[]};
  const ca=catalog(a),cb=catalog(b),changes=[],issues=[];
  for(const r of relations){
    const n=next.get(r.id),ids=new Set([...r.parts,...n.parts]);
    const changed=[];
    for(const id of ids){
      const p=partFor(ca,id),q=partFor(cb,id);
      // The same drilling moves from the automatic frame record to the union.
      // Compare that physical interface once via 'frame', not again via its bar.
      if(r.id.startsWith('syringe:')&&id!=='frame'&&!id.endsWith('-frame')&&(p?.binding.framePointIds||q?.binding.framePointIds))continue;
      if(p&&!q){const reason=cb.diagnostics.find(d=>d.reason&&d.sourceIds?.some(id=>p.sourceIds.includes(id)))?.reason;issues.push(`${r.label}：${reason||`${id} 的加工幾何無法核對，請返回調整。`}`);continue;}
      if(p&&q&&!same(footprint(p,a,r,ca),footprint(q,b,n,cb)))changed.push(id);
    }
    const syringeId=r.id.startsWith('syringe:')?r.id.slice(8):null;
    const beforeOutput=a.comps.find(c=>c.id===syringeId)?.b,afterOutput=b.comps.find(c=>c.id===syringeId)?.b;
    const beforeOwner=a.comps.find(c=>c.id===beforeOutput?.componentId),afterOwner=b.comps.find(c=>c.id===afterOutput?.componentId);
    // Resizing a bar keeps the same second end joint; it does not redrill the clamp.
    const followsEnd=beforeOwner?.type==='bar'&&afterOwner?.id===beforeOwner.id&&
      syringeAttachmentHole(beforeOwner,a.params,beforeOutput)?.key==='p2'&&
      syringeAttachmentHole(afterOwner,b.params,afterOutput)?.key==='p2'&&beforeOwner.p2.id===afterOwner.p2.id;
    const outputChanged=syringeId&&!same(beforeOutput,afterOutput)&&!followsEnd;
    if(changed.length||outputChanged||!same(r.parts,n.parts)){const count=c=>c?.holes.filter(h=>/^(MG995_HORN|TT_HUB|N20_HUB)_SCREW$/.test(h.layer)).length || 0,oldOutput=Object.values(ca.parts).find(p=>p.sourceIds.some(id=>a.comps.some(c=>c.id===id&&c.standardBlank?.rearMm!==undefined))&&r.parts.includes(p.id)),newOutput=oldOutput&&partFor(cb,oldOutput.id),detail=oldOutput&&newOutput&&count(oldOutput)!==count(newOutput)?`軸接頭有效固定螺絲 ${count(oldOutput)}→${count(newOutput)} 顆` : '';changes.push({id:r.id,label:detail||r.label,parts:changed.length?changed:[...ids]});}
  }
  return {ok:!issues.length,changes,issues:[...new Set(issues)]};
}

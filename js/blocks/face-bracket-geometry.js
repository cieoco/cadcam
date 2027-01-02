/** Face-mounted bracket and paired drilling geometry in host/child XY frames. */
import { makeBracket } from './bracket-maker.js';
import { bracketLayout } from './bracket-layout.js';
import { metalBracketSpec, bracketSpecIssue } from './bracket-spec.js';
import { buildBracketInstance, transformBracketInstance, BRACKET_GEOMETRY_VERSION } from './bracket-physical.js';

export const FACE_CONTACT_TOLERANCE_MM = 1e-6;
const faceSpec = spec => ({ ...spec, width:spec.widthMm, hostLeg:spec.longLegMm, childLeg:spec.shortLegMm, hostHole:spec.hostHoleMm, childHole:spec.childHoleMm, diameter:spec.plateHoleDiameterMm, web:spec.webMm });

export const FACE_BRACKET_SPEC = Object.freeze(faceSpec(metalBracketSpec()));
export function normalizeBracketSelection(raw) {
  if (!raw || raw.enabled !== true || !raw.offsets || typeof raw.offsets !== 'object') return null;
  const offsets = {};
  for (const key of ['L1', 'R1', 'L2']) {
    const v = raw.offsets[key] ?? 0;
    if (!Number.isFinite(v) || Math.abs(v) > 10000) return null;
    offsets[key] = v;
  }
  const childPart = raw.childPart ?? 'frame';
  if (typeof childPart !== 'string' || !/^[\w.-]+$/.test(childPart)) return null;
  const angle=raw.angle===undefined?90:raw.angle;
  if (!Number.isInteger(angle)||angle<30||angle>150) return null;
  return { enabled: true, offsets, childPart, ...(angle!==90?{angle}:{}), ...(raw.fitToEdge===true?{fitToEdge:true}:{}) };
}
const add = (a,b) => ({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const mul = (a,k) => ({x:a.x*k,y:a.y*k,z:a.z*k});
const dot = (a,b) => a.x*b.x+a.y*b.y+a.z*b.z;
const inside = (p, ring) => {
  let hit = false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[i],b=ring[j];
    if ((a.y>p.y)!==(b.y>p.y) && p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) hit=!hit;
  }
  return hit;
};
const edgeDistance = (p,ring) => Math.min(...ring.map((a,i) => {
  const b=ring[(i+1)%ring.length],dx=b.x-a.x,dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}));
function holeReason(surface,p,others=[],K=FACE_BRACKET_SPEC) {
  const margin=K.diameter/2+K.web;
  if (!(surface.outlines || []).some(r => inside(p,r) && edgeDistance(p,r)>=margin-1e-7)) return '孔位超出材料或離邊太近';
  if ((surface.cutouts || []).some(c => inside(p,c.points) || edgeDistance(p,c.points)<margin)) return '孔位碰到槽口';
  if ([...(surface.holes || []),...others].some(h => Math.hypot(p.x-h.x,p.y-h.y)<(h.r || K.diameter/2)+margin)) return '孔位太靠近既有孔';
  return '';
}
// Check the whole footprint, including concave edges, instead of only its corners.
function footprintFits(surface, corner, along, across, length, toLocal, K=FACE_BRACKET_SPEC) {
  for (let u=-K.width/2;u<=K.width/2+.01;u+=.5) for (let v=0;v<=length;v+=.5) {
    const p=toLocal(add(corner,add(mul(along,u),mul(across,v))));
    if (!(surface.outlines || []).some(r => inside(p,r) || edgeDistance(p,r)<1e-7) ||
        (surface.cutouts || []).some(c => inside(p,c.points))) return false;
  }
  return true;
}

/** Uses actual stock planes. Returns invalid candidates for red UI markers; never exports partial drilling. */
export function planFaceBrackets(host, child, transform, offsets={}, allowReverse=true, options={}) {
  const fail=reason=>({ok:false,reason,brackets:[],hostHoles:[],childHoles:[]});
  if (!host?.box || !child?.box || !transform?.rotation || !transform?.translation) return fail('缺少接合板資料');
  const R=transform.rotation,T=transform.translation,angle=transform.selection?.brackets?.angle;
  let K=faceSpec(metalBracketSpec(options.joint));
  const t=(angle||90)*Math.PI/180, c=Math.cos(t), s=Math.sin(t);
  const setback=angle?Math.max(0,-c/s)*(child.box.max.z-child.box.min.z):0;
  if(angle){
    // 鈍角時，外側螺絲頭也會朝母面伸出。預留頭高 2、半徑 2.75 及 0.25 mm 餘量。
    const headClearance=3+2*Math.max(0,-c/s);
    const facePrint={angle,along:1,seatMm:setback+Math.max(0,headClearance-4)};
    const made=makeBracket(facePrint);
    if(!made.ok)return fail(made.reason);
    const {length,width}=made.section, bore=made.holes[0];
    K=faceSpec({facePrint,section:made.section,label:`列印角碼 ${angle}°`,threaded:false,
      widthMm:width,thicknessMm:made.wallMm,longLegMm:length,shortLegMm:length,holeEndMm:length-bore.center[1],
      hostHoleMm:bore.center[1],childHoleMm:bore.center[1],plateHoleDiameterMm:bore.diameter,webMm:2});
  }
  const connectionId=options.connectionId || `connection:${child.moduleId || 'preview'}`;
  const roles=options.roles || ['host','child'];
  const specIssue=bracketSpecIssue(K);
  if(specIssue)return fail(specIssue);
  if (![...R.flat(),...Object.values(T)].every(Number.isFinite)) return fail('接合座標無效');
  const normal={x:R[0][2],y:R[1][2],z:R[2][2]};
  const direction=transform.selection?.hostFace==='bottom'?-1:1;
  if (angle && Math.abs(normal.z-direction*c)>FACE_CONTACT_TOLERANCE_MM) return fail('夾角與接合姿態不符');
  if (!angle && Math.abs(normal.z)>FACE_CONTACT_TOLERANCE_MM) return fail('兩塊板不是直角，不能使用此角碼');
  const world=p=>add({x:dot({x:R[0][0],y:R[0][1],z:R[0][2]},p),y:dot({x:R[1][0],y:R[1][1],z:R[1][2]},p),z:dot({x:R[2][0],y:R[2][1],z:R[2][2]},p)},T);
  const local=p=>{const q=add(p,mul(T,-1));return {x:R[0][0]*q.x+R[1][0]*q.y+R[2][0]*q.z,y:R[0][1]*q.x+R[1][1]*q.y+R[2][1]*q.z,z:R[0][2]*q.x+R[1][2]*q.y+R[2][2]*q.z};};
  const along=angle?{x:-direction*normal.y/s,y:direction*normal.x/s,z:0}:{x:-normal.y,y:normal.x,z:0};
  const hostPts=host.outlines.flat().map(p=>({...p,z:0}));
  const childPts=child.outlines.flat().map(p=>world({...p,z:angle?(c<0?child.box.max.z:child.box.min.z):0}));
  const lo=Math.max(Math.min(...hostPts.map(p=>dot(p,along))),Math.min(...childPts.map(p=>dot(p,along))));
  const hi=Math.min(Math.max(...hostPts.map(p=>dot(p,along))),Math.max(...childPts.map(p=>dot(p,along))));
  const slots=bracketLayout(hi-lo,offsets,K.width);
  if (!slots.length) return {...fail('接合區太小，或角碼偏移超出可用範圍'),span:hi-lo};
  const minZ=Math.min(...childPts.map(p=>p.z)),maxZ=Math.max(...childPts.map(p=>p.z));
  const sign=Math.abs(minZ-host.box.max.z)<=FACE_CONTACT_TOLERANCE_MM ? 1 : Math.abs(maxZ-host.box.min.z)<=FACE_CONTACT_TOLERANCE_MM ? -1 : 0;
  if (angle && sign!==direction) return fail('子板邊緣未貼齊指定母面');
  if (!sign) {
    if (allowReverse && !angle) {
      const rotation=R[0].map((_,i)=>R.map(row=>row[i]));
      const translation=local({x:0,y:0,z:0});
      const reverse=planFaceBrackets(child,host,{rotation,translation},offsets,false,{...options,connectionId,roles:[roles[1],roles[0]]});
      if(reverse.brackets.length) {
        const physical=reverse.physical.map(b=>transformBracketInstance({...b,wings:[...b.wings].reverse()},world,v=>({x:R[0][0]*v.x+R[0][1]*v.y+R[0][2]*v.z,y:R[1][0]*v.x+R[1][1]*v.y+R[1][2]*v.z,z:R[2][0]*v.x+R[2][1]*v.y+R[2][2]*v.z})));
        const holes=role=>reverse.ok?physical.flatMap(b=>b.wings.filter(w=>w.role===role).map(w=>({...w.plateHole,...w.plateHole.local,r:K.diameter/2}))):[];
        return {...reverse,physical,hostHoles:holes(roles[0]),childHoles:holes(roles[1]),
          brackets:reverse.brackets.map(b=>({...b,corner:world(b.corner),
            hostHole:b.childHole,childHole:b.hostHole,childHoleWorld:world(b.hostHole),
            wings:[...b.wings].reverse().map(r=>r.map(world))}))};
      }
    }
    return fail('兩板未貼齊或互相穿入；請調整接合位置與間距');
  }
  const z=sign>0?host.box.max.z:host.box.min.z, up={x:0,y:0,z:sign};
  const hostHoles=[],childHoles=[],brackets=[],physical=[];
  // At an outside seam one flange would hang in mid-air. All slots may
  // face inwards when their actual contact footprints and spacing allow it.
  const projections=hostPts.map(p=>dot(p,normal));
  const boundarySide=angle?1:options.fitToEdge && [-1,1].find(side=>{
    const z=side>0?child.box.max.z:child.box.min.z;
    const limit=side>0?Math.max(...projections):Math.min(...projections);
    return Math.abs(dot(world({x:0,y:0,z}),normal)-limit)<FACE_CONTACT_TOLERANCE_MM;
  });
  for(const slot of (angle&&slots.length===3?[slots[0],slots[2]]:slots)) {
    // A single narrow-seam bracket has no staggered neighbours. Use the side
    // whose complete contact faces and holes fit; keep the ordinary checks.
    let chosen;
    for(const side of boundarySide?[-boundarySide]:slots.length===1?[slot.side,-slot.side]:[slot.side]) {
    const cz=side>0?child.box.max.z:child.box.min.z;
    const plane=world({x:0,y:0,z:cz}), childNormal=mul(normal,side);
    const outward=angle?{x:-normal.x/s,y:-normal.y/s,z:0}:childNormal;
    const run=angle?add(mul(outward,c),mul(up,s)):up;
    const base=angle?mul(outward,(dot(normal,plane)-normal.z*z)/-s):mul(normal,dot(normal,plane));
    const corner=add(add(base,mul(along,(lo+hi)/2+slot.at)),{x:0,y:0,z});
    const entity=buildBracketInstance({connectionId,slotId:slot.id,corner,seamAxis:along,spec:K,wings:[
      {role:roles[0],partId:host.compId || host.framePartId || 'frame',runAxis:outward,contactNormal:up,lengthMm:K.hostLeg,holeOffsetMm:K.hostHole,plateThicknessMm:host.box.max.z-host.box.min.z},
      {role:roles[1],partId:child.compId || child.framePartId || (child.moduleId?`${child.moduleId}-frame`:'frame'),runAxis:run,contactNormal:childNormal,lengthMm:K.childLeg,holeOffsetMm:K.childHole,plateThicknessMm:child.box.max.z-child.box.min.z,plateToLocal:{rotation:R[0].map((_,i)=>R.map(row=>row[i])),translation:local({x:0,y:0,z:0})}}
    ]});
    const [hw,cw]=entity.wings, hp=hw.plateHole.local, cp=cw.plateHole.local;
    let reason=holeReason(host,hp,hostHoles,K) || holeReason(child,cp,childHoles,K);
    if (!reason && boundarySide && brackets.some(b=>Math.abs(dot(b.corner,along)-dot(corner,along))<K.width+3)) reason='角碼偏移後的間距不足';
    if (!reason && (!footprintFits(host,corner,along,outward,K.hostLeg,p=>p,K) || !footprintFits(child,add(corner,mul(run,setback)),along,run,K.childLeg-setback,local,K))) reason='角碼底面超出材料或碰到槽口';
    if(!chosen||!reason)chosen={entity,side,corner,hp,cp,reason};
    if(!reason)break;
    }
    const {entity,side,corner,hp,cp,reason}=chosen,[hw,cw]=entity.wings;
    physical.push(entity);
    brackets.push({id:slot.id,physicalId:entity.id,side,corner,hostHole:hp,childHole:cp,childHoleWorld:cw.plateHole.center,wings:entity.wings.map(w=>w.contact.ring),reason});
    const drilling=w=>({...w.plateHole,...w.plateHole.local,r:K.diameter/2});
    hostHoles.push(drilling(hw)); childHoles.push(drilling(cw));
  }
  const invalid=brackets.find(b=>b.reason);
  return {span:hi-lo,boundarySide,spec:K,geometryVersion:BRACKET_GEOMETRY_VERSION,physical,ok:!invalid,reason:invalid?`${invalid.id}：${invalid.reason}`:'',brackets,hostHoles:invalid?[]:hostHoles,childHoles:invalid?[]:childHoles};
}

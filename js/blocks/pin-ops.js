import {pinPoints as rigidPinPoints} from '../core/pin-lock.js';
import {makePinLock} from './pin-lock-plan.js';
import {pointKeysFor} from './part-types.js';
import {freezeDisplayedPose} from './pose-freeze.js';
import {planFirstGearPin} from './gear-first-pin.js';
import {gearPivotRotation} from './gear-pin-connection.js';
import {rotateGearPinnedMember} from './gear-pin-preview.js';
import {planGearPinConnection} from './gear-pin-plans.js';
import {pointCoords,previewPointConnection} from './model.js';
import {connectionModule} from './assembly.js';
import {compileTopology} from '../core/topology.js';
import {solveTopology} from '../multilink/solver.js';
const pinPoints=c=>c.type==='slider'?[c.p3].filter(Boolean):rigidPinPoints(c);
const fail=message=>({ok:false,message});
const supported=c=>c.wheelWidthMm===undefined&&['bar','triangle','gear','anchor','slider'].includes(c.type);
const records=comps=>comps.flatMap(c=>(c.pinLocks||[]).map(lock=>({owner:c,lock})));
const pair=(r,a,b,at)=>r.lock.at===at&&((r.owner.id===a&&r.lock.with===b)||(r.owner.id===b&&r.lock.with===a));
const motorAt=(comps,at)=>comps.some(c=>c.type==='motor'&&c.p1?.id===at||c.motorMount?.center===at||['p1','p2'].some(k=>c[k]?.id===at&&c[k].physicalMotor));
export {supported as pinPartSupported,motorAt as motorPinAt};
const result=(work,comps,message)=>({ok:true,comps,params:{...work.params},message,clearSelection:false});
export function pinPairs(work,at){
 const owners=work.comps.filter(c=>supported(c)&&pinPoints(c).some(p=>p.id===at)),out=[],locks=records(work.comps);
 for(let i=0;i<owners.length;i++)for(let j=i+1;j<owners.length;j++){
  const a=owners[i],b=owners[j];out.push({ownerId:a.id,otherId:b.id,at,locked:locks.some(r=>pair(r,a.id,b.id,at)),limited:pinPoints(a).some(p=>p.id!==at&&pinPoints(b).some(q=>q.id===p.id)),motor:motorAt([a,b],at)});
 }
 return out;
}
export function planPinLock(work,{ownerId,otherId,at}){
 if(records(work.comps).some(r=>pair(r,ownerId,otherId,at)))return {ok:true,unchanged:true};
 const used=new Set(records(work.comps).map(r=>r.lock.id));let n=Number(work.counter)||1;while(used.has('PinLock'+n))n++;
 const r=makePinLock(work.comps,{ownerId,otherId,at,id:'PinLock'+n},work.points||{},work.params);if(!r.ok)return r;
 return result(work,r.comps,'已鎖固這兩件的插銷；相對方向固定，零件仍分開，可改回可轉。');
}
export function planPinUnlock(work,{ownerId,otherId,at}){
 const found=records(work.comps).filter(r=>pair(r,ownerId,otherId,at));if(!found.length)return {ok:true,unchanged:true};
 const comps=structuredClone(work.comps);freezeDisplayedPose(comps,ownerId,work.points||{});
 for(const c of comps)if(c.pinLocks){c.pinLocks=c.pinLocks.filter(lock=>!found.some(r=>r.owner.id===c.id&&r.lock.id===lock.id));if(!c.pinLocks.length)delete c.pinLocks;}
 return result(work,comps,'已改為可轉插銷；共用孔與其他插銷保留。');
}
export function planUnpin(work,{ownerId,otherId,at}){
 const owner=work.comps.find(c=>c.id===ownerId),other=work.comps.find(c=>c.id===otherId);
 if(!owner||!other||!pinPoints(owner).some(p=>p.id===at)||!pinPoints(other).some(p=>p.id===at))return fail('這兩件沒有共用所選孔。');
 if(owner.type==='anchor')return fail('請拔除積木端的插銷，支點本身保留。');
 if(motorAt(work.comps,at))return fail('這是動力輸出軸，請沿原馬達安裝流程解除。');
 if(owner.barFusion||owner.barFusionRoot||owner.boxPanel||owner.fusedWith)return fail('請先解除合成或盒體安裝，再拔除此零件的插銷。');
 const comps=structuredClone(work.comps);freezeDisplayedPose(comps,ownerId,work.points||{});
 const target=comps.find(c=>c.id===ownerId),ids=new Set(comps.flatMap(pinPoints).map(p=>p.id));let fresh=ownerId+'.unpin',n=1;while(ids.has(fresh))fresh=ownerId+'.unpin'+n++;
 for(const k of pointKeysFor(target))if(target[k]?.id===at){target[k].id=fresh;target[k].type='floating';}
 for(const h of target.holes||[])if(h.id===at){h.id=fresh;h.type='floating';}
 for(const c of comps)if(c.pinLocks){c.pinLocks=c.pinLocks.filter(r=>r.at!==at||c.id!==ownerId&&r.with!==ownerId);if(!c.pinLocks.length)delete c.pinLocks;}
 return result(work,comps,'已拔除所選零件在這個孔的插銷；其他零件、孔距與其餘連接保留。');
}
/**
 * 曲柄滑塊閉環：桿件一端已有插銷，另一端要接到第二個孔，其中一端是滑塊工作孔。滑塊沿軌道移到使桿長成立的位置，
 * 桿件剛體平移／旋轉到兩孔；兩個交點取最接近滑塊目前位置者，只在允許行程內。找不到就不改作品。
 * 正向：已接固定孔（如舵臂尖端），另一端接滑塊。反向（reverse）：已接在滑塊上，另一端接固定孔 fixedEnd。
 */
function planSliderClosure(work,comps,positions,{owner,ownerId,other,from,to,pivotId,start,reverse=false,fixedEnd}){
 const at=p=>positions[p.id]||p,joint=at(pinPoints(owner).find(p=>p.id===pivotId)||{id:pivotId}),L=Math.hypot(start.x-joint.x,start.y-joint.y);
 const center=reverse?fixedEnd:joint;   // 滑塊點要落在以 center 為圓心、半徑 L 的圓上
 const base=at(other.baseEnd==='p2'?other.p2:other.p1),end=at(other.baseEnd==='p2'?other.p1:other.p2),rail=Math.hypot(end.x-base.x,end.y-base.y);
 if(!(L>1e-6)||!(rail>1e-6))return fail('滑軌或桿件長度無效，原連接保留。');
 const d={x:(end.x-base.x)/rail,y:(end.y-base.y)/rail},w={x:base.x-center.x,y:base.y-center.y},B=w.x*d.x+w.y*d.y,disc=B*B-(w.x*w.x+w.y*w.y-L*L);
 const lo=Math.max(0,Number(other.travelStart) || 0),hi=Math.min(rail,Number.isFinite(Number(other.travelEnd))?Number(other.travelEnd):rail);
 const now=at(other.p3),cur=(now.x-base.x)*d.x+(now.y-base.y)*d.y;
 const ts=disc<0?[]:[-B-Math.sqrt(disc),-B+Math.sqrt(disc)].filter(t=>t>=lo-1e-6&&t<=hi+1e-6).sort((a,b)=>Math.abs(a-cur)-Math.abs(b-cur));
 if(!ts.length)return fail(`桿長 ${Math.round(L*10)/10} mm 搆不到滑軌允許行程（${Math.round(lo*10)/10}～${Math.round(hi*10)/10} mm）；請改桿長、行程或改接其他孔。原連接保留。`);
 const t=Math.min(hi,Math.max(lo,ts[0])),slide={x:base.x+d.x*t,y:base.y+d.y*t},body=comps.find(c=>c.id===ownerId);
 // 舊的兩孔 (joint→start) 對應到新的兩孔：正向 (joint→slide)，反向 (slide→fixedEnd)。
 const [a,b]=reverse?[slide,fixedEnd]:[joint,slide],angle=Math.atan2(b.y-a.y,b.x-a.x)-Math.atan2(start.y-joint.y,start.x-joint.x),cos=Math.cos(angle),sin=Math.sin(angle);
 freezeDisplayedPose(comps,ownerId,positions);
 for(const k of pointKeysFor(body)){const p=body[k];if(!p)continue;const q=positions[p.id]||p,dx=q.x-joint.x,dy=q.y-joint.y;Object.assign(p,{x:a.x+dx*cos-dy*sin,y:a.y+dx*sin+dy*cos});if(p.id===from)p.id=to;}
 for(const h of body.holes||[])if(h.id===from)h.id=to;
 Object.assign(comps.find(c=>c.id===other.id).p3,slide);
 return {...result(work,comps,`已插入可轉插銷；滑塊移到距${other.baseEnd==='p2'?' B':' A'} 端 ${Math.round(t*10)/10} mm，與桿長一致。`),retarget:[from,to]};
}
/** 多插銷零件可插入的對齊誤差：拖曳或欄位輸入後的小偏差由求解器收斂。 */
const ALIGN_MM=.5;
function planAlignedPin(work,comps,positions,{ownerId,from,to,gap,motion}){
 const body=comps.find(c=>c.id===ownerId);freezeDisplayedPose(comps,ownerId,positions);
 for(const k of pointKeysFor(body))if(body[k]?.id===from)body[k].id=to;
 for(const h of body.holes||[])if(h.id===from)h.id=to;
 let solved=null;
 try{solved=solveTopology(compileTopology(comps,{params:{...work.params}},new Set()),{thetaDeg:motion.thetaDeg,motorAngles:motion.motorAngles});}catch(_){solved=null;}
 if(!solved||solved.isValid===false)return fail('兩孔對齊，但加上這個插銷後機構解不出（可能卡死或多餘約束）；原連接保留。');
 // 手作的小偏差（拖曳、角度取整）：把各零件端點移到求解位置，讓孔真的重合，畫面與製作一致。
 if(gap>1e-6)for(const c of comps)for(const k of pointKeysFor(c)){const p=c[k],q=p&&solved.points?.[p.id];if(q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&p.type!=='fixed')Object.assign(p,{x:q.x,y:q.y});}
 return {...result(work,comps,gap>1e-6?`已插入可轉插銷；兩孔相差 ${Math.round(gap*100)/100} mm，由求解對齊。`:'已插入可轉插銷；兩孔已重合，零件不動。'),retarget:[from,to]};
}
export function planInsertPin(work,{ownerId,otherId,from,to}){
 let owner=work.comps.find(c=>c.id===ownerId),other=work.comps.find(c=>c.id===otherId);
 if(!owner||!other||owner===other||!supported(owner)||!supported(other))return fail('請選兩個不同剛性零件上的孔。');
 if(!pinPoints(owner).some(p=>p.id===from)||!pinPoints(other).some(p=>p.id===to))return fail('所選孔不屬於指定零件。');
 if(motorAt(work.comps,from)||motorAt(work.comps,to))return fail('這是動力輸出軸，請沿原馬達安裝流程接合。');
 if(owner.type==='slider'||other.type==='slider'){
  if(owner.type==='slider'&&from!==owner.p3?.id||other.type==='slider'&&to!==other.p3?.id||owner.type==='slider'&&other.type==='slider')return fail('插銷只可接滑塊工作孔，軌道與安裝孔請沿原流程設定。');
  if(owner.type==='slider')return planInsertPin(work,{ownerId:otherId,otherId:ownerId,from:to,to:from});
 }
 if(!connectionModule(work.comps,[from,to]).ok)return fail('不同模組請使用組立接口接合');
 if(from===to)return {ok:true,unchanged:true};
 if(owner.type==='anchor'){if(other.type==='anchor')return fail('兩個獨立支點不需插銷；請選積木上的孔。');return planInsertPin(work,{ownerId:otherId,otherId:ownerId,from:to,to:from});}
 if(owner.type==='gear'&&other.type!=='gear')return planInsertPin(work,{ownerId:otherId,otherId:ownerId,from:to,to:from});
 if(owner.type==='gear')return fail('齒輪間請使用嚙合或原有齒輪安裝流程。');
 const comps=structuredClone(work.comps),positions=work.points||pointCoords(comps),motion={thetaDeg:work.theta||0,motorAngles:work.motorAngles||{}};
 const drop={comps,points:positions,topo:{params:work.params},theta:motion.thetaDeg,angles:motion.motorAngles};
 if(other.type==='gear'){
  // 惰輪軸：固定的齒輪軸心正好落在固定板的孔上 → 板孔改用齒輪軸心的接點（與範例資料相同），零件不動。
  const at=positions[from]||pinPoints(owner).find(p=>p.id===from),axis=positions[to]||other.p1;
  if(owner.type==='triangle'&&[owner.p1,owner.p2].every(q=>q?.type==='fixed')&&other.p1?.id===to&&other.p1.type==='fixed'&&!pointKeysFor(owner).some(k=>owner[k]?.id===from)
    &&at&&axis&&Math.hypot(at.x-axis.x,at.y-axis.y)<1e-3&&!comps.some(c=>c.id!==ownerId&&pinPoints(c).some(q=>q.id===from))){
   const body=comps.find(c=>c.id===ownerId);for(const h of [...(body.holes||[]),...(body.standardBlank?.mountHoles||[])])if(h.id===from)h.id=to;
   return {...result(work,comps,'齒輪軸心已固定在板孔上；零件不動。'),retarget:[from,to]};
  }
  const rotation=gearPivotRotation(comps,work.params,from,positions);
  if(rotation){
   const target=positions[to]||pinPoints(other).find(p=>p.id===to),moved=rotateGearPinnedMember(comps,work.params,from,target,{positions,snapDistance:.001});
   const candidate=moved?.candidate||moved?.candidates?.find(c=>c.from===from&&c.to===to);
   if(!candidate||candidate.from!==from||candidate.to!==to)return fail('兩孔距不合，無法在保持第一插銷與尺寸下插入。');
   const shown={...pointCoords(comps)};for(const c of comps.filter(c=>c.type==='gear'))for(const p of pinPoints(c))if(positions[p.id])shown[p.id]=positions[p.id];
   return planGearPinConnection(work,{...drop,points:shown},candidate);
  }
  return planFirstGearPin(work,drop,from,to,other.id);
 }
 const target=positions[to]||pinPoints(other).find(p=>p.id===to),start=positions[from]||pinPoints(owner).find(p=>p.id===from),ownIds=new Set(pinPoints(owner).map(p=>p.id));
 const p=owner.p1,q=owner.p2,t=owner.p3,pairs=owner.type==='bar'?[[p,q,owner.lenParam]]:[[p,q,owner.gParam],[p,t,owner.r1Param],[q,t,owner.r2Param]];
 if(pairs.some(([a,b,k])=>{const x=positions[a.id]||a,y=positions[b.id]||b;return !Number.isFinite(work.params[k])||Math.abs(Math.hypot(x.x-y.x,x.y-y.y)-work.params[k])>.001;}))return fail('目前姿態與零件孔距不符，這次未插入；請先回到有效姿態。');
 const joints=[...new Set(comps.filter(c=>c.id!==ownerId).flatMap(c=>pinPoints(c).filter(p=>ownIds.has(p.id)).map(p=>p.id)))];
 if(joints.length){
  const shared=joints.filter(id=>pinPoints(other).some(p=>p.id===id));
  if(joints.length!==1){
   // 已被多個插銷定位的零件（如剪刀臂兩端已接）：兩孔已在同一處時只合成一個鉸點，不移動零件；以目前角度求解確認仍解得出。
   const gap=Math.hypot(start.x-target.x,start.y-target.y);
   if(gap<=ALIGN_MM&&!ownIds.has(to)&&!shared.length)return planAlignedPin(work,comps,positions,{ownerId,from,to,gap,motion});
   return fail(gap<=ALIGN_MM?'此零件已有多個插銷；這個多點接合目前尚未支援，原連接保留。':`此零件已由多個插銷定位，只能在兩孔對齊時插入（目前相差 ${Math.round(gap*10)/10} mm）；請先調整到兩孔重合，原連接保留。`);
  }
  if(records(comps).some(r=>r.owner.id===ownerId||r.lock.with===ownerId))return fail('請先將鎖固插銷改為可轉，再插入第二孔。');
  if(!shared.length){
   if(owner.barFusion||owner.barFusionRoot||owner.boxPanel||owner.fusedWith||owner.motorMount||owner.isInput||owner.fixedLen===false||pinPoints(owner).some(p=>['fixed','motor'].includes(p.type)||p.physicalMotor))return fail('這個零件尚不支援閉環插銷接合，原連接保留。');
   if(Math.hypot(start.x-target.x,start.y-target.y)<=1e-6&&!ownIds.has(to)){
    const body=comps.find(c=>c.id===ownerId);freezeDisplayedPose(comps,ownerId,positions);
    for(const k of pointKeysFor(body))if(body[k]?.id===from)body[k].id=to;
    for(const h of body.holes||[])if(h.id===from)h.id=to;
    return {...result(work,comps,'已插入可轉插銷；對齊孔保留原姿態與尺寸。'),retarget:[from,to]};
   }
   if(other.type==='slider')return planSliderClosure(work,comps,positions,{owner,ownerId,other,from,to,pivotId:joints[0],start});
   // 已接在滑塊工作孔的桿件，另一端接固定孔（如舵臂尖端）：同樣由滑塊沿軌道補位閉環。
   const onSlider=comps.find(c=>c.type==='slider'&&c.p3?.id===joints[0]);
   if(onSlider&&!['slider','gear'].includes(other.type))return planSliderClosure(work,comps,positions,{owner,ownerId,other:onSlider,from,to,pivotId:joints[0],start,reverse:true,fixedEnd:target});
   // Closing an ordinary linkage uses the existing length/fixed-point constraint validator.
   const involved=new Set([...ownIds,to]);let changed=true;
   while(changed){changed=false;for(const c of comps)if(pinPoints(c).some(p=>involved.has(p.id)))for(const p of pinPoints(c))if(!involved.has(p.id)){involved.add(p.id);changed=true;}}
   const affected=comps.filter(c=>pinPoints(c).some(p=>involved.has(p.id)));
   if(affected.some(c=>!['bar','triangle','anchor'].includes(c.type)||c.pinLocks?.length||c.barFusion||c.barFusionRoot||c.boxPanel||c.fusedWith||c.motorMount||c.physicalMotor||c.motorCarrier)){
    // 閉環裡有滑塊、舵機等：兩孔已對齊（如剪刀上層交叉中點）就只合成鉸點、交給求解確認；否則維持原限制。
    const gap=Math.hypot(start.x-target.x,start.y-target.y);
    if(gap<=ALIGN_MM)return planAlignedPin(work,comps,positions,{ownerId,from,to,gap,motion});
    return fail('此閉環包含鎖固或安裝約束，目前不能插入；原連接保留。');
   }
   const fixed=new Set(affected.flatMap(pinPoints).filter(p=>p.type==='fixed'||p.type==='motor'||p.physicalMotor).map(p=>p.id));
   for(const c of affected)for(const k of pointKeysFor(c)){const p=c[k],shown=positions[p?.id];if(shown&&!fixed.has(p.id))Object.assign(p,{x:shown.x,y:shown.y});}
   const closed=previewPointConnection(comps,{params:{...work.params}},from,to);if(!closed.ok)return closed;
   return {...result(work,closed.comps,'已插入可轉插銷；閉環保留設定孔距與固定孔。'),retarget:[from,to]};
  }
  const pivot=positions[shared[0]]||pinPoints(owner).find(p=>p.id===shared[0]),r=Math.hypot(start.x-pivot.x,start.y-pivot.y),s=Math.hypot(target.x-pivot.x,target.y-pivot.y);
  if(Math.abs(r-s)>.001||r<1e-6||ownIds.has(to))return fail('第二插銷孔距不合，原插銷與尺寸保留。');
  const angle=Math.atan2(target.y-pivot.y,target.x-pivot.x)-Math.atan2(start.y-pivot.y,start.x-pivot.x),cos=Math.cos(angle),sin=Math.sin(angle),body=comps.find(c=>c.id===ownerId);
  if(body.barFusion||body.barFusionRoot||body.boxPanel||body.fusedWith||body.motorMount||body.isInput||body.fixedLen===false)return fail('這個零件尚不支援第二插銷旋轉接合。');
  for(const k of pointKeysFor(body)){const p=body[k];if(!p)continue;const q=positions[p.id]||p,dx=q.x-pivot.x,dy=q.y-pivot.y;Object.assign(p,{x:pivot.x+dx*cos-dy*sin,y:pivot.y+dx*sin+dy*cos});if(p.id===from)p.id=to;}
  for(const h of body.holes||[])if(h.id===from)h.id=to;
  return {...result(work,comps,'已插入第二插銷；兩件由兩孔定位，會一起轉動。'),retarget:[from,to]};
 }
 if(owner.barFusion||owner.barFusionRoot||owner.boxPanel||owner.fusedWith||owner.motorMount||owner.isInput||owner.fixedLen===false||pinPoints(owner).some(p=>['fixed','motor'].includes(p.type)||p.physicalMotor))return fail('請選未固定、未合成的剛性桿件或板件。');
 const body=comps.find(c=>c.id===ownerId);
 for(const k of pointKeysFor(body)){const p=body[k];if(!p)continue;const shown=positions[p.id]||p;Object.assign(p,{x:shown.x+target.x-start.x,y:shown.y+target.y-start.y});if(p.id===from)p.id=to;}
 for(const h of body.holes||[])if(h.id===from)h.id=to;
 return {...result(work,comps,'已插入可轉插銷；兩孔相接，零件可繞此孔旋轉。'),retarget:[from,to]};
}

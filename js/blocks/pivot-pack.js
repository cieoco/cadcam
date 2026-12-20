/** 單一設計的製作包改用 3D 預覽的同一套樞軸五金；按製作包時才載入，不寫回作品。 */
import {faceCandidateModel} from './face-candidate.js';
import {checkMaterialInterference} from './material-interference.js';
import {withPivotHardware,pivotHardwareRows} from '../blocks3d/pivot-hardware.js';
import {pivotInstructionsHtml} from './face-pivot-export.js';
import {partLabel} from './part-labels.js';
const PIVOT_JOINTS=['pivot','mount-bolt','guide-pin'],HARDWARE_LABEL={shaft:'螺絲',head:'螺絲頭','washer-low':'墊片','washer-high':'墊片','jam-nut':'螺帽','lock-nut':'防鬆螺帽'};
export const NOMINAL_PIVOT_NOTE='樞軸螺絲依板層名義厚度計算，未含 3D 預覽的隔套與圓頭；買料前請實量疊厚。';
// 每個馬達各自走完行程，其他馬達留在 0°（與平面干涉檢查相同的取樣方式）。
export function pivotPackPoses(ranges={},samples=9){
 const ids=Object.keys(ranges),home=Object.fromEntries(ids.map(id=>[id,0])),poses=[home];
 for(const id of ids){const {lo,hi}=ranges[id];for(let i=0;i<samples;i++)poses.push({...home,[id]:lo+(hi-lo)*i/(samples-1)});}
 return poses.map(motorAngles=>({theta:motorAngles['1'] || 0,motorAngles}));
}
// 名義疊層說「同一層重疊」，但 3D 裡兩片板平行且高度已錯開：不是干涉。
function separated(parts,[a,b]){
 const p=parts.get(a),q=parts.get(b);if(!p||!q)return false;const M=p.pose.matrix,N=q.pose.matrix,n=[M[8],M[9],M[10]],along=m=>m[12]*n[0]+m[13]*n[1]+m[14]*n[2],turn=N[8]*n[0]+N[9]*n[1]+N[10]*n[2];
 if(Math.abs(turn)<.999999)return false;const lo=along(M),hi=lo+p.geometry.thicknessMm,s=along(N),e=s+turn*q.geometry.thicknessMm;return Math.min(s,e)>=hi-.001||Math.max(s,e)<=lo+.001;
}
/** 3D 五金要涵蓋名義清單的每一支樞軸與每一片板才替換；否則原樣保留並註明，避免同一份清單混用兩種疊厚。 */
export function pivotPackBuild(source,build,{samples=9}={}){
 const {plan}=build,keep={...build,instructionsHtml:''},planned=plan.joints.filter(j=>PIVOT_JOINTS.includes(j.kind)),nominal=()=>planned.length?{...keep,warning:NOMINAL_PIVOT_NOTE}:keep;
 const heads=new Map(),hits=new Map();let first=null,solids=null,idOf=null;
 for(const pose of pivotPackPoses(build.ranges,samples)){
  const scene=faceCandidateModel({ok:true,work:source,validation:{checks:[]}},pose);if(!scene.solveValidity.valid)continue;
  const model=withPivotHardware(scene.model);
  if(!first){
   const inPlan=new Set(plan.parts.map(p=>p.compId || p.name));   // 還沒接上的設計不在製作包內，五金也不列
   first={...model.pivotHardware,joints:model.pivotHardware.joints.filter(j=>j.parts.every(id=>inPlan.has(id)))};if(!first.joints.length)return nominal();
   solids=new Map(model.materialParts.map(p=>[p.partId,p]));
   const key=(plane,name)=>`${plane || ''}\u0000${name}`,ids=new Map(plan.parts.map(p=>[key(p.plane,p.name),p.compId || p.name]));idOf=(plane,name)=>ids.get(key(plane,name)) || name;
   if(!planned.every(j=>{const q=first.joints.find(p=>p.id===j.id&&(p.plane || null)===(j.plane || null));return q&&j.parts.every(name=>q.parts.includes(idOf(j.plane,name)));}))return nominal();
  }
  const joint=new Map(model.pivotHardware.joints.filter(j=>first.joints.some(p=>p.hardwareId===j.hardwareId)).map(j=>[j.hardwareId,j]));
  // 行程中只要有一個姿態需要圓頭，就買圓頭；清單不隨目前播放角度改變。
  for(const j of joint.values())heads.set(j.hardwareId,Math.min(heads.get(j.hardwareId) ?? Infinity,j.headMm));
  for(const f of checkMaterialInterference(model).findings)for(const [a,b] of [f.partIds,[...f.partIds].reverse()]){
   const owner=id=>joint.get(id.replace(/\/[^/]+$/,'')),j=owner(a),other=owner(b),key=j&&[j.hardwareId,other?.hardwareId || b].join('|');if(!j||hits.has(key)||(other&&a>b))continue;
   hits.set(key,{kind:'pivot-hardware',parts:other?[]:[b],message:`樞軸 ${j.id} 的${HARDWARE_LABEL[a.split('/').at(-1)] || '隔套'}會碰到${other?`樞軸 ${other.id}`:` ${partLabel(b,source.comps,source.modules)}（${b}）`}，買料前請調整層次。`});
  }
 }
 if(!first)return nominal();
 const joints=first.joints.map(j=>({...j,headMm:heads.get(j.hardwareId)}));
 return {...build,plan:{...plan,gaps:[],joints:plan.joints.filter(j=>!PIVOT_JOINTS.includes(j.kind)).map(j=>j.spacers?{...j,spacers:[]}:j),pivotHardware:{...first,joints},extraHardware:[...(plan.extraHardware || []),...pivotHardwareRows(joints)]},
  interference:[...build.interference.filter(x=>x.kind!=='hardware'&&!(x.kind==='same-layer'&&separated(solids,x.parts.map(name=>idOf(x.plane,name))))),...hits.values()],instructionsHtml:pivotInstructionsHtml(joints,source.comps,source.modules)};
}

/** 整組材料檢查：只看和指定零件連在一起的板件。
 *  拆下的零件還沒有組立位置，留在原點參與檢查會誤報干涉。 */
import {validateFaceCandidate} from '../../blocks/face-candidate.js';
export function connectedWork(work,moduleId){
 const top=id=>{const seen=new Set();let m=work.modules.find(m=>m.id===id);while(m?.mount&&!seen.has(m.id)){seen.add(m.id);const next=work.modules.find(n=>n.id===m.mount.to.module);if(!next)break;m=next;}return m?.id;};
 const root=top(moduleId),keep=new Set(work.modules.filter(m=>top(m.id)===root).map(m=>m.id));
 return {...work,comps:work.comps.filter(c=>keep.has(c.moduleId)),modules:work.modules.filter(m=>keep.has(m.id))};
}
export async function checkConnected(built,moduleId,message){
 if(!built.ok)return built;
 const r=await validateFaceCandidate({...built,work:connectedWork(built.work,moduleId)});
 return r.validation.status==='pass'&&r.saveable?{...r,work:built.work}:{ok:false,reason:r.reason||message};
}

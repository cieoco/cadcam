/** 已定位、尚未固定的選面接合：改偏移、轉向或置中。沿用同一個選面候選與驗證，確認後才寫入。 */
import {buildFaceCandidate,validateFaceCandidate} from './face-candidate.js';
import {opsSource,opsPose} from './direct-ops.js';
import {boxFaces} from './face-mate.js';
import {overHost,movedCollisions} from './drop-mount.js';
import {drawerState,drawerRoot,drawerSlide} from '../plugins/box-maker/cabinet-generator.js';

/** 只有單純「面對面＋偏移」且尚未加固定件的接合能直接調整；加了榫槽、角碼或插銷要先拆固定。 */
export function canAdjustMount(mod){
 const s=mod?.mount?.face?.selection;
 return !!s&&!s.fastener&&!s.brackets&&!s.pin&&!s.faceRelations?.length&&!s.edgeRelations?.length;
}
/** 子件座板投影到承接面兩軸的半寬：微調與拖放用同一條「兩面有重疊」規則，臂端伸出的座板才能小幅移動。 */
function childReach(candidate,memberId,hostFace){
 const face=boxFaces(candidate.hostSurface.box).find(f=>f.id===hostFace),b=candidate.childSurface?.box,R=candidate.work.modules.find(m=>m.id===memberId)?.mount?.face?.rotation;
 if(!face||!b||!R)return undefined;
 const half=['x','y','z'].map(k=>(b.max[k]-b.min[k])/2);
 const span=a=>half.reduce((n,h,i)=>n+h*Math.abs(a.x*R[0][i]+a.y*R[1][i]+a.z*R[2][i]),0);
 return {u:span(face.u),v:span(face.v)};
}
export function adjustMountCandidate(work,memberId,patch){
 const mod=work.modules.find(m=>m.id===memberId);
 if(!canAdjustMount(mod))return {ok:false,reason:'這處接合已加固定件或用組立關係定位，請用「修改定位與組立關係」。'};
 const {to,face}=mod.mount,current=face.selection,next={...current,...patch};
 if(patch.quarterTurns!==undefined)next.quarterTurns=((Math.round(patch.quarterTurns)%4)+4)%4;
 for(const k of ['offsetU','offsetV'])if(!Number.isFinite(next[k]))return {ok:false,reason:'偏移請輸入數字（mm）。'};
 // 櫃內抽屜只有前後一個自由度，且不超過行程。
 const drawer=drawerState(work,memberId);
 if(drawer)Object.assign(next,drawerSlide(drawer,next.offsetV),{quarterTurns:current.quarterTurns});
 const candidate=buildFaceCandidate(work,{childId:memberId,reselect:true,hostEndpoint:{...to,moduleId:to.module},childEndpoint:{partId:face.childPart},selection:next});
 if(candidate.ok&&!overHost(candidate,next,childReach(candidate,memberId,next.hostFace)))return {ok:false,reason:'這個偏移會讓組件離開承接板，未套用。'};
 return candidate;
}
/** 建立並驗證；撞到其他零件或無解就不寫入，回傳原因。 */
export async function checkedMountAdjust(work,memberId,patch,pose){
 const candidate=adjustMountCandidate(work,memberId,patch);
 if(!candidate.ok)return candidate;
 const checked=await validateFaceCandidate(candidate,pose);
 if(!checked.saveable)return {ok:false,reason:checked.reason || '這個位置無法驗證，請換位置。'};
 if(checked.validation?.status==='fail'&&movedCollisions(checked,memberId).length)return {ok:false,reason:'這個位置會撞到其他零件，未套用。'};
 return {ok:true,work:structuredClone(checked.work)};
}

/** 面板：偏移欄位與轉向按鈕，放在「位置與方向」裡按需展開。 */
export function renderMountAdjust(root,mod,{btn,el,say=()=>{},open,row},ops){
 // 面板已重畫（這次的列已不在畫面上）就不插入，避免重複。
 if(!root.isConnected||row&&!row.isConnected||mod.mount?.face?.selection?.pin)return;
 // 未固定：固定方式直接列出，點了就在原位置預覽，不必先進設定頁。
 // 抽屜要能拉動、工具架托板要能換位，不列固定五金；位置由各自的面板調整。
 const drawer=drawerRoot(opsSource(ops),mod.id),plate=ops.S.comps.some(c=>c.moduleId===mod.id&&c.boxPanel?.settings.jointKind==='rack'&&['carrier','tray'].includes(c.boxPanel.role));
 if(open&&!drawer&&!plate&&!root.querySelector('#mateFixChoices')){const fix=el('div','bench-row');fix.id='mateFixChoices';for(const [kind,label] of [['tab-nut','雙榫＋M3'],['bracket','金屬角碼']])fix.appendChild(btn(label,'primary',()=>open(mod,true,true,'vertical',kind)));row?root.insertBefore(fix,row):root.appendChild(fix);}
 const deps={...ops,source:()=>opsSource(ops),pose:()=>opsPose(ops),busy:()=>ops.bench.inCandidate(),refresh:()=>ops.bench.syncUI(true),
  commit:work=>{ops.pushUndo();const {comps,modules,topo,counter}=work;Object.assign(ops.S,{comps,modules,topo,counter});ops.rebuild();ops.draw();ops.bench.select(mod.id);}};
 if(!drawer&&!canAdjustMount(mod))return;
 import('./mount-drag.js').then(m=>m.installMountDrag(ops));
 if(drawer)return;
 const f=mod.mount.face.selection;
 const adjust=async patch=>{
  if(deps.busy())return;deps.pause();const before=deps.revision();
  const r=await checkedMountAdjust(deps.source(),mod.id,patch,deps.pose());
  if(before!==deps.revision()){deps.say('作品已變更，請再調整一次');return;}
  // 沒套用：欄位恢復原值，原因直接寫在欄位下方（手機的面板訊息會在捲動範圍外）。
  if(!r.ok){deps.say(r.reason);note.textContent=r.reason;for(const i of fields.querySelectorAll('input'))i.value=String(f[i.dataset.key]);return;}
  deps.commit(r.work);
 };
 const more=el('details','bench-more');more.id='mateAdjust';more.appendChild(el('summary','bench-more-sum','位置與方向（mm）'));
 const fields=el('div','bench-row');
 for(const [key,label] of [['offsetU','偏移 U'],['offsetV','偏移 V']]){
  const wrap=document.createElement('label');wrap.textContent=label+' ';wrap.style.cssText='display:flex;align-items:center;gap:4px;font-size:13px';
  const input=document.createElement('input');input.dataset.key=key;input.type='number';input.step='1';input.value=String(f[key]);input.setAttribute('aria-label',label+' mm');input.style.cssText='width:72px;min-height:40px';
  input.onchange=()=>{const v=Number(input.value);if(input.value.trim()===''||!Number.isFinite(v)){input.value=String(f[key]);say('偏移請輸入數字（mm）。');return;}if(v!==f[key])adjust({[key]:v});};
  wrap.appendChild(input);fields.appendChild(wrap);
 }
 more.appendChild(fields);
 const note=el('div','bench-note');note.setAttribute('role','status');more.appendChild(note);
 const turns=el('div','bench-row');
 turns.appendChild(btn('置中','',()=>adjust({offsetU:0,offsetV:0})));
 turns.appendChild(btn('轉 90°','',()=>adjust({quarterTurns:(f.quarterTurns || 0)+1})));
 turns.appendChild(btn('轉 180°（換面向）','',()=>adjust({quarterTurns:(f.quarterTurns || 0)+2})));
 more.appendChild(turns);
 // 換面向常用，放在外面一鍵切換；細調才展開。
 const flip=btn('⇄ 換面向','',()=>adjust({quarterTurns:(f.quarterTurns || 0)+2}));flip.id='mateFlip';
 // 放在固定方式按鈕後面；面板重畫時整段重建。
 root.querySelector('#mateAdjust')?.remove();
 root.querySelector('#mateFlip')?.remove();
 const anchor=root.querySelector('#mateFixChoices');anchor?anchor.after(flip,more):root.append(flip,more);
}

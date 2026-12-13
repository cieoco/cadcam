/** 料斗模組積木化（2026-11-28，使用者核可方案 A）：「單軸翻斗」「平行升降托斗」整組模組改用標準積木。
 * 只在「加入模組」時按需載入（module-ops 的 loadModuleTemplates），不進啟動；教學範例本身不變。
 * 四片斗板改成標準板材，以既有面接合（hostFace／childFace／對齊／偏移）重算 3D 位置；
 * 偏移量使接縫密合（validateTippingBucketAssembly 核對），已存作品不遷移。 */
import {makeStandardBlank,convertStandardOutput} from './standard-blank.js';
import {refreshFaceMounts} from './face-mount-refresh.js';
import {PARKED_MG995} from './intake-recipe.js';
import {planActuatorPlateHoles} from './actuator-plate-holes.js';
import {normalizeSnapshot} from './schema.js';
import {prepareRigidGroupInterface} from './rigid-group-interface.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';

const clone=v=>JSON.parse(JSON.stringify(v));
const named=(made,id)=>JSON.parse(JSON.stringify(made).replaceAll(`Blank${made.n}`,id));
function plate(id,{columns,rows,x,y,n,moduleId,name,color}){
 const made=named({...makeStandardBlank({kind:'plate',columns,rows,origin:{x,y},n}),n},id),c=made.comp;
 Object.assign(c,{moduleId,name,...(color?{color}:{})});
 return {comp:c,params:made.params};
}
const holeAt=(c,u,v)=>c.holes.find(h=>Math.abs(h.u-u)<1e-6&&Math.abs(h.v-v)<1e-6);
const park=(c,test)=>{const all=c.holes||[];c.standardBlank.mountHoles=all.filter(test);c.holes=all.filter(h=>!test(h));};

/** 支架與左側板（Driver 模組）：
 * Support 40 mm 寬桿 → 10×3 孔 MG995 標準座板（軸孔就是 O，與其他標準座板相同；本體朝右）；
 * Drive → 三列輸出板；LeftSide 六點外形板 → 11×6 孔標準板，O、P 是板上的孔（由輸出板帶動），O 位於第 3 列。 */
function driver(t,BASE){
 const C=t.comps,at=id=>C.findIndex(c=>c.id===id),old=C[at('Support')],drive=C[at('Drive')],side=C[at('LeftSide')];
 const O=drive.p1,P=drive.p2;
 const seat=plate('Support',{columns:10,rows:3,x:O.x-24,y:O.y-8,n:81,moduleId:'Driver',name:'標準舵機座板'}),sc=seat.comp;
 sc.p1.type=sc.p2.type='fixed';Object.assign(holeAt(sc,24,8),{id:O.id,type:O.type,...(O.physicalMotor?{physicalMotor:O.physicalMotor}:{})});Object.assign(sc,{frameSeparate:true,motorMountPoint:O.id});
 park(sc,h=>PARKED_MG995.some(([u,v])=>h.u-24===-u&&h.v-8===v));
 delete t.params[old.lenParam];Object.assign(t.params,seat.params);C[at('Support')]=sc;
 const out=convertStandardOutput(drive,t.params,C);if(!out.ok)throw Error('Drive: '+out.message);
 park(out.comp,h=>Math.abs(h.u)===8&&h.v===0||h.u===0&&Math.abs(h.v)===8);
 C[at('Drive')]=out.comp;Object.assign(t.params,out.params);
 const left=plate('LeftSide',{columns:11,rows:6,x:O.x,y:O.y-16,n:82,moduleId:'Driver',name:'左側板',color:side.color}),lc=left.comp;
 Object.assign(holeAt(lc,0,16),{id:O.id,type:O.type,...(O.physicalMotor?{physicalMotor:O.physicalMotor}:{})});Object.assign(holeAt(lc,BASE,16),{id:P.id,type:P.type});
 for(const k of [side.r1Param,side.r2Param])if(k!==drive.lenParam)delete t.params[k];
 lc.zlift=4;   // 疊在輸出板外側（座板→輸出板→側板；O、P 不是側板主孔，層次不會自動推得），翻倒時底板才不掃到座板
 Object.assign(t.params,left.params);C[at('LeftSide')]=lc;
}

/** 斗板模組：兩個固定點＋自動外框板 → 一片標準板（兩個參考角孔固定，模組基準＝左下角孔）。 */
function panel(t,id,{columns,rows,n}){
 const C=t.comps,mod=t.modules.find(m=>m.id===id),w=8*(columns-1),h=8*(rows-1);
 const made=plate(id+'Plate',{columns,rows,x:-w/2,y:-h/2,n,moduleId:id,name:{Floor:'底板',RightSide:'右側板',Back:'背板'}[id]}),c=made.comp;
 c.p1.id=id+'A';c.p2.id=id+'B';c.p1.type=c.p2.type='fixed';
 t.comps=C.filter(c=>!(c.moduleId===id&&c.type==='anchor'));t.comps.push(c);Object.assign(t.params,made.params);
 mod.base=c.p1.id;
 return c;
}

// 由 tools 離線求得、使四板接縫密合的面接合偏移（hostFace／childFace／quarterTurns 沿用原組立）。
// 底板沿深度移 32 mm 置中（兩側各外伸 17 mm 供角碼）；右側板退回 32 mm 落在背板外緣；背板沿長向移到左側板後緣外。
export const TIPPING_PANEL_OFFSETS={Floor:{offsetU:0,offsetV:32},RightSide:{offsetU:0,offsetV:-32},Back:{offsetU:-48,offsetV:0}};

/** 單軸翻斗整組（compositeToTemplate 的結果）→ 標準積木。 */
export function blockifyTippingBucket(src,offsets=TIPPING_PANEL_OFFSETS){
 const t=clone(src),BASE=t.params.BucketBase;
 driver(t,BASE);
 const floor=panel(t,'Floor',{columns:16,rows:12,n:83});panel(t,'RightSide',{columns:11,rows:6,n:84});panel(t,'Back',{columns:7,rows:6,n:85});
 const fm=t.modules.find(m=>m.id==='Floor');fm.outputs=[{id:'top',name:'底板',at:floor.p1.id,body:{kind:'triangle',id:floor.id}}];
 for(const m of t.modules.filter(m=>m.mount?.face)){
  if(m.mount.to.frame!==undefined)m.mount.to={module:m.mount.to.module,output:'top'};
  m.mount.face.childPart=m.id+'Plate';m.mount.face.selection={...m.mount.face.selection,...offsets[m.id],brackets:{...m.mount.face.selection.brackets,childPart:m.id+'Plate'}};
 }
 // Resolve the motor's frame body exactly as on reopen before parking seat holes.
 refreshAll(t);
 const normalized=normalizeSnapshot({kind:'blocks',v:1,comps:t.comps,modules:t.modules,params:t.params});
 if(!normalized)throw Error('無法確認翻斗座板與馬達安裝關係');
 t.comps=normalized.comps;
 return planHoles(t);
}
function refreshAll(t){
 // 依接合樹順序（底板先、側板與背板後）逐一重算，讓子板接在已更新的宿主上。
 for(const id of ['Floor','RightSide','Back']){
  const r=refreshFaceMounts(t.comps,t.modules.map(m=>m.id===id?m:m),t.params,{exportSettings:t.fabrication?.export||{},stockMm:3});
  const next=r.modules.find(m=>m.id===id);if(r.diagnostics.some(d=>t.modules.find(m=>m.id===id)&&d.connectionId&&String(d.connectionId).includes(id)))t.refreshWarnings=[...(t.refreshWarnings||[]),...r.warnings];
  t.modules=t.modules.map(m=>m.id===id?next:m);
 }
 return t;
}

// 馬達座、角碼孔旁的格孔停用：與 planActuatorPlateHoles 一致（插入模組與匯出時都會重算）。
function planHoles(t){
 const r=planActuatorPlateHoles({comps:t.comps,modules:t.modules,params:t.params,fabrication:FABRICATION_DEFAULTS});
 if(!r.ok)throw Error('料斗模組安裝孔：'+r.message);
 t.comps=r.comps;return t;
}

/** 平行升降托斗整組 → 標準積木：與原範例相同的組成（lift-bucket-builder），換成積木化零件——
 * 托斗＝積木化翻斗的左側板＋三片標準斗板（獨立剛性群組，基準＝左側板左下角孔），
 * 升降臂＝已積木化的「平行四連桿」範例原樣（標準馬達座板、三列輸出板、標準桿與兩個地面點）。
 * 裝上工具架走 prepareRigidGroupInterface（與原範例相同的 12 mm 面間距）。 */
export function blockifyLiftBucket(tipping,liftSource){
 const t=clone(tipping),C=t.comps,side=C.find(c=>c.id==='LeftSide');
 const driverParams=C.filter(c=>c.moduleId==='Driver'&&c.id!=='LeftSide').flatMap(c=>[c.lenParam,c.gParam,c.r1Param,c.r2Param,...Object.keys(t.params).filter(k=>k.startsWith(c.id+'.'))]).filter(Boolean);
 // 左側板脫離驅動：兩個參考角孔固定、模組基準與輸出都在左下角孔；原本接輸出板的 O、P 孔回到一般格孔。
 Object.assign(side,{moduleId:'RigidGroup'});delete side.zlift;   // 沒有輸出板，回到底層
 side.p1={...side.p1,id:'RigidGroup-A',type:'fixed'};side.p2={...side.p2,id:'RigidGroup-B',type:'fixed'};side.p3={...side.p3,id:'RigidGroup-C'};
 side.holes=side.holes.map(h=>['O','P'].includes(h.id)?{id:`LeftSide_H${h.u}_${h.v}`,u:h.u,v:h.v,type:'floating',diameter:h.diameter||3.2}:h);
 t.comps=C.filter(c=>c.moduleId!=='Driver'||c===side);
 for(const k of driverParams)if(!t.comps.some(c=>[c.lenParam,c.gParam,c.r1Param,c.r2Param].includes(k)))delete t.params[k];
 delete t.params.bucketAssembly;
 t.modules=t.modules.filter(m=>m.id!=='Driver');
 t.modules.unshift({id:'RigidGroup',name:'托斗',base:'RigidGroup-A',outputs:[{id:'side',name:'基準板',at:'RigidGroup-A',body:{kind:'triangle',id:'LeftSide'}}],mount:null,
  rigidGroups:[{id:'group-side',name:'托斗',output:'side',members:['Floor','RightSide','Back']}]});
 t.modules.find(m=>m.id==='Floor').mount.to.module='RigidGroup';
 refreshAll(t);
 const lift=clone(liftSource);
 t.comps.push(...lift.comps.map(c=>({...c,moduleId:'Lift'})));
 t.modules.unshift({id:'Lift',name:'平行升降臂',base:'A',outputs:[{id:'tool',name:'保持姿態工具架',at:'C',body:{kind:'bar',id:'Link3'}}],mount:null});
 t.params={...t.params,...lift.params,liftBucket:1};
 const {comps,modules,params}=normalizeSnapshot({kind:'blocks',v:1,comps:t.comps,modules:t.modules,params:t.params});
 const r=prepareRigidGroupInterface({kind:'blocks',v:1,counter:200,comps,modules,params,fabrication:clone(FABRICATION_DEFAULTS)},{operationVersion:1,action:'attach',hostId:'RigidGroup',groupId:'group-side',target:{module:'Lift',output:'tool'},faceGapMm:12});
 if(!r.ok)throw Error(r.issues[0].message);
 const out=r.candidateSnapshot;delete out.tracePoints;
 return planHoles(out);
}

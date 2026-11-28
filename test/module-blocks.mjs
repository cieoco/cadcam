// 模組逐一積木化（2026-11-28）：已轉換的內建模組與其範例，只用標準積木（standardBlank）與廣義積木
// （馬達、齒輪、齒條、滑軌、針筒、固定支點等）；轉換前後接點位置不變，動力範圍內可解。
import assert from 'node:assert/strict';
import {BLOCK_EXAMPLES,getExample,loadUnitStarts} from '../js/blocks/examples.js';
import {BUILTIN_MODULES,builtinTemplate} from '../js/blocks/module-ops.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {pointCoords} from '../js/blocks/model.js';
import {compileTopology} from '../js/core/topology.js';
import {solveTopology} from '../js/multilink/solver.js';

import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
const holes=t=>{const L=t.split(/\r?\n/).map(x=>x.trim()),o=[];for(let i=0;i<L.length;i++)if(L[i]==='CIRCLE'){const c={};for(let j=i+1;j<i+40&&L[j]!=='0';j+=2)c[L[j]]=L[j+1];o.push([+(+c['10']).toFixed(2),+(+c['20']).toFixed(2),+(+c['40']).toFixed(2)]);}return o.sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);};
// 轉換前（main 6891120）各件 DXF 鑽孔，零件局部座標、半徑
const DRILLED={
 // 雙側平行夾爪：舊自動底板 frame.dxf 的 8 孔整片搬到標準底板 PGBase；舊機架桿兩件（各 0／48 兩孔）併入底板不再單獨加工
 // 另加底板兩個參考角孔（-72,-48）（32,-48）：底板即機架，與其他標準機架板相同以這兩孔固定到底座
 'parallel-gripper':[['PGLeftFollower.dxf',[[0,0,1.6],[24,0,1.6]]],['PGRightFollower.dxf',[[0,0,1.6],[24,0,1.6]]],['PGLeftJaw.dxf',[[0,0,1.6],[48,0,1.6]]],['PGRightJaw.dxf',[[0,0,1.6],[48,0,1.6]]],
  ['PGBase.dxf',[[-72,-48,1.6],[-67.35,-5,1.6],[-67.35,5,1.6],[-32,48,1.6],[-17.85,-5,1.6],[-17.85,5,1.6],[0,-48,1.6],[32,-48,1.6],[32,0,1.6],[32,48,1.6]]],
  ['PGGearLeft.dxf',[[-16.97,16.97,1.6],[-4.95,-4.95,1.1],[-4.95,4.95,1.1],[0,0,3],[4.95,-4.95,1.1],[4.95,4.95,1.1]]],['PGGearRight.dxf',[[0,0,1.6],[16.97,16.97,1.6]]]],
 // 擺臂進料：座板（含 MG995 座孔）、立柱、連桿鑽孔與轉換前相同；曲柄改成標準三列輸出板，舵盤螺絲由 1 孔改為標準 4 孔；
 // 彎桿只鑽用到的孔，取物端（未接東西）不再預鑽。
 'competition-roller-intake':[['IntakeCrank.dxf',[[-7,0,1.1],[0,-7,1.1],[0,0,3],[0,7,1.1],[7,0,1.1],[72,0,1.6]]],['IntakeCoupler.dxf',[[0,0,1.6],[64,0,1.6]]],
  ['IntakeServoPlate.dxf',[[168,144,1.6],[185.85,179,1.6],[185.85,189,1.6],[235.35,179,1.6],[235.35,189,1.6],[336,144,1.6]]],
  ['IntakeFrameColumn.dxf',[[176,0,1.6],[336,0,1.6],[336,144,1.6]]],['IntakeArm.dxf',[[122.53,176.68,1.6],[168,144,1.6]]]],
 'single-servo-claw':[['FixedFinger.dxf',[[0,0,1.6],[80,0,1.6]]],['MovingFinger.dxf',[[-7,0,1.1],[0,-7,1.1],[0,0,3],[0,7,1.1],[7,0,1.1]]],['ClawFrame.dxf',[[-40,-16,1.6],[-35.35,-5,1.6],[-35.35,5,1.6],[14.15,-5,1.6],[14.15,5,1.6],[40,0,1.6],[48,-16,1.6]]]]
};
// 四連桿升降臂模組（積木化後新設計，無轉換前可比）：曲柄為標準輸出板（4 顆舵盤螺絲），座板鑽 MG995 耳孔、O2 與兩個參考角孔。
const FOURBAR_LIFT_DRILLED=[['LiftCrank.dxf',[[-7,0,1.1],[0,-7,1.1],[0,0,3],[0,7,1.1],[7,0,1.1],[136,0,1.6]]],['LiftFollower.dxf',[[0,0,1.6],[136,0,1.6]]],['LiftUpright.dxf',[[0,0,1.6],[72,0,1.6]]],
 ['ToolPlate.dxf',[[0,0,1.6],[96,0,1.6]]],['ToolBrace.dxf',[[0,0,1.6],[96,0,1.6]]],['ToolFront.dxf',[[0,0,1.6],[72,0,1.6]]],['ToolDiag.dxf',[[0,0,1.6],[120,0,1.6]]],
 ['LiftBase.dxf',[[-136,-16,1.6],[-131.35,-5,1.6],[-131.35,5,1.6],[-96,72,1.6],[-81.85,-5,1.6],[-81.85,5,1.6],[-80,-16,1.6]]]];
let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
// 範例啟動時不載入 arm-blank.js（會連帶載入編輯面板），直角彎桿由 module-block-recipes 自建；資料須與 ARMS.make 完全相同。
{const {ARMS}=await import('../js/blocks/standard-blank.js');await import('../js/blocks/arm-blank.js');const {rightArms}=await import('../js/blocks/module-block-recipes.js');
 for(const angleDeg of [90,270]){const o={kind:'arms',arms:[{holes:7,angleDeg:0},{holes:10,angleDeg}],n:93,origin:{x:0,y:0}};assert.equal(JSON.stringify(rightArms(o)),JSON.stringify(ARMS.make(o)));}   // 存檔形式比對（-0 與 0 相同）
 ok(true,'範例自建直角彎桿與 arm-blank 建立結果相同（90°／270°）');}
await loadUnitStarts();
const GENERAL=new Set(['motor','gear','rack','slider','syringe','anchor','chain','pulley','belt','cam','workpiece']);
// [模組 id, 範例 id, 轉換前非標準零件與其原本接點座標]
// 機架加工也要不變：轉換前後各件 DXF 鑽孔一致（含自動產生的 frame.dxf），避免標準桿被當成機架本體而少開底板孔。
const CONVERTED=[
 ['single-servo-claw','single-servo-claw',{FixedFinger:{ClawMount:[40,0],FixedTip:[40,80]}}],
 // 兩支機架桿＋自動底板 → 一片標準底板 PGBase；軸心、從動軸、安裝點位置不變
 ['parallel-gripper','parallel-gripper',{PGBase:{PGLeftAxis:[-32,0],PGRightAxis:[32,0],PGLeftFixed:[-32,48],PGRightFixed:[32,48],PGMount:[0,-48]}},{PGLeftTop:{'-30':[-38.21,71.18],'30':[-55.18,54.21]},PGRightTop:{'-30':[38.21,71.18],'30':[55.18,54.21]}}]
,
 // 伺服三點板／折線立柱／曲柄／折線擺臂 → 標準座板、L 型件、輸出板、彎桿；所有接點與 0～90° 取物端軌跡不變
 ['swing-intake','competition-roller-intake',{IntakeServoPlate:{INTAKE_PIVOT:[168,144],INTAKE_MOTOR:[200,184],PLATE_END:[336,144]},IntakeFrameColumn:{FRAME_BR:[336,0],FRAME_BL:[176,0]},IntakeArm:{INTAKE_TIP:[75.83623712665124,111.72244103056828]}},{INTAKE_TIP:{'0':[75.84,111.72],'30':[115.87,61.42],'60':[192.57,49.49],'90':[265.05,154.87]}}]
];
const nonBlock=comps=>comps.filter(c=>!c.standardBlank&&!GENERAL.has(c.type)).map(c=>c.id);
for(const [moduleId,exampleId,before,poses={}] of CONVERTED){
  const example=getExample(exampleId),s=normalizeSnapshot(example.snapshot);
  ok(!nonBlock(s.comps).length,`${exampleId}：範例只用標準與廣義積木（${nonBlock(s.comps).join(',')||'無例外'}）`);
  const P=pointCoords(s.comps);
  for(const [cid,pts] of Object.entries(before))for(const [pid,[x,y]] of Object.entries(pts))
    assert.ok(Math.hypot(P[pid].x-x,P[pid].y-y)<1e-9,`${exampleId}:${cid}.${pid} 位置不變`);
  ok(true,`${exampleId}：轉換的零件接點位置不變`);
  const topo=compileTopology(s.comps,{params:{...s.params}},new Set());
  const inputs=s.comps.filter(c=>c.isInput||(c.type==='gear'&&c.motorType)),angles=inputs.length?[...new Set(inputs.flatMap(c=>[c.servoStart??0,c.servoEnd??90]))]:[0];
  ok(angles.every(a=>solveTopology(topo,{...s.params,theta:a}).isValid),`${exampleId}：動力範圍 ${angles.join('／')}° 可解`);
  for(const [pid,at] of Object.entries(poses))for(const [a,[x,y]] of Object.entries(at)){const q=solveTopology(topo,{...s.params,theta:+a}).points[pid];assert.ok(Math.hypot(q.x-x,q.y-y)<0.01,`${exampleId}:${pid}@${a}° (${q.x.toFixed(2)},${q.y.toFixed(2)})`);}
  if(Object.keys(poses).length)ok(true,`${exampleId}：轉換前後同角度的輸出位置相同`);
  const work={...s,topo:s,fabrication:s.fabrication||structuredClone(FABRICATION_DEFAULTS),exportSettings:FABRICATION_DEFAULTS.export};
  const drilled=prepareScopedExport(work,{scope:'assembly'},'dxf').files.map(f=>[f.name,holes(f.text)]);
  assert.deepEqual(drilled,DRILLED[exampleId],`${exampleId}：各件 DXF 鑽孔不變`);ok(true,`${exampleId}：各件 DXF 鑽孔（含機架底板）與轉換前相同，或為註明的機架固定孔`);
  const t=builtinTemplate(moduleId),mc=(t.comps||t.snapshot?.comps||[]);
  ok(mc.length&&!nonBlock(mc).length,`模組「${BUILTIN_MODULES.find(m=>m.id===moduleId).name}」插入後只用標準與廣義積木`);
}
// 只改模組、不改來源範例：四連桿升降臂（來源範例是 48 mm 雙馬達教學版，不在此轉換）。
// 臂長 140→136、工具架 80→96、斜撐 96×72 的對角 120（3-4-5），兩個地面固定點改成 8×14 孔 MG995 標準座板。
{const t=builtinTemplate('fourbar-lift'),s=normalizeSnapshot({kind:'blocks',v:1,comps:t.comps,params:t.params,fabrication:t.fabrication});
 ok(!nonBlock(s.comps).length&&s.comps.every(c=>!['bar','triangle'].includes(c.type)||c.standardBlank),'模組「四連桿升降臂」只用標準與廣義積木');
 const L=Object.fromEntries(s.comps.filter(c=>c.lenParam).map(c=>[c.id,s.params[c.lenParam]]));
 assert.deepEqual(L,{LiftCrank:136,LiftFollower:136,LiftUpright:72,ToolPlate:96,ToolBrace:96,ToolFront:72,ToolDiag:120});ok(true,'四連桿升降臂：各桿孔距都是 8 mm 倍數（斜撐 120）');
 const topo=compileTopology(s.comps,{params:{...s.params}},new Set());
 for(const a of [-60,-30,0,30,60]){const r=solveTopology(topo,{...s.params,thetaDeg:a,motorAngles:{'1':a}}),A=r.points.A,D=r.points.D;assert.ok(r.isValid&&Math.abs(D.y-A.y)<1e-6&&Math.abs(D.x-A.x-96)<1e-6,`升降臂 ${a}°：工具架保持水平`);}
 ok(true,'四連桿升降臂：−60°～60° 可解，工具架保持水平');
 const work={...s,topo:s,fabrication:s.fabrication,exportSettings:FABRICATION_DEFAULTS.export};
 assert.deepEqual(prepareScopedExport(work,{scope:'assembly'},'dxf').files.map(f=>[f.name,holes(f.text)]),FOURBAR_LIFT_DRILLED);ok(true,'四連桿升降臂：各件鑽孔（含 MG995 座孔）固定');}
console.log(`module-blocks: ${pass} passed`);

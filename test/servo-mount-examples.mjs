// MG995 裝在標準 N×5 孔板上的範例：座板尺寸、軸心上格、外購介面孔不算離格、
// 孔／槽之間的材料厚度、運動範圍、保存重開與按需載入。
import assert from 'node:assert/strict';
import {getExample,getExampleLesson,loadUnitStarts,BLOCK_EXAMPLES} from '../js/blocks/examples.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {frameConnectorNodes} from '../js/blocks/model.js';
import {inspectFrameExport,splitMountsByHost,inspectLinkExport,cncPartsForExport,exportFrameAsSvg,exportFrameAsDxf} from '../js/blocks/exporters.js';
import {deriveMotorMounts} from '../js/blocks/build-plan.js';
import {gridIssues} from '../js/blocks/grid-rule.js';
import {compileTopology} from '../js/core/topology.js';
import {solveTopology} from '../js/multilink/solver.js';
import {servoRange} from '../js/blocks/motor-tools.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {encodeSnapshot,decodeShareString} from '../js/share-codec.js';
import {startupSize} from '../tools/startup-size.mjs';

const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
// ---- 幾何小工具：孔（圓）與外形／開口（多邊形）之間的材料厚度 ----
const segDist=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);};
const polyDist=(p,poly)=>Math.min(...poly.map((a,i)=>segDist(p,a,poly[(i+1)%poly.length])));
const inside=(p,r)=>{let h=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[i],b=r[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)h=!h;}return h;};
function clearances(g){
  const out={holeHole:[],holeCut:[],holeEdge:[],cutEdge:[]},outline=g.outlines[0];
  g.holes.forEach((h,i)=>{
    out.holeEdge.push({what:`${h.layer}@${h.x.toFixed(2)},${h.y.toFixed(2)} 到外框`,v:(inside(h,outline)?1:-1)*polyDist(h,outline)-h.r});
    g.holes.forEach((q,j)=>{if(j>i)out.holeHole.push({what:`${h.layer}-${q.layer}`,v:Math.hypot(h.x-q.x,h.y-q.y)-h.r-q.r});});
    g.cutouts.forEach(c=>out.holeCut.push({what:`${h.layer}@${h.x.toFixed(2)},${h.y.toFixed(2)} 到 ${c.layer}`,v:(inside(h,c.points)?-1:1)*polyDist(h,c.points)-h.r}));
  });
  g.cutouts.forEach(c=>out.cutEdge.push({what:`${c.layer} 到外框`,v:Math.min(...c.points.map(p=>polyDist(p,outline)))}));
  return out;
}
const minOf=list=>list.length?Math.min(...list.map(x=>x.v)):Infinity;
const frameOf=(s,fab=s.fabrication)=>{
  const mounts=deriveMotorMounts(s.comps).map(m=>({...m,settings:fab.mg995Mount}));
  return inspectFrameExport(frameConnectorNodes(s.comps),{drive:fab.drive},splitMountsByHost(s.comps,mounts).free);
};

await loadUnitStarts();
const load=id=>normalizeSnapshot(structuredClone(getExample(id).snapshot));
const EXPECT={
  'servo-plate-arm':{len:69,wid:45,cols:8,axisCol:5},
  'servo-plate-fourbar':{len:101,wid:45,cols:12,axisCol:5}
};
const MIN_MATERIAL=1,MIN_EDGE=1.5;
const report={};

for(const [id,e] of Object.entries(EXPECT)){
  assert.ok(getExample(id),`${id} 已登錄`);
  assert.equal(BLOCK_EXAMPLES.filter(x=>x.id===id).length,1);
  assert.equal(getExampleLesson(id).level,'外購件示範');
  const s=load(id),before=JSON.stringify(s);
  // 標準 N×5 板：外框 (N−1)×8＋13 × 45（5 列孔），3 mm 板。
  const g=frameOf(s),d=g.dimensions;
  assert.equal(d.lengthMm,e.len);assert.equal(d.widthMm,e.wid);
  assert.equal((e.cols-1)*8+13,e.len);assert.equal((5-1)*8+13,e.wid);
  assert.equal(g.thicknessMm,3);
  // 軸心是板格點：沿板軸量，到低側邊 6.5 mm 起每 8 mm 一格；第 6 欄 = 索引 5。
  assert.deepEqual(d.axis.u,{x:1,y:0});
  const xs=g.outlines.flat().map(p=>p.x),ys=g.outlines.flat().map(p=>p.y),low=Math.min(...xs),lowY=Math.min(...ys);
  const axis=s.comps.flatMap(c=>[c.p1,c.p2]).find(p=>p?.physicalMotor);
  near((axis.x-low-6.5)/8,e.axisCol,1e-6);near((axis.y-lowY-6.5)/8,2,1e-6);
  // 軸心在第 6 欄中列：格列 x = −40…+(N−2)*8−40，y = −16…+16。
  near(low+6.5,-40);near(Math.min(...ys)+6.5,-16);
  // 外購介面孔（槽、四個耳孔）不被報成離格；整體 gridIssues 為空。
  assert.deepEqual(gridIssues(s.comps,s.params),[]);
  // 耳孔位置由實際匯出幾何重算，不引用常數。
  const ears=g.holes.filter(h=>h.layer==='MG995_SCREW').map(h=>`${h.x.toFixed(2)},${h.y.toFixed(2)}`).sort();
  assert.deepEqual(ears,['-35.35,-5.00','-35.35,5.00','14.15,-5.00','14.15,5.00']);
  const slot=g.cutouts.find(c=>c.layer==='MG995_SLOT');
  assert.ok(slot,'穿板槽');
  const sx=slot.points.map(p=>p.x);near(Math.min(...sx),-33.2);near(Math.max(...sx),10);
  // 孔、槽的材料厚度與到外框距離。
  const c=clearances(g);
  report[id]={frameHoleHole:minOf(c.holeHole),holeCut:minOf(c.holeCut),holeEdge:minOf(c.holeEdge),cutEdge:minOf(c.cutEdge)};
  assert.ok(minOf(c.holeHole)>=MIN_MATERIAL,`孔間材料 ${minOf(c.holeHole)}`);
  assert.ok(minOf(c.holeCut)>=MIN_MATERIAL,`孔到槽材料 ${minOf(c.holeCut)}`);
  assert.ok(minOf(c.holeEdge)>=MIN_EDGE,`孔到外框 ${minOf(c.holeEdge)}`);
  assert.ok(minOf(c.cutEdge)>=MIN_EDGE,`槽到外框 ${minOf(c.cutEdge)}`);
  // 舵盤螺絲孔徑 3.2（作品層 drive.hornScrewMm）。
  assert.equal(s.fabrication.drive.hornScrewMm,3.2);
  // 桿件：孔間材料與孔到棍邊。
  const bars={};
  for(const bar of s.comps.filter(x=>x.type==='bar')){
    const L=s.params[bar.lenParam],geo=inspectLinkExport(bar,L,{drive:s.fabrication.drive}),bc=clearances(geo);
    assert.ok(minOf(bc.holeHole)>=MIN_MATERIAL,`${bar.id} 孔間 ${minOf(bc.holeHole)}`);
    assert.ok(minOf(bc.holeEdge)>=MIN_EDGE,`${bar.id} 孔到邊 ${minOf(bc.holeEdge)}`);
    report[id][bar.id]={holeHole:minOf(bc.holeHole),holeEdge:minOf(bc.holeEdge)};
    bars[bar.id]=geo;
  }
  // 輸入棍的舵盤孔：目前引擎軸心在棍端，13 mm 棍保留中心孔＋沿棍向 +7 一顆（見檔頭限制）。
  const input=s.comps.find(x=>x.isInput),horn=bars[input.id].holes.filter(h=>/HORN/.test(h.layer));
  assert.deepEqual(horn.map(h=>`${h.layer}:${h.x}:${h.y}:${h.r}`).sort(),['MG995_HORN_CENTER:0:0:3','MG995_HORN_SCREW:7:0:1.6']);
  report[id].hornCenter=horn.filter(h=>h.layer==='MG995_HORN_CENTER').length;report[id].hornScrew=horn.filter(h=>h.layer==='MG995_HORN_SCREW').length;
  // 匯出下載路徑：無 NaN，零件齊全。
  const parts=cncPartsForExport(s.comps,{},s.params,{drive:s.fabrication.drive},[]);
  assert.equal(parts.length,s.comps.filter(x=>x.type==='bar').length);
  const files=[];globalThis.document={createElement:()=>({click(){},remove(){}}),body:{appendChild(){}}};
  const oldC=URL.createObjectURL,oldR=URL.revokeObjectURL;URL.createObjectURL=b=>{files.push(b);return 'blob:t';};URL.revokeObjectURL=()=>{};
  const mounts=deriveMotorMounts(s.comps).map(m=>({...m,settings:s.fabrication.mg995Mount}));
  exportFrameAsSvg(frameConnectorNodes(s.comps),{drive:s.fabrication.drive},splitMountsByHost(s.comps,mounts).free);
  exportFrameAsDxf(frameConnectorNodes(s.comps),{drive:s.fabrication.drive},splitMountsByHost(s.comps,mounts).free);
  for(const b of files)assert.ok(!/(NaN|Infinity)/.test(await b.text()));
  assert.equal(files.length,2);URL.createObjectURL=oldC;URL.revokeObjectURL=oldR;
  // 運動：MG995 0°～90°，至少 41 個姿態可解。
  assert.deepEqual(servoRange(s.comps,'1'),{lo:0,hi:90});
  const topo=compileTopology(s.comps,{params:s.params},new Set());
  let solved=0,prev=null;const poses=[];
  for(let k=0;k<=40;k++){
    const r=solveTopology(topo,{thetaDeg:k*90/40,_prevPoints:prev});
    assert.ok(r.isValid&&!r.isUnderconstrained,`${id} θ=${k*90/40}`);solved++;prev=r.points;poses.push(r.points);
  }
  assert.ok(solved>=41);
  report[id].poses=solved;
  // 保存／分享字串／JSON 重開一致，渲染與匯出不改作品。
  assert.equal(JSON.stringify(s),before);
  const snap=toSnapshot(s.comps,{params:s.params},s.counter||1);
  const viaShare=normalizeSnapshot(decodeShareString(encodeSnapshot({...snap,fabrication:s.fabrication})));
  assert.deepEqual(viaShare.comps,s.comps);assert.deepEqual(viaShare.params,s.params);assert.deepEqual(viaShare.fabrication,s.fabrication);
  const viaJson=normalizeSnapshot(JSON.parse(JSON.stringify({...snap,fabrication:s.fabrication})));
  assert.deepEqual(viaJson.comps,s.comps);
  // 重開後座板仍是同一片。
  const g2=frameOf(viaJson);assert.equal(g2.dimensions.lengthMm,e.len);assert.deepEqual(g2.holes,g.holes);
  report[id].poseSample=poses;
}

// ---- 輸出棍範例：棍長、板格孔、8 mm 位置不開孔 ----
{
  const s=load('servo-plate-arm'),arm=s.comps.find(c=>c.id==='ServoArm');
  assert.equal(s.params.ServoArmLen,48);
  assert.deepEqual(arm.holes.map(h=>h.u),[16,24,32,40]);
  assert.ok(!arm.holes.some(h=>h.u===8),'±8 的格孔不開');
  const topo=compileTopology(s.comps,{params:s.params},new Set()),r0=solveTopology(topo,{thetaDeg:0}),r90=solveTopology(topo,{thetaDeg:90});
  near(r0.points.ServoArmTip.x,48);near(r0.points.ServoArmTip.y,0);near(r90.points.ServoArmTip.x,0);near(r90.points.ServoArmTip.y,48);
}
// ---- 四連桿：全部孔距 8 的倍數、搖桿單調往復、傳力角 ----
{
  const s=load('servo-plate-fourbar');
  for(const k of ['FourbarCrank','FourbarCoupler','FourbarRocker'])assert.equal(s.params[k]%8,0);
  const pivot=s.comps.find(c=>c.id==='FourbarPivot').p1,axis=s.comps.find(c=>c.id==='FourbarCrank').p1;
  assert.equal(pivot.x-axis.x,48);
  const L=[48,s.params.FourbarCrank,s.params.FourbarCoupler,s.params.FourbarRocker];
  assert.equal(Math.min(...L),s.params.FourbarCrank,'曲柄最短');
  assert.ok(Math.min(...L)+Math.max(...L)<L.reduce((a,b)=>a+b)-Math.min(...L)-Math.max(...L),'Grashof 曲柄搖桿');
  const topo=compileTopology(s.comps,{params:s.params},new Set()),angles=[],mu=[];let prev=null;
  for(let k=0;k<=40;k++){
    const p=solveTopology(topo,{thetaDeg:k*90/40,_prevPoints:prev}).points;prev=p;
    angles.push(Math.atan2(p.FourbarJ2.y-p.FourbarF.y,p.FourbarJ2.x-p.FourbarF.x)*180/Math.PI);
    const v1={x:p.FourbarJ2.x-p.FourbarJ1.x,y:p.FourbarJ2.y-p.FourbarJ1.y},v2={x:p.FourbarJ2.x-p.FourbarF.x,y:p.FourbarJ2.y-p.FourbarF.y};
    mu.push(Math.acos(Math.abs((v1.x*v2.x+v1.y*v2.y)/(Math.hypot(v1.x,v1.y)*Math.hypot(v2.x,v2.y))))*180/Math.PI);
  }
  const d=angles.slice(1).map((v,i)=>v-angles[i]);
  assert.ok(d.every(x=>x>0),'搖桿隨曲柄單調擺動，沒有死點折返');
  const range=angles.at(-1)-angles[0];assert.ok(range>50&&range<65,`搖桿擺角 ${range}`);
  assert.ok(Math.min(...mu)>=45,`傳力角 ${Math.min(...mu)}`);
  report.fourbar={rockerRangeDeg:+range.toFixed(1),minTransmissionDeg:+Math.min(...mu).toFixed(1)};
}

// ---- P8：預設 8×4 缺口與遠端耳孔重疊；作品層 6×2 不重疊 ----
{
  const s=load('servo-plate-arm'),def=structuredClone(FABRICATION_DEFAULTS);
  assert.deepEqual([s.fabrication.mg995Mount.cableNotchWidthMm,s.fabrication.mg995Mount.cableNotchDepthMm],[6,2]);
  const bad=clearances(frameOf(s,def)).holeCut,ok=clearances(frameOf(s)).holeCut;
  near(minOf(bad),-0.5886,1e-3);       // 預設：孔邊侵入缺口 0.59 mm
  assert.ok(minOf(ok)>=1.3,`作品層缺口 ${minOf(ok)}`);
  report.p8={defaultOverlapMm:+(-minOf(bad)).toFixed(2),workMaterialMm:+minOf(ok).toFixed(2)};
  assert.deepEqual(FABRICATION_DEFAULTS.mg995Mount.cableNotchWidthMm,8,'全域預設不被這些範例改動');
}

// ---- 按需載入：不進首次載入程式 ----
{
  const r=startupSize();
  assert.ok(!r.paths.includes('js/blocks/servo-mount-examples.js'),'舵機座板範例不在首次載入');
  report.startupBytes=r.bytes;
}
console.log('servo-mount-examples:',JSON.stringify(report,(k,v)=>k==='poseSample'?undefined:v));

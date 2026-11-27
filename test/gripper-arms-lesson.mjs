// 夾爪課第 1 步改用彎桿（2026-11-27 數位積木為主）：彎桿第1臂 2 孔（16 mm）、第2臂 6 孔、夾角 90°，
// 「安裝到齒輪」選孔 A／孔 B，並把齒輪輸出孔距改為 16 mm；兩輪各裝一片，播放時夾指跟著輪轉、左右對稱張合。
import assert from 'node:assert/strict';
import {getExample,loadUnitStarts} from '../js/blocks/examples.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import * as Model from '../js/blocks/model.js';
import '../js/blocks/arm-blank.js';
import {makeStandardBlank} from '../js/blocks/standard-blank.js';
import {planGearMemberMount} from '../js/blocks/gear-member-mount.js';
import {compileTopology} from '../js/core/topology.js';
import {solveTopology} from '../js/multilink/solver.js';

let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
await loadUnitStarts();
const start=normalizeSnapshot(getExample('unit5-start').snapshot);
let comps=start.comps,params={...start.params};
const right=comps.find(c=>c.id==='GearB');
ok(right&&right.type==='gear','起始檔有右輪');
for(const [gear,center] of [['GearA','GCA'],['GearB','GCB']]){
  const P=Model.pointCoords(comps);
  const arms=makeStandardBlank({kind:'arms',arms:[{holes:2,angleDeg:0},{holes:6,angleDeg:90}],n:comps.length+80,origin:{x:P[center].x,y:P[center].y+90}});
  ok(arms.ok&&arms.comp.standardBlank.kind==='arms','彎桿：第1臂 2 孔、第2臂 6 孔、夾角 90°');
  const work={comps:[...comps,arms.comp],params:{...params,...arms.params},modules:[]};
  const request={memberId:arms.comp.id,gearId:gear,centerId:arms.comp.p1.id,pinId:arms.comp.p2.id};
  const first=planGearMemberMount(work,request,{positions:Model.pointCoords(work.comps)});
  ok(!first.ok&&first.mismatch&&/16 mm/.test(first.reason)&&!/\d\.\d{3,}/.test(first.reason),`${gear}：孔距不同時先請學生確認（${first.reason}）`);
  const plan=planGearMemberMount(work,{...request,matchRadius:true},{positions:Model.pointCoords(work.comps)});
  ok(plan.ok&&plan.length===16,`${gear}：勾選改為 16 mm 後安裝成功`);
  comps=plan.comps;params=plan.params;
}
const fingers=comps.filter(c=>c.standardBlank?.kind==='arms');
const topo=compileTopology(comps,{params},new Set());
const tips=[0,5,10,15].map(theta=>{const r=solveTopology(topo,{...params,theta});assert.ok(r.isValid,'可解 '+theta);return fingers.map(f=>r.points[f.p3.id]);});
ok(tips.every(([l,r])=>l.y>0&&r.y>0),'0°～15° 兩片長臂都朝同一取物方向');
const gap=tips.map(([l,r])=>r.x-l.x);
ok(gap.every((g,i)=>!i||g>gap[i-1]),`爪尖間距隨角度單調變化：${gap.map(g=>g.toFixed(1)).join(' → ')} mm`);
ok(tips.every(([l,r],i)=>!i||(l.x<tips[i-1][0].x&&r.x>tips[i-1][1].x)),'兩輪反向轉：左爪往左、右爪往右（起始檔 12／16 齒，換成 12 齒後才等角對稱）');
console.log(`gripper-arms-lesson: ${pass} passed`);

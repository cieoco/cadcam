// 翻斗課第 1 步（2026-11-27 數位積木為主）：機架板 12×8 → 舵機裝在機架板上 → 「點兩孔放置」從舵機軸心拉出 40 mm 輸出桿
// → 6×4 板材左下角孔對準輸出桿第 3 孔，兩支插銷接上 → MG995 0°～45° 整片板跟著轉。
import assert from 'node:assert/strict';
import {S} from '../js/blocks/state.js';
import * as Tools from '../js/blocks/tools.js';
import * as Model from '../js/blocks/model.js';
import {makeStandardBlank,isStandardBar} from '../js/blocks/standard-blank.js';
import {planMotorDrop} from '../js/blocks/motor-drop.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {planInsertPin} from '../js/blocks/pin-ops.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {compileTopology} from '../js/core/topology.js';
import {solveTopology} from '../js/multilink/solver.js';

let pass=0;const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
globalThis.document={getElementById:()=>null};globalThis.window={confirm:()=>true};
const coords=()=>Model.pointCoords(S.comps),notes=[];
Tools.init({svg:{style:{}},draw(){},rebuild(){},pause(){},cancelMotorMode(){},deselectLink(){},selectLink(){},selectTriangle(){},pushUndo(){},setBanner(){},clearBanner(){},notify:m=>notes.push(m),worldFromEvent:e=>e?.world,pointCoords:coords,displayPointCoords:coords,snapWorld:()=>2,promptText:s=>s,
 nearestDisplayToPoint:(p,ex=[])=>Object.entries(coords()).find(([id,q])=>!ex.includes(id)&&Math.hypot(p.x-q.x,p.y-q.y)<2)?.[0]});

const frame=makeStandardBlank({kind:'plate',columns:12,rows:8,origin:{x:-40,y:-32},n:1});
frame.comp.p1.type=frame.comp.p2.type='fixed';   // 「⋯ → 設為機架」固定第一、第二孔
const fabrication=structuredClone(FABRICATION_DEFAULTS);
const drop=planMotorDrop({kind:'blocks',v:1,comps:[frame.comp],params:frame.params,fabrication},{position:{x:0,y:0},type:'mg995',face:'back',orientation:'horizontal',angleDeg:0,start:0,end:45});
ok(drop.ok,'舵機點在機架板中間：裝在板上');
Object.assign(S,{comps:drop.comps,topo:{params:drop.params},fabrication,modules:[],counter:10,theta:0,motorAngles:{}});
const motor=S.comps.find(c=>c.type==='motor'),shaft=coords()[motor.p1.id];
Tools.startDrawStandardBar();Tools.startLinkAt(shaft);await Tools.finishDrawLink({world:{x:shaft.x+40,y:shaft.y}});
const out=S.comps.find(c=>c.isInput);
ok(out&&isStandardBar(out)&&S.topo.params[out.lenParam]===40&&out.motorMount?.partId===motor.id,'點兩孔放置從舵機軸心拉 40 mm：標準桿成為舵機輸出桿');
const plate=makeStandardBlank({kind:'plate',columns:6,rows:4,origin:{x:shaft.x+16,y:shaft.y},n:30});
S.comps.push(plate.comp);Object.assign(S.topo.params,plate.params);
const C=coords(),at=(x,y,owner)=>Object.entries(C).find(([id,q])=>id.startsWith(owner)&&Math.hypot(q.x-x,q.y-y)<1e-6)?.[0];
const pairs=[16,24].map(u=>[at(shaft.x+u,shaft.y,plate.comp.id),at(shaft.x+u,shaft.y,out.id)]);
ok(pairs.every(([a,b])=>a&&b),'板材左下角孔對準輸出桿第 3 孔，第 4 孔也重疊');
let work={comps:S.comps,params:S.topo.params};
for(const [i,[from,to]] of pairs.entries()){
  const j=planInsertPin({...work,points:Model.pointCoords(work.comps)},{ownerId:plate.comp.id,otherId:out.id,from,to});
  ok(j.ok,`第 ${i+1} 支插銷：${j.message}`);work={comps:j.comps,params:j.params};
}
const saved=normalizeSnapshot({kind:'blocks',v:1,comps:work.comps,params:work.params,fabrication});
const topo=compileTopology(saved.comps,{params:saved.params},new Set()),corner=saved.comps.find(c=>c.id===plate.comp.id).p3.id;
const poses=[0,20,45].map(thetaDeg=>{const r=solveTopology(topo,{thetaDeg});assert.ok(r.isValid,'可解 '+thetaDeg);return r.points[corner];});
const r0=Math.hypot(poses[0].x-shaft.x,poses[0].y-shaft.y);
ok(poses.every(p=>Math.abs(Math.hypot(p.x-shaft.x,p.y-shaft.y)-r0)<1e-6)&&Math.hypot(poses[2].x-poses[0].x,poses[2].y-poses[0].y)>10,'0°→20°→45°：板角繞舵機軸心轉，距離不變（整片一起轉）');
console.log(`tipping-plate-lesson: ${pass} passed`);

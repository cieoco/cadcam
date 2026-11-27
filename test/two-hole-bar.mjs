// 點兩孔放標準桿件（docs/SDD-TWO-HOLE-BAR.md）：沿用畫桿的吸附，完成時建立 8 mm 孔格標準桿；
// 孔仍各自獨立，由插銷連接；距離不是 8 mm 倍數就拒絕且不改作品。
import assert from 'node:assert/strict';
import {S} from '../js/blocks/state.js';
import * as Tools from '../js/blocks/tools.js';
import * as Model from '../js/blocks/model.js';
import {getExample} from '../js/blocks/examples.js';
import {normalizeSnapshot,toSnapshot} from '../js/blocks/schema.js';
import {planInsertPin} from '../js/blocks/pin-ops.js';
import {isStandardBar} from '../js/blocks/standard-blank.js';
import {isHoleUsed} from '../js/blocks/used-holes.js';
import {compileTopology} from '../js/core/topology.js';
import {solveTopology} from '../js/multilink/solver.js';

let pass=0,undo=0,notes=[];const ok=(c,m)=>{assert.ok(c,m);pass++;console.log('PASS',m);};
globalThis.document={getElementById:()=>null};
const coords=()=>Model.pointCoords(S.comps),nearest=(p,exclude=[],max=2)=>Object.entries(coords()).find(([id,q])=>!exclude.includes(id)&&Math.hypot(q.x-p.x,q.y-p.y)<=max)?.[0]||null;
Tools.init({svg:{style:{},getScreenCTM:()=>null},draw(){},rebuild(){},pause(){},cancelMotorMode(){},deselectLink(){},selectLink(){},selectTriangle(){},pushUndo(){undo++;},setBanner(){},clearBanner(){},notify:m=>notes.push(m),worldFromEvent:e=>e?.world,pointCoords:coords,displayPointCoords:coords,snapWorld:()=>2,promptText:s=>s,nearestDisplayToPoint:nearest});
const event=world=>({world,pointerType:'mouse'});
const load=id=>{const s=normalizeSnapshot(getExample(id).snapshot);Object.assign(S,{comps:structuredClone(s.comps),topo:{params:{...s.params}},counter:s.counter||100,theta:0,motorAngles:{},modules:s.modules||[],undoStack:[]});undo=0;notes=[];};
const draw2=(a,b)=>{Tools.startDrawStandardBar();Tools.startLinkAt(a);return Tools.finishDrawLink(event(b));};

// 1. 補接四連桿：C–D 104 mm → 14 孔標準桿，兩端對齊、孔獨立；兩端插銷後機構閉合可解。
load('fourbar-missing-coupler');
const P=coords(),before=S.comps.length;
await draw2(P.C,P.D);
const bar=S.comps.at(-1);
ok(S.comps.length===before+1&&undo===1&&!notes.length,'點 C、D 兩孔：新增一支桿件、一次復原、沒有錯誤訊息');
ok(isStandardBar(bar)&&S.topo.params[bar.lenParam]===104,'產生標準桿件，孔距 104 mm');
ok(bar.holes.length===12&&bar.holes.every(h=>h.v===0&&h.u%8===0&&h.u>0&&h.u<104),'中間 12 個格孔沿桿身每 8 mm 一個');
ok(Math.hypot(bar.p1.x-P.C.x,bar.p1.y-P.C.y)<1e-9&&Math.hypot(bar.p2.x-P.D.x,bar.p2.y-P.D.y)<1e-9,'兩端對齊 C、D');
ok(![bar.p1.id,bar.p2.id].some(id=>['C','D'].includes(id)),'普通孔不自動共孔，等學生插銷');
ok(bar.holes.every(h=>!isHoleUsed(bar,h,S.comps)),'未用格孔不加工');
let j=planInsertPin({comps:S.comps,params:S.topo.params,points:coords()},{ownerId:bar.id,otherId:'Link1',from:bar.p1.id,to:'C'});ok(j.ok,'插銷接 C：'+j.message);
const b1=j.comps.find(c=>c.id===bar.id);
j=planInsertPin({comps:j.comps,params:j.params,points:Model.pointCoords(j.comps)},{ownerId:bar.id,otherId:'Link3',from:b1.p2.id,to:'D'});ok(j.ok,'插銷接 D（已對齊，含馬達的迴路也能接）：'+j.message);
const topo=compileTopology(j.comps,{params:{...j.params}},new Set());
const solved=[0,90,180,270].map(theta=>solveTopology(topo,{...j.params,theta}));
ok(solved.every(r=>r&&r.isValid!==false&&r.points?.D),'四連桿閉合後 0／90／180／270° 都可解');
const reopened=normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(j.comps,{params:j.params},S.counter,S))));
ok(isStandardBar(reopened.comps.find(c=>c.id===bar.id)),'存檔重開後仍是標準桿件');

// 1b. 雨刷課同一個缺桿：C–D 104 mm。
load('wiper-missing-coupler');
{const W=coords();await draw2(W.C,W.D);const w=S.comps.at(-1);ok(!notes.length&&isStandardBar(w)&&S.topo.params[w.lenParam]===104,'雨刷缺桿：點 C、D 產生 104 mm 標準桿件');}

// 2. 兩孔距離不是 8 mm 倍數：拒絕，作品不變。
load('fourbar-missing-coupler');
const P2=coords(),snap=JSON.stringify(S.comps);
await draw2(P2.A,P2.D);
ok(JSON.stringify(S.comps)===snap&&undo===0,'A–D 不是 8 mm 倍數：不新增零件、不進復原');
ok(notes.length===1&&/不是 8 mm 的倍數/.test(notes[0])&&/兩孔相距/.test(notes[0]),'說明兩孔距離不是 8 mm 倍數：'+notes[0]);
Tools.exitDrawLink();

// 3. 從孔拉到空白處：長度取 8 mm 倍數。
load('fourbar-missing-coupler');
const P3=coords();
await draw2(P3.C,{x:P3.C.x+50,y:P3.C.y+3});
const free=S.comps.at(-1),len=S.topo.params[free.lenParam];
ok(isStandardBar(free)&&len%8===0&&Math.abs(len-48)<1e-9,`從孔拉到空白處：長度取整為 ${len} mm`);

// 4. 滑塊課：曲柄端 A 到滑塊工作孔 P3 相距 88.02 mm；滑塊沿軌道移到剛好 88 mm，不改軌道與尺寸。
load('slider-crank-practice');
const P5=coords(),rail=structuredClone(S.comps.find(c=>c.type==='slider'));
await draw2(P5.A,P5.P3);
const coupler=S.comps.at(-1),slider=S.comps.find(c=>c.type==='slider'),Q=coords();
ok(!notes.length&&isStandardBar(coupler)&&S.topo.params[coupler.lenParam]===88,'A 到 P3：產生 88 mm 標準桿件（12 孔）');
ok(Math.abs(Q.P3.y-P5.P3.y)<1e-9&&Math.abs(Math.hypot(Q.P3.x-P5.A.x,Q.P3.y-P5.A.y)-88)<1e-9&&Math.abs(Q.P3.x-P5.P3.x)<0.1,`滑塊沿軌道移到 x=${Q.P3.x.toFixed(3)}，與 A 相距 88 mm`);
ok(JSON.stringify([slider.p1,slider.p2,slider.lenParam])===JSON.stringify([rail.p1,rail.p2,rail.lenParam])&&Math.hypot(coupler.p2.x-Q.P3.x,coupler.p2.y-Q.P3.y)<1e-9,'軌道不變，桿端對齊新的滑塊位置');
let k=planInsertPin({comps:S.comps,params:S.topo.params,points:coords()},{ownerId:coupler.id,otherId:'Link1',from:coupler.p1.id,to:'A'});ok(k.ok,'插銷接曲柄 A：'+k.message);
const c1=k.comps.find(c=>c.id===coupler.id);
k=planInsertPin({comps:k.comps,params:k.params,points:Model.pointCoords(k.comps)},{ownerId:coupler.id,otherId:slider.id,from:c1.p2.id,to:'P3'});ok(k.ok,'插銷接滑塊 P3：'+k.message);
const {checkSliderLesson}=await import('../js/blocks/lesson-check.js');
const lesson=checkSliderLesson({comps:k.comps,params:k.params});
ok(lesson.status!=='unknown','滑塊課檢查認得這支浮桿：'+lesson.status+' '+(lesson.message||''));

// 5. 再點同一工具＝取消，不寫入。
load('fourbar-missing-coupler');
const snap4=JSON.stringify(S.comps);
Tools.startDrawStandardBar();ok(S.drawingLink&&S.drawKind==='standardBar','進入點兩孔放置');
Tools.startDrawStandardBar();ok(!S.drawingLink&&JSON.stringify(S.comps)===snap4&&undo===0,'再點一次取消，作品不變');

console.log(`two-hole-bar: ${pass} passed`);

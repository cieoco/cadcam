// CNC 加工：讀回 G-code 核對刀沒有吃到零件、有固定橋、切不了會擋；CAM 核心副本與原專案相同。
import fs from 'node:fs';import {createHash} from 'node:crypto';
import {check,report} from './_harness.mjs';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {prepareMotorParts,readStoredProject} from '../js/blocks/project-envelope.js';
import {prepareScopedExport} from '../js/blocks/export-scope.js';
import {FABRICATION_DEFAULTS} from '../js/blocks/fabrication-profile.js';
import {buildCncJob,readProgram,suggestSmallTool,toolPace,workSheetText} from '../js/blocks/cnc-job.js';
import {inside,offsetLoops,toRing} from '../js/blocks/cnc-path.js';
const V=new URL('../js/vendor/svg2gcode/',import.meta.url),sha={'utils.js':'9669b39bd3ad538aabc47689731fccba81cc36423f6a1e102bd365a24008e993','cam/operations.js':'4cc2ac332f9954f341b70f06ae9ec011bc7dd8a75da1384b99ae2f8f43a54e1d','cam/path-optimizer.js':'6cf1e583b73f5e7d778c86f4ad58c3d5bb668143540ca94f5ab1058ddcc96147','cam/validation.js':'73631fb175ea404f6e856366cbb34350da5db8eb36c3cdedb52c0c940a0d8440'};
for(const [f,h] of Object.entries(sha))check('CAM 核心副本沒有被改 '+f,createHash('sha256').update(fs.readFileSync(new URL(f,V),'utf8').replace(/\r\n/g,'\n')).digest('hex')===h);
async function filesOf(id){const raw=JSON.parse(fs.readFileSync(new URL(`../examples/${id}.json`,import.meta.url))),st=raw.snapshot||raw;await prepareMotorParts(st);const s=normalizeSnapshot(readStoredProject(st));return prepareScopedExport({...s,topo:s,fabrication:s.fabrication||structuredClone(FABRICATION_DEFAULTS),exportSettings:FABRICATION_DEFAULTS.export},{scope:'assembly'},'dxf').files;}
const ring=c=>c.type==='CIRCLE'?Array.from({length:180},(_,i)=>({x:c.x+c.r*Math.cos(i*Math.PI/90),y:c.y+c.r*Math.sin(i*Math.PI/90)})):c.points;
/** 刀邊離材料最近多少（負＝吃進去），以及切到底的每一點。 */
function worst(job){let w=Infinity;for(const p of job.programs){const parts=job.sheets[p.sheet].parts.map(q=>({x0:q.x-9,y0:q.y-9,x1:q.x+q.w+9,y1:q.y+q.h+9,outer:q.outer,inner:q.inner.map(ring)}));
 for(const m of p.run.moves){if(!m.k)continue;m.pts.forEach((b,i)=>{const a=m.pts[i-1]||b,n=Math.max(1,Math.ceil(Math.hypot(a.x-b.x,a.y-b.y)/1.5));for(let k=1;k<=n;k++){const c={x:a.x+(b.x-a.x)*k/n,y:a.y+(b.y-a.y)*k/n};
  for(const q of parts){if(c.x<q.x0||c.x>q.x1||c.y<q.y0||c.y>q.y1)continue;const solid=q.outer.some(r=>inside(c,r))&&!q.inner.some(r=>inside(c,r)),d=Math.min(...[...q.outer,...q.inner].map(r=>toRing(c,r)));w=Math.min(w,(solid?-d:d)-p.toolD/2);}}});}}return w;}
for(const id of ['parallel-arm','four-wheel-box-chassis','gear-turret','ball-indexer']){
 const files=await filesOf(id),j=buildCncJob(files,{sheetW:900,sheetH:600,smallD:2}),gap=j.ok?worst(j):NaN;
 check(`${id}：可以產生`,j.ok,j.errors.join('；'));check(`${id}：刀沒有吃進零件`,gap>-.03,`最差 ${gap}`);
 const main=j.programs.at(-1),tabs=main.run.moves.filter(m=>m.k&&m.pts.length&&Math.abs(m.z+2)<1e-6&&Math.hypot(m.pts[0].x-m.pts.at(-1).x,m.pts[0].y-m.pts.at(-1).y)>1).length;
 check(`${id}：每片都有固定橋`,tabs>=2*j.sheets[0].parts.length,`${tabs}`);check(`${id}：小刀先跑`,j.programs[0].toolD===2&&main.toolD===3.175);
 check(`${id}：最深＝板厚＋切穿量`,Math.abs(main.run.deep+j.sheets[0].mm+.2)<1e-6);
}
const arm=await filesOf('parallel-arm'),one=buildCncJob(arm,{});
check('只有 3.175 的刀：螺母槽切不到要擋下，不給程式',!one.ok&&!one.programs.length&&one.errors.some(t=>/窄縫/.test(t)));
check('比刀小的孔只點中心，不會被切大',one.marks.some(t=>/舵盤螺絲孔 ⌀2.2，4 個/.test(t)));
check('建議的小刀真的切得到',(s=>s>0&&buildCncJob(arm,{smallD:s}).ok)(suggestSmallTool(arm,{})));
const plate=(w,h,holes='')=>({name:'P.dxf',text:`0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n8\nCUT\n90\n4\n70\n1\n10\n0\n20\n0\n10\n${w}\n20\n0\n10\n${w}\n20\n${h}\n10\n0\n20\n${h}\n${holes}0\nENDSEC\n0\nEOF`}),hole=(x,r)=>`0\nCIRCLE\n8\nHOLE\n10\n${x}\n20\n20\n40\n${r}\n`;
const m=buildCncJob([plate(80,40,hole(20,1)+hole(40,1.6)+hole(60,4))],{});
check('小孔點中心、3.2 直下、8 mm 繞圈',m.ok&&m.marks.length===1&&/DRILL BY HAND/.test(m.programs[0].text)&&/PROFILE CIRCLE/.test(m.programs[0].text)&&m.programs[0].run.moves.some(q=>q.z===-.5));
check('點中心的孔不會往下鑽',(()=>{const c=m.sheets[0].parts[0].inner.find(e=>e.r===1);return m.programs[0].run.moves.filter(q=>q.k&&Math.hypot(q.pts[0].x-c.x,q.pts[0].y-c.y)<.01).every(q=>q.z>=-.5);})());
check('Mach3 收尾 M30、GRBL 收尾 M2',/M30\r\n$/.test(buildCncJob([plate(80,40)],{postProcessor:'mach3'}).programs[0].text)&&/M2\r\n$/.test(m.programs[0].text));
for(const [k,v] of [['toolD',NaN],['feedXY',0],['safeZ',0],['stepdown',-1],['smallD',4],['tabThickness',3],['sheetW',50]])check(`${k}=${v} 要擋下`,!buildCncJob([plate(80,40)],{[k]:v}).ok);
check('大尺寸超過板材要說出來',/超過板材/.test(buildCncJob([plate(700,500)],{}).errors.join()));
check('小刀放慢進給與每層深度',(p=>p.stepdown===1&&p.feedXY===630)(toolPace({toolD:3.175,stepdown:1.5,feedXY:1000,feedZ:300},2)));
const bad=t=>readProgram(t,{sheetW:100,sheetH:100,safeZ:10,overcut:.2,mm:3,d:3}).errors.join();
check('讀回檢查抓得到：低空快移、超出、太深、NaN',/抬刀/.test(bad('G0 Z1\nG0 X50 Y50'))&&/超出/.test(bad('G0 X50 Y50\nG1 X120 Y50 F100'))&&/還深/.test(bad('G0 X50 Y50\nG1 Z-9 F100'))&&/算不出/.test(bad('G1 XNaN')));
const sq=[{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:0,y:20}],o=offsetLoops(sq,2,'inside');
check('方孔往內偏移是方的、角落留料 0.41 倍半徑',o.loops.length===1&&Math.abs(o.left-2*(Math.SQRT2-1))<1e-6);
check('太窄就沒有路徑',!offsetLoops([{x:0,y:0},{x:20,y:0},{x:20,y:3},{x:0,y:3}],2,'inside').loops.length);
check('加工單寫零點、換刀與沒上機切過',/左下角/.test(workSheetText(buildCncJob(arm,{smallD:2}),'x'))&&/換刀後只重新對 Z/.test(workSheetText(buildCncJob(arm,{smallD:2}),'x'))&&/沒有在您的機台上切過/.test(workSheetText(m,'x')));
const all=[...arm,...await filesOf('four-wheel-box-chassis'),...await filesOf('mecanum-chassis')];check('DXF 孔都有圖層名稱',all.every(f=>!/\nundefined\n/.test(f.text)));
report('cnc-job');

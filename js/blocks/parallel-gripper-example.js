/** Double parallelogram jaws, synchronized by equal external gears.
 * Project demonstration dimensions, not a vendor drawing or verified hardware design.
 */
import {PARKED_MG995} from './module-block-recipes.js';
import {makeStandardBlank} from './standard-blank.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';
const p=(id,x,y,type='floating',extra={})=>({id,type,x,y,...extra});
const d=24/Math.sqrt(2);
const left=p('PGLeftAxis',-32,0,'fixed',{physicalMotor:'1'}),right=p('PGRightAxis',32,0,'fixed');
const lf=p('PGLeftFixed',-32,48,'fixed'),rf=p('PGRightFixed',32,48,'fixed');
const a=p('PGLeftPin',-32-d,d),b=p('PGRightPin',32+d,d);
const c=p('PGLeftTop',-32-d,48+d),e=p('PGRightTop',32+d,48+d);
const bar=(id,p1,p2,lenParam,color)=>({type:'bar',id,p1,p2,lenParam,color,fixedLen:true,snapLength:false,isInput:false});
// 2026-11-28 模組積木化：原本兩支機架桿＋自動底板，改成一片 14×13 孔標準底板當機架。兩個齒輪軸心、兩個從動軸與
// 模組安裝點都落在格孔上；MG995 裝在這片底板背面，座孔與舊自動底板逐孔相同。
const base=(()=>{const b=makeStandardBlank({kind:'plate',columns:14,rows:13,origin:{x:-72,y:-48},n:0}),rename=v=>JSON.parse(JSON.stringify(v).replaceAll('Blank0','PGBase'));
 const comp=rename(b.comp);comp.name='底板';Object.assign(comp,{motorMountPoint:'PGLeftAxis',frameSeparate:true});comp.p1.type=comp.p2.type='fixed';   // 底板即機架：兩個參考角點固定，馬達座支撐才算接到地
 for(const q of [left,right,lf,rf,{id:'PGMount',x:0,y:-48}]){const h=comp.holes.find(h=>h.u===q.x+72&&h.v===q.y+48);h.id=q.id;h.type='fixed';}
 // MG995 本體、耳孔與舵盤旁的格孔停用（與 planActuatorPlateHoles 相同，測試核對）。
 const parked=h=>PARKED_MG995.some(([u,v])=>h.u-40===u&&h.v-48===v);comp.standardBlank.mountHoles=comp.holes.filter(parked);comp.holes=comp.holes.filter(h=>!parked(h));
 return {comp,params:rename(b.params)};})();
// 與使用者的積木夾爪相同：MG995 穿線缺口 6×2 mm（2026-11-28 起也是全域預設；舊預設 8×4 mm 會壓到座板螺絲孔）。
const fabrication=structuredClone(FABRICATION_DEFAULTS);Object.assign(fabrication.mg995Mount,{cableNotchWidthMm:6,cableNotchDepthMm:2});
export const PARALLEL_GRIPPER_EXAMPLE={
 id:'parallel-gripper',title:'雙側平行四連桿夾爪',
 note:'等齒輪同步帶動左右四連桿，兩個夾指保持平行；夾指沿圓弧平移，不是純直線滑台。',
 adjustmentNote:'可調：馬達起終角（已驗證 −30°～30°）、共同臂長。越過死點可能切換分支而失去平行。兩齒輪的輸出半徑與兩從動桿共用臂長；任意改其他孔距可能破壞平行。接觸、承載、層間干涉與五金未驗證。',
 lesson:{group:'manipulator',level:'實戰',use:'比較平行夾指與旋轉式夾爪：開合時夾指方向保持不變。',
  learn:'左右各一組平行四連桿，由同一顆馬達經等齒輪反向同步。',
  try:['點馬達，將起角 −30° 改為 −15°，比較開口','點從動連桿改共同臂長，再確認兩夾指方向','從範例視窗加入目前作品，接到手腕或升降輸出端'],
  predict:'改變開合角度時，兩片夾指會跟著轉斜嗎？',measure:'比較夾指兩孔的連線方向；孔中心間距不是淨開口。',explain:'平行只描述方向；不保證夾持、避碰或直線運動。'},
 snapshot:{kind:'blocks',v:1,counter:9,projectName:'雙側平行夾爪',tracePoints:['PGLeftTop','PGRightTop'],
  params:{theta:0,PG_RADIUS:32,PG_ARM:24,PG_SPAN:48,...base.params},fabrication,
  comps:[
   {type:'gear',id:'PGGearLeft',p1:left,p2:a,radiusParam:'PG_RADIUS',pinRadiusParam:'PG_ARM',teeth:16,module:4,phase:135,motorType:'mg995',servoStart:-30,servoEnd:30,color:'#e74c3c',pinHoleDiameter:3.2,
    motorMount:{motor:'1',center:'PGLeftAxis',outputBody:'PGGearLeft',partId:'PGMotor',frameBody:'PGBase',face:'back',orientation:'follow-frame',angleDeg:180,reversed:false,order:['motor','frameBody','outputBody']}},
   {type:'gear',id:'PGGearRight',p1:right,p2:b,radiusParam:'PG_RADIUS',pinRadiusParam:'PG_ARM',teeth:16,module:4,phase:45,mesh:'PGGearLeft',color:'#3498db',pinHoleDiameter:3.2},
   base.comp,
   bar('PGLeftFollower',lf,c,'PG_ARM','#2ecc71'),bar('PGRightFollower',rf,e,'PG_ARM','#2ecc71'),
   bar('PGLeftJaw',a,c,'PG_SPAN','#f39c12'),bar('PGRightJaw',b,e,'PG_SPAN','#f39c12'),
   {type:'anchor',id:'PGMount',p1:p('PGMount',0,-48,'fixed')}
  ]}
};

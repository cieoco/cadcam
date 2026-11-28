/** 模組逐一積木化（2026-11-28）：逐例核對過的內建範例改用標準積木重組。
 * 只在範例載入時作用；已存作品不遷移。每例的接點、動作與鑽孔驗收見 test/module-blocks.mjs。 */
import {makeStandardBlank,convertStandardOutput,standardizePlainBar} from './standard-blank.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';

// 產生的標準件改用原零件 ID（BlankN → id），接點 ID 另行指定。
const renamed=(made,id)=>JSON.parse(JSON.stringify(made).replaceAll(`Blank${made.n}`,id));
// 兩臂彎桿（第 1 臂 0°、第 2 臂 90° 或 270°）：資料形狀與 arm-blank.js 的 make() 相同（module-blocks 測試逐欄核對）。
// arm-blank.js 載入時會再載入編輯面板，不放進啟動，所以這裡只建立範例需要的直角彎桿。
export function rightArms({arms,n}){
 const id='Blank'+n,[a,b]=arms,s=b.angleDeg===270?-1:1,g=id+'.G',r1=id+'.H',r2=id+'.D',P=(k,x,y)=>({id:`${id}.${k}`,type:'floating',x,y});
 const c={id,type:'triangle',name:'彎桿',p1:P('A',0,0),p2:P('B',8*a.holes,0),p3:P('C',0,8*b.holes*s),stock:{widthMm:13,thicknessMm:3,material:'unspecified'},standardBlank:{kind:'arms',arms:arms.map(({holes,angleDeg})=>({holes,angleDeg}))},color:'#27ae60',snapLength:false,gParam:g,r1Param:r1,r2Param:r2,sign:s,shapeMode:'hull',vertices:[{solve:true,ref:'p1'},{solve:true,ref:'p2'},{solve:true,ref:'p3'}]};
 c.holes=[...Array.from({length:a.holes-1},(_,i)=>({id:`${id}_A0_${i+1}`,u:8*(i+1),v:0})),...Array.from({length:b.holes-1},(_,i)=>({id:`${id}_A1_${i+1}`,u:0,v:8*(i+1)}))].map(h=>({...h,type:'floating',diameter:3.2}));
 return {ok:true,comp:c,params:{[g]:8*a.holes,[r1]:8*b.holes,[r2]:Math.hypot(8*a.holes,8*b.holes)},holeCount:a.holes+b.holes+1};
}
const blank=(opts,id)=>{const made=opts.kind==='arms'?rightArms(opts):makeStandardBlank(opts);if(!made.ok)throw Error(`${id}: ${made.message}`);return renamed({...made,n:opts.n},id);};
const place=(p,id,type,x,y)=>Object.assign(p,{id,type,x,y});
// 與 example-actuator-plates 相同：MG995 本體、耳孔與舵盤螺絲旁的格孔停用（移到 mountHoles，不加工）。
const PARKED_MG995=[[-32,-8],[-24,-8],[-16,-8],[-8,-8],[0,-8],[8,-8],[16,-8],[-32,0],[-24,0],[-16,0],[-8,0],[0,0],[8,0],[-32,8],[-24,8],[-16,8],[-8,8],[0,8],[8,8],[16,8]];
const park=(c,test)=>{const all=c.holes||[];c.standardBlank.mountHoles=all.filter(test);c.holes=all.filter(h=>!test(h));};

/** 擺臂進料（competition-roller-intake）：
 * 伺服三點板 → 22×8 孔標準座板（MG995 穿板，樞軸與板尾是兩個參考角孔）；
 * 折線立柱 → 同平面 L 型件（右立柱 19 孔＋底座 21 孔）；曲柄 → 三列輸出板；
 * 連桿 → 標準桿；黑色折線臂 → 彎桿（7 孔＋10 孔、90°）。所有接點座標不變。 */
export function blockifyRollerIntake(s){
 const C=s.comps,at=id=>C.findIndex(c=>c.id===id);
 if(C.find(c=>c.id==='IntakeServoPlate')?.standardBlank)return s;   // 已轉過
 const pts=Object.fromEntries(C.flatMap(c=>['p1','p2','p3'].map(k=>c[k]).filter(Boolean)).map(p=>[p.id,p]));
 const P=id=>pts[id];
 // 座板：原點＝樞軸，第 1 邊沿 +x 到板尾。
 const plate=blank({kind:'plate',columns:22,rows:8,n:91,origin:{x:P('INTAKE_PIVOT').x,y:P('INTAKE_PIVOT').y}},'IntakeServoPlate');
 const pc=plate.comp;pc.name='標準舵機座板';pc.color='#95a5a6';
 place(pc.p1,'INTAKE_PIVOT','fixed',P('INTAKE_PIVOT').x,P('INTAKE_PIVOT').y);place(pc.p2,'PLATE_END','fixed',P('PLATE_END').x,P('PLATE_END').y);
 const ax=P('INTAKE_MOTOR'),mh=pc.holes.find(h=>Math.abs(h.u+pc.p1.x-ax.x)<1e-6&&Math.abs(h.v+pc.p1.y-ax.y)<1e-6);
 Object.assign(mh,{id:'INTAKE_MOTOR',type:'fixed'});Object.assign(pc,{frameSeparate:true,motorMountPoint:'INTAKE_MOTOR'});
 park(pc,h=>PARKED_MG995.some(([u,v])=>Math.abs(h.u+pc.p1.x-ax.x+u)<1e-6&&Math.abs(h.v+pc.p1.y-ax.y-v)<1e-6));
 // 立柱 L 型件：角在右下（FRAME_BR），第 1 臂朝上到板尾、第 2 臂（左轉 90°）沿地面到 FRAME_BL。
 const br=P('FRAME_BR'),up=P('PLATE_END').y-br.y,left=br.x-P('FRAME_BL').x;
 const col=blank({kind:'l',lengthMm:up,heightMm:left,armRows:1,n:92,origin:{x:0,y:0}},'IntakeFrameColumn'),cc=col.comp;
 cc.name='立柱底座 L 型件';cc.color='#95a5a6';
 place(cc.p1,'FRAME_BR','fixed',br.x,br.y);place(cc.p2,'PLATE_END','fixed',br.x,br.y+up);place(cc.p3,'FRAME_BL','fixed',br.x-left,br.y);
 // 彎桿：中心孔＝彎折點（ARM_LINK），第 1 臂到樞軸、第 2 臂到取物端；取物端在順時針側，故第 2 臂 270°。
 const old=C[at('IntakeArm')],link=old.p2,a1=Math.hypot(P('INTAKE_PIVOT').x-link.x,P('INTAKE_PIVOT').y-link.y),a2=Math.hypot(old.p3.x-link.x,old.p3.y-link.y);
 const arm=blank({kind:'arms',arms:[{holes:Math.round(a1/8),angleDeg:0},{holes:Math.round(a2/8),angleDeg:270}],n:93,origin:{x:0,y:0}},'IntakeArm'),ac=arm.comp;
 ac.color=old.color;ac.name='進料彎桿';
 place(ac.p1,'ARM_LINK','floating',link.x,link.y);place(ac.p2,'INTAKE_PIVOT','fixed',P('INTAKE_PIVOT').x,P('INTAKE_PIVOT').y);place(ac.p3,'INTAKE_TIP','floating',old.p3.x,old.p3.y);
 // 曲柄：取消朝向定位點，改由座板背面的馬達座決定本體方向（與其他標準座板範例相同）。
 const crank=C[at('IntakeCrank')];delete crank.mountLocatorPoint;
 crank.motorMount={motor:String(crank.physicalMotor||'1'),center:'INTAKE_MOTOR',frameBody:'IntakeServoPlate',outputBody:'IntakeCrank',orientation:'horizontal',reversed:false,face:'back',order:['motor','frameBody','outputBody']};
 for(const key of ['INTAKE_PLATE_G','INTAKE_PLATE_R1','INTAKE_PLATE_R2','INTAKE_COL_G','INTAKE_COL_R1','INTAKE_COL_R2','INTAKE_ARM_G','INTAKE_ARM_R1','INTAKE_ARM_R2'])delete s.params[key];
 Object.assign(s.params,plate.params,col.params,arm.params);
 C[at('IntakeServoPlate')]=pc;C[at('IntakeFrameColumn')]=cc;C[at('IntakeArm')]=ac;
 C.splice(at('IntakeServoDir'),1);
 const out=convertStandardOutput(crank,s.params,C);if(!out.ok)throw Error('IntakeCrank: '+out.message);
 C[at('IntakeCrank')]=out.comp;Object.assign(s.params,out.params);
 park(out.comp,h=>Math.abs(h.u)===8&&h.v===0||h.u===0&&Math.abs(h.v)===8);
 const coupler=C[at('IntakeCoupler')];
 // 連桿 64 mm 在格上，原本就由自動積木化轉成標準桿（blockifyBars），不再處理。
 s.fabrication=structuredClone(s.fabrication||FABRICATION_DEFAULTS);s.fabrication.mg995Mount.cableNotchWidthMm=6;s.fabrication.mg995Mount.cableNotchDepthMm=2;
 return s;
}

/** 四連桿升降臂模組（fourbar-lift，由 module-ops 放大後呼叫）：兩個地面固定點 → 8×14 孔標準座板
 * （MG995 裝在背面、O2 為板上固定孔，取代自動機架）；曲柄 → 三列輸出板；其餘桿（含 120 mm 斜撐）→ 標準桿。 */
export function blockifyFourbarLift(t){
 const C=t.comps,at=id=>C.findIndex(c=>c.id===id),O1=C[at('LiftCrank')].p1,O2=C[at('LiftFollower')].p1;
 const made=blank({kind:'plate',columns:8,rows:14,n:94,origin:{x:O1.x-40,y:O1.y-16}},'LiftBase'),pc=made.comp;
 pc.name='標準舵機座板';pc.p1.type=pc.p2.type='fixed';Object.assign(pc,{frameSeparate:true,motorMountPoint:O1.id});
 const h1=pc.holes.find(h=>Math.abs(h.u+pc.p1.x-O1.x)<1e-6&&Math.abs(h.v+pc.p1.y-O1.y)<1e-6);Object.assign(h1,{id:O1.id,type:'fixed'});
 const h2=pc.holes.find(h=>Math.abs(h.u+pc.p1.x-O2.x)<1e-6&&Math.abs(h.v+pc.p1.y-O2.y)<1e-6);Object.assign(h2,{id:O2.id,type:'fixed'});
 park(pc,h=>PARKED_MG995.some(([u,v])=>Math.abs(h.u+pc.p1.x-O1.x-u)<1e-6&&Math.abs(h.v+pc.p1.y-O1.y-v)<1e-6));
 for(const id of ['Anchor1','Anchor2'])if(at(id)>=0)C.splice(at(id),1);
 C.unshift(pc);Object.assign(t.params,made.params);
 const crank=C[at('LiftCrank')];
 crank.motorMount={motor:String(crank.physicalMotor||'1'),center:O1.id,frameBody:'LiftBase',outputBody:crank.id,orientation:'horizontal',reversed:true,face:'back',order:['motor','frameBody','outputBody']};
 const out=convertStandardOutput(crank,t.params,C);if(!out.ok)throw Error('LiftCrank: '+out.message);
 C[at('LiftCrank')]=out.comp;Object.assign(t.params,out.params);
 park(out.comp,h=>Math.abs(h.u)===8&&h.v===0||h.u===0&&Math.abs(h.v)===8);
 t.params.LIFT_TOOL_DIAG=Math.round(t.params.LIFT_TOOL_DIAG);   // 96×72 的對角 120，去掉浮點尾數
 for(const id of ['LiftFollower','LiftUpright','ToolPlate','ToolBrace','ToolFront','ToolDiag']){const c=C[at(id)];if(!c.standardBlank&&!standardizePlainBar(c,t.params))throw Error(id+' 無法轉成標準桿');}
 // 新座板佔一層：活動件前移 2 mm（與 example-actuator-plates 相同）。
 for(const c of C)if(c!==pc&&['bar','triangle'].includes(c.type)&&['p1','p2','p3'].filter(k=>c[k]?.type==='fixed').length<2)c.zlift=(c.zlift||0)+2;
 t.fabrication=structuredClone(FABRICATION_DEFAULTS);t.fabrication.mg995Mount.cableNotchWidthMm=6;t.fabrication.mg995Mount.cableNotchDepthMm=2;
 return t;
}

/** 模組逐一積木化（2026-11-28）：逐例核對過的內建範例改用標準積木重組。
 * 只在範例載入時作用；已存作品不遷移。每例的接點、動作與鑽孔驗收見 test/module-blocks.mjs。 */
import {makeStandardBlank,convertStandardOutput,standardizePlainBar} from './standard-blank.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';

// 產生的標準件改用原零件 ID（BlankN → id），接點 ID 另行指定。
const renamed=(made,id)=>JSON.parse(JSON.stringify(made).replaceAll(`Blank${made.n}`,id));
// 兩臂彎桿（第 1 臂 0°、第 2 臂任意夾角）：資料形狀與 arm-blank.js 的 make() 相同（module-blocks 測試逐欄核對）。
// arm-blank.js 載入時會再載入編輯面板，不放進啟動，所以這裡只建立範例需要的兩臂彎桿。
const unit=d=>{const r=d%360;return r===0?[1,0]:r===90?[0,1]:r===180?[-1,0]:r===270?[0,-1]:[Math.cos(d*Math.PI/180),Math.sin(d*Math.PI/180)];};
export function twoArms({arms,n}){
 const id='Blank'+n,[a,b]=arms,[cx,cy]=unit(b.angleDeg),end={x:8*b.holes*cx,y:8*b.holes*cy},s=end.y<0?-1:1,g=id+'.G',r1=id+'.H',r2=id+'.D',P=(k,x,y)=>({id:`${id}.${k}`,type:'floating',x,y});
 const c={id,type:'triangle',name:'彎桿',p1:P('A',0,0),p2:P('B',8*a.holes,0),p3:P('C',end.x,end.y),stock:{widthMm:13,thicknessMm:3,material:'unspecified'},standardBlank:{kind:'arms',arms:arms.map(({holes,angleDeg})=>({holes,angleDeg}))},color:'#27ae60',snapLength:false,gParam:g,r1Param:r1,r2Param:r2,sign:s,shapeMode:'hull',vertices:[{solve:true,ref:'p1'},{solve:true,ref:'p2'},{solve:true,ref:'p3'}]};
 c.holes=[...Array.from({length:a.holes-1},(_,i)=>({id:`${id}_A0_${i+1}`,u:8*(i+1),v:0})),...Array.from({length:b.holes-1},(_,i)=>({id:`${id}_A1_${i+1}`,u:8*(i+1)*cx,v:8*(i+1)*cy*s}))].map(h=>({...h,type:'floating',diameter:3.2}));
 return {ok:true,comp:c,params:{[g]:8*a.holes,[r1]:8*b.holes,[r2]:Math.hypot(end.x-8*a.holes,end.y)},holeCount:a.holes+b.holes+1};
}
const blank=(opts,id)=>{const made=opts.kind==='arms'?twoArms(opts):makeStandardBlank(opts);if(!made.ok)throw Error(`${id}: ${made.message}`);return renamed({...made,n:opts.n},id);};
const place=(p,id,type,x,y)=>Object.assign(p,{id,type,x,y});
// 與 example-actuator-plates 相同：MG995 本體、耳孔與舵盤螺絲旁的格孔停用（移到 mountHoles，不加工）。
export const PARKED_MG995=[[-32,-8],[-24,-8],[-16,-8],[-8,-8],[0,-8],[8,-8],[16,-8],[-32,0],[-24,0],[-16,0],[-8,0],[0,0],[8,0],[-32,8],[-24,8],[-16,8],[-8,8],[0,8],[8,8],[16,8]];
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

/** 針筒升降臂模組（hydraulic-lift，module-ops 呼叫；H02 教學範例不變）：
 * 機架桿（固定環在端點，13 mm 桿容不下環孔）改成 3 列 20 孔標準機架板；連桿 32 補標準桿格孔；臂原是三點共線的折線板（176＋80＝256），改成 256 mm 標準桿，
 * 連桿接點 H2B 是桿上第 176 mm 的孔。所有接點座標不變。 */
export function blockifyHydraulicLift(t){
 const C=t.comps,at=id=>C.findIndex(c=>c.id===id),arm=C[at('H2Arm')];
 const bar={id:'H2Arm',type:'bar',color:arm.color,p1:arm.p1,p2:arm.p3,lenParam:arm.r1Param,fixedLen:true,snapLength:false,isInput:false,stock:{widthMm:13,thicknessMm:3,material:'unspecified'},
  holes:[{id:arm.p2.id,u:t.params[arm.gParam],v:0,type:'floating',diameter:3.2}]};
 for(const k of [arm.gParam,arm.r2Param])delete t.params[k];
 C[at('H2Arm')]=bar;
 for(const c of [C[at('H2Coupler')],bar])if(!standardizePlainBar(c,t.params))throw Error(c.id+' 無法轉成標準桿');
 const f=C[at('H2Frame')];syringeFramePlate(t,{frameId:'H2Frame',syringeId:'H2Syringe',A:f.p1,O:f.p2,pre:16,rows:3,n:95});
 t.outputs=[{id:'tool',name:'臂端',at:bar.p2.id,body:{kind:'bar',id:'H2Arm'}}];
 return t;
}

/** 針筒夾爪模組（hydraulic-gripper；H03 教學範例不變）：機架桿改成 5 列 22 孔標準機架板（固定環在 A 孔、上下各 12 mm）；上連桿 64 補標準桿格孔；
 * 兩片交叉夾爪（樞軸—連桿孔 56 mm 與外加尖端的折線板）改成彎桿：中心孔＝樞軸，第 1 臂 7 孔到連桿孔，
 * 第 2 臂 10 孔沿 3-4-5 方向到夾爪尖端（尖端由原本的 (−64, ∓40) 調到格上 (−64, ∓48)）。樞軸與連桿接點不變。 */
export function blockifyHydraulicGripper(t){
 const C=t.comps,at=id=>C.findIndex(c=>c.id===id),a345=Math.atan2(3,4)*180/Math.PI;
 [['H3JawA','H3TipA',-1,98],['H3JawB','H3TipB',1,99]].forEach(([id,tipId,side,n])=>{
  const old=C[at(id)],O=old.p1,U=old.p2,L=Math.hypot(U.x-O.x,U.y-O.y),u={x:(U.x-O.x)/L,y:(U.y-O.y)/L},v={x:-u.y,y:u.x};
  const made=blank({kind:'arms',arms:[{holes:Math.round(L/8),angleDeg:0},{holes:10,angleDeg:side<0?180+a345:180-a345}],n},id),c=made.comp;
  Object.assign(c,{name:'夾爪彎桿',color:old.color,stock:{...c.stock,...old.stock}});
  place(c.p1,O.id,O.type,O.x,O.y);place(c.p2,U.id,U.type,U.x,U.y);place(c.p3,tipId,'floating',O.x-64*u.x+48*side*v.x,O.y-64*u.y+48*side*v.y);
  for(const k of [old.gParam,old.r1Param,old.r2Param])delete t.params[k];
  Object.assign(t.params,made.params);C[at(id)]=c;
 });
 if(!standardizePlainBar(C[at('H3Upper')],t.params))throw Error('H3Upper 無法轉成標準桿');
 const f=C[at('H3Frame')];syringeFramePlate(t,{frameId:'H3Frame',syringeId:'H3Syringe',A:f.p1,O:f.p2,pre:16,rows:5,n:96});
 return t;
}

/** 針筒旋轉底盤模組（hydraulic-base；H07 教學範例不變）：兩片圓盤屬專用機件（中心孔＋工作孔），不轉；
 * 連桿 64 mm 由 10 mm 寬細條改成 13 mm 標準桿（板厚 2 mm 與前移層次照舊）。 */
export function blockifyHydraulicBase(t){
 const c=t.comps.find(c=>c.id==='H7Coupler');c.stock={...c.stock,widthMm:13};
 if(!standardizePlainBar(c,t.params))throw Error('H7Coupler 無法轉成標準桿');
 return t;
}

// 針筒機架板：沿「固定環 A → 樞軸 O」放一片 3 或 5 列標準板，A、O 是板上固定孔，兩個參考角孔固定。
// rows 列、A 在第 pre 孔：留出固定環（筒身兩側各 12 mm）與 1 mm 留邊；格孔與固定環衝突者由 planActuatorPlateHoles 停用。
function syringeFramePlate(t,{frameId,syringeId,A,O,pre,rows,n}){
 const L=Math.hypot(O.x-A.x,O.y-A.y),u={x:(O.x-A.x)/L,y:(O.y-A.y)/L},v={x:-u.y,y:u.x},mid=8*((rows-1)/2),len=pre+L;
 const made=blank({kind:'plate',lengthMm:len,heightMm:8*(rows-1),n,origin:{x:0,y:0}},frameId),c=made.comp,old=t.comps.find(c=>c.id===frameId);
 const at=(du,dv)=>({x:A.x+(du-pre)*u.x+(dv-mid)*v.x,y:A.y+(du-pre)*u.y+(dv-mid)*v.y});
 for(const [p,du,dv] of [[c.p1,0,0],[c.p2,len,0],[c.p3,0,2*mid]])Object.assign(p,at(du,dv));
 c.p1.type=c.p2.type='fixed';Object.assign(c,{name:'標準針筒機架板',color:old.color,frameSeparate:true});
 for(const [P,du] of [[A,pre],[O,len]])Object.assign(c.holes.find(h=>Math.abs(h.u-du)<1e-6&&Math.abs(h.v-mid)<1e-6),{id:P.id,type:'fixed'});
 delete t.params[old.lenParam];Object.assign(t.params,made.params);t.comps[t.comps.indexOf(old)]=c;
 const y=t.comps.find(c=>c.id===syringeId),ax=(y.axisDeg||0)*Math.PI/180,w={x:-12*Math.sin(ax),y:12*Math.cos(ax)};
 y.a={componentId:frameId,u:pre,v:mid};
 // 固定環兩孔（筒身兩側 12 mm、孔徑 3.5）旁 1 mm 內的格孔停用，與 planActuatorPlateHoles 判定相同（測試核對）。
 const ring=[1,-1].map(k=>({u:pre+k*(w.x*u.x+w.y*u.y),v:mid+k*(w.x*v.x+w.y*v.y)}));
 park(c,h=>ring.some(r=>Math.hypot(h.u-r.u,h.v-r.v)<1.75+h.diameter/2+1));
}

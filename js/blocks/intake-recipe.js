/** 模組逐一積木化（2026-11-28）：逐例核對過的內建範例改用標準積木重組。
 * 只在範例載入時作用；已存作品不遷移。每例的接點、動作與鑽孔驗收見 test/module-blocks.mjs。 */
import {makeStandardBlank,convertStandardOutput,standardizePlainBar} from './standard-blank.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';

// 產生的標準件改用原零件 ID（BlankN → id），接點 ID 另行指定。
const renamed=(made,id)=>JSON.parse(JSON.stringify(made).replaceAll(`Blank${made.n}`,id));
// 兩臂彎桿，同 arm-blank.js make()（該檔會帶入編輯面板，不放進啟動；測試逐欄核對）。
const unit=d=>{const r=d%360;return r===0?[1,0]:r===90?[0,1]:r===180?[-1,0]:r===270?[0,-1]:[Math.cos(d*Math.PI/180),Math.sin(d*Math.PI/180)];};
export function twoArms({arms,n}){
 const id='Blank'+n,[a,b]=arms,[cx,cy]=unit(b.angleDeg),end={x:8*b.holes*cx,y:8*b.holes*cy},s=end.y<0?-1:1,g=id+'.G',r1=id+'.H',r2=id+'.D',P=(k,x,y)=>({id:`${id}.${k}`,type:'floating',x,y});
 const c={id,type:'triangle',name:'彎桿',p1:P('A',0,0),p2:P('B',8*a.holes,0),p3:P('C',end.x,end.y),stock:{widthMm:13,thicknessMm:3,material:'unspecified'},standardBlank:{kind:'arms',arms:arms.map(({holes,angleDeg})=>({holes,angleDeg}))},color:'#27ae60',snapLength:false,gParam:g,r1Param:r1,r2Param:r2,sign:s,shapeMode:'hull',vertices:[{solve:true,ref:'p1'},{solve:true,ref:'p2'},{solve:true,ref:'p3'}]};
 c.holes=[...Array.from({length:a.holes-1},(_,i)=>({id:`${id}_A0_${i+1}`,u:8*(i+1),v:0})),...Array.from({length:b.holes-1},(_,i)=>({id:`${id}_A1_${i+1}`,u:8*(i+1)*cx,v:8*(i+1)*cy*s}))].map(h=>({...h,type:'floating',diameter:3.2}));
 return {ok:true,comp:c,params:{[g]:8*a.holes,[r1]:8*b.holes,[r2]:Math.hypot(end.x-8*a.holes,end.y)},holeCount:a.holes+b.holes+1};
}
export const blank=(opts,id)=>{const made=opts.kind==='arms'?twoArms(opts):makeStandardBlank(opts);if(!made.ok)throw Error(`${id}: ${made.message}`);return renamed({...made,n:opts.n},id);};
export const place=(p,id,type,x,y)=>Object.assign(p,{id,type,x,y});
// 與 example-actuator-plates 相同：MG995 本體、耳孔與舵盤螺絲旁的格孔停用（移到 mountHoles，不加工）。
export const PARKED_MG995=[[-32,-8],[-24,-8],[-16,-8],[-8,-8],[0,-8],[8,-8],[16,-8],[-32,0],[-24,0],[-16,0],[-8,0],[0,0],[8,0],[-32,8],[-24,8],[-16,8],[-8,8],[0,8],[8,8],[16,8]];
export const park=(c,test)=>{const all=c.holes||[];c.standardBlank.mountHoles=all.filter(test);c.holes=all.filter(h=>!test(h));};

/** 擺臂進料：座板、L 型立柱、輸出板、直角彎桿；接點不變（細節見 TEACHING-CHANGELOG 2026.11.28.4）。 */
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

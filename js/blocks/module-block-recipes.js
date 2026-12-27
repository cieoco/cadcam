import { standardizePlainBar, convertStandardOutput } from './standard-blank.js';
import { FABRICATION_DEFAULTS } from './fabrication-profile.js';
import { blank, place, park, PARKED_MG995 } from './intake-recipe.js';
export { twoArms, PARKED_MG995, blockifyRollerIntake } from './intake-recipe.js';
/** 四連桿升降臂模組：MG995 標準座板、輸出板、標準桿（見 TEACHING-CHANGELOG 2026.11.28.5）。 */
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

/** 針筒升降臂模組：標準機架板、256 mm 標準臂（連桿接 176 mm 孔）；臂端軌跡不變（2026.11.28.7）。 */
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

/** 針筒夾爪模組：標準機架板、3-4-5 彎桿夾爪（尖端調到格上）；連桿接點不變（2026.11.28.7）。 */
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

/** 針筒旋轉底盤模組：圓盤屬動力與傳動不轉；連桿改 13 mm 標準桿（2026.11.28.7）。 */
export function blockifyHydraulicBase(t){
 const c=t.comps.find(c=>c.id==='H7Coupler');c.stock={...c.stock,widthMm:13};
 if(!standardizePlainBar(c,t.params))throw Error('H7Coupler 無法轉成標準桿');
 return t;
}

// 針筒機架板：沿「固定環 A → 樞軸 O」放一片 3 或 5 列標準板，A、O 是板上固定孔，兩個參考角孔固定。
// A 前留 pre mm 給固定環孔（筒身兩側 12 mm）。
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

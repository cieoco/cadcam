import {defaultFingerSegments,fingerOutline,HANG_BIN_REAR_SEAT} from './finger-geometry.js';
import {CABINET_ROLES,normalizeCabinet,cabinetSize,cabinetOutline} from './cabinet-geometry.js';
import {RACK_ROLES,normalizeRack,rackSize,rackOutline,rackHoles} from './rack-geometry.js';
import {isShellRole,normalizeShell,shellSize,shellOutline} from './shell-geometry.js';
import {halfLap,normalizeDivider,dividerSize,dividerOutline} from './divider-geometry.js';
import {binOutline,GUIDE_SIZE,HANG_ROLES,HANG_THICKNESS,hangerOutline,stackGeometry,WALL_ROLES} from './stack-geometry.js';
const dividers=['dividerLong','dividerShort'];
/** Saved-data contract (eager); defaults, names and joint layout are in box-config.js (lazy). */
const bounds={lengthMm:[60,400],widthMm:[60,400],heightMm:[25,120],thicknessMm:[2.5,6],flangeMm:[4,20],tabWidthMm:[4,20],tabPitchMm:[12,200],clearanceMm:[0,1],screwLengthMm:[8,30],maxJointSpacingMm:[30,200],jointEndMarginMm:[5,40]},legacy={maxJointSpacingMm:80,jointEndMarginMm:15},sides=['front','back','left','right'];
export {bounds as BOX_BOUNDS};
/** Pre-B2 files: five panels, one set per edge. */
export function normalizeBoxSettings(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.jointKind==='cabinet')return normalizeCabinet(raw);
 if(raw.jointKind==='rack')return normalizeRack(raw);
 if(raw.jointKind==='shell')return normalizeShell(raw);
 if(raw.jointKind!==undefined&&!['m3','finger'].includes(raw.jointKind))return null;
 if(raw.jointKind==='finger'){
  const out={};
  for(const k of ['lengthMm','widthMm','heightMm','thicknessMm','clearanceMm']){
   const [low,max]=bounds[k],min=k==='lengthMm'&&raw.hangBin===true?58:low,v=raw[k]??(k==='clearanceMm'?0:undefined);
   if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)return null;
   out[k]=v;
  }
  const {stackSide,hangFaces,hangBin}=raw;
  if((stackSide!==undefined&&typeof stackSide!=='boolean')||
     (hangFaces!==undefined&&(!Array.isArray(hangFaces)||hangFaces.some(role=>!WALL_ROLES.includes(role))||new Set(hangFaces).size!==hangFaces.length))||
     (hangBin!==undefined&&typeof hangBin!=='boolean'))return null;
  const wallThicknessMm=raw.wallThicknessMm??6;
  if(hangBin&&(!Number.isFinite(wallThicknessMm)||wallThicknessMm<2.5||wallThicknessMm>6))return null;
  const segments=raw.fingerSegments??defaultFingerSegments(out),fingerSegments={};
  for(const k of ['length','width','height']){
   const n=segments[k];
   if(!Number.isInteger(n)||n<3||n%2!==1||n>99||out[k+'Mm']/n<=out.clearanceMm)return null;
   fingerSegments[k]=n;
  }
  if(hangBin&&(out.heightMm-HANG_BIN_REAR_SEAT)/(fingerSegments.height-1)<=out.clearanceMm)return null;
  // 十字隔板是選用件；給了但尺寸不合法就整筆拒絕，不靜默丟掉。
  const divider=raw.divider===undefined?null:normalizeDivider({...out,divider:raw.divider});
  if(raw.divider!==undefined&&!divider)return null;
  return {...out,jointKind:'finger',fingerSegments,...(divider?{divider}:{}),...(stackSide?{stackSide}:{}),...(hangFaces?.length?{hangFaces:[...hangFaces]}:{}),...(hangBin?{hangBin,wallThicknessMm}:{}),panels:{lid:false,front:true,back:true,left:true,right:true}};
 }
 const out={};for(const [k,[min,max]] of Object.entries(bounds)){const v=raw[k]??legacy[k];if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>(k==='thicknessMm'?3.5:max))return null;out[k]=v;}
 const n=raw.jointsPerEdge??1,P=['lid',...sides],p=raw.panels??Object.fromEntries(P.map(k=>[k,k!=='lid']));
 if(n!=='auto'&&!(Number.isInteger(n)&&n>=1&&n<=6)||P.some(k=>typeof p[k]!=='boolean'))return null;
 return {...out,jointsPerEdge:n,panels:Object.fromEntries(P.map(k=>[k,p[k]]))};
}
// panel-cuts.js registers itself when loaded (see prepareMotorParts); unloaded, the new fields reject.
export let panelCuts;
export const registerPanelCuts=c=>{panelCuts=c;};
const extras=(raw,out)=>['cuts','item','product','shape','openings'].every(k=>raw[k]===undefined)?out:panelCuts?.extras(raw,out)??null;
export function normalizeBoxPanel(raw){
 if(raw?.v===1&&raw.role==='sheet'&&raw.chassisDeck!==undefined){
  if(![1,-1].includes(raw.chassisDeck)||raw.settings?.lengthMm!==86||raw.settings.widthMm!==208.2||raw.settings.thicknessMm!==2||raw.settings.lap||raw.cuts||raw.shape||raw.openings)return null;
  return {v:1,role:'sheet',chassisDeck:raw.chassisDeck,settings:{lengthMm:86,widthMm:208.2,thicknessMm:2}};
 }
 if(raw?.v===1&&raw.role==='sheet'&&raw.settings){
  const {lengthMm:l,widthMm:w,thicknessMm:t,lap:a}=raw.settings;
  if(![l,w,t].every(Number.isFinite)||l<8||l>10000||w<8||w>10000||t<2.5||t>3.5)return null;
  if(a!==undefined&&(!a||![a.at,a.width,a.gap].every(Number.isFinite)||typeof a.upper!=='boolean'||a.width<=0||a.gap<0||a.gap>t/4||Math.min(a.at,l-a.at)<=a.width/2))return null;
  return extras(raw,{v:1,role:'sheet',settings:{lengthMm:l,widthMm:w,thicknessMm:t,...(a?{lap:{at:a.at,width:a.width,gap:a.gap,upper:a.upper}}:{})}});
 }
 if(!raw||raw.v!==1||typeof raw.rootPart!=='string'||!/^\w[\w.-]*$/.test(raw.rootPart))return null;
 if(raw.role==='guide'){
  if(!Object.keys(GUIDE_SIZE).every(k=>raw.settings?.[k]===GUIDE_SIZE[k]))return null;
  return {v:1,role:raw.role,rootPart:raw.rootPart,settings:{...GUIDE_SIZE}};
 }
 if(HANG_ROLES.includes(raw.role)){
  const wallThicknessMm=raw.settings?.wallThicknessMm??6;
  if(!Number.isFinite(wallThicknessMm)||wallThicknessMm<2.5||wallThicknessMm>6)return null;
  return {v:1,role:raw.role,rootPart:raw.rootPart,settings:{wallThicknessMm,thicknessMm:HANG_THICKNESS}};
 }
 const settings=normalizeBoxSettings(raw.settings);return settings&&(settings.jointKind==='shell'?isShellRole(settings,raw.role):(settings.jointKind==='cabinet'?CABINET_ROLES:settings.jointKind==='rack'?RACK_ROLES:['base','lid',...sides,...dividers]).includes(raw.role))&&!(settings.jointKind==='finger'&&raw.role==='lid')&&!(dividers.includes(raw.role)&&!settings.divider)?extras(raw,{v:1,role:raw.role,rootPart:raw.rootPart,settings,...(raw.role==='lid'&&raw.closures&&typeof raw.closures==='object'?{closures:structuredClone(raw.closures)}:{})}):null;
}
export function boxPanelSize(panel){
 const p=panel.settings,t=p.thicknessMm;
 if(HANG_ROLES.includes(panel.role))return {length:14.2+p.wallThicknessMm+(panel.role==='hangerC'?48:24),width:20};
 if(['sheet','guide'].includes(panel.role))return {length:p.lengthMm,width:p.widthMm};
 if(p.jointKind==='cabinet')return cabinetSize(p,panel.role);
 if(p.jointKind==='rack')return rackSize(p,panel.role);
 if(p.jointKind==='shell')return shellSize(p,panel.role);
 if(dividers.includes(panel.role))return dividerSize(p,panel.role);
 if(p.jointKind==='finger')return panel.role==='base'?
 {length:p.lengthMm+2*t,width:p.widthMm+2*t}:{length:(['front','back'].includes(panel.role)?p.lengthMm:p.widthMm)+2*t,width:p.heightMm+t};
 return panel.role==='base'||panel.role==='lid'?{length:p.lengthMm+2*t+2*p.flangeMm,width:p.widthMm+2*t+2*p.flangeMm}:
 {length:['front','back'].includes(panel.role)?p.lengthMm+2*t:p.widthMm,width:p.heightMm};
}
/** Same p1-local coordinates as the existing bar catalog; reference points are not holes. */
export function boxPanelGeometry(comp){
 const p=normalizeBoxPanel(comp?.boxPanel);if(!p)return null;
 const {length,width}=boxPanelSize(p);
 if(p.chassisDeck)return {outlines:[[{x:0,y:-104.1},{x:86,y:-104.1},{x:86,y:104.1},{x:0,y:104.1}]],holes:(comp.holes||[]).map(h=>({id:h.id,x:h.u,y:h.v,r:h.diameter/2})),cutouts:[]};
 const a=p.settings.lap;
 if(p.shape||p.openings){const g=panelCuts.geometry(p),at=r=>r.map(({x,y})=>({x:x+length/2,y}));return {outlines:[at(g.outline)],holes:[],cutouts:g.openings.map(o=>({layer:'PANEL_SLOT',points:at(o)}))};}
 if(p.cuts)return {outlines:[panelCuts.outline(p).map(({x,y})=>({x:x+length/2,y}))],holes:[],cutouts:[]};
 if(a)return {outlines:[halfLap(length,width,a.at,a.width,a.upper).map(p=>({x:p.x+length/2,y:p.y}))],holes:[],cutouts:[]};
 if(HANG_ROLES.includes(p.role))return {outlines:[hangerOutline(p)],holes:[],cutouts:[]};
 const k=p.settings.jointKind;
 if(k==='rack')return {outlines:[rackOutline(p.settings,p.role).map(({x,y})=>({x:x+length/2,y}))],holes:rackHoles(p.settings,p.role).map(h=>({...h,x:h.x+length/2})),cutouts:[]};
 if(k==='cabinet'||k==='shell')return {outlines:[(k==='shell'?shellOutline:cabinetOutline)(p.settings,p.role).map(({x,y})=>({x:x+length/2,y}))],holes:[],cutouts:[]};
 if(p.settings.jointKind==='finger'){
  const outline=(dividers.includes(p.role)?dividerOutline:fingerOutline)(p.settings,p.role).map(({x,y})=>({x:x+length/2,y}));
  return stackGeometry({boxPanel:p},{outlines:[binOutline(p,outline,length)],holes:[],cutouts:[]});
 }
 return stackGeometry({boxPanel:p},{outlines:[[{x:0,y:-width/2},{x:length,y:-width/2},{x:length,y:width/2},{x:0,y:width/2}]],holes:[],cutouts:[]});
}

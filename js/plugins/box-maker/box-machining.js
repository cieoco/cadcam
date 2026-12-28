import {fingerCut} from './finger-cut.js';
import {panelCut} from './panel-cut.js';
import {cabinetCut,rackCut,shellCut} from './cabinet-cut.js';
import {CABINET_NAMES,RACK_NAMES,SHELL_NAMES} from './cabinet-names.js';
import {dividerCut} from './divider-cut.js';
import {shapeCut} from './shape-cut.js';
import {fingerOutline,defaultFingerSegments} from './finger-geometry.js';
import {HANG_ROLES,hangerSquare,roundHangerTip,stackSlots} from './stack-geometry.js';
import {BOX_NAMES} from './box-config.js';
import {TAB_NUT_DEFAULTS} from '../../blocks/tab-nut-geometry.js';

// Both export entry points carry the panel record alongside the nominal DXF.
export function checkBoxTools(files,diameter){
 const failures=new Set();
 for(const {boxPanel:p} of files){
  if(!p)continue;
  if((p.role==='guide'||stackSlots(p).length)&&diameter>=5.9998)failures.add('定位孔槽寬 6 mm');
  if(p.settings.hangFaces?.includes(p.role)&&diameter>5)failures.add('盒壁掛槽驗證刀徑上限 5 mm');
  if(['sheet','guide',...HANG_ROLES].includes(p.role)||['finger','cabinet','rack','shell'].includes(p.settings.jointKind))continue;
  const plate=['base','lid'].includes(p.role);
  const width=plate?p.settings.thicknessMm+p.settings.clearanceMm:TAB_NUT_DEFAULTS.nutHeightMm+TAB_NUT_DEFAULTS.nutClearanceMm;
  if(diameter>width+1e-7)failures.add(BOX_NAMES[p.role]+(plate?'榫槽':'螺母槽')+'寬 '+Number(width.toFixed(4))+' mm');
 }
 if(failures.size)throw Error([...failures].join('、')+'，刀徑 '+diameter+' mm 過大，請換小刀再核對。');
}

export function boxToolPath(panel,outline,diameter,openings=[]){
 const {role,settings:s}=panel;
 const hanger=HANG_ROLES.includes(role);
 const narrowSeatMm=hanger||s.hangBin&&['left','right'].includes(role)?s.wallThicknessMm+.2:0;
 const [cut,names]={cabinet:[cabinetCut,CABINET_NAMES],rack:[rackCut,RACK_NAMES],shell:[shellCut,SHELL_NAMES]}[s.jointKind]||[null,BOX_NAMES];
 const fail=error=>{throw Error((names[role]||(hanger?'掛件':'自由板'))+'（刀徑 '+diameter+' mm）'+error);};
 let square=outline;
 if(hanger){
  const x=Math.min(...outline.map(p=>p.x)),y=Math.min(...outline.map(p=>p.y))+14;
  square=hangerSquare(panel).map(p=>({x:p.x+x,y:p.y+y}));
  const expected=roundHangerTip(square,square);
  const first=expected.findIndex(p=>Math.hypot(p.x-outline[0].x,p.y-outline[0].y)<0.001);
  if(first<0||expected.length!==outline.length||
     ![1,-1].some(dir=>outline.every((p,i)=>{
      const q=expected[(first+dir*i+expected.length)%expected.length];
      return Math.hypot(p.x-q.x,p.y-q.y)<0.001;
     })))fail('掛鉤圓角輪廓與原設計不符。');
 }
 const result=panel.shape||panel.openings?shapeCut(outline,openings,diameter):panel.cuts?panelCut(outline,diameter):cut?cut(panel,outline,diameter):s.lap||role.startsWith('divider')?dividerCut(square,diameter):fingerCut(square,diameter,{narrowSeatMm});
 if(!result.ok)fail(result.error);
 if(!hanger)return result;
 return {...result,outline:roundHangerTip(result.outline,square),path:roundHangerTip(result.path,square,diameter/2,true)};
}
// Only offer a new count when every distinct face works with the selected cutter.
export function segmentSuggestion(settings,diameter){
 if(settings?.jointKind!=='finger'||!Number.isFinite(diameter))return null;
 const proposed=defaultFingerSegments(settings);
 for(const key of Object.keys(proposed))proposed[key]=Math.min(proposed[key],settings.fingerSegments[key]);
 const fits=()=>Object.keys(proposed).some(k=>proposed[k]!==settings.fingerSegments[k])&&['front','left','base'].every(role=>fingerCut(fingerOutline({...settings,fingerSegments:proposed},role),diameter).ok);
 if(fits())return proposed;
 for(const key of Object.keys(proposed)){
  const max=Math.floor(settings[key+'Mm']/(diameter*Math.SQRT2+settings.clearanceMm+0.01));
  proposed[key]=Math.min(proposed[key],Math.max(3,max%2?max:max-1));
 }
 return fits()?proposed:null;
}

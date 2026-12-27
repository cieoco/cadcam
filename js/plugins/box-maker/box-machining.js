import {fingerCut} from './finger-cut.js';
import {panelCut} from './panel-cut.js';
import {cabinetCut,rackCut,shellCut} from './cabinet-cut.js';
import {CABINET_NAMES,RACK_NAMES,SHELL_NAMES} from './cabinet-names.js';
import {dividerCut} from './divider-cut.js';
import {shapeCut} from './shape-cut.js';
import {fingerOutline,defaultFingerSegments} from './finger-geometry.js';
import {BOX_NAMES} from './box-config.js';
import {TAB_NUT_DEFAULTS} from '../../blocks/tab-nut-geometry.js';

// Both export entry points carry the panel record alongside the nominal DXF.
export function checkBoxTools(files,diameter){
 const failures=new Set();
 for(const {boxPanel:p} of files){
  if(!p||p.role==='sheet'||['finger','cabinet','rack','shell'].includes(p.settings.jointKind))continue;
  const plate=['base','lid'].includes(p.role);
  const width=plate?p.settings.thicknessMm+p.settings.clearanceMm:TAB_NUT_DEFAULTS.nutHeightMm+TAB_NUT_DEFAULTS.nutClearanceMm;
  if(diameter>width+1e-7)failures.add(BOX_NAMES[p.role]+(plate?'榫槽':'螺母槽')+'寬 '+Number(width.toFixed(4))+' mm');
 }
 if(failures.size)throw Error([...failures].join('、')+'，刀徑 '+diameter+' mm 過大，請換小刀再核對。');
}

export function boxToolPath(panel,outline,diameter,openings=[]){
 const [cut,names]={cabinet:[cabinetCut,CABINET_NAMES],rack:[rackCut,RACK_NAMES],shell:[shellCut,SHELL_NAMES]}[panel.settings.jointKind]||[null,BOX_NAMES];
 const result=panel.shape||panel.openings?shapeCut(outline,openings,diameter):panel.cuts?panelCut(outline,diameter):cut?cut(panel,outline,diameter):(panel.settings.lap||panel.role.startsWith('divider')?dividerCut:fingerCut)(outline,diameter);
 if(!result.ok)throw Error((names[panel.role]||'自由板')+'（刀徑 '+diameter+' mm）'+result.error);
 return result;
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

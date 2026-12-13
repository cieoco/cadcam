export * from './face-export-core.js';
import {FABRICATION_DEFAULTS} from './fabrication-profile.js';
import {buildPackHtml} from './build-plan.js';
import {cncWarnings} from './cnc-check.js';
export function faceBuildPackHtml(result){
 if(!result.ok)throw Error(result.reason || '製作資料尚未驗證');
const {work,catalog,validation}=result,cnc=work.fabrication?.cnc || FABRICATION_DEFAULTS.cnc;
 const boards=result.plan.parts.map(p=>({name:p.name,...catalog.parts[p.compId || p.name]})),warnings=cncWarnings(boards,cnc);
 if(Object.entries(FABRICATION_DEFAULTS.drive).every(([k,v])=>(work.fabrication?.drive?.[k] ?? v)===v)&&boards.some(p=>p.holes?.some(h=>/^(TT_HUB_|MG995_HORN_)/.test(h.layer || ''))))warnings.unshift('TT 輪轂／MG995 舵盤孔位用的是常見預設值，請實量後修改');
 const title=work.modules.map(m=>m.name).filter(Boolean).join('＋') || '機構作品';
 return buildPackHtml(result.plan,{title,cnc,warnings,comps:work.comps,modules:work.modules,validation,validationRevision:{sourceRevision:result.sourceRevision,poseRevision:result.poseRevision,geometryKey:result.model.geometryKey}}).replace('</body>',(result.plan.pivotHardware?.instructionsHtml||'')+'</body>');
}

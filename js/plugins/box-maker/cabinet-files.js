/** 櫃體連同抽屜的合併加工檔：與一般匯出共用刀徑檢查與排版。任一件失敗就整份不出。 */
import {buildNestedDxf} from '../../blocks/dxf-nest.js';
import {faceFileExportData} from '../../blocks/face-export-core.js';
import {tabNutPartGeometry} from '../../blocks/tab-nut-plan.js';
import {dxfForFrameGeometry} from '../../blocks/exporters.js';
export function cabinetFile(work,options){
 const data=faceFileExportData(work),name=c=>work.modules.find(m=>m.id===c.moduleId)?.name||c.id;
 const files=work.comps.filter(c=>c.boxPanel).map(comp=>{
  const g=tabNutPartGeometry(data.extras,comp,{local:true});if(!g)throw Error('櫃體板件幾何遺失');
  return {name:name(comp)+'.dxf',text:dxfForFrameGeometry(g,comp.id),boxPanel:comp.boxPanel,sourceIds:[comp.id]};
 });
 return buildNestedDxf(files,{...options,defaultThicknessMm:files[0].boxPanel.settings.thicknessMm});
}

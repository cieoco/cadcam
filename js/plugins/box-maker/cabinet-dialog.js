/** 抽屜櫃尺寸視窗的內容；版面與操作在 panel-set-dialog.js。 */
import {openPanelSetDialog} from './panel-set-dialog.js';
import {cabinetsInWork,cabinetFor,cabinetOuter,cabinetProblem,drawerOuter,drawerFit,drawerTravel,drawerState,planCabinetChange} from './cabinet-generator.js';
const fmt=v=>Number(v.toFixed(2));
const spec={
 jointKind:'cabinet',name:'抽屜櫃',title:'兩層抽屜櫃',editTitle:'修改抽屜櫃',legend:'櫃體',boxLegend:'抽屜',boxLabel:'附兩個抽屜（指接榫整理盒）',fitLabel:'依抽屜推算櫃體',tiers:2,fileName:'drawer-cabinet-panels.dxf',
 fields:[['lengthMm','櫃內寬'],['widthMm','櫃深'],['heightMm','每格淨高'],['thicknessMm','櫃板厚'],['clearanceMm','插槽總間隙'],['overlapMm','最小留櫃量']],
 boxFields:[['lengthMm','抽屜內寬'],['widthMm','抽屜內深'],['heightMm','抽屜內高'],['thicknessMm','抽屜板厚']],
 range:{lengthMm:[62,410],widthMm:[62,420],heightMm:[28,130]},
 passed:'整櫃干涉檢查通過；滑動手感、防脫與承重待實物驗證。',
 list:cabinetsInWork,problem:cabinetProblem,misfit:drawerFit,plan:planCabinetChange,
 boxes:(work,root)=>work.modules.map(m=>drawerState(work,m.id)).filter(s=>s?.host.boxPanel.rootPart===root).map(s=>s.box),
 fit:(list,now)=>cabinetFor(list,{side:1,top:3,rear:4,overlap:now.overlapMm||30},{thicknessMm:now.thicknessMm||3,clearanceMm:Number.isFinite(now.clearanceMm)?now.clearanceMm:.15}),
 summary(s,list){
  const o=cabinetOuter(s),gaps=list.map(d=>{const {B,D,A}=drawerOuter(d);return `每側間隙 ${fmt((s.lengthMm-B)/2)}、頂隙 ${fmt(s.heightMm-A)}、後方餘量 ${fmt(s.widthMm-D)}、最多拉出 ${fmt(drawerTravel(s,d))} mm`;});
  return `櫃外 寬 ${fmt(o.width)} × 深 ${fmt(o.depth)} × 高 ${fmt(o.height)} mm。${[...new Set(gaps)].join('；')}`;
 }
};
export const openCabinetDialog=options=>openPanelSetDialog(spec,options);

/** 工具架尺寸視窗的內容；版面與操作在 panel-set-dialog.js。 */
import {openPanelSetDialog} from './panel-set-dialog.js';
import {racksInWork,rackFor,rackOuter,rackProblem,rackFit,rackBoxes,planRackChange} from './rack-generator.js';
import {rackHoleWeb} from './rack-geometry.js';
const fmt=v=>Number(v.toFixed(2));
const spec={
 jointKind:'rack',name:'工具架',title:'模組化工具架',editTitle:'修改工具架',legend:'架體與工具托板',boxLegend:'收納盒',boxLabel:'附一個收納盒（指接榫整理盒）',fitLabel:'依收納盒推算架體',tiers:3,fileName:'tool-rack-panels.dxf',
 fields:[['lengthMm','架內寬'],['widthMm','架深'],['heightMm','每格淨高'],['thicknessMm','架板厚'],['clearanceMm','插槽總間隙'],['toolMm','工具孔直徑'],['toolCount','工具孔數','個，0 為不開孔']],
 boxFields:[['lengthMm','盒內寬'],['widthMm','盒內深'],['heightMm','盒內高'],['thicknessMm','盒板厚']],
 range:{lengthMm:[62,410],widthMm:[60,420],heightMm:[28,130]},
 passed:'整架干涉檢查通過；插接鬆緊、防脫與承重待實物驗證。',
 list:racksInWork,problem:rackProblem,misfit:rackFit,plan:planRackChange,
 boxes:(work,root)=>rackBoxes(work,root).filter(Boolean),
 // 推算只改架體尺寸，保留使用者指定的工具孔。
 fit:([box],now)=>rackFor(box,{thicknessMm:now.thicknessMm||3,clearanceMm:Number.isFinite(now.clearanceMm)?now.clearanceMm:.15,toolMm:now.toolMm||8,toolCount:Number.isFinite(now.toolCount)?now.toolCount:0}),
 summary(s){
  const o=rackOuter(s);
  return `架外 寬 ${fmt(o.width)} × 深 ${fmt(o.depth)} × 高 ${fmt(o.height)} mm。A、B 兩位同尺寸，托板可互換。${s.toolCount?`工具孔 ${s.toolCount} 個、直徑 ${fmt(s.toolMm)} mm，最小留料 ${fmt(rackHoleWeb(s))} mm。`:'工具孔依實際工具直徑填寫後才會開。'}`;
 }
};
export const openRackDialog=options=>openPanelSetDialog(spec,options);

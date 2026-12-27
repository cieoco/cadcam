/** 由 js/plugins/panel-products 生成板材作品範例（SDD-PANEL-PRODUCT-LIBRARY 5b、SDD-PANEL-TENON）。
 * 執行：node recipes/panel-products.mjs。同一輸入的輸出固定；實物配合未測。 */
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {checkedProduct} from '../js/plugins/panel-products/products.js';
import {storedProject} from '../js/blocks/project-envelope.js';

/** 3 mm 配合總間隙 0.15 的槽寬 3.15 mm 進不了 3.175 銑刀，因此開槽對件一律採實測 3.2 mm。 */
export const PANEL_EXAMPLES=Object.freeze({
 'stackable-organizer':{kind:'stack',name:'可堆疊收納盒',settings:{t:3.2,plateT:3.2}},
 'panel-drawer-cabinet':{kind:'cabinet',name:'多層抽屜櫃',settings:{frameT:3.2}},
 'panel-modular-tool-rack':{kind:'rack',name:'模組化工具架',settings:{toolCount:4,toolW:10}},
 'napkin-holder':{kind:'napkin',name:'貫穿榫餐巾架',settings:{}},
 'two-ear-tote':{kind:'tote',name:'雙耳提籃',settings:{}},
 'slope-front-bin':{kind:'bin',name:'斜口零件盒',settings:{}}
});
export async function panelExample(id){
 const {kind,name,settings}=PANEL_EXAMPLES[id],built=await checkedProduct(kind,settings);
 if(!built.ok)throw Error(`${name}：${built.reason}`);
 // 加工設定與其他板材範例共用同一份。
 const shared=JSON.parse(readFileSync(new URL('../examples/cross-divider-box.json',import.meta.url))).project;
 const {kind:type,v,counter,comps,modules,params,stockMm,exportSettings}=built.work;
 return storedProject({kind:type,v,counter,comps,modules,params,stockMm,exportSettings,topo:{params:{...params,theta:0},bodyJoint:true},
  joint:shared.joint,fabrication:{...shared.fabrication,cnc:{...shared.fabrication.cnc,stockThicknessMm:stockMm}},projectName:name,assemblyMembers:modules.map(m=>m.id)});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)for(const id of Object.keys(PANEL_EXAMPLES)){
 writeFileSync(new URL(`../examples/${id}.json`,import.meta.url),JSON.stringify(await panelExample(id),null,2)+'\n');
 console.log('examples/'+id+'.json');
}

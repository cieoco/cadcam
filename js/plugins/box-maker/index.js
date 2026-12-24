// 卡榫盒子外掛入口：app 載入後呼叫 openBoxMaker({source, initialRoot, selectedPart, onConfirm})。
import {openBoxDialog} from './box-dialog.js';
import {openProductDialog} from '../panel-products/product-dialog.js';
import {productAt} from '../panel-products/products.js';

export function openBoxMaker(options){
 let dialog;
 // 整理盒與三種板材作品共用同一入口；切換「作品」即換視窗。
 const organizer=()=>{dialog=openBoxDialog({...options,...found&&{initialRoot:''},onKind:product});};
 const product=(kind,more)=>{dialog=openProductDialog({...options,...more,kind,onKind:next=>next==='organizer'?organizer():product(next)});};
 const part=options.source.comps.find(c=>c.id===options.selectedPart)?.boxPanel;
 const found=part&&productAt(options.source,options.selectedPart);
 // 由「新增」選單進來一律建立新的；沒有 kind 才是修改選取的板件。
 if(options.kind&&options.kind!=='organizer')product(options.kind);
 else if(options.kind)organizer();
 else if(found)product(found.kind,{rootPart:found.root});
 else if(part?.role==='sheet'&&part.item)product('',{problem:'這片板目前沒有接在任何作品上，請先在組立接回，或重新加入作品。'});
 else organizer();
 return {close:()=>dialog.close()};
}

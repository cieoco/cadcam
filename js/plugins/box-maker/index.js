// 卡榫盒子外掛入口：app 載入後呼叫 openBoxMaker({source, initialRoot, selectedPart, onConfirm})。
import {openBoxDialog} from './box-dialog.js';
import {openProductDialog} from '../panel-products/product-dialog.js';
import {productAt} from '../panel-products/products.js';

export function openBoxMaker(options){
  let current=null;
  const cabinet=async initialRoot=>{const {openCabinetDialog}=await import('./cabinet-dialog.js');current=openCabinetDialog({...options,initialRoot});};
  const rack=async initialRoot=>{const {openRackDialog}=await import('./rack-dialog.js');current=openRackDialog({...options,initialRoot});};
  const inner=()=>{current=openBoxDialog({...options,initialRoot:options.kind||found?'':options.initialRoot,onKind:product,onCabinet:()=>cabinet(''),onRack:()=>rack('')});};
  const shell=async initialRoot=>{const {openShellDialog}=await import('./shell-dialog.js');current=openShellDialog({...options,initialRoot,onInner:inner});};
  const kind=options.source.comps.find(c=>c.id===options.initialRoot)?.boxPanel?.settings?.jointKind,direct={cabinet,rack,shell}[kind];

  const product=(kind,more)=>{current=openProductDialog({...options,...more,kind,onKind:next=>next==='organizer'?inner():product(next)});};
  const part=options.source.comps.find(c=>c.id===options.selectedPart)?.boxPanel;
  const found=part&&productAt(options.source,options.selectedPart);
  if(options.kind==='organizer'||(!options.kind&&!options.initialRoot&&!part))shell('').catch(e=>{console.error(e);inner();});
  else if(options.kind)product(options.kind);
  else if(found)product(found.kind,{rootPart:found.root});
  else if(direct)direct(options.initialRoot).catch(e=>console.error(e));
  else if(part?.role==='sheet'&&part.item)product('',{problem:'這片板目前沒有接在任何作品上，請先在組立接回，或重新加入作品。'});
  else inner();
  return {close:()=>current?.close()};
}

// 卡榫盒子外掛入口：app 載入後呼叫 openBoxMaker({source, initialRoot, onConfirm})。
import {openBoxDialog} from './box-dialog.js';
/** 選到櫃體或工具架板件時改該作品尺寸；從整理盒視窗也可改做這兩種。 */
export function openBoxMaker(options){
  let current=null;
  const cabinet=async initialRoot=>{const {openCabinetDialog}=await import('./cabinet-dialog.js');current=openCabinetDialog({...options,initialRoot});};
  const rack=async initialRoot=>{const {openRackDialog}=await import('./rack-dialog.js');current=openRackDialog({...options,initialRoot});};
  const kind=options.source.comps.find(c=>c.id===options.initialRoot)?.boxPanel?.settings?.jointKind,direct={cabinet,rack}[kind];
  if(direct)direct(options.initialRoot).catch(e=>console.error(e));
  else current=openBoxDialog({...options,onCabinet:()=>cabinet(''),onRack:()=>rack('')});
  return {close:()=>current?.close()};
}

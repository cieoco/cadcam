// 卡榫盒子外掛入口：app 載入後呼叫 openBoxMaker({source, initialRoot, onConfirm})。
import {openBoxDialog} from './box-dialog.js';
/** 沒選板件時由外框開始；選到櫃體、工具架或外框作品的板件時改該作品尺寸，選到整理盒則改盒體。 */
export function openBoxMaker(options){
  let current=null;
  const cabinet=async initialRoot=>{const {openCabinetDialog}=await import('./cabinet-dialog.js');current=openCabinetDialog({...options,initialRoot});};
  const rack=async initialRoot=>{const {openRackDialog}=await import('./rack-dialog.js');current=openRackDialog({...options,initialRoot});};
  const inner=()=>{current=openBoxDialog({...options,onCabinet:()=>cabinet(''),onRack:()=>rack('')});};
  const shell=async initialRoot=>{const {openShellDialog}=await import('./shell-dialog.js');current=openShellDialog({...options,initialRoot,onInner:inner});};
  const kind=options.source.comps.find(c=>c.id===options.initialRoot)?.boxPanel?.settings?.jointKind,direct={cabinet,rack,shell}[kind];
  if(direct)direct(options.initialRoot).catch(e=>console.error(e));
  else if(!options.initialRoot)shell('').catch(e=>{console.error(e);inner();});
  else inner();
  return {close:()=>current?.close()};
}

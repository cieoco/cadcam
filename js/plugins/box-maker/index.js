// 卡榫盒子外掛入口：app 載入後呼叫 openBoxMaker({source, initialRoot, onConfirm})。
import {openBoxDialog} from './box-dialog.js';
/** 選到櫃體板件時改尺寸；從整理盒視窗也可改做抽屜櫃。 */
export function openBoxMaker(options){
  let current=null;
  const cabinet=async initialRoot=>{const {openCabinetDialog}=await import('./cabinet-dialog.js');current=openCabinetDialog({...options,initialRoot});};
  const root=options.source.comps.find(c=>c.id===options.initialRoot);
  if(root?.boxPanel?.settings?.jointKind==='cabinet')cabinet(options.initialRoot).catch(e=>console.error(e));
  else current=openBoxDialog({...options,onCabinet:()=>cabinet('')});
  return {close:()=>current?.close()};
}

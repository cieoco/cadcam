/** 道具與收納：選一種板件作品再填尺寸。比賽道具在前，日常收納在後；實際視窗仍是盒櫃外掛。用到才載入。 */
import {shell,el,button} from './my-robot-ui.js';
import {icon} from './icons.js';
// [分組, 說明, [[外掛的種類, 名稱, 說明], …]]
export const PROPS=[
  ['比賽道具','給機器人拿、放或投；尺寸請依當季規則自己填。',[['tote','提籃','放東西的籃子'],['bin','斜口盒','開口朝前，適合投球'],['organizer','分層架／盒子','定外框，可分層、加抽屜'],['stack','堆疊盒','可以搬、可以疊']]],
  ['日常收納','',[['cabinet','抽屜櫃','兩層'],['rack','工具架','托板可換位'],['napkin','餐巾架','貫穿榫']]]
];
export function openProps(){
  const b=shell('道具與收納');b.dialog.classList.add('prop-picker');
  for(const [name,note,rows] of PROPS){
    const grid=el('div','prop-grid');
    for(const [kind,label,tip] of rows){const x=button('',()=>{b.close();window.blocks.openBoxMaker(kind);},'prop-card');x.dataset.prop=kind;x.innerHTML=icon(kind,28);x.append(el('b','',label),el('small','',tip));grid.append(x);}
    b.body.append(el('h3','',name));if(note)b.body.append(el('p','',note));b.body.append(grid);
  }
  b.foot.remove();
}

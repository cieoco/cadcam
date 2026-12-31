import {COMMANDS,ADD_SECTIONS} from './ui-commands.js';
import {showAddTab} from './command-ui.js';
import {pointKeysFor} from './part-types.js';

const ids=c=>[...pointKeysFor(c).map(k=>c[k]?.id),...(c.holes||[]).map(h=>h?.id)].filter(Boolean);
/** 有沒有任何兩件已經接在一起（共用同一個孔）。 */
export function anyJoined(parts){
  const seen=new Set();
  for(const c of parts){const own=new Set(ids(c));for(const id of own)if(seen.has(id))return true;for(const id of own)seen.add(id);}
  return false;
}
/** 只建議一件事（純函式）；command 是工具 id 或 frame／play。只是提示，不代表機構已驗證。 */
const size=c=>c.type==='triangle'?1e6+(c.holes?.length||0):c.holes?.length||0;
export function suggestNext({parts=[],driven=false,ready=false,status='',pick='',swing=false}={}){
  if(!parts.length)return {title:'先放一片板或一根桿',text:'從這裡開始最簡單，其他的之後再加。',action:'放一片板',command:'plate'};
  if(driven&&ready)return {title:'看它怎麼動',text:'動得不對，直接拖桿或改數字。',action:'播放',command:'play'};
  if(driven)return {title:'還差一點才能動',text:status};
  if(parts.length===1)return {title:'改這一件，或加下一件',text:'點零件改尺寸，點孔調整固定。',action:'加一根桿',command:'bar'};
  if(!anyJoined(parts))return {title:'把兩件接起來',text:'拿插銷，依序點要接在一起的兩個孔。',action:'拿插銷',command:'pin'};
  if(!parts.some(c=>pointKeysFor(c).some(k=>['fixed','motor'].includes(c[k]?.type)))){const base=parts.find(c=>c.id===pick)||[...parts].sort((a,b)=>size(b)-size(a))[0];return {title:'決定哪一片不動',text:'要換別片，先點那一片。',action:`把「${base.name||'這一件'}」設為底座`,command:'frame',base:base.id};}
  return {title:'讓它動',text:'點會轉的那個軸，會先建議怎麼裝，你再確認。',action:swing?'裝舵機':'裝馬達',command:swing?'servo':'motor'};
}

/** 展開狀態是介面偏好，不進作品、不影響求解。 */
export function createCreationPalette({cancel,frame,play}) {
  const $=id=>document.getElementById(id),tools=$('creationTools'),now=$('creationNow'),button=$('cancelCreation'),go=$('creationGo');
  let next={},sig='',focus=null;
  const section=id=>COMMANDS.find(c=>c.id===id&&c.group==='add')?.section;
  button?.addEventListener('click',cancel);
  go?.addEventListener('click',()=>{
    if(next.command==='frame')return frame(next.base);if(next.command==='play')return play();
    const c=COMMANDS.find(x=>x.id===next.command);showAddTab(c.section);window.blocks[c.run.split('.').pop()](...(c.args||[]));
  });
  return {
    reset(){focus=null;},
    // quiet：練習課有自己的步驟卡
    sync({key,parts,driven,ready,status,pick,swing,playing,drawing,quiet}){
      if(!tools)return;
      if(focus!==key){if(!parts.length)tools.open=true;focus=key;}
      button.hidden=!drawing;next=suggestNext({parts,driven,ready,status,pick,swing});if(next.command==='play'&&playing)next.action='停止';
      const s=JSON.stringify([next,drawing,quiet]);if(s===sig)return;sig=s;
      now.hidden=drawing||quiet;$('creationTitle').textContent=next.title;$('creationHint').textContent=next.text||'';go.hidden=!next.action;go.textContent=next.action||'';
      const at=section(next.command);
      document.querySelectorAll('.add-page .block').forEach(b=>b.classList.toggle('next',!quiet&&b.dataset.command===next.command));
      for(const x of ADD_SECTIONS)document.querySelector(`[data-add-tab="${x.id}"]`)?.classList.toggle('next',!quiet&&x.id===at);
    }
  };
}

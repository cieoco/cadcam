/** 回到四步工作台的兩個時機：清空之後，以及開啟時接續的是只有零件的舊作品（上方說明一次，不自動改作品）。課程連結 ?start=design 與測試用網址都不介入。 */
import { S } from './state.js';
import { el, button } from './my-robot-ui.js';

const CSS = '#entryStrip{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 16px;background:var(--s2);border-bottom:1px solid var(--l1);color:var(--t1);font-size:14px;line-height:1.5}#entryStrip p{margin:0;flex:1 1 260px;overflow-wrap:anywhere}#entryStrip button{min-height:44px;padding:0 16px;font:inherit;border:1px solid var(--l2);border-radius:var(--r);background:var(--s1);color:var(--t1);cursor:pointer}#entryStrip .go{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:600}body.robot-stage #entryStrip{display:none}';
const lesson = () => { const q = new URLSearchParams(location.search); if (q.has('gripperPilot') || q.has('benchmark')) return true; let page = q.get('start'); try { page ||= localStorage.getItem('blocks.start'); } catch { /* 讀不到就照一般開啟 */ } return page === 'design'; };
/** 清空後開空白的四步；和清空合成一次復原。 */
export async function blankAgain() { document.getElementById('entryStrip')?.remove(); if (lesson()) return; const n = S.undoStack.length; await window.blocks.openRobot(''); S.undoStack.length = n; }
export function showEntry() {
  if (lesson() || new URLSearchParams(location.search).has('example') || S.topo.robot || !S.comps.length || document.getElementById('entryStrip')) return;
  const strip = Object.assign(el('div'), { id: 'entryStrip' }), close = () => strip.remove(), robot = async () => { await window.blocks.openRobot(''); window.blocks.stage?.(1); close(); };
  strip.setAttribute('role', 'region'); strip.setAttribute('aria-label', '接續上次的作品');
  const x = button('留在這裡', close); strip.append(Object.assign(el('style'), { textContent: CSS }), el('p', '', `這是您上次開著的作品${S.topo.projectName ? `「${S.topo.projectName}」` : ''}，它只有零件，還不是機器人。`), button('做成機器人', robot, 'go'), button('從空白開始', async () => { await window.blocks.confirmClearAll(); }), x);
  document.querySelector('.appbar').after(strip); window.dispatchEvent(new Event('resize'));
}

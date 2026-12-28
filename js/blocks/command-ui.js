// UI-1：由 ui-commands.js 產生頂端選單、畫布工具列、手機面板與控制列；點擊集中在這裡派送。
import { COMMANDS, COMMAND_GROUPS, SHORTCUTS, ADD_SECTIONS } from './ui-commands.js';
import {S} from './state.js';
import { icon } from './icons.js';
const byId = Object.fromEntries(COMMANDS.map(c => [c.id, c]));
const $ = id => document.getElementById(id);
export const plainKey=e=>!e.defaultPrevented&&!e.isComposing&&e.keyCode!==229&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey;
export const typing=n=>n?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
function button(c, short) {
  const b = document.createElement(c.href ? 'a' : 'button');
  if (c.href) Object.assign(b, { href: c.href, target: '_blank', rel: 'noopener' }); else b.type = 'button';
  b.dataset.command = c.id; b.title = c.tip || c.label;
  if(c.id==='deleteSelected'){b.setAttribute('aria-keyshortcuts','Delete');b.title+='（Delete）';}
  if (c.modes) b.dataset.modes = c.modes.join(' ');
  if (short) { b.className = 'clear-btn'; b.setAttribute('aria-label', c.label); b.textContent = c.icon || c.label; }
  else if (c.group === 'add') { b.className = 'block'; b.innerHTML = `<span class="ico">${icon(c.icon)}</span><span class="name">${c.label}</span><span class="role">${c.tip}</span>`; }
  else { b.className = 'tool-btn' + (c.danger ? ' danger-btn' : ''); b.textContent = c.label; }
  return b;
}
// 其他指令用到的小動作；app.js 併入 window.blocks。
export const commandActions = {
  openProps:(...a)=>import('./prop-picker.js').then(m=>m.openProps(...a)),
  openWheel:()=>import('./wheel-ui.js').then(m=>m.openWheel()),
  openExamples: () => $('examplesDialog').showModal(),
  openFabrication: () => $('fabricationDialog').showModal(),
  openGuide: () => { const d = $('designGuide'); d.open ? d.close() : d.show(); },
  openHelp: () => $('helpDialog').showModal(),
  openTeaching: () => window.open('teaching.html', '_blank', 'noopener')
};
export function setCommandState(id, on) {
  document.querySelectorAll(`[data-command="${id}"]`).forEach(b => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
}
/** 工具箱換頁；只影響畫面。 */
export function showAddTab(id) {
  document.querySelectorAll('.add-page').forEach(d => { d.hidden = d.dataset.addSection !== id; });
  document.querySelectorAll('[data-add-tab]').forEach(t => t.setAttribute('aria-pressed', t.dataset.addTab === id));
}
export function initCommandUi() {
  for (const el of document.querySelectorAll('[data-command-group]')) {
    const skip = el.dataset.commandExcept || '';
    el.append(...COMMANDS.filter(c => c.group === el.dataset.commandGroup && !skip.includes(c.id)).map(c => button(c)));
  }
  for (const el of document.querySelectorAll('[data-add-sections]')) {
    const tabs = document.createElement('div'); tabs.className = 'add-tabs'; tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '零件種類'); el.append(tabs);
    for (const sec of ADD_SECTIONS) {
      const lib = sec.id === 'modules', d = document.createElement(lib ? 'details' : 'div'), box = document.createElement('div');
      d.className = lib ? 'creation-category' : 'add-page'; d.dataset.addSection = sec.id;
      if (lib) { d.innerHTML = `<summary>${sec.label}<small>${sec.hint}</small></summary>`; box.id = 'moduleLibrary'; box.className = 'tray-section-items'; }
      else {
        box.className = 'creation-items'; box.append(...COMMANDS.filter(c => c.section === sec.id).map(c => button(c)));
        const t = document.createElement('button'); t.type = 'button'; t.dataset.addTab = sec.id; t.textContent = sec.label; t.onclick = () => showAddTab(sec.id); tabs.append(t);
      }
      d.append(box); el.append(d);
    }
  }
  showAddTab(ADD_SECTIONS[0].id);
  document.querySelectorAll('[data-command-shortcuts]').forEach(el => el.append(...SHORTCUTS.map(id => button(byId[id], 1))));
  for (const el of document.querySelectorAll('[data-group-label]')) el.textContent = COMMAND_GROUPS.find(g => g.id === el.dataset.groupLabel).label;
  const closeMenus = keep => document.querySelectorAll('details.cmd-menu[open]').forEach(d => { if (!keep || !d.contains(keep)) d.open = false; });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-command]'), c = b && !b.disabled && byId[b.dataset.command];
    if (c?.run) c.run[0] === '#' ? document.querySelector(c.run)?.click() : window.blocks[c.run.slice(14)]?.(...c.args || []);
    closeMenus(c ? null : e.target);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });
  document.addEventListener('keydown',e=>{
    if(e.key!=='Delete'||!plainKey(e)||typing(e.target)||S.mode!=='design'||S.preDragSnap!=null||S.drawingLink||S.drawingTriangle||S.drawingPolygon||S.placingMotor||S.pickBars||S.mateMode)return;
    if(document.querySelector('dialog[open],#motorInstallation,#standardBlankPanel:not([hidden])'))return;
    e.preventDefault();
    const motor=$('nodeRemoveMotorBtn');
    if(S.selectedNodeId&&motor?.getClientRects().length)motor.click();else window.blocks.deleteSelectedPart();
  });
}

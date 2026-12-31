// 工作台的鍵盤：Ctrl+Z 復原、Ctrl+Y／Ctrl+Shift+Z 重做、Delete 拿掉選到的、F 看全部、M 量距離。只呼叫既有按鈕與指令，不另寫一套操作。
import { S } from './state.js';
import { plainKey, typing } from './command-ui.js';

/** hooks：on() 工作台可以操作、busy() 正在計算、moving() 正在搬、fit() 看全部、measure() 量距離。 */
export function createHotkeys(hooks) {
  let dirty = null;   // 正在打、還沒送出的欄位：Ctrl+Z 留給瀏覽器還原文字；數值已套用後才復原作品
  document.addEventListener('input', e => { dirty = e.target; }, true);
  for (const type of ['change', 'focusin']) document.addEventListener(type, () => { dirty = null; }, true);
  const plain = n => /^(range|checkbox|radio|button)$/.test(n?.type), writing = n => typing(n) && !plain(n);
  const keepText = n => writing(n) && (n.type !== 'number' || dirty === n);
  const blocked = () => hooks.busy() || S.preDragSnap != null || !!document.querySelector('dialog[open]');
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || e.altKey) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y' && !e.shiftKey)) {
      if (keepText(e.target)) return;
      e.preventDefault(); if (e.repeat || blocked()) return;
      const id = key === 'y' || e.shiftKey ? 'redo' : 'undo'; if (!document.querySelector(`[data-command="${id}"]`)?.disabled) window.blocks[id]();
      return;
    }
    if (!plainKey(e) || writing(e.target) || blocked() || !hooks.on()) return;
    if (key === 'f') { e.preventDefault(); hooks.fit(); }
    else if (key === 'm') { e.preventDefault(); hooks.measure(); }
    else if (key === 'delete' && !hooks.moving()) { const b = document.querySelector('#stagePanel .sg-acts [data-act="drop"]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
  });
  for (const [id, keys] of [['undo', 'Ctrl+Z'], ['redo', 'Ctrl+Y']]) for (const b of document.querySelectorAll(`[data-command="${id}"]`)) { b.title += `（${keys}）`; b.setAttribute('aria-keyshortcuts', keys.replace('Ctrl', 'Control')); }
}

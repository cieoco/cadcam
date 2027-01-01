import { describe } from './read.js';
import { formatRows } from './text.js';
import { relationIssues } from './check.js';
import { toMotorParts, motorFacts } from '../motor-part.js';

const css = `
#mechText{position:fixed;inset:0 auto auto 0;margin:0;padding:0;border:0;box-sizing:border-box;
 width:min(360px,42vw);height:100dvh;max-width:100vw;max-height:100dvh;background:var(--s1);color:var(--t1);
 box-shadow:0 0 24px #0004;font-size:16px}
#mechText[open]{display:flex;flex-direction:column}
#mechText::backdrop{background:transparent}
#mechText header{display:flex;align-items:center;gap:6px;padding:10px;border-bottom:1px solid var(--l1)}
#mechText strong{margin-right:auto}
#mechText section{overflow:auto;overscroll-behavior:contain;padding:0 10px max(12px,env(safe-area-inset-bottom))}
#mechText h3{font-size:15px;color:var(--t2);margin:16px 0 6px}
#mechText button{min-height:44px;height:auto;box-sizing:border-box;padding:8px 10px;border-radius:8px;
 cursor:pointer;font:inherit;font-size:15px;line-height:1.5;color:inherit;background:var(--s2);border:1px solid var(--l1)}
#mechText button[data-parts]{display:block;width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere;margin:4px 0}
#mechText button.issue{border-left:4px solid #e69a35}
#mechText button:hover{border-color:var(--ac)}
#mechText button[aria-pressed=true]{background:var(--ac);color:var(--on)}
@media(max-width:700px){#mechText{inset:auto 0 0;width:100%;height:50dvh}}
`;

export function openMech(work, viewer, onClose) {
  if (document.getElementById('mechText')) return;
  const model = describe(work), rows = formatRows(model), issues = relationIssues(model);
  const motors = motorFacts({ comps: toMotorParts(work).comps.filter(c => c.p1?.id) });
  const panel = document.createElement('dialog');
  panel.id = 'mechText';
  panel.setAttribute('aria-labelledby', 'mechTitle');
  panel.innerHTML = `<style>${css}</style><header><strong id="mechTitle">機構說明</strong>
    <button data-act="copy" aria-live="polite">複製全文</button><button data-act="close">關閉</button></header><section></section>`;
  const list = panel.querySelector('section');
  let active = null;
  function highlight(button, parts) {
    active?.setAttribute('aria-pressed', 'false');
    active = button === active ? null : button;
    if (!active) viewer.glow.set([]);
    // 先讓工作台暫停選取高亮，取消時由工作台重畫原選取。
    document.dispatchEvent(new CustomEvent('mech-highlight', { detail: !!active }));
    if (!active) return;
    active.setAttribute('aria-pressed', 'true');
    const ids = new Set(parts), keys = new Set();
    for (const m of motors) if (ids.has('M' + m.motor.replace(/^M/, ''))) {
      ids.add(m.id);
      keys.add('motor:' + m.centerId);
    }
    viewer.glow.set([{ color: '#ffb52e', fill: .5, edge: true,
      test: (key, id) => ids.has(id) || ids.has(String(id).split('/')[0]) ||
        (typeof key === 'string' && keys.has(key.slice(key.lastIndexOf('motor:')))) }]);
  }
  function append({ text, parts, kind }) {
    const item = document.createElement(parts ? 'button' : 'h3');
    item.textContent = text;
    if (parts) {
      item.dataset.parts = parts.join(' ');
      item.setAttribute('aria-pressed', 'false');
      item.onclick = () => highlight(item, parts);
      if (kind) item.className = 'issue';
    }
    list.append(item);
  }
  if (issues.length) {
    append({ text: '關係檢查' });
    issues.forEach(append);
  }
  rows.forEach(append);
  if (!rows.length) append({ text: '作品中還沒有零件。' });
  const copy = panel.querySelector('[data-act=copy]');
  copy.disabled = !rows.length;
  copy.onclick = async () => {
    const text = rows.map(row => row.text).join('\n');
    try {
      if (navigator.clipboard) await navigator.clipboard.writeText(text);
      else {
        const field = document.createElement('textarea');
        field.value = text;
        panel.append(field);
        field.select();
        try { if (!document.execCommand('copy')) throw Error(); }
        finally { field.remove(); copy.focus(); }
      }
      copy.textContent = '已複製';
    } catch { copy.textContent = '複製失敗'; }
    setTimeout(() => { copy.textContent = '複製全文'; }, 1800);
  };
  // 沿用四步工作台側欄（手機為下方抽屜）的實際位置，保留整個 3D 視窗。
  const stage = document.getElementById('stagePanel');
  function fit() {
    const rect = stage?.getBoundingClientRect();
    if (!rect?.width) return panel.removeAttribute('style');
    Object.assign(panel.style, { inset: rect.top + 'px auto auto ' + rect.left + 'px',
      width: rect.width + 'px', height: rect.height + 'px' });
  }
  const observer = new ResizeObserver(fit);
  if (stage) observer.observe(stage);
  panel.querySelector('[data-act=close]').onclick = () => panel.close();
  panel.onclose = () => {
    observer.disconnect();
    if (active) highlight(null);
    panel.remove();
    onClose();
  };
  document.body.append(panel);
  fit();
  panel.showModal();
}

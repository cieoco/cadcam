/** 3D 右鍵選單：和「選到的」卡片同一組按鈕——文字、能不能按都照抄卡片，按下去就是按卡片，不另外判斷。 */
import { el, button } from './my-robot-ui.js';

const CSS = '#stageMenu{position:fixed;z-index:60;min-width:190px;padding:6px;background:var(--s2);border:1px solid var(--l2);border-radius:var(--r);box-shadow:0 8px 24px #0006;color:var(--t1)}#stageMenu strong{display:block;padding:6px 12px;font-size:14px;color:var(--t2)}#stageMenu button{display:flex;justify-content:space-between;gap:20px;width:100%;min-height:40px;align-items:center;padding:0 12px;font:inherit;font-size:15px;text-align:left;border:0;border-radius:var(--r);background:none;color:inherit;cursor:pointer}#stageMenu button:hover:not(:disabled),#stageMenu button:focus-visible{background:var(--ac);color:var(--on);outline:none}#stageMenu button:disabled{opacity:.45;cursor:default}#stageMenu kbd{font:inherit;font-size:13px;opacity:.75}#stageMenu hr{margin:6px 0;border:0;border-top:1px solid var(--l2)}';
/** hooks：{ on() 能不能開, thingAt(x,y), choose(thing), title() 選到的名稱, acts() 卡片上的按鈕, more() 其他項目 [{ id, text, keys, run }] } */
export function createStageMenu(hooks) {
  let menu = null, back = null, press = null; const host = document.getElementById('view3d');
  function close(focus = true) { if (!menu) return; menu.remove(); menu = null; if (focus) back?.focus?.({ preventScroll: true }); back = null; }
  function open(x, y) {
    close(); const t = hooks.thingAt(x, y); if (t) hooks.choose(t); if (!document.getElementById('menuCss')) document.head.append(Object.assign(el('style', '', CSS), { id: 'menuCss' }));
    back = document.activeElement; menu = Object.assign(el('div'), { id: 'stageMenu' }); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '這個零件能做的事');
    const item = (id, text, keys, run, off) => { const b = button('', () => { close(); run(); }); b.dataset.menu = id; b.disabled = !!off; b.setAttribute('role', 'menuitem'); b.append(el('span', '', text)); if (keys) b.append(el('kbd', '', keys)); menu.append(b); };
    if (t) { menu.append(el('strong', '', hooks.title())); for (const b of hooks.acts()) { const id = b.dataset.act; item(id, b.textContent, id === 'drop' ? 'Delete' : '', () => hooks.acts().find(q => q.dataset.act === id && !q.disabled)?.click(), b.disabled); } menu.append(el('hr')); }
    for (const m of hooks.more()) item(m.id, m.text, m.keys, m.run);
    document.body.append(menu); const r = menu.getBoundingClientRect(); menu.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`; menu.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`; menu.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }
  // 右鍵拖曳是平移，沒有拖才開選單
  host.addEventListener('pointerdown', e => { press = e.pointerType === 'mouse' && e.button === 2 && e.target.tagName === 'CANVAS' ? [e.clientX, e.clientY] : null; });
  host.addEventListener('pointerup', e => { const p = press; if (e.button !== 2) return; press = null; if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) <= 5 && hooks.on()) open(e.clientX, e.clientY); });
  document.addEventListener('contextmenu', e => { if (menu?.contains(e.target) || e.target.closest?.('#view3d') && document.body.classList.contains('robot-stage')) e.preventDefault(); });
  document.addEventListener('pointerdown', e => { if (menu && !menu.contains(e.target)) close(false); }, true); window.addEventListener('blur', () => close(false)); window.addEventListener('resize', () => close(false)); host.addEventListener('wheel', () => close(false), { passive: true, capture: true });
  document.addEventListener('keydown', e => {
    if (!menu) return; const list = [...menu.querySelectorAll('button:not(:disabled)')], i = list.indexOf(document.activeElement), go = { ArrowDown: i + 1, ArrowUp: i - 1 + list.length, Home: 0, End: list.length - 1 }[e.key];
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); close(); } else if (go !== undefined) { e.preventDefault(); e.stopImmediatePropagation(); list[go % list.length].focus(); } else if (!/^(Enter| )$/.test(e.key)) { e.stopImmediatePropagation(); }
  }, true);
  return { close };
}

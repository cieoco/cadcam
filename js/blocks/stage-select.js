/** 四步共用的選取：在 3D 點一下或滑過，認出是哪個功能、哪塊板子、哪片零件，並讓它亮起來。
 *  選到之後能做什麼由 stage-ui 的「選到的」卡片決定；這裡不改作品。 */
import { S } from './state.js';
import { owners, groupsOf } from './my-robot.js';
import { boardInfo } from './electronics.js';
import { el } from './my-robot-ui.js';

export const sameThing = (a, b) => !!a && !!b && (a.board || '') === (b.board || '') && a.fn === b.fn && (a.board || (a.root || '') === (b.root || ''));
/** 零件屬於哪裡：{ fn, root?, board?, part? }；認不出來回 null。 */
export function thingOfPart(id) { const c = S.comps.find(q => q.id === id); return c ? { ...thingOfModule(c.moduleId), part: c.id } : null; }
function thingOfModule(mod) {
  const fn = owners(S.modules, S.topo.robot).get(mod) || '';
  if (fn === 'electronics') { const b = (S.topo.robot.space?.boards || []).find(q => S.comps.find(c => c.id === q.part)?.moduleId === mod); if (b) return { fn, board: b.id }; return { fn }; }
  return { fn, root: groupsOf(S.modules, S.topo.robot, fn || null).find(g => g.ids.includes(mod))?.root };
}
/** 還在不在：換掉、拿掉或復原後，選取要跟著清掉。 */
export function stillThere(t) {
  if (!t) return false; const r = S.topo.robot; if (t.board) return (r.space?.boards || []).some(b => b.id === t.board) && !!r.space?.built;
  return t.fn === 'electronics' || (t.root ? groupsOf(S.modules, r, t.fn || null).some(g => g.root === t.root) : t.fn in r.slots);
}

const CSS = '#pickTag{position:absolute;z-index:4;pointer-events:none;transform:translate(-50%,-100%);padding:3px 10px;font-size:14px;font-weight:700;line-height:1.45;white-space:nowrap;background:var(--ac);color:var(--on)}#pickTag.over{transform:translate(14px,14px);background:var(--t1);color:var(--s1)}';
/** hooks：{ on() 能不能點, seeInside() 車殼透明, clear(thing) 使用者把它變透明了, picked() 目前選到的, choose(thing), name(thing), moving(), tapMove(x,y,kind), onlyPart(), targets() 搬的時候可以裝上去的機構 } */
export function createStageSelect(api, hooks) {
  let viewer = null, off = null, over = null, mouse = null, raf = 0, tag, shown = '';
  function thingAt(x, y) {
    const v = api.viewer(), keys = v?.partsAt?.(x, y) || [], ids = keys.ids || [], list = [];
    keys.forEach((k, i) => {
      const n = /bracket:(\d+)$/.exec(k)?.[1], b = n && api.model()?.brackets?.[n]?.board; if (b) { list.push({ fn: 'electronics', board: b }); return; }
      const part = String(ids[i] || '').split('/')[0], c = S.comps.find(q => q.id === ids[i]) || S.comps.find(q => q.id === part), mod = c?.moduleId || /Mod\d+/.exec(k)?.[0];
      if (mod && S.modules.some(m => m.id === mod)) list.push({ ...thingOfModule(mod), ...(c ? { part: c.id } : {}) });
    });
    if (!hooks.seeInside()) return list.find(t => !hooks.clear(t)) || list[0] || null;   // 變透明的不擋：先選後面看得到的
    return list.find(t => t.board) || list.find(t => t.fn !== 'chassis') || list[0] || null;   // 車殼是透明的：先選裡面看得到的
  }
  /** 亮起來的規則：依零件的模組與板子判斷。 */
  function ruleFor(t, style) {
    const mods = new Set(t.root ? groupsOf(S.modules, S.topo.robot, t.fn || null).find(g => g.root === t.root)?.ids : t.fn === 'electronics' && !t.board ? [...owners(S.modules, S.topo.robot)].filter(([, f]) => f === 'electronics').map(([m]) => m) : []), brackets = api.model()?.brackets || [];
    if (t.board) { const b = (S.topo.robot.space?.boards || []).find(q => q.id === t.board), c = b && S.comps.find(q => q.id === b.part); if (c && owners(S.modules, S.topo.robot).get(c.moduleId) === 'electronics') mods.add(c.moduleId); }
    const one = t.part && hooks.onlyPart(), of = new Map(S.comps.map(c => [c.id, c.moduleId]));
    return { ...style, test: (k, id) => { if (one) return id === t.part; const n = /bracket:(\d+)$/.exec(k)?.[1], b = n && brackets[n]?.board; if (b) return t.board ? b === t.board : t.fn === 'electronics'; return mods.has(of.get(id) || of.get(String(id || '').split('/')[0]) || /Mod\d+/.exec(k)?.[0]); } };
  }
  const light = () => document.documentElement.dataset.theme === 'light';
  function paint() {
    const v = api.viewer(); if (!v?.glow) return; const sel = hooks.on() ? hooks.picked() : null, hover = hooks.on() && !hooks.moving() ? over : null, ink = light() ? '#0b6b7a' : '#4fd1e0';
    const aims = hooks.on() && hooks.moving() ? hooks.targets() : [], thin = !!sel && hooks.clear(sel), key = JSON.stringify([sel, thin, hover, aims, light(), hooks.onlyPart(), (api.model()?.brackets || []).map(b => b.board || 0).join('')]);
    if (key !== shown || v !== viewer) { shown = key; v.glow.set([...(sel ? [ruleFor(sel, { color: ink, fill: thin ? .05 : .34, edge: true })] : []), ...(hover && !sameThing(hover, sel) ? [ruleFor(hover, { color: light() ? '#ffffff' : '#e8f1f8', fill: .26, edge: false })] : []), ...aims.map(t => ruleFor(t, { color: ink, fill: .16, edge: true }))]); }
    label();
  }
  function label() {
    const host = document.getElementById('view3d'), sel = hooks.on() ? hooks.picked() : null, v = api.viewer(); if (!host) return;
    if (!tag) { document.head.append(Object.assign(el('style', '', CSS), { id: 'selectCss' })); tag = Object.assign(el('div'), { id: 'pickTag', hidden: true }); host.append(tag); }
    if (over && mouse && hooks.on() && !hooks.moving()) { const r = host.getBoundingClientRect(); tag.className = 'over'; tag.textContent = hooks.name(over); tag.hidden = false; tag.style.left = `${Math.min(mouse[0] - r.left, r.width - 180)}px`; tag.style.top = `${mouse[1] - r.top}px`; return; }
    const p = sel && !hooks.moving() && !hooks.quiet() && v?.glow?.top(), q = p && v.projectPoints([p])[0]; tag.className = ''; tag.hidden = !q; if (!q) return;
    const r = host.getBoundingClientRect(); tag.textContent = hooks.name(sel); tag.style.left = `${q.x - r.left}px`; tag.style.top = `${Math.max(30, q.y - r.top - 8)}px`;
  }
  function hover() {
    raf = 0; const next = mouse && hooks.on() && !hooks.moving() && !hooks.measuring() ? thingAt(...mouse) : null, host = document.getElementById('view3d');
    if (!hooks.moving() && !hooks.measuring()) host.style.cursor = next ? 'pointer' : ''; over = next; paint();
  }
  // 不等第二下才選取。只配對滑鼠的兩次有效點擊，觸控保留原手勢。
  let last = null;
  function tap(x, y, kind) {
    const prev = last; last = null;
    if (!hooks.on()) return false; if (hooks.tapMeasure(x, y, kind)) return true; if (hooks.moving()) return hooks.tapMove(x, y, kind);
    const t = thingAt(x, y); if (kind !== 'mouse') over = null; if (!t && !hooks.picked()) return false; const now = performance.now();
    const mouse = t && kind === 'mouse' && (t.part || t.board);
    const edit = mouse && prev && hooks.picked() === prev.t && sameThing(t, prev.t) &&
      t.part === prev.t.part && now - prev.time <= 400 && Math.hypot(x - prev.x, y - prev.y) <= 5;
    hooks.choose(t);
    if (edit) hooks.edit();
    else if (mouse) last = { t, x, y, time: now };
    return true;
  }
  function listen() {
    const host = document.getElementById('view3d');
    host.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0) last = null; });
    host.addEventListener('wheel', () => { last = null; }, { passive: true });
    host.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (e.buttons) { if (last && Math.hypot(e.clientX-last.x,e.clientY-last.y)>5) last=null; if (over) { over = mouse = null; paint(); } return; } mouse = [e.clientX, e.clientY]; raf ||= requestAnimationFrame(hover); });
    host.addEventListener('pointerleave', () => { mouse = null; if (over) { over = null; paint(); } });
    document.addEventListener('keydown', e => { if (e.key !== 'Escape' || !hooks.on() || hooks.moving() || !hooks.picked() || document.querySelector('dialog[open]') || e.target.closest?.('input,select,textarea')) return; hooks.choose(null); });
  }
  return {
    sync() { const v = api.viewer(); if (v && v !== viewer) { if (!viewer) listen(); off?.(); shown = ''; paint(); viewer = v; v.onTap = tap; off = v.subscribeProjection(label); } if (over && !stillThere(over)) over = null; paint(); },
    /** 右鍵選單：這一點是哪個零件。 */
    thingAt,
    /** 清單的一列被滑過：3D 也亮。 */
    point(t) { over = t; mouse = null; paint(); }
  };
}
export const boardName = id => (boardInfo(id, S.topo.robot.electronics)?.name || '板子').replace(/（.*）/, '');

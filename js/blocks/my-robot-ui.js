/** 我的機器人的畫面：設定視窗、替一個功能挑機構，以及組立清單依功能分組。用到才載入。 */
import { sheetMode, setSheet } from './mobile-workspace.js';
import { S } from './state.js';
import { FUNCTIONS, functionById, owners, groupsOf, assign, setFunctions, guessRobot, sourceEntry } from './my-robot.js';
import { resolveFocus } from './design-focus.js';
import { changeAssemblyMembership, assemblyWork } from './assembly-membership.js';

const CSS = `.my-robot{box-sizing:border-box;width:min(640px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid var(--l1);border-radius:var(--r);color:var(--t1);background:var(--s1)}
.my-robot::backdrop{background:#000a}.my-robot[open]{display:flex;flex-direction:column}.my-robot *{box-sizing:border-box}.my-robot header{display:flex;align-items:center;gap:8px;padding:10px 8px 6px 18px}.my-robot h2{flex:1;margin:0;font-size:20px}
.my-robot button{font:inherit;min-height:44px;cursor:pointer;border-radius:var(--r);border:1px solid var(--l2);background:var(--s1);color:var(--t1);padding:8px 14px}.my-robot .mr-x{border:0;width:44px;padding:0;font-size:20px}
.my-robot .mr-body{overflow:auto;padding:0 18px 12px;min-height:0}.my-robot .mr-body>p{margin:0 0 10px;font-size:14px;color:var(--t2)}
.my-robot input:not([type=checkbox]){width:100%;min-height:44px;font-size:16px;border:1px solid var(--l2);border-radius:var(--r);padding:6px 10px}
.my-robot footer{display:flex;gap:10px;justify-content:flex-end;padding:10px 18px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--l1)}.my-robot .mr-status{flex:1;align-self:center;font-size:14px}.my-robot .mr-go{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:700}
.my-robot button:disabled{opacity:.55;cursor:default}.prop-picker h3{margin:8px 0 2px;font-size:16px}.prop-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:8px 0 16px}.my-robot .prop-card{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 8px;background:var(--s2)}.prop-card small{font-size:13px;color:var(--t2)}.prop-card svg{color:var(--a2)}
.robot-head,.robot-fn{display:flex;align-items:stretch;gap:4px;flex:0 0 auto}.robot-head button,.robot-fn button{flex:1;min-width:0;min-height:44px;font:inherit;font-size:14px;text-align:left;border:1px solid var(--l2);border-radius:var(--r);background:var(--s2);color:var(--t1);cursor:pointer;padding:4px 10px;touch-action:manipulation}
.robot-fn b,.robot-fn small{display:block;overflow-wrap:anywhere}.robot-fn small{font-size:13px;color:var(--t2)}
.bench-list:has(.robot-head) #mateTree{order:-1}
@media(max-width:700px) and (orientation:portrait){body[data-mode=bench].mate-wizard #mateTree:has(.robot-head){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.robot-head,.robot-group,.robot-fn[data-fn='']{grid-column:1/-1}.robot-head{padding-right:92px}}
.robot-group{display:flex;flex-direction:column;gap:6px}.robot-group[hidden]{display:none}.robot-group select{min-height:44px;font-size:16px;border:1px solid var(--l1);border-radius:var(--r);background:var(--s1);width:100%}`;
export const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
export const button = (text, onclick, cls = '') => Object.assign(el('button', cls, text), { type: 'button', onclick });
const styled = () => { if (!document.getElementById('myRobotCss')) document.head.append(Object.assign(el('style', '', CSS), { id: 'myRobotCss' })); };
export const nameOf = f => f.id === 'chassis' ? '車體' : f.label;
const open = new Set();   // 組立清單展開的功能；只影響畫面，不存檔
const SKIP = Symbol('skip');
export const isWorking = () => working;
let dialog = null, working = false;

export function shell(title) {
  styled(); dialog?.remove();
  dialog = el('dialog', 'my-robot'); dialog.setAttribute('aria-label', title);
  const mine = dialog, head = el('header'), body = el('div', 'mr-body'), foot = el('footer'), x = button('✕', () => mine.close(), 'mr-x');
  x.setAttribute('aria-label', '關閉'); head.append(el('h2', '', title), x); mine.append(head, body, foot);
  mine.addEventListener('close', () => mine.remove()); document.body.append(mine); mine.showModal();
  return { dialog: mine, body, foot, close: () => mine.close() };
}
/** 寫入作品：一次復原。 */
export function save(robot, more = {}) { window.blocks.pushUndo(); Object.assign(S.topo, more, { robot }); refresh(); }
export function refresh() { window.blocks.rebuild(); window.blocks.draw(); window.blocks.scheduleAutosave(); if (S.mode === 'bench') window.blocks.benchSelect(null); }

/** 還沒有機器人就從空白開始；已有的回到工作台，fn 有值就停在那個功能的「機構」。 */
export async function openRobot(fn, api) {
  if (api.busy()) { api.notify('請先確認或取消接合預覽。'); return; }
  api.pause(); if (!S.topo.robot) return start(api);
  await window.blocks.setMode('bench'); window.blocks.stage?.(functionById(fn) ? 2 : 1, fn);
}
/** 從空白開始：只放一格車體，其他功能之後一個一個加。已有作品時，認得出來的機構先分好。 */
async function start(api) {
  const base = guessRobot(S.modules, S.comps), more = S.topo.projectName ? {} : { projectName: '我的機器人' };
  save(setFunctions(base, '', ['chassis', ...Object.keys(base.slots)]), more); await window.blocks.setMode('bench');
}
export const chassisIn = () => { const own = owners(S.modules, S.topo.robot); return S.modules.some(m => own.get(m.id) === 'chassis'); };
/** 加一個還沒有機構的功能；拿掉空的功能。車體那一格一直留著。 */
export const addSlot = fn => save({ ...S.topo.robot, slots: { ...S.topo.robot.slots, [fn]: S.topo.robot.slots[fn] || [] } });
export function dropSlot(fn) { const slots = { ...S.topo.robot.slots }; if (fn === 'chassis' || slots[fn]?.length) return; delete slots[fn]; save({ ...S.topo.robot, slots }); }
/** 從空白畫一個新設計，畫好就屬於這個功能。 */
export async function drawOwn(f, api) {
  await window.blocks.setMode('design'); window.blocks.newDesign();
  Object.assign(S.topo, { robot: assign(S.topo.robot, f.id, ['#root']), rootDesignName: f.label, assemblyMembers: [...new Set([...S.topo.assemblyMembers || [], '#root'])] });
  window.blocks.scheduleAutosave(); window.blocks.draw();
  if (sheetMode()) { window.blocks.setMobilePanel('build'); setSheet('half'); }   // 手機：打開下方面板，先看到第一步
}
async function libraryCandidate(entry, swap) {
  let text;
  try {
    const response = await fetch(new URL('../../library/' + encodeURIComponent(entry.file), import.meta.url));
    if (!response.ok) throw Error(response.status);
    text = await response.text();
  } catch {
    return { ok: false, reason: `讀不到「${entry.name}」的文字檔，請稍後再試。` };
  }
  const { putLibrary } = await import('./mech-lang/library.js');
  let work = workNow(), robot = S.topo.robot;
  if (swap) {
    // 試裝先騰出舊位置，成功後才交給 setIn 正式替換。
    const { removeGroup } = await import('./my-robot-join.js');
    const removed = removeGroup(work, swap.ids);
    if (!removed) return { ok: false, reason: '請先拆開與其他設計的接合。' };
    work = removed.work;
    robot = assign(robot, null, swap.ids);
  }
  return putLibrary(work, robot, entry.fn, text, { preview: true });
}
/** 放入一個現成機構：這一格只有一組就換掉它，有車體就立刻裝上；全部合成一次復原。 */
export async function addMechanism(f, entry, api, box) {
  if (working) return;
  const groups = groupsOf(S.modules, S.topo.robot, f.id), swap = groups.length === 1 ? groups[0] : null;
  const had = new Set(S.modules.map(m => m.id)), members = S.topo.assemblyMembers, before = S.undoStack.length;
  let ask = '';   // 要先問放哪裡的那一組
  await busy(box, api, `正在放入「${entry.name}」…`, async tick => {
    let notice = '';
    if (entry.file) {
      const candidate = await libraryCandidate(entry, swap);
      if (!candidate.ok) { api.notify(candidate.reason, 8000); return false; }
      const { insert } = await import('./robot-assemble.js');
      const added = insert(workNow(), { ...candidate.template, name: entry.name });
      window.blocks.pushUndo();
      apply(added.work, S.topo.robot);
      notice = candidate.notice || '';
    } else if (await api.insert(entry.id) === false) return false;
    const ids = S.modules.filter(m => !had.has(m.id)).map(m => m.id);
    // 每組只登記根模組，子模組由 owners 沿安裝關係歸入同一格。搬移與組立仍使用整組 ids。
    const roots = S.modules.filter(m => ids.includes(m.id) && !ids.includes(m.mount?.to?.module)).map(m => m.id);
    S.topo.assemblyMembers = members; S.topo.robot = assign(S.topo.robot, f.id, roots);
    let text = await setIn(f.id, ids, swap?.ids);
    // 有車體就立刻裝上；中途按「先放旁邊」只略過接合，機構還是放進來。
    const others = FUNCTIONS.some(k => k.id !== 'chassis' && groupsOf(S.modules, S.topo.robot, k.id).length);
    const fresh = api.propose && chassisIn() && others && (f.id !== 'chassis' || !S.modules.some(m => m.mount && chassisIn().ids.includes(m.mount.to?.module) && !chassisIn().ids.includes(m.id)) && !swap);
    if (fresh) {   // 先建議位置，使用者按「放這裡」才裝上。原本裝在舊機構上的（手臂上的夾爪）已經確認過，跟著一起裝回去
      const roots = FUNCTIONS.filter(k => k.id !== 'chassis' && k.id !== 'electronics').flatMap(k => groupsOf(S.modules, S.topo.robot, k.id)).filter(g => (f.id === 'chassis' || g.ids.some(id => ids.includes(id))) && !S.modules.find(m => m.id === g.root)?.mount).map(g => g.root), robot = S.topo.robot;
      S.topo.robot = { ...robot, space: { ...robot.space, place: { ...robot.space?.place, ...Object.fromEntries(roots.map(r => [r, { ...robot.space?.place?.[r], wait: true }])) } } }; ask = f.id === 'chassis' ? roots[0] || '' : roots.find(r => ids.includes(r)) || ''; text = ask ? '先看建議的位置，再按「放這裡」。' : '';
    } else if (chassisIn() && others) try {
      const r = await (await import('./four-wheel-resize.js')).assembleSizedRobot(workNow(), S.topo.robot, { tick });
      if (r?.reason) text = r.reason; else if (r) { apply(r.work, r.robot); text = r.said.join(''); } else text = '這個車體沒有水平的標準板可以承接，機構先放在旁邊，請換一個車體。';
    } catch (e) { if (e !== SKIP) throw e; text = '先放在旁邊，之後在「組立」按「裝上」。'; }
    S.undoStack.splice(before + 1);   // 加入、換掉與接合合成一次復原
    return `${nameOf(f)}${swap ? '換成' : '放入'}「${entry.name}」。${notice}${text}`;
  }, api.propose && f.id !== 'chassis' && chassisIn() ? null : '先放旁邊');
  if (ask) api.propose(ask, S.undoStack.length);
}
/** 拿掉一組機構；一次復原。功能那一格留著，可以再選。 */
export async function dropGroup(f, g, api) {
  const { removeGroup } = await import('./my-robot-join.js'), r = removeGroup(workNow(), g.ids);
  if (!r) { api.notify('這組機構還跟其他設計接在一起，請先用「手動接合」拆開。'); return; }
  const place = { ...S.topo.robot.space?.place }; g.ids.forEach(id => delete place[id]);
  let robot = assign(S.topo.robot, null, g.ids); if (robot.space) robot = { ...robot, space: { ...robot.space, place } };
  let work = r.work, more = '';
  if (Object.values(place).some(p => p?.zone === 'on' && p.host === f.id) && !groupsOf(work.modules, robot, f.id).length) {   // 它身上有 Blockly 板：板子回到車體
    api.notify('正在把上面的 Blockly 板放回車體…'); const a = await (await import('./four-wheel-resize.js')).assembleSizedRobot(work, robot); if (a?.reason) { api.notify(a.reason); return; } if (a) { work = a.work; robot = a.robot; more = '上面的 Blockly 板放回車體。'; }
  }
  window.blocks.pushUndo(); apply(work, robot); refresh(); api.notify(`「${g.name}」已拿掉，可以復原。${more}`);
}
/** 執行期間鎖住視窗並顯示進度；done 是中途停止按鈕的文字，空白＝不能停。 */
export async function busy({ dialog: d, foot, close }, api, label, run, done = null) {
  working = S.holdDraw = true; let skip = false,   // 計算途中不重畫，也不跑即時干涉，避免每一步都多花幾秒
    n = 0;
  const hold = e => e.preventDefault(), old = [...foot.children], x = d.querySelector('.mr-x'), note = el('span', 'mr-status', label);
  note.setAttribute('role', 'status'); d.addEventListener('cancel', hold); d.classList.add('mr-busy'); if (x) x.disabled = true;
  foot.replaceChildren(note, ...(done ? [button(done, () => { skip = true; })] : []));
  const tick = async () => { note.textContent = `正在找可以裝的位置並檢查互撞…（${++n}）`; await new Promise(r => setTimeout(r)); if (skip) throw SKIP; };
  let text = '';
  try { await new Promise(r => setTimeout(r)); text = await run(tick); }
  catch (e) { if (e === SKIP) api.notify('已停止，作品沒有改變。'); else { console.error(e); api.notify('沒有完成，請按復原後再試。'); } }
  finally { working = S.holdDraw = false; d.removeEventListener('cancel', hold); d.classList.remove('mr-busy'); if (x) x.disabled = false; foot.replaceChildren(...old); }
  if (!text) { refresh(); return; }
  close(); await window.blocks.setMode('bench'); refresh(); window.blocks.fitView(); api.notify(text, 8000);
}
export const workNow = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, counter: S.counter, sizeLimit: S.topo.sizeLimit, assemblyMembers: S.topo.assemblyMembers });
export function apply(work, robot) {
  S.comps = work.comps; S.modules = work.modules; S.counter = work.counter; S.topo.params = work.params; S.topo.assemblyMembers = work.assemblyMembers; S.topo.robot = robot;
  S.designFocus = resolveFocus(S.comps, S.modules, S.designFocus);
}
/** 新機構放進這一格：換掉舊的，先並排放在旁邊；接合由呼叫端處理。 */
async function setIn(fn, ids, swap) {
  const [{ removeGroup }, { placeAside }] = await Promise.all([import('./my-robot-join.js'), import('./my-robot-place.js')]);
  let work = workNow(), robot = S.topo.robot; const { defaultZone } = await import('./module-card.js'), zoneOf = list => defaultZone(fn, Object.keys(robot.slots), list.map(id => sourceEntry(S.modules.find(m => m.id === id))).find(Boolean)?.id) || 'deck', was = swap && zoneOf(swap), now = zoneOf(ids);
  for (const id of ids) work.assemblyMembers = changeAssemblyMembership(work.comps, work.modules, work, id, true).members;
  if (swap) {
    const r = removeGroup(work, swap); if (!r) throw Error('remove'); work = r.work; robot = assign(robot, null, swap);
    // 使用者改過區域就沿用，否則用新機構自己的預設（平行連桿舉臂要貼著車頭）；位置重新排。
    const place = structuredClone(robot.space?.place || {}), old = swap.map(id => place[id]).find(Boolean); swap.forEach(id => delete place[id]); const root = work.modules.find(m => ids.includes(m.id) && !m.mount)?.id;
    if (old && root) { const zone = old.zone === was ? now : old.zone; place[root] = { zone, ...(old.hold && zone === old.zone ? { hold: old.hold } : {}) }; const { renameHolds } = await import('./align.js'); swap.forEach(id => renameHolds(place, id, root)); } if (robot.space) robot = { ...robot, space: { ...robot.space, place } };
  }
  apply(placeAside(work, ids), robot);
  return chassisIn() ? '' : '再選車體，就會一起裝上。';
}
/** 依空間配置組立整台；一次復原。robot 省略時用目前存著的配置。 */
/** 整組改尺寸並重新裝車；裝不下就不改，回傳是否改了。 */
export async function runResize(box, api, group, id, values, told) {
  let why = '', done = null;
  await busy(box, api, '正在換成新尺寸…', async tick => {
    const { resizeModule } = await import('./module-resize.js'), r = await resizeModule(workNow(), S.topo.robot, group, id, values, { tick }); if (!r.ok) { why = r.reason; return ''; }
    window.blocks.pushUndo(); apply(r.work, r.robot); done = r.root; return [told, ...r.said.filter(t => /底盤改成|改放車體|放不下/.test(t))].join('');
  }, '停止');
  return { root: done, why };
}
export function runAssembly(box, api, robot = S.topo.robot, { again = [] } = {}) {   // again：零件逐件改過的機構，位置沒變也要重新裝、重新檢查
  return busy(box, api, '正在準備…', async tick => {
    const { assembleSizedRobot } = await import('./four-wheel-resize.js'), { release } = await import('./my-robot-join.js'), r = await assembleSizedRobot(again.reduce((w, id) => w.modules.find(m => m.id === id)?.mount ? release(w, id) || w : w, workNow()), robot, { tick }); if (!r) { api.notify('目前的底盤沒有水平的標準板可以承接，請換一個底盤。'); return ''; }
    if (r.reason) { api.notify('沒有改動。' + r.reason); return ''; }
    const was = robot.space?.place || {}, now = r.robot.space?.place || {}, shifted = FUNCTIONS.flatMap(f => groupsOf(r.work.modules, r.robot, f.id).filter(g => was[g.root]?.auto && Number.isFinite(was[g.root].x) && Number.isFinite(now[g.root]?.x) && Math.hypot(was[g.root].x - now[g.root].x, was[g.root].y - now[g.root].y) > 0.5).map(() => nameOf(f)));
    if (shifted.length) r.said.push(`為了放得下，${[...new Set(shifted)].join('、')}挪了位置；想固定就用「搬」放到要的地方。`);
    window.blocks.pushUndo(); apply(r.work, r.robot);
    return r.said.join('') || '每個機構都已經裝在選定的位置。';
  }, '停止');
}


export const space = (api, add = false) => { if (api.busy()) { api.notify('請先確認或取消接合預覽。'); return; } api.pause(); import('./space-ui.js').then(m => m.openSpace(api, add)); };
/** 拿掉電控：控制板、托板與底板上的固定孔一起移除；一次復原。 */
export async function dropBoards(api) {
  if (api.busy()) return;
  const { removeBoards } = await import('./robot-assemble.js'), r = removeBoards(workNow(), S.topo.robot);
  window.blocks.pushUndo(); apply(r.work, r.robot); refresh(); api.notify('電控已拿掉，車體尺寸不變；要縮小請到「排空間」按「照最小尺寸」。');
}
/** 手動接合時的清單：板件收在所屬功能底下，其他零件可以指定功能。清單每次重畫後呼叫。 */
export function groupTree(tree, api) {
  if (!S.topo.robot || tree.querySelector('.robot-head')) return;
  styled(); tree.querySelector('.bench-empty')?.remove();
  const rows = new Map([...tree.querySelectorAll('.mate-tree-row')].map(r => [r.dataset.module, r])), selected = tree.querySelector('.mate-tree-row.selected')?.dataset.module;
  const active = new Set(assemblyWork(S.comps, S.modules, S.topo).modules.map(m => m.id)), head = el('div', 'robot-head'), parts = [head];
  head.append(button('← 完成手動接合', () => window.blocks.stage?.(3)));
  const section = (key, label, groups) => {
    const ids = groups.flatMap(g => g.ids), box = el('div', 'robot-group'), line = el('div', 'robot-fn'), show = open.has(key) || ids.includes(selected);
    line.dataset.fn = key; box.hidden = !show;
    const t = button('', () => { box.hidden = !box.hidden; t.setAttribute('aria-expanded', String(!box.hidden)); box.hidden ? open.delete(key) : open.add(key); });
    t.setAttribute('aria-expanded', String(show));
    t.append(el('b', '', label), el('small', '', groups.map(g => g.name).join('、') + (ids.some(id => !active.has(id)) ? '・未放進組立' : '')));
    line.append(t); box.append(...ids.filter(id => rows.has(id)).map(id => rows.get(id))); parts.push(line, box); return box;
  };
  for (const f of FUNCTIONS) { const groups = groupsOf(S.modules, S.topo.robot, f.id); if (groups.length) section(f.id, nameOf(f), groups); }
  const rest = groupsOf(S.modules, S.topo.robot, null);
  if (rest.length) {
    const box = section('', '其他零件', rest);
    for (const g of rest) {
      const s = el('select'); s.setAttribute('aria-label', `把「${g.name}」放到功能`);
      s.append(new Option(`「${g.name}」屬於…`, ''), ...FUNCTIONS.filter(f => f.id !== 'electronics').map(f => new Option(nameOf(f), f.id)));
      s.onchange = () => { if (s.value) save(assign(S.topo.robot, s.value, g.ids)); }; box.append(s);
    }
  }
  tree.prepend(...parts);
  tree.querySelector('.mate-tree-row.selected')?.scrollIntoView({ block: 'nearest' });
}

/** 我的機器人的畫面：設定視窗、替一個功能挑機構，以及組立清單依功能分組。用到才載入。 */
import { S } from './state.js';
import { FUNCTIONS, functionById, owners, groupsOf, assign, setFunctions, guessRobot } from './my-robot.js';
import { resolveFocus } from './design-focus.js';
import { normalizeProjectName } from './project-name.js';
import { changeAssemblyMembership, assemblyWork } from './assembly-membership.js';

const CSS = `.my-robot{box-sizing:border-box;width:min(640px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid #bccddd;border-radius:14px;color:#234;background:#fff}
.my-robot::backdrop{background:#18384980}.my-robot[open]{display:flex;flex-direction:column}.my-robot *{box-sizing:border-box}.my-robot header{display:flex;align-items:center;gap:8px;padding:10px 8px 6px 18px}.my-robot h2{flex:1;margin:0;font-size:20px}
.my-robot button{font:inherit;min-height:44px;cursor:pointer;border-radius:10px;border:1px solid #bfced9;background:#fff;color:#234;padding:8px 14px}.my-robot .mr-x{border:0;width:44px;padding:0;font-size:20px}
.my-robot .mr-body{overflow:auto;padding:0 18px 12px;min-height:0}.my-robot .mr-body>p{margin:0 0 10px;font-size:14px;color:#52677b}.my-robot label.mr-field{display:block;font-size:14px;margin-bottom:10px}
.my-robot input:not([type=checkbox]){width:100%;min-height:44px;font-size:16px;border:1px solid #bfced3;border-radius:8px;padding:6px 10px}.my-robot .mr-size{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.my-robot h3{font-size:15px;margin:10px 0 6px}.my-robot ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.my-robot .mr-fn{display:flex;gap:10px;align-items:center;min-height:56px;padding:6px 12px;border:1px solid #d3dde6;border-radius:10px;cursor:pointer}.my-robot .mr-fn:has(:checked){border-color:#2c6fbb;background:#eef5fd}.my-robot .mr-fn input{width:22px;height:22px;flex:none}
.my-robot small{display:block;font-size:13px;color:#52677b;line-height:1.4}.my-robot .mr-pick{width:100%;height:100%;padding:0 0 10px;text-align:left;display:flex;flex-direction:column;overflow:hidden}.my-robot .mr-pick img{display:block;width:100%;aspect-ratio:8/5;height:auto;object-fit:cover;background:#23303c;margin-bottom:8px}
.my-robot .mr-pick>b,.my-robot .mr-pick>small{padding:0 12px}.my-robot .mr-pick.mr-own{padding:12px 0;justify-content:center;border-style:dashed}.my-robot .mr-now{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;margin-bottom:8px;background:#eef5fd;border-radius:10px}.my-robot .mr-now b{flex:1 1 140px}
.my-robot footer{display:flex;gap:10px;justify-content:flex-end;padding:10px 18px calc(10px + env(safe-area-inset-bottom));border-top:1px solid #e1e8ef}.my-robot .mr-status{flex:1;align-self:center;font-size:14px}.my-robot .mr-go{background:#2c6fbb;border-color:#2c6fbb;color:#fff;font-weight:700}
.my-robot button:disabled{opacity:.55;cursor:default}@media(max-width:560px){.my-robot ul{grid-template-columns:minmax(0,1fr)}.my-robot .mr-pick:not(.mr-own){display:grid;grid-template-columns:120px minmax(0,1fr);grid-template-rows:auto 1fr;padding:0}.my-robot .mr-pick img{grid-row:1/3;height:100%;min-height:84px;margin:0}.my-robot .mr-pick>b{padding-top:8px}.my-robot .mr-pick>small{padding-bottom:8px}}
.robot-head,.robot-fn{display:flex;align-items:stretch;gap:4px;flex:0 0 auto}.robot-head button,.robot-fn button{min-height:44px;font:inherit;font-size:14px;text-align:left;border:1px solid #c9d6e6;border-radius:10px;background:#fff;color:#24496e;cursor:pointer;padding:4px 10px;touch-action:manipulation}
.robot-head button{flex:1;background:#24496e;color:#fff;font-weight:700}.robot-head .robot-space{flex:none;background:#1f7a5c;border-color:#1f7a5c}.robot-fn>button:first-child{flex:1;min-width:0}.robot-fn b,.robot-fn small{display:block;overflow-wrap:anywhere}.robot-fn small{font-size:12px;color:#52677b}.robot-fn.empty>button{border-style:dashed}.robot-add button{border-style:dashed!important;border-color:#2c6fbb!important;color:#2c6fbb!important;font-weight:700!important}.robot-fn.empty small{color:#2c6fbb;font-weight:700}.robot-fn .robot-swap,.robot-fn .robot-join{flex:none}.robot-fn .robot-join{background:#1f9d55;border-color:#1f9d55;color:#fff;font-weight:700}
.bench-list:has(.robot-head) #mateTree{order:-1}
body:has(.robot-head.blank) :is(#benchPanel,#assemblyDesignShelf,#assemblyMembership){display:none!important}
@media(max-width:700px) and (orientation:portrait){body[data-mode=bench].mate-wizard #mateTree:has(.robot-head){display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.robot-head,.robot-group,.robot-fn[data-fn='']{grid-column:1/-1}.robot-head{padding-right:92px}.robot-fn b,.robot-fn small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.robot-fn .robot-swap,.robot-fn .robot-join{padding:4px 7px}}
.robot-group{display:flex;flex-direction:column;gap:6px}.robot-group[hidden]{display:none}.robot-group select{min-height:44px;font-size:16px;border:1px solid #c9d6e6;border-radius:10px;background:#fff;width:100%}`;
export const el = (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text });
export const button = (text, onclick, cls = '') => Object.assign(el('button', cls, text), { type: 'button', onclick });
const styled = () => { if (!document.getElementById('myRobotCss')) document.head.append(Object.assign(el('style', '', CSS), { id: 'myRobotCss' })); };
const nameOf = f => f.id === 'chassis' ? '車體' : f.label;
const KEYS = [['lengthMm', '長'], ['widthMm', '寬'], ['heightMm', '高']];
const open = new Set();   // 組立清單展開的功能；只影響畫面，不存檔
const SKIP = Symbol('skip');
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
function refresh() { window.blocks.rebuild(); window.blocks.draw(); window.blocks.scheduleAutosave(); if (S.mode === 'bench') window.blocks.benchSelect(null); }

/** fn 空白＝還沒有機器人就從空白開始（只有車體一格，不先問問題），已有的開設定；有值＝替該功能挑機構。 */
export function openRobot(fn, api) {
  if (api.busy()) { api.notify('請先確認或取消接合預覽。'); return; }
  api.pause();
  if (!S.topo.robot) return start(api);
  return functionById(fn) ? pick(functionById(fn), api) : setup(api);
}
/** 從空白開始：只放一格車體，其他功能之後一個一個加。已有作品時，認得出來的機構先分好。 */
async function start(api) {
  const base = guessRobot(S.modules), more = S.topo.projectName ? {} : { projectName: '我的機器人' };
  save(setFunctions(base, '', ['chassis', ...Object.keys(base.slots)]), more); await window.blocks.setMode('bench');
  if (!S.modules.length) api.notify('從空白開始：先選車體，再一個一個加功能。', 6000);
}
/** 加一個功能：列出還沒有的功能，點了就挑機構；中途取消不會留下空格。 */
function addFunction(api) {
  if (api.busy()) { api.notify('請先確認或取消接合預覽。'); return; }
  api.pause(); const { body, foot, close } = shell('加一個功能'), list = el('ul');
  for (const f of FUNCTIONS) if (f.id !== 'chassis' && !(f.id in S.topo.robot.slots)) {
    const li = el('li'), b = button('', () => { close(); if (f.id === 'electronics') space(api, true); else pick(f, api); }, 'mr-fn'); b.dataset.add = f.id; b.style.width = '100%'; b.style.textAlign = 'left';
    const text = el('span'); text.append(el('b', '', f.label), el('small', '', f.id === 'electronics' && !chassisIn() ? '先選車體，再放控制板與電池' : f.hint)); b.append(text); b.disabled = f.id === 'electronics' && !chassisIn(); li.append(b); list.append(li);
  }
  body.append(el('p', '', '這台機器人還要會做什麼？一次加一個，加了就裝上，車體會跟著變大。'), list); foot.append(button('取消', close));
}
const chassisIn = () => { const own = owners(S.modules, S.topo.robot); return S.modules.some(m => own.get(m.id) === 'chassis'); };
/** 拿掉一個功能的格子；車體那一格一直留著。 */
const dropSlot = (robot, fn) => { const slots = { ...robot.slots }; if (fn !== 'chassis' && !slots[fn]?.length) delete slots[fn]; return { ...robot, slots }; };

function setup(api) {
  const old = S.topo.robot, { body, foot, close } = shell('機器人設定');
  const field = (text, value, max) => { const l = el('label', 'mr-field', text), i = Object.assign(el('input'), { value, maxLength: max }); l.append(i); body.append(l); return i; };
  const name = field('名稱', S.topo.projectName || '', 40), task = field('任務（它要完成什麼）', old.task, 60);
  body.append(el('h3', '', '最大外形（mm，留白＝不限制）'));
  const size = el('div', 'mr-size'), limits = KEYS.map(([k, text]) => { const l = el('label', '', text), i = Object.assign(el('input'), { type: 'number', min: 1, max: 10000, step: 'any', inputMode: 'decimal', value: S.topo.sizeLimit?.[k] ?? '' }); i.dataset.size = k; l.append(i); size.append(l); return i; });
  body.append(size);
  const go = button('完成', () => {
    if (limits.some(i => !i.checkValidity())) { limits.find(i => !i.checkValidity()).reportValidity(); return; }
    const sizes = limits.filter(i => i.value).map(i => [i.dataset.size, Number(i.value)]);
    close(); save({ ...old, task: task.value.trim() }, { projectName: normalizeProjectName(name.value) || '我的機器人', sizeLimit: sizes.length ? Object.fromEntries(sizes) : undefined });
  }, 'mr-go');
  foot.append(button('取消', close), go);
}

async function pick(f, api) {
  const mine = shell(`選${nameOf(f)}`), { body, foot, close } = mine, { moduleSpecMeta } = await import('./module-spec-meta.js'), { BUILTIN_MODULES } = await import('./builtin-module-list.js');
  const groups = groupsOf(S.modules, S.topo.robot, f.id), list = el('ul');
  for (const g of groups) {
    const row = el('div', 'mr-now');
    row.append(el('b', '', g.name), button('編輯', async () => { close(); await window.blocks.setMode('design'); window.blocks.setDesignFocus(g.root); }),
      button('移出這一格', () => { close(); save(dropSlot(assign(S.topo.robot, null, g.ids), f.id)); api.notify(`「${g.name}」移到其他零件，沒有刪除。`); }));
    body.append(row);
  }
  const swap = groups.length === 1 ? groups[0] : null;
  body.append(el('p', '', swap ? '點一個就換掉目前的機構並重新裝好，其他功能不變，可以復原。' : groups.length ? '這一格有好幾組，點一個會再加一組。' : f.modules.length ? '挑一個會動的機構，點了就裝上，車體會跟著調整大小。' : '目前沒有現成範例，可以自己做。'));
  for (const id of f.modules) {
    const entry = BUILTIN_MODULES.find(m => m.id === id), li = el('li'), b = button('', () => add(entry), 'mr-pick'), img = Object.assign(el('img'), { src: `media/modules/${id}.webp`, alt: '', loading: 'lazy', width: 480, height: 300 });
    b.dataset.module = id; b.append(img, el('b', '', entry.name), el('small', '', moduleSpecMeta(id)?.catalogHint || entry.description)); li.append(b); list.append(li);
  }
  const own = el('li'), blank = button('', async () => { close(); await window.blocks.setMode('design'); window.blocks.newDesign(); Object.assign(S.topo, { robot: assign(S.topo.robot, f.id, ['#root']), rootDesignName: f.label, assemblyMembers: [...new Set([...S.topo.assemblyMembers || [], '#root'])] }); window.blocks.scheduleAutosave(); api.notify(`開始畫你的${f.label}，畫好按「組立」就會放進這一格。`); }, 'mr-pick mr-own');
  blank.append(el('b', '', '自己做'), el('small', '', '從空白畫一個新設計')); own.append(blank); list.append(own);
  body.append(list); foot.append(button('取消', close));

  async function add(entry) {
    if (working) return;
    list.querySelectorAll('button').forEach(b => { b.disabled = true; });
    const had = new Set(S.modules.map(m => m.id)), members = S.topo.assemblyMembers, before = S.undoStack.length;
    await busy(mine, api, `正在放入「${entry.name}」…`, async tick => {
      if (await api.insert(entry.id) === false) return false;
      const ids = S.modules.filter(m => !had.has(m.id)).map(m => m.id);
      S.topo.assemblyMembers = members; S.topo.robot = assign(S.topo.robot, f.id, ids);
      let text = await setIn(f.id, ids, swap?.ids);
      // 有車體就立刻裝上；中途按「先放旁邊」只略過接合，機構還是放進來。
      const others = FUNCTIONS.some(k => k.id !== 'chassis' && groupsOf(S.modules, S.topo.robot, k.id).length);
      if (chassisIn() && others) try {
        const r = await (await import('./robot-assemble.js')).assembleRobot(workNow(), S.topo.robot, { tick });
        if (r) { apply(r.work, r.robot); text = r.said.join(''); } else text = '這個車體沒有水平的標準板可以承接，機構先放在旁邊，請換一個車體。';
      } catch (e) { if (e !== SKIP) throw e; text = '先放在旁邊，之後按「裝上」。'; }
      S.undoStack.splice(before + 1);   // 加入、換掉與接合合成一次復原
      return `${nameOf(f)}${swap ? '換成' : '放入'}「${entry.name}」。${text}`;
    }, '先放旁邊');
    list.querySelectorAll('button').forEach(b => { b.disabled = false; });
  }
}
/** 執行期間鎖住視窗並顯示進度；done 是中途停止按鈕的文字，空白＝不能停。 */
export async function busy({ dialog: d, foot, close }, api, label, run, done = null) {
  working = S.holdDraw = true; let skip = false,   // 計算途中不重畫，也不跑即時干涉，避免每一步都多花幾秒
    n = 0;
  const hold = e => e.preventDefault(), old = [...foot.children], x = d.querySelector('.mr-x'), note = el('span', 'mr-status', label);
  note.setAttribute('role', 'status'); d.addEventListener('cancel', hold); x.disabled = true;
  foot.replaceChildren(note, ...(done ? [button(done, () => { skip = true; })] : []));
  const tick = async () => { note.textContent = `正在找可以裝的位置並檢查互撞…（${++n}）`; await new Promise(r => setTimeout(r)); if (skip) throw SKIP; };
  let text = '';
  try { await new Promise(r => setTimeout(r)); text = await run(tick); }
  catch (e) { if (e === SKIP) api.notify('已停止，作品沒有改變。'); else { console.error(e); api.notify('沒有完成，請按復原後再試。'); } }
  finally { working = S.holdDraw = false; d.removeEventListener('cancel', hold); x.disabled = false; foot.replaceChildren(...old); }
  if (!text) { refresh(); return; }
  close(); await window.blocks.setMode('bench'); refresh(); window.blocks.fitView(); api.notify(text, 8000);
}
const workNow = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, counter: S.counter, sizeLimit: S.topo.sizeLimit, assemblyMembers: S.topo.assemblyMembers });
function apply(work, robot) {
  S.comps = work.comps; S.modules = work.modules; S.counter = work.counter; S.topo.params = work.params; S.topo.assemblyMembers = work.assemblyMembers; S.topo.robot = robot;
  S.designFocus = resolveFocus(S.comps, S.modules, S.designFocus);
}
/** 新機構放進這一格：換掉舊的，先並排放在旁邊；接合由呼叫端處理。 */
async function setIn(fn, ids, swap) {
  const [{ removeGroup }, { placeAside }] = await Promise.all([import('./my-robot-join.js'), import('./my-robot-place.js')]);
  let work = workNow(), robot = S.topo.robot;
  for (const id of ids) work.assemblyMembers = changeAssemblyMembership(work.comps, work.modules, work, id, true).members;
  if (swap) {
    const r = removeGroup(work, swap); if (!r) throw Error('remove'); work = r.work; robot = assign(robot, null, swap);
    // 新機構沿用原本的區域；位置重新排。
    const place = { ...robot.space?.place }, old = swap.map(id => place[id]).find(Boolean); swap.forEach(id => delete place[id]); const root = work.modules.find(m => ids.includes(m.id) && !m.mount)?.id;
    if (old && root) { place[root] = { zone: old.zone }; } if (robot.space) robot = { ...robot, space: { ...robot.space, place } };
  }
  apply(placeAside(work, ids), robot);
  return chassisIn() ? '接著按「＋ 加功能」。' : '再選車體，就會一起裝上。';
}
/** 依空間配置組立整台；一次復原。robot 省略時用目前存著的配置。 */
export function runAssembly(box, api, robot = S.topo.robot) {
  return busy(box, api, '正在準備…', async tick => {
    const { assembleRobot } = await import('./robot-assemble.js'), r = await assembleRobot(workNow(), robot, { tick }); if (!r) { api.notify('目前的底盤沒有水平的標準板可以承接，請換一個底盤。'); return ''; }
    window.blocks.pushUndo(); apply(r.work, r.robot);
    return r.said.join('') || '每個機構都已經裝在選定的位置。';
  }, '停止');
}
function attach(g, api) { if (working || api.busy()) return; api.pause(); runAssembly(shell(`組立「${g.name}」`), api); }

const space = (api, add = false) => { if (api.busy()) { api.notify('請先確認或取消接合預覽。'); return; } api.pause(); import('./space-ui.js').then(m => m.openSpace(api, add)); };
/** 拿掉電控：控制板、托板與底板上的固定孔一起移除；一次復原。 */
async function dropBoards(api) {
  if (api.busy()) return;
  const { removeBoards } = await import('./robot-assemble.js'), r = removeBoards(workNow(), S.topo.robot);
  window.blocks.pushUndo(); apply(r.work, r.robot); refresh(); api.notify('電控已拿掉，車體尺寸不變；要縮小請到「排空間」按「照最小尺寸」。');
}
/** 組立清單：板件收在所屬功能底下，沒選機構的功能顯示空格。清單每次重畫後呼叫。 */
export function groupTree(tree, api) {
  if (!S.topo.robot || tree.querySelector('.robot-head')) return;
  styled(); tree.querySelector('.bench-empty')?.remove();
  const own = owners(S.modules, S.topo.robot), rows = new Map([...tree.querySelectorAll('.mate-tree-row')].map(r => [r.dataset.module, r])), selected = tree.querySelector('.mate-tree-row.selected')?.dataset.module;
  const active = new Set(assemblyWork(S.comps, S.modules, S.topo).modules.map(m => m.id)), fns = FUNCTIONS.filter(f => f.id in S.topo.robot.slots);
  const head = el('div', `robot-head${S.comps.length ? '' : ' blank'}`);
  head.append(button(S.topo.projectName || '我的機器人', () => openRobot('', api))); head.firstChild.title = '改名稱、任務與最大外形';
  if (S.modules.some(m => own.get(m.id) === 'chassis' )) head.append(button('排空間', () => space(api), 'robot-space'));
  const parts = [head];
  const hasChassis = S.modules.some(m => own.get(m.id) === 'chassis');
  const section = (key, label, groups, swap, join) => {
    const ids = groups.flatMap(g => g.ids), inside = ids.filter(id => rows.has(id)), box = el('div', 'robot-group'), line = el('div', 'robot-fn'), show = open.has(key) || ids.includes(selected);
    line.dataset.fn = key; box.hidden = !show;
    const t = button('', () => { box.hidden = !box.hidden; t.setAttribute('aria-expanded', String(!box.hidden)); box.hidden ? open.delete(key) : open.add(key); });
    t.setAttribute('aria-expanded', String(show));
    t.append(el('b', '', label), el('small', '', groups.map(g => g.name).join('、') + (ids.some(id => !active.has(id)) ? '・未放進組立' : '')));
    line.append(t); if (swap) { const b = button('更改', swap, 'robot-swap'); b.setAttribute('aria-label', `更改${label}`); line.append(b); }
    if (join) { const b = button('裝上', join, 'robot-join'); b.setAttribute('aria-label', `裝上${label}`); line.append(b); }
    box.append(...inside.map(id => rows.get(id))); parts.push(line, box);
    return box;
  };
  for (const f of fns) {
    const groups = groupsOf(S.modules, S.topo.robot, f.id);
    const loose = f.id !== 'chassis' && groups.find(g => active.has(g.root) && !S.modules.find(m => m.id === g.root).mount);
    if (groups.length) { section(f.id, nameOf(f), groups, () => openRobot(f.id, api), loose && hasChassis && (() => attach(loose, api))); continue; }
    if (f.id === 'electronics') {
      const e = S.topo.robot.electronics, line = el('div', `robot-fn${e ? '' : ' empty'}`), b = button('', () => space(api)), x = button('拿掉', () => dropBoards(api), 'robot-swap'); line.dataset.fn = f.id; b.disabled = !hasChassis; x.setAttribute('aria-label', '拿掉電控');
      b.append(el('b', '', f.label), el('small', '', !hasChassis ? '先選車體，再排控制板與電池' : e ? `${{ two: '二板', three: '三板' }[e.kit] || ''}・在「排空間」更改` : '＋ 選控制板與電池')); line.append(b, x); parts.push(line); continue;
    }
    const line = el('div', 'robot-fn empty'), b = button('', () => openRobot(f.id, api)); line.dataset.fn = f.id;
    b.append(el('b', '', nameOf(f)), el('small', '', f.id === 'chassis' ? '＋ 選車體' : '＋ 選機構')); line.append(b); parts.push(line);
  }
  if (FUNCTIONS.some(f => f.id !== 'chassis' && !(f.id in S.topo.robot.slots))) { const line = el('div', 'robot-fn robot-add'); line.append(button('＋ 加功能', () => addFunction(api))); parts.push(line); }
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
  if (tree.querySelector('.mate-tree-row.selected')) tree.querySelector('.mate-tree-row.selected').scrollIntoView({ block: 'nearest' });
}

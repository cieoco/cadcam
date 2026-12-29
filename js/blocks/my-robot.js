/** 我的機器人（docs/SDD-MY-ROBOT.md 第 1 步）：功能清單、每個功能的候選機構，以及設計屬於哪個功能。純資料，無 DOM。
 *  存檔欄位 robot = { task, slots: { 功能: [設計 id…] }, space?, electronics?, props?: { ballMm, rimMm, openMm } }；整理與保存在 schema.js 的 keepRobot。 */
import { BUILTIN_MODULES } from './builtin-module-list.js';

// 候選依「拿來做什麼」分，不是依動作原理分；同一個機構只列在一個功能。
export const FUNCTIONS = [
  { id: 'chassis', label: '底盤', hint: '帶著整台機器人移動', modules: ['four-wheel-box-chassis', 'mecanum-chassis', 'four-wheel-chassis', 'vex-iq-vrex-walking-leg'] },
  { id: 'intake', label: '進料', hint: '把地上的東西收進來', modules: ['dual-roller-intake', 'linkage-roller-intake'] },
  { id: 'lift', label: '升降', hint: '把東西直直抬高', modules: ['scissor-lift', 'apriltag-rack-lift', 'vex-iq-linq-scoop-lift'] },
  { id: 'arm', label: '手臂', hint: '帶著夾爪轉到高處或前方', modules: ['parallel-arm', 'swap-tool-arm', 'geared-lift-arm', 'geared-reduction-lift', 'vex-iq-armbot-sixbar-arm'] },
  { id: 'gripper', label: '夾爪', hint: '夾住與放開', modules: ['rack-parallel-gripper', 'compact-parallel-claw', 'block-gear-gripper', 'fused-gear-gripper', 'compact-crab-claw', 'vex-v5-dual-jaw-claw', 'geared-dual-gripper'] },
  { id: 'shooter', label: '發射', hint: '把球投出去', modules: ['flywheel-hood', 'vex-iq-fling-catapult-arm'] },
  { id: 'storage', label: '儲存與傳送', hint: '暫存、輸送、一次放一顆', modules: ['roller-frame', 'ball-indexer', 'escapement-gate', 'flip-transfer', 'crank-slider-pusher', 'block-servo-sweeper', 'barrier-gate'] },
  { id: 'aim', label: '瞄準', hint: '讓鏡頭或發射口轉向', modules: ['amb82-pan-tilt-gimbal', 'gear-turret'] },
  { id: 'electronics', label: '電控', hint: '放控制板與電池', modules: [] }
];
// 不在模組目錄、但認得出來的設計：撿球車的根設計是底盤
const KNOWN = { 'ball-car': { fn: 'chassis', name: '撿球車底盤' } };
export const functionById = id => FUNCTIONS.find(f => f.id === id);
/** 依模組的來源找回目錄項目；自己畫的設計沒有來源，回 undefined。 */
export const sourceEntry = m => m?.source ? BUILTIN_MODULES.find(b => b.id === m.source) || BUILTIN_MODULES.find(b => b.source === m.source) : undefined;

/** 每個設計屬於哪個功能：自己有登記就用自己的，否則跟著它裝在誰身上（後來加的板子自動歸同一格）。 */
export function owners(modules, robot) {
  const direct = new Map(), parent = new Map((modules || []).map(m => [m.id, m.mount?.to?.module]));
  for (const [fn, ids] of Object.entries(robot?.slots || {})) for (const id of ids) direct.set(id, fn);
  return new Map((modules || []).map(m => {
    const seen = new Set();
    for (let id = m.id; id && !seen.has(id); id = parent.get(id)) { if (direct.has(id)) return [m.id, direct.get(id)]; seen.add(id); }
    return [m.id, null];
  }));
}
/** 一個功能裡的每一組機構：{ root, ids, name }；group 為 null 時列出還沒分到功能的設計。 */
export function groupsOf(modules, robot, group) {
  const own = owners(modules, robot), mine = (modules || []).filter(m => own.get(m.id) === group), ids = new Set(mine.map(m => m.id));
  const rootOf = m => { const seen = new Set(); let at = m; while (ids.has(at.mount?.to?.module) && !seen.has(at.id)) { seen.add(at.id); at = mine.find(x => x.id === at.mount.to.module); } return at.id; };
  const out = new Map();
  for (const m of mine) { const root = rootOf(m); if (!out.has(root)) out.set(root, { root, ids: [], name: '' }); out.get(root).ids.push(m.id); }
  for (const g of out.values()) {
    const m = mine.find(x => x.id === g.root), entry = g.ids.map(id => sourceEntry(mine.find(x => x.id === id))).find(Boolean);
    g.name = KNOWN[m.source]?.name || entry?.name || m.name || g.root;
    g.joined = (modules || []).some(x => x.mount && g.ids.includes(x.id) !== g.ids.includes(x.mount.to?.module));
  }
  return [...out.values()];
}
/** 把設計放進某個功能（fn 為 null＝移出）；一個設計只屬於一個功能。 */
export function assign(robot, fn, ids) {
  const slots = Object.fromEntries(Object.entries(robot.slots).map(([k, v]) => [k, v.filter(id => !ids.includes(id))]));
  if (fn) slots[fn] = [...(slots[fn] || []), ...ids];
  return { ...robot, slots };
}
/** 更改要有哪些功能：留下的保留內容，取消的功能裡的設計變成「其他零件」，不刪除。 */
export const setFunctions = (robot, task, fns) => ({ ...robot, task, slots: Object.fromEntries(FUNCTIONS.filter(f => fns.includes(f.id)).map(f => [f.id, robot?.slots?.[f.id] || []])) });
/** 已有作品第一次建立機器人：認得出來源的機構先放進對應功能，學生可再改。 */
export function guessRobot(modules, comps = []) {
  let robot = { task: '', slots: {} };
  for (const g of groupsOf(modules, robot, null)) for (const id of g.ids) {
    const m = modules.find(x => x.id === id), entry = sourceEntry(m) || BUILTIN_MODULES.find(b => b.name === m.name), fn = KNOWN[m.source]?.fn || FUNCTIONS.find(f => f.modules.includes(entry?.id))?.id;
    if (fn) robot = assign(robot, fn, [id]);
  }
  // 名稱認不出來的車體（例如直接打開的底盤範例）：有固定底盤的橫板，或有兩個以上的輪子。
  if (!robot.slots.chassis?.length) for (const g of groupsOf(modules, robot, null)) { const own = comps.filter(c => g.ids.includes(c.moduleId)); if (own.some(c => c.boxPanel?.chassisDeck) || own.filter(c => c.wheelWidthMm !== undefined).length > 1) { robot = assign(robot, 'chassis', g.ids); break; } }
  return robot;
}

// 我的機器人（SDD-MY-ROBOT 第 1 步）：功能目錄、設計歸屬、保存與復原用的整理。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { FUNCTIONS, owners, groupsOf, assign, setFunctions, guessRobot } from '../js/blocks/my-robot.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { BUILTIN_MODULES } from '../js/blocks/builtin-module-list.js';
import { isAcceptedModule } from '../js/blocks/module-sources.js';
import { moduleSpecMeta } from '../js/blocks/module-spec-meta.js';
import { prepareRootDesign } from '../js/blocks/module-operations.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { decodeShareString, encodeSnapshot } from '../js/share-codec.js';

const listed = FUNCTIONS.flatMap(f => f.modules), robots = BUILTIN_MODULES.filter(m => isAcceptedModule(m) && moduleSpecMeta(m.id).primaryUse !== '收納').map(m => m.id);
check('每個機器人模組剛好屬於一個功能，盒櫃不列入', [...listed].sort().join() === [...robots].sort().join(), robots.filter(id => !listed.includes(id)).join());
check('每個候選都有縮圖', listed.every(id => fs.existsSync(new URL(`../media/modules/${id}.webp`, import.meta.url))));

// 底盤 C（子板 C2），夾爪 G 裝在手臂 A 上；夾爪的附板 G2 沒登記；X 沒分類
const on = (id, to, name = id) => ({ id, name, outputs: [], mount: to ? { to: { module: to } } : null });
const mods = [on('C'), on('C2', 'C'), on('A'), on('G', 'A'), on('G2', 'G'), on('X')];
const robot = { task: '', slots: { chassis: ['C', 'C2'], arm: ['A'], gripper: ['G'], lift: [] } }, own = owners(mods, robot);
check('自己有登記的優先，不會因為裝到手臂上就變成手臂', own.get('G') === 'gripper');
check('後來加的板子跟著所裝的機構', own.get('G2') === 'gripper' && own.get('X') === null);
check('同一格的板件算一組', groupsOf(mods, robot, 'chassis').length === 1 && groupsOf(mods, robot, 'chassis')[0].ids.join() === 'C,C2');
check('接到別的功能才算已接上', !groupsOf(mods, robot, 'chassis')[0].joined && groupsOf(mods, robot, 'arm')[0].joined && groupsOf(mods, robot, 'gripper')[0].joined);
check('沒分類的列在其他零件', groupsOf(mods, robot, null).map(g => g.root).join() === 'X');
const loop = [on('P', 'Q'), on('Q', 'P')];
check('接合資料循環時不會卡住', groupsOf(loop, robot, null).length > 0);
const moved = assign(robot, 'lift', ['X', 'G']);
check('一個設計只屬於一個功能', moved.slots.lift.join() === 'X,G' && !moved.slots.gripper.length && robot.slots.gripper.length === 1);
const less = setFunctions(robot, '撿球', ['chassis', 'aim']);
check('取消功能不刪設計，新功能是空格', Object.keys(less.slots).join() === 'chassis,aim' && owners(mods, less).get('A') === null);

// 真作品：撿球車
const raw = JSON.parse(fs.readFileSync(new URL('../examples/ball-intake-car.json', import.meta.url), 'utf8'));
await prepareMotorParts(raw);
const w = normalizeSnapshot(raw), ids = w.modules.map(m => m.id);
check('沒用這個功能的作品，存檔不多欄位', !('robot' in w) && !('robot' in toSnapshot(w.comps, { params: w.params }, w.counter, { modules: w.modules })));
const kept = normalizeSnapshot({ ...w, robot: { task: '<撿"球>', slots: { chassis: [ids[0], 'gone', ids[0]], intake: [ids[0], ids[1]], 'BAD KEY': [], aim: 'x' }, other: 1 } }).robot;
check('讀檔移除不存在、重複與不合格的內容', JSON.stringify(kept.slots) === JSON.stringify({ chassis: [ids[0]], intake: [ids[1]] }) && !/[<>"]/.test(kept.task) && !('other' in kept), JSON.stringify(kept));
const saved = toSnapshot(w.comps, { params: w.params, robot: kept }, w.counter, { modules: w.modules });
check('存檔保留功能歸屬', JSON.stringify(saved.robot) === JSON.stringify(kept));
check('分享連結保留功能歸屬', JSON.stringify(normalizeSnapshot(decodeShareString(encodeSnapshot({ kind: 'blocks', v: 1, counter: 0, comps: [], params: {}, robot: { task: '撿球', slots: { chassis: [], gripper: [] } } }))).robot) === '{"task":"撿球","slots":{"chassis":[],"gripper":[]}}');
check('空機器人也讀得回來', normalizeSnapshot({ kind: 'blocks', v: 1, counter: 0, comps: [], params: {}, robot: { slots: { chassis: [] } } })?.robot?.slots.chassis.length === 0);
const guess = guessRobot(w.modules);
check('名稱認不出來的車體：有固定底盤橫板或兩個以上輪子就放車體，其他不猜', guessRobot([{ id: 'A', name: '我的底盤' }, { id: 'B', name: '板子' }], [{ moduleId: 'A', boxPanel: { chassisDeck: 1 } }, { moduleId: 'B' }]).slots.chassis?.join() === 'A' && guessRobot([{ id: 'A', name: '車' }], [{ moduleId: 'A', wheelWidthMm: 26 }, { moduleId: 'A', wheelWidthMm: 26 }]).slots.chassis?.join() === 'A' && !guessRobot([{ id: 'B', name: '板子' }], [{ moduleId: 'B' }]).slots.chassis);
check('已有作品建立機器人時，認得出來源的先分好', guess.slots.chassis?.length > 0, JSON.stringify([guess, w.modules.map(m => [m.name, m.source, m.mount?.to?.module])]));

// 自己做：從未命名設計變成正式設計時，歸屬跟著換 id
const bar = JSON.parse(JSON.stringify(w.comps.filter(c => c.moduleId === ids[0]))).map(c => { delete c.moduleId; return c; });
const r = prepareRootDesign(bar, [], { params: {}, robot: { task: '', slots: { gripper: ['#root'] } } });
check('自己畫的設計準備接合後仍在原來的功能', r.ok && r.topo.robot.slots.gripper.join() === r.moduleId);

// 並排：兩組疊在一起時移開，內部尺寸不變
const { placeAside, spanX, GAP_MM } = await import('../js/blocks/my-robot-place.js');
const plate = (id, x) => ({ type: 'triangle', id, moduleId: 'M' + id, p1: { id: id + 'a', type: 'fixed', x, y: 0 }, p2: { id: id + 'b', type: 'fixed', x: x + 80, y: 0 }, p3: { id: id + 'c', type: 'floating', x, y: 40 }, gParam: id + 'g', r1Param: id + 'r', r2Param: id + 's', sign: 1 });
const two = x => ({ comps: [plate('A', 0), plate('B', x)], modules: [on('MA'), on('MB')], params: { Ag: 80, Ar: 40, As: Math.hypot(80, 40), Bg: 80, Br: 40, Bs: Math.hypot(80, 40) } });
const put = placeAside(two(10), ['MB']), only = (w, id) => spanX({ ...w, comps: w.comps.filter(c => c.moduleId === id), modules: w.modules.filter(m => m.id === id) });
check('疊在一起的機構移到右邊，至少留 40 mm', only(put, 'MB').min - only(put, 'MA').max >= GAP_MM - 1e-6, JSON.stringify([only(put, 'MA'), only(put, 'MB')]));
check('移動不改尺寸，也不動別的機構', put.comps[1].p2.x - put.comps[1].p1.x === 80 && JSON.stringify(put.comps[0]) === JSON.stringify(two(10).comps[0]));
check('本來就分開的不移動', JSON.stringify(placeAside(two(300), ['MB'])) === JSON.stringify(two(300)));
report('my-robot');

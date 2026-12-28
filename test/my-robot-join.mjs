// 我的機器人第 2 步：底盤、手臂、夾爪依通則裝成一台；換手臂或夾爪時，其他格不變。
import { check, report } from './_harness.mjs';
import './fixtures/legacy-geared-lift-arm.mjs';   // 本檔以整車上的舊升降臂為對象
import { inspectModule } from '../tools/blocks-agent-api.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { instantiateComposite, instantiateTemplate } from '../js/blocks/module-operations.js';
import { motorRanges, motionIssue } from '../js/blocks/seat-rule.js';
import { assign, groupsOf, setFunctions } from '../js/blocks/my-robot.js';
import { hostOf, hostPlates, joinGroup, removeGroup, riders } from '../js/blocks/my-robot-join.js';

await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });
let work = normalizeSnapshot({ v: 1, comps: [], modules: [], params: {}, counter: 0 }), robot = setFunctions(null, '', ['chassis', 'arm', 'gripper']);
async function put(id, fn) {
  const t = builtinTemplate(id); await prepareMotorParts(t);
  const tokens = new Set(work.modules.map(m => m.id)); JSON.stringify(work.comps, (k, v) => { if (k === 'id') tokens.add(v); return v; });
  const ctx = { counter: work.counter, existingTokens: tokens, usedMotorIds: [...motorRanges(work.comps).keys()] }, one = t.kind !== 'blocks-composite', r = one ? instantiateTemplate(t, ctx) : instantiateComposite(t, ctx), mods = one ? [r.module] : r.modules;
  work = { ...work, comps: [...work.comps, ...r.comps], modules: [...work.modules, ...mods], params: { ...work.params, ...r.params }, counter: r.counter, fabrication: work.fabrication || t.fabrication, assemblyMembers: [...work.assemblyMembers || [], ...mods.map(m => m.id)] };
  robot = assign(robot, fn, mods.map(m => m.id)); return group(fn);
}
const group = fn => groupsOf(work.modules, robot, fn).at(-1), bare = (w, ids) => JSON.stringify(w.comps.filter(c => ids.includes(c.moduleId)).map(c => ({ ...c, holes: c.holes?.map(({ manufactured, ...h }) => h) })));
const drilled = (w, ids) => w.comps.filter(c => ids.includes(c.moduleId)).flatMap(c => (c.holes || []).filter(h => h.manufactured).map(h => `${c.id}:${h.u},${h.v}`)).join();

const grip = await put('fused-gear-gripper', 'gripper');
check('有手臂這一格但還沒選：夾爪先等，不裝到底盤上', (await joinGroup(work, robot, grip, 'gripper')).wait === 'arm');
const base = await put('four-wheel-box-chassis', 'chassis'), arm = await put('swap-tool-arm', 'arm'), before = JSON.stringify(work), clean = drilled(work, base.ids);
let r = await joinGroup(work, robot, arm, 'arm'); check('手臂裝到底盤頂板，四顆 M3', r.ok && r.way === 'face' && r.host === 'chassis', r.reason);
check('不改輸入；設計 id 不變', JSON.stringify(work) === before && r.moduleIds.join() === arm.ids.join()); work = r.work;
check('手臂的承接板是會動的末端座板，不是固定底座', work.comps.find(c => c.id === hostPlates(work, arm.ids, 'arm')[0]?.id)?.name === '末端座板');
r = await joinGroup(work, robot, grip, 'gripper'); check('夾爪裝到手臂末端', r.ok && r.host === 'arm', r.reason); work = r.work;
check('三格仍各自一組，都已接上', ['chassis', 'arm', 'gripper'].every(f => groupsOf(work.modules, robot, f).length === 1 && group(f).joined));
const again = normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(work.comps, { params: work.params, assemblyMembers: work.assemblyMembers, robot }, work.counter, { modules: work.modules, fabrication: work.fabrication }))));
check('存檔重開後整台全行程不互撞，功能歸屬還在', await motionIssue(again, new Set(grip.ids)) === '' && again.robot.slots.gripper.join() === grip.ids.join());

// 換夾爪：底盤與手臂不變，舊的四孔關掉
const keep = [...base.ids, ...arm.ids], fixed = bare(work, keep), old = removeGroup(work, grip.ids);
check('拿掉夾爪後，為它開的孔關掉，手臂還接著', drilled(old.work, arm.ids.slice(-1)) !== drilled(work, arm.ids.slice(-1)) && group('arm').joined && bare(old.work, keep) === fixed);
work = old.work; robot = assign(robot, null, grip.ids); const crab = await put('compact-crab-claw', 'gripper');
r = await joinGroup(work, robot, crab, 'gripper'); check('換上蟹爪', r.ok, r.reason); check('底盤與手臂的尺寸、位置與接合都不變', bare(r.work, keep) === fixed); work = r.work;

// 換手臂：夾爪先拆下來，新手臂裝好後可以裝回去
check('知道夾爪裝在手臂上', riders(work.modules, arm.ids).join() === crab.root);
const off = removeGroup(work, arm.ids); check('拿掉手臂時夾爪留在作品裡，底盤的孔恢復原狀', off.loose.join() === crab.root && crab.ids.every(id => off.work.modules.some(m => m.id === id)) && drilled(off.work, base.ids) === clean, drilled(off.work, base.ids));
work = off.work; robot = assign(robot, null, arm.ids);
const plain = await put('geared-lift-arm', 'arm'), no = await joinGroup(work, robot, group('gripper'), 'gripper');
check('反例：末端沒有座板的手臂，說明要換哪一種', !no.ok && /可換夾爪舉臂/.test(no.reason), no.reason);
check('底盤不裝在別的功能上', hostOf(work.modules, robot, 'chassis') === null && plain.ids.length === 1);
report('my-robot-join');

/** 118 Everybot 板件版：由 library/drafts 的兩份描述檔組到麥輪底盤。用法：node recipes/everybot-118.mjs <輸出.json> */
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startRobot } from '../test/_robot-rig.mjs';
import { putLibrary } from '../js/blocks/mech-lang/library.js';
import { storedProject } from '../js/blocks/project-envelope.js';
import { toSnapshot } from '../js/blocks/schema.js';
import { motionIssue } from '../js/blocks/seat-rule.js';
import { assembleRobot } from '../js/blocks/robot-assemble.js';
import { DECK_KIT, ELECTRONICS_DEFAULTS } from '../js/blocks/electronics.js';

const rig = await startRobot({ chassis: 'mecanum-chassis' });
let { work, robot } = rig;
for (const [fn, file] of [['intake', 'everybot-intake-chute'], ['shooter', 'everybot-catapult-twin']]) {
  const r = await putLibrary(work, { ...robot, slots: { ...robot.slots, [fn]: [] } }, fn, readFileSync(new URL(`../library/drafts/${file}.mech.txt`, import.meta.url), 'utf8'));
  assert.ok(r.ok, r.reason);
  ({ work, robot } = r);
}
// 三板：主控與三串電源板在兩側立板、底盤控制板在中間，Blockly 板鎖在進料側板上；機構位置固定不重排。
const place = Object.fromEntries(Object.entries(robot.space.place).map(([k, { auto, ...p }]) => [k, p]));
const wired = await assembleRobot(work, { ...robot, props: { ballMm: 42 }, slots: { ...robot.slots, electronics: [] }, electronics: { ...ELECTRONICS_DEFAULTS, ...DECK_KIT }, space: { ...robot.space, place: { ...place, 'board-blockly': { zone: 'on', host: 'intake' } } } });
assert.equal(wired.robot.space.boards.map(b => b.id).sort().join(), 'battery-3s,blockly,drive,r2', wired.said.join(' '));
assert.ok(!wired.said.some(t => /先放在旁邊|先不/.test(t)), wired.said.join(' '));
({ work, robot } = wired);
for (const fn of ['intake', 'shooter']) assert.equal(await motionIssue(work, new Set(robot.slots[fn])) || '', '');
const snap = toSnapshot(work.comps, { params: work.params, assemblyMembers: work.assemblyMembers, projectName: '118 板件版', robot }, work.counter, { modules: work.modules, fabrication: work.fabrication });
writeFileSync(process.argv[2], JSON.stringify(storedProject(snap)));

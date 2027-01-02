// 118 Everybot 板件版：進料掛在車頭、投球臂在車尾，裝上使用者的麥輪底盤（docs/SDD-MECH-LANG.md「118 整車」）。這是規格，只能增加、不能放寬。
import fs from 'node:fs';
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { motionIssue, solidsAt } from '../js/blocks/seat-rule.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { putLibrary } from '../js/blocks/mech-lang/library.js';
const text = n => fs.readFileSync(`library/drafts/${n}.mech.txt`, 'utf8').replaceAll('\r\n', '\n'), rig = await startRobot({ chassis: 'mecanum-chassis' }); let work = rig.work, robot = rig.robot;
const pts = p => p.geometry.outlines.flat().flatMap(q => [0, p.geometry.thicknessMm].map(z => [0, 1, 2].map(i => p.pose.matrix[i] * q.x + p.pose.matrix[4 + i] * q.y + p.pose.matrix[8 + i] * z + p.pose.matrix[12 + i])));
const box = list => [0, 1, 2].map(i => { const v = list.flatMap(pts).map(q => q[i]); return [Math.min(...v), Math.max(...v)]; }), ground = box(solidsAt(work, {}).solids)[2][0];
for (const [fn, n] of [['intake', 'everybot-three-roller-intake'], ['shooter', 'everybot-catapult']]) { const r = await putLibrary(work, { ...robot, slots: { ...robot.slots, [fn]: [] } }, fn, text(n)); check(`${n}：裝得上麥輪底盤`, r.ok, r.reason); if (r.ok) { work = r.work; robot = r.robot; } }
if (robot.slots.intake?.length && robot.slots.shooter?.length) {
  for (const fn of ['intake', 'shooter']) { check(`${fn}：每一片都接好`, robot.slots[fn].every(id => work.modules.find(m => m.id === id)?.mount)); check(`${fn}：整段行程不互撞`, await motionIssue(work, new Set(robot.slots[fn])) === ''); }
  const s = solidsAt(work, {}).solids, name = new Map(describe(work).parts.map(p => [p.id, p.name])), of = n => s.filter(p => (name.get(p.rollerId || p.partId) || '').startsWith(n)), car = box(s), roll = box(of('下滾輪')), tray = box(of('托盤')), deck = box(s.filter(p => /^Deck/.test(p.partId)));
  check('下滾輪在車頭橫板外側', roll[0][0] >= deck[0][1] - 0.5, `${roll[0]} / ${deck[0]}`); check('下滾輪底緣離地 20～38 mm：壓得到 42 mm 的球', roll[2][0] - ground >= 20 && roll[2][0] - ground <= 38, (roll[2][0] - ground).toFixed(1));
  check('板子不碰地：至少離地 5 mm', box(s.filter(p => name.has(p.partId)))[2][0] - ground >= 5); check('托盤在進料後面', tray[0][1] <= roll[0][0], `${tray[0]}`); check('整車不超過 457 mm 見方', car.every(([a, b]) => b - a <= 457), car.map(([a, b]) => (b - a).toFixed(0)).join(' × '));
}
report('mech-everybot-car');

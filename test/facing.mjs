// 機構的朝向與「先建議、確認才放下」（SDD-WORKBENCH-UI）：四個朝向真的裝得上、方塊跟實體一致；還沒確認的不會被裝上。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { planRobot, placeOf } from '../js/blocks/robot-space.js';
import { turnBox } from '../js/blocks/module-card.js';
import { solidsAt, poses, motorRanges } from '../js/blocks/seat-rule.js';
import { facesOf, landOn } from '../js/blocks/places.js';

/** 這一組實體的範圍，相對車體頂板中心。 */
function real(rig, fn) {
  const s = solidsAt(rig.work, poses(motorRanges(rig.work.comps))[0]), by = new Map(rig.work.comps.map(c => [c.id, c.moduleId])), mine = new Set(rig.group(fn).ids), q = s.solids.filter(p => mine.has(by.get(String(p.partId).split('/')[0]))).flatMap(p => { const m = p.pose.matrix; return p.geometry.outlines.flat().flatMap(o => [0, p.geometry.thicknessMm].map(z => [0, 1].map(i => m[i] * o.x + m[4 + i] * o.y + m[8 + i] * z + m[12 + i]))); });
  return [0, 1].map(k => Math.max(...q.map(v => v[k])) - Math.min(...q.map(v => v[k])));
}
check('方塊轉向：轉四次回原位，轉一次長寬互換', JSON.stringify(turnBox({ lo: [-1, -2, 0], hi: [5, 3, 9] }, 1)) === JSON.stringify({ lo: [-3, -1, 0], hi: [2, 5, 9] }) && JSON.stringify(turnBox({ lo: [-1, -2, 0], hi: [5, 3, 9] }, 4)) === JSON.stringify({ lo: [-1, -2, 0], hi: [5, 3, 9] }));
for (const [chassis, arm] of [['four-wheel-box-chassis', 'swap-tool-arm'], ['mecanum-chassis', 'vex-iq-armbot-sixbar-arm']]) {
  const rig = await startRobot({ chassis, arm }); await rig.build(); const key0 = planRobot(rig.work, rig.robot).plan.items[0].key; let base = null;
  for (const turn of [0, 2, 1, 3]) {
    const key = planRobot(rig.work, rig.robot).plan.items[0].key; rig.robot.space.place[key] = { zone: 'deck', turn }; const r = await rig.build(), now = planRobot(rig.work, rig.robot).plan, i = now.items[0], size = real(rig, 'arm'), box = now.at.get(i.key).rest, want = [0, 1].map(k => Math.max(...box.map(b => b.hi[k])) - Math.min(...box.map(b => b.lo[k])));
    base ||= size; check(`${chassis} 的 ${arm} 朝${['車頭', '左', '車尾', '右'][turn]}：真的裝上，占用和實體一致`, !r.failed.length && i.turn === turn && (turn % 2 ? Math.abs(size[0] - base[1]) < 0.2 : Math.abs(size[0] - base[0]) < 0.2) && Math.abs(size[0] - want[0]) < 60 && !(await rig.clash(rig.work)), `${r.failed} ${r.said.join('')} ${size.map(v => v.toFixed(0))} ${want.map(v => v.toFixed(0))} ${key0}`);
  }
}
const car = await startRobot({ chassis: 'mecanum-chassis', arm: 'swap-tool-arm' }); const root = car.group('arm').root; car.robot.space = { place: { [root]: { wait: true } } }; const held = await car.build();
check('還沒確認的機構不會被裝上，標記還在', !car.work.modules.find(m => m.id === root).mount && car.robot.space.place[root]?.wait === true && !held.failed.length);
const ask = structuredClone(car.robot); delete ask.space.place[root].wait; const plan = planRobot(car.work, ask).plan, me = plan.items.find(i => i.key === root), replan = o => { const r = structuredClone(ask); r.space.place = { ...placeOf(plan, r.space.place), ...o }; return planRobot(car.work, r).plan; };
check('拿掉等待標記就算得出建議的位置', Number.isFinite(me.x) && plan.ok, JSON.stringify([me.zone, me.x, me.y]));
const back = facesOf(plan, root).find(f => f.label === '後橫板'), r2 = landOn(plan, root, back, { x: -96, y: 0 }, replan, 2); check('自己挑：後橫板、朝車尾', r2.patch?.turn === 2 && r2.patch.x < 0, JSON.stringify(r2.patch || r2.why));
car.robot.space.place = { ...placeOf(plan, {}), [root]: { zone: me.zone, ...r2.patch } }; const done = await car.build(), at = planRobot(car.work, car.robot).plan.items.find(i => i.fn === 'arm'); check('照自己挑的裝上', !done.failed.length && at.turn === 2 && at.x === r2.patch.x, JSON.stringify([done.said, at.x, at.turn]));
report('facing');

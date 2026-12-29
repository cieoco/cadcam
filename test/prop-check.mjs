// 比賽道具（SDD-COMPETITION-PROPS）：夾爪能夾多大的球、拿不拿得到地上的球、舉不舉得過籃口。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { FUNCTIONS } from '../js/blocks/my-robot.js';
import { basePlate, motorRanges, solidsAt } from '../js/blocks/seat-rule.js';
import { GRIP_MAX, gripOf, judge, lowestOf, reachOf } from '../js/blocks/prop-check.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';

const claws = FUNCTIONS.find(f => f.id === 'gripper').modules, box = 'four-wheel-box-chassis', arm = 'swap-tool-arm';
check('每支夾爪都有最大球徑', claws.every(id => GRIP_MAX[id] > 0) && Object.keys(GRIP_MAX).length === claws.length);
for (const id of claws) {
  const r = await startRobot({ gripper: id }), g = gripOf(r.work, r.group('gripper').ids); check(`${id}：卡片寫的最大球徑等於立體模型算的`, g?.max === GRIP_MAX[id], `${g?.min}～${g?.max}`);
  // 另外算一次：張開時所有零件的輪廓點都在球外；行程另一端有零件的輪廓邊伸進球裡（真的會碰到）。
  const plate = basePlate(r.work.comps, r.work.modules), ends = [0, 1].map(k => solidsAt({ ...r.work }, Object.fromEntries([...motorRanges(r.work.comps)].map(([m, v]) => [m, v[k]])))), R = g.max / 2, c = g.at(g.max);
  const inside = s => { const b = s.model.materialParts.find(p => p.partId === plate.id).pose.matrix, w = [0, 1, 2].map(i => b[i] * c[0] + b[4 + i] * c[1] + b[8 + i] * c[2] + b[12 + i]); return s.solids.filter(p => { const m = p.pose.matrix; return p.geometry.outlines.some(l => l.some((a, i) => { const q = l[(i + 1) % l.length]; return [0, .25, .5, .75].some(t => [0, p.geometry.thicknessMm].some(z => { const x = a.x + (q.x - a.x) * t, y = a.y + (q.y - a.y) * t; return Math.hypot(...[0, 1, 2].map(k => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k] - w[k])) < R - 0.01; })); })); }).length; };
  const n = ends.map(inside); check(`${id}：張開時球進得去，合起來碰得到球`, Math.min(...n) === 0 && Math.max(...n) >= 2, n.join());
}

const say = list => list.map(q => `${q.ok}:${q.kind}:${q.text}`).join(' '), of = (list, kind) => list.find(q => q.kind === kind);
const low = await startRobot({ chassis: box, arm, gripper: 'fused-gear-gripper' }); await low.build(); const a = reachOf(low.work, low.robot, 42), ok = judge({ ballMm: 42, rimMm: 150, openMm: 160 }, a);
check('矮車：夾得住、拿得到、放得進 150 mm 的籃子', ok.length === 3 && ok.every(q => q.ok), say(ok));
check('最低的姿態不會低於地面，球心在地上球的高度附近', (q => q.low >= -0.5 && Math.abs(q.z - 21) < 7)(lowestOf(a)), JSON.stringify(lowestOf(a)));
const high = judge({ ballMm: 42, rimMm: 300, openMm: 45 }, a); check('反例：籃口太高說差多少，籃口太小說至少多少', /差 1[23]\d mm/.test(of(high, 'drop').text) && /至少要 52 mm/.test(of(high, 'open').text), say(high));
const top = Number(/可放到 (\d+)/.exec(of(ok, 'drop').text)[1]), edge = [top - 5, top + 2].map(rimMm => of(judge({ ballMm: 42, rimMm }, a), 'drop').ok); check('籃口高度的分界：高過籃口 5 mm 才算放得進', edge.join() === 'true,false', `${top}`);
const big = judge({ ballMm: 120, rimMm: 150 }, reachOf(low.work, low.robot, 120), { gripper: 'fused-gear-gripper', names: { 'compact-crab-claw': '雙齒輪蟹爪' } }); check('反例：球太大，說最大可夾多少並建議別支', big.length === 1 && !big[0].ok && /最大只能夾 104 mm/.test(big[0].text) && /雙齒輪蟹爪」（132 mm）/.test(big[0].text), say(big));

const tall = await startRobot({ chassis: box, arm, gripper: 'fused-gear-gripper' }, { electronics: {} }); await tall.build(); const b = judge({ ballMm: 42, rimMm: 150 }, reachOf(tall.work, tall.robot, 42));
check('反例：車艙加高後夾爪降不到地上，說要把球墊高多少', of(b, 'pick').ok === false && /墊高 (19|20|21) mm/.test(of(b, 'pick').text) && of(b, 'drop').ok, say(b));
check('球放在墊高的台子上就對得到：最低球心等於球半徑加墊高', Math.abs(lowestOf(reachOf(tall.work, tall.robot, 42)).z - 21 - Number(/墊高 (\d+)/.exec(of(b, 'pick').text)[1])) <= 1);
const none = await startRobot({ chassis: box, gripper: 'fused-gear-gripper' }); await none.build(); const c = judge({ ballMm: 42, rimMm: 100 }, reachOf(none.work, none.robot, 42)); check('反例：夾爪直接裝在車上，球還在車子上方', of(c, 'drop').ok === false && /還在車子上方/.test(of(c, 'drop').text), say(c));
const ball = await startRobot({ chassis: box, intake: 'dual-roller-intake' }), roll = reachOf(ball.work, ball.robot, 42), hint = d => judge({ ballMm: d }, roll, { intake: ['dual-roller-intake'] })[0].ok; check('雙滾輪進料：42 mm 相符，60 mm 要重做滾輪', roll.why === 'gripper' && hint(42) === true && hint(60) === false);
check('沒填就不檢查；只填籃子請先填球；沒有車體時先說明', !judge({}, null).length && judge({ rimMm: 100 }, null)[0].ok === null && judge({ ballMm: 42 }, reachOf({ comps: [], modules: [], params: {} }, { slots: { chassis: [] } }, 42))[0].kind === 'chassis');

const snap = toSnapshot([], { params: {}, robot: { task: '', slots: { chassis: [] }, props: { ballMm: 42, rimMm: 150, bad: () => 1, openMm: NaN } } }, 0, { modules: [] }); check('球與籃子會存檔，壞資料不留', JSON.stringify(normalizeSnapshot(JSON.parse(JSON.stringify(snap))).robot.props) === '{"ballMm":42,"rimMm":150}');
report('prop-check');

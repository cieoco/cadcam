// 模組卡（SDD-ROBOT-MODULE-SPACE A 包）：目錄的數值與模型重算相同，機構改了會跟著變。
import { check, report } from './_harness.mjs';
import { catalogue, catalogueCard } from '../tools/module-cards.mjs';
import { MODULE_CARDS } from '../js/blocks/module-card-data.js';
import { cardOf, defaultZone, sizeOf, ZONES } from '../js/blocks/module-card.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { templateWork } from '../js/blocks/seat-rule.js';

const wrong = [], cards = {};
for (const [fn, id] of catalogue) { cards[id] = await catalogueCard(fn, id); if (JSON.stringify(cards[id]) !== JSON.stringify(MODULE_CARDS[id])) wrong.push(id); }
check('每個機構都有卡，且沒有多餘的卡', Object.keys(MODULE_CARDS).join() === catalogue.map(c => c[1]).join());
check('卡上數值與模型重算相同（不同就重跑 tools/module-cards.mjs）', wrong.length === 0, wrong.join());
const all = Object.entries(cards), h = id => sizeOf(cards[id].rest)[2], ha = id => sizeOf(cards[id].active)[2];
check('活動占用一定包住靜止占用', all.every(([, c]) => [0, 1, 2].every(i => c.active.lo[i] <= c.rest.lo[i] && c.active.hi[i] >= c.rest.hi[i])));
check('升降柵欄：靜止約 148 高，動作時到 283', Math.abs(h('barrier-gate') - 148) < 2 && Math.abs(ha('barrier-gate') - 283) < 2, `${h('barrier-gate')} ${ha('barrier-gate')}`);
check('積木夾爪：張合時最寬 384', Math.abs(sizeOf(cards['block-gear-gripper'].active)[1] - 384) < 2);
check('馬達數由零件算出', cards['four-wheel-box-chassis'].motors === 4 && cards['amb82-pan-tilt-gimbal'].servos === 2 && cards['flywheel-hood'].motors === 1 && cards['flywheel-hood'].servos === 1);
check('能承接別人：可換夾爪舉臂可以，減速升降臂的末端不是標準板', cards['swap-tool-arm'].hosts && !cards['crank-slider-pusher'].hosts);
check('預設區域：沒有手臂時夾爪放車頭', defaultZone('gripper', ['arm']) === 'wrist' && defaultZone('gripper', []) === 'front' && defaultZone('chassis') === null && ZONES.length === 7);
const t = builtinTemplate('barrier-gate'); await prepareMotorParts(t); const w = templateWork(t); await prepareMotorParts(w);
const servo = w.comps.map(c => [c, c.motorMount]).find(([c]) => Number.isFinite(c.servoEnd))[0]; servo.servoEnd -= 40;
check('反例：行程縮小，活動占用跟著變', sizeOf(cardOf(w, undefined, { moduleId: 'barrier-gate' }).active)[2] !== ha('barrier-gate'));
check('沒有標準板的設計算不出卡，不猜', cardOf({ comps: [], modules: [{ id: 'A' }], params: {} }) === null);
report('module-card');

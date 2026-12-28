// 積木接合通則（SDD-MY-ROBOT 第 4 節）：接合位置由程式從空孔算出，不為個別機構列表。
// 底盤頂板驗平放與直立各一，另加反例。手臂末端在 seat-rule.mjs。
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork, inspectModule } from '../tools/blocks-agent-api.mjs';
import armRecipe from '../recipes/swap-tool-arm.mjs';
import chassisRecipe from '../recipes/four-wheel-box-chassis.mjs';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { readStoredProject, prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { SEAT_HINTS, freeHoles, findSeats, joinBySeat } from '../js/blocks/seat-rule.js';

await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });   // 載入內建範本
const load = async recipe => { const b = await buildRecipe({ recipe, check: false }), raw = saveWork({ workId: b.workId }).payload; await prepareMotorParts(raw); return normalizeSnapshot(readStoredProject(raw)); };
const template = async id => { const t = builtinTemplate(id); await prepareMotorParts(t); return t; };
const arm = await load(armRecipe);

const chassis = await load(chassisRecipe), deck = chassis.comps.filter(c => /雙層車架/.test(c.name)).at(-1).id;
const flat = await joinBySeat(chassis, { hostPart: deck, template: await template('geared-reduction-lift') });
check('底盤頂板：帶底座的舉臂平放，底面螺絲凸出時自動加 5 mm 隔柱', flat.ok && flat.way === 'face' && flat.seat.gapMm === 5, flat.reason);
check('底盤上下板共用設計：兩片都開同樣四孔', flat.ok && new Set(flat.work.comps.filter(c => /雙層車架/.test(c.name)).map(c => c.holes.filter(h => h.manufactured).map(h => [h.u, h.v].join()).join(';'))).size === 1);
const up = await joinBySeat(chassis, { hostPart: deck, template: await template('scissor-lift') });
check('底盤頂板：背後有馬達的剪刀架直立，用兩組榫槽', up.ok && up.way === 'tab-nut', up.reason);
const wheel = await joinBySeat(chassis, { hostPart: deck, template: await template('flywheel-hood'), tries: 3 });
check('反例：底座太寬的發射座放不下，且不會被硬立起來', !wheel.ok && /平放/.test(wheel.reason), wheel.reason);
const intake = await joinBySeat(chassis, { hostPart: deck, template: await template('dual-roller-intake'), posture: SEAT_HINTS['dual-roller-intake'].posture });
check('反例：只能平放的進料沒有共同空孔時，說明原因', !intake.ok && /共同的空孔/.test(intake.reason), intake.reason);
check('反例：不是標準板不能承接', !(await joinBySeat(arm, { hostPart: '12 齒主動齒輪', template: await template('compact-crab-claw') })).ok);
const map = freeHoles(arm, arm.comps.find(c => c.name === '末端座板'), { reachMm: 8 });
check('空孔圖：板角三個定位點與手臂底下的孔不算空孔', !map.free[0][0] && !map.free[0][8] && !map.free[8][0] && !map.free[4][0]);
check('沒有空孔就沒有位置', findSeats(map, { ...map, free: map.free.map(r => r.map(() => false)) }).length === 0);
report('seat-rule-deck');

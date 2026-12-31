// 自己設計的機構：沒有目錄資料也要排得上車；畫面的下一步要能照著做完。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { readSpace, liveCard } from '../js/blocks/robot-space.js';
import { OWN_UPRIGHT, postureFor, tooLow } from '../js/blocks/module-card.js';
globalThis.document ??= { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null };
const { suggestNext } = await import('../js/blocks/creation-palette.js');

const own = async arm => { const rig = await startRobot({ chassis: 'four-wheel-box-chassis', arm }), ids = rig.robot.slots.arm; for (const m of rig.work.modules) if (ids.includes(m.id)) delete m.source; return { rig, item: readSpace(rig.work, rig.robot).items.find(i => i.fn === 'arm') }; };
const up = await own('geared-lift-arm'), flat = await own('swap-tool-arm');
check('座板背後有馬達、沒有目錄資料：當成要直立', up.item.moduleId === OWN_UPRIGHT && up.item.card.posture === 'upright' && postureFor(OWN_UPRIGHT, 'deck') === 'upright', up.item.moduleId);
check('底面平整、沒有目錄資料：照舊平放', flat.item.moduleId === '' && flat.item.card.posture === 'flat', flat.item.moduleId);
check('底下凸出超過隔柱能墊的高度才算', !tooLow(null) && !tooLow({ rest: { lo: [0, 0, -10] } }) && tooLow({ rest: { lo: [0, 0, -10.5] } }));
const built = await up.rig.build(); check('自己設計的直立手臂裝得上車', !!up.rig.work.modules.find(m => up.rig.robot.slots.arm.includes(m.id) && m.mount), JSON.stringify(built).slice(0, 300));

const plate = { id: 'P', type: 'triangle', name: '矩形板材', holes: Array(74), p1: { id: 'a', type: 'floating' }, p2: { id: 'b', type: 'floating' }, p3: { id: 'c', type: 'floating' } }, bar = { id: 'B', type: 'bar', name: '孔格桿件', p1: { id: 'a', type: 'floating' }, p2: { id: 'd', type: 'floating' } };
const base = suggestNext({ parts: [bar, plate] }), pick = suggestNext({ parts: [bar, plate], pick: 'B' });
check('設底座直接建議最大的那片，不必先選到', base.base === 'P' && base.action === '把「矩形板材」設為底座', base.action);
check('使用者點了別件就改用那一件', pick.base === 'B' && /孔格桿件/.test(pick.action));
plate.p1.type = 'fixed'; check('手臂類建議舵機，其他建議馬達', suggestNext({ parts: [bar, plate], swing: true }).command === 'servo' && suggestNext({ parts: [bar, plate] }).command === 'motor');
report('own-design');

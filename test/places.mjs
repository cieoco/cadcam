// 「搬」的目的地（SDD-WORKBENCH-UI「一致的操作」第二包）：能貼的面、最近的孔位、對調、裝到機構上；放不下要說原因。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { planRobot, placeOf } from '../js/blocks/robot-space.js';
import { facesOf, itemOf, landOn, tellLand } from '../js/blocks/places.js';
import { DECK_KIT } from '../js/blocks/electronics.js';

const car = await startRobot({ chassis: 'mecanum-chassis', arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, { electronics: DECK_KIT }); await car.build();
const plan = planRobot(car.work, car.robot).plan, tryAt = o => { const r = structuredClone(car.robot); r.space.place = { ...placeOf(plan, r.space.place), ...o }; return planRobot(car.work, r).plan; };
const face = (key, id) => facesOf(plan, key).find(f => f.id.startsWith(id)), land = (key, id, p) => landOn(plan, key, face(key, id), p, tryAt), arm = plan.items.find(i => i.fn === 'arm'), claw = plan.items.find(i => i.fn === 'gripper');
const ids = k => facesOf(plan, k).map(f => f.id.replace(/Deck._\d+/, 'deck')).join();
check('板子能貼立板、中間、橫板；只有 Blockly 能裝到機構上', ids('board-r2') === 'wall-L,wall-R,room-cabin,plate-deck,plate-deck' && ids('board-blockly').includes(`on-${arm.key}`), ids('board-blockly'));
check('機構能貼橫板；夾爪還能回手臂末端', ids(arm.key) === 'plate-deck,plate-deck' && ids(claw.key).endsWith(`on-${arm.key}`), ids(claw.key));
const swap = land('board-r2', 'wall-R', { x: 0, z: 60 }); check('立板上已有別塊：兩塊對調', swap.patch?.zone === 'sideR' && /和「3 串完整版 A17」對調/.test(tellLand(swap, face('board-r2', 'wall-R'))), JSON.stringify(swap.why));
const rear = facesOf(plan, 'board-blockly').find(f => f.label === '後橫板'), at = landOn(plan, 'board-blockly', rear, { x: -96, y: 37 }, tryAt); check('貼橫板：對到最近的 8 mm 孔格，靠近點的地方', at.patch?.y % 8 === 0 && Math.abs(at.patch.y - 37) <= 4 && tryAt({ 'board-blockly': { zone: 'deck', ...at.patch } }).issues.every(q => q.level !== 'error' || !q.keys.includes('board-blockly')), JSON.stringify(at));
const no = land('board-drive', 'wall-R', { x: 0, z: 60 }); check('反例：放不下時說原因，不給位置', !no.patch && /不能放到右立板：.+/.test(tellLand(no, face('board-drive', 'wall-R'))), JSON.stringify(no));
const wrist = landOn(plan, claw.key, facesOf(plan, claw.key).at(-1), null, tryAt); check('夾爪回手臂末端：給得出預覽範圍', wrist.patch?.zone === 'wrist' && wrist.box.hi[0] > wrist.box.lo[0], JSON.stringify(wrist.why));
const up = land('board-blockly', 'on-', null); check('Blockly 裝到手臂上：給出板、面與格號，重算後真的在上面', up.spot?.host === 'arm' && Number.isFinite(up.spot.a) && tryAt({ 'board-blockly': up.spot }).carried.some(c => c.key === 'board-blockly'), JSON.stringify(up.spot));
car.robot.space.place['board-blockly'] = up.spot; const on = planRobot(car.work, car.robot).plan, back = facesOf(on, 'board-blockly').find(f => f.label === '後橫板');
check('鎖在機構上的板子也能搬回車體', itemOf(on, 'board-blockly').zone === 'on' && /deck|rear/.test(landOn(on, 'board-blockly', back, { x: -96, y: 0 }, o => { const r = structuredClone(car.robot); r.space.place = { ...placeOf(on, r.space.place), ...o }; return planRobot(car.work, r).plan; }).patch?.zone));
check('貼著車頭的進料沒有別的面', facesOf({ ...plan, items: [{ key: 'a', fitted: true }] }, 'a').length === 0);
report('places');

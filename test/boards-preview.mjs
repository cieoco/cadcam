// 選控制板後先看位置：預覽和真的裝上同一套計算，不改作品；換地方放不下就說明。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
globalThis.document ??= { getElementById: () => null };
const { moveBoard, tryBoards } = await import('../js/blocks/boards-preview.js');
const withBoards = (rig, e) => structuredClone({ ...rig.robot, slots: { ...rig.robot.slots, electronics: [] }, electronics: { sizes: {}, extra: [], custom: [], ...e } }), zones = d => Object.fromEntries(d.plan.items.filter(i => i.board).map(i => [i.key.slice(6), i.zone]));

const mec = await startRobot({ chassis: 'mecanum-chassis', arm: 'swap-tool-arm' }); await mec.build(); const before = JSON.stringify([mec.work, mec.robot]), d = tryBoards(mec.work, withBoards(mec, { kit: 'three', battery: 'battery-3s' }));
check('麥輪底盤：主控左立板、電源右立板、底盤控制板中間', zones(d).r2 === 'sideL' && zones(d)['battery-3s'] === 'sideR' && zones(d).drive === 'cabin', JSON.stringify(zones(d))); check('只看不改作品', JSON.stringify([mec.work, mec.robot]) === before);
const swap = moveBoard(mec.work, d, 'board-r2', 'sideR'); check('換到已有板子的立板：兩塊對調', swap.ok && zones(swap).r2 === 'sideR' && zones(swap)['battery-3s'] === 'sideL', swap.why || JSON.stringify(zones(swap)));
const no = moveBoard(mec.work, d, 'board-drive', 'deck'); check('換地方要嘛成功在那裡，要嘛說明原因', no.ok ? zones(no).drive === 'deck' : no.why.length > 4, no.why);
mec.robot = (swap.ok ? swap : d).robot; await mec.build(); const got = mec.robot.space.boards.map(b => b.id).sort().join(); check('確認後真的裝在預覽的位置', got === 'battery-3s,blockly,drive,r2' && mec.robot.space.place['board-r2'].zone === (swap.ok ? 'sideR' : 'sideL'), got);
const box = await startRobot({ chassis: 'four-wheel-box-chassis' }); await box.build(); const two = tryBoards(box.work, withBoards(box, { kit: 'two', battery: 'battery-2s-compact' })); check('箱型底盤：先說車體會改多大', !!two.resize?.to && Object.values(zones(two)).every(Boolean), JSON.stringify(two.resize));
report('boards-preview');

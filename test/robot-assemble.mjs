// 依空間配置組立（SDD-ROBOT-MODULE-SPACE D、E 包）：底盤動態改尺寸、依位置接合、共用頂板、換一個不動別的、計算時間。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { boxSpec, chassisSpace, planRobot, seatedAt } from '../js/blocks/robot-space.js';


const bare = (w, ids) => JSON.stringify(w.comps.filter(c => ids.includes(c.moduleId)).map(c => ({ ...c, holes: c.holes?.map(({ manufactured, ...h }) => h) }))), box = 'four-wheel-box-chassis';
const mounted = (r, fn) => r.work.modules.find(m => m.id === r.group(fn).root).mount?.to?.module;

// 三個機構共用頂板：底盤算到剛好放得下（使用者 2026-12-28：放上三機構時車子至少需要多大）
const three = await startRobot({ chassis: box, lift: 'scissor-lift', storage: 'barrier-gate', shooter: 'vex-iq-fling-catapult-arm' }, { electronics: {} });
const before = JSON.stringify([three.work, three.robot]), need = planRobot(three.work, three.robot); check('先算出至少需要多大，不改作品', need.least.ok && need.resize && JSON.stringify([three.work, three.robot]) === before, JSON.stringify(need.least.spec));
const a = await three.build(); check('三個機構都裝在同一片頂板', !a.failed.length && new Set(['lift', 'storage', 'shooter'].map(f => mounted(three, f))).size === 1, a.said.join(''));
check('底盤改成算出的尺寸', JSON.stringify(boxSpec(three.work, three.group('chassis').ids)) === JSON.stringify(need.plan.spec) && /底盤改成/.test(a.said[0]));
check('每個機構落在選定位置一格以內', a.plan.items.filter(i => !i.board).every(i => { const p = seatedAt(three.work, i.key); return Math.abs(p.x - i.x) <= 8.01 && Math.abs(p.y - i.y) <= 8.01; }));
check('存檔重開後全行程不互撞', await three.clash(three.reopen()) === '');
const again = await three.build(); check('位置沒變：再按一次組立，什麼都不重做', !again.failed.length && !again.said.some(t => /已裝在|底盤改成/.test(t)), again.said.join(''));

// 夾取車：換夾爪只動夾爪
const claw = await startRobot({ chassis: box, arm: 'swap-tool-arm', gripper: 'fused-gear-gripper' }, { electronics: {}, limit: { lengthMm: 400, widthMm: 250, heightMm: 330 } });
const c1 = await claw.build(); check('夾取車組立完成，在最大外形內', !c1.failed.length && c1.plan.ok, c1.said.join('') + c1.plan.issues.map(i => i.text).join(''));
const holes = w => { const s = chassisSpace(w, claw.group('chassis').ids); return w.comps.find(c => c.id === s.floor).holes.filter(h => h.manufactured).length; };
check('電控板的固定孔開在底板（Blockly 與電池各四顆，加手臂同款板的四顆）', holes(claw.work) >= 8 && claw.robot.space.drilled.length === 2, String(holes(claw.work)));
check('3D 顯示用的板子位置跟著鎖的那片板', claw.robot.space.boards.length === 3 && claw.robot.space.boards.every(b => b.w > 50 && b.h > 50 && !b.under));
check('頂板名稱標出車頭', claw.work.comps.filter(c => /長邊右端為車頭/.test(c.name)).length === 2);
const keep = [...claw.group('chassis').ids, ...claw.group('arm').ids], fixed = bare(claw.work, keep); await claw.swap('gripper', 'compact-crab-claw');
const c2 = await claw.build(); check('換夾爪：底盤與手臂的零件、位置與接合都不變', !c2.failed.length && bare(claw.work, keep) === fixed, c2.said.join(''));
check('一次接合 3 秒內（測試環境較慢時放寬到 6 秒）', c2.ms < 6000, `${c2.ms} ms`);

// 換較大的電池：底盤變長，機構還在
const spec = boxSpec(claw.work, claw.group('chassis').ids); claw.robot.electronics.battery = 'battery-2s'; const armId = claw.group('arm').root, c3 = await claw.build(), grown = boxSpec(claw.work, claw.group('chassis').ids);
check('換較大的電池，底盤跟著變長，手臂設計還是同一個', grown.cols > spec.cols && claw.group('arm').root === armId && !c3.failed.length && await claw.clash(claw.reopen()) === '', c3.said.join(''));
claw.robot.electronics.battery = 'battery-2s-slim'; const c4 = await claw.build(), tray = claw.group('electronics'); check('窄版電源板用轉接托板鎖在艙內', !!tray && /轉接托板/.test(tray.name) && !!mounted(claw, 'electronics'), c4.said.join(''));
claw.robot.electronics.battery = 'battery-2s-compact'; await claw.build(); check('換回可直接鎖的電池，托板自動拿掉', !claw.work.modules.some(m => m.source === 'tray-battery-2s-slim') && claw.robot.space.drilled.length === 2);

// 撿球車：進料座板跟著底盤算
const ball = await startRobot({ chassis: box, intake: 'dual-roller-intake' }, { electronics: {} }), b1 = await ball.build(); check('撿球車：進料翻面鎖在車頭', !b1.failed.length && await ball.clash(ball.reopen()) === '', b1.said.join(''));
// 反例
const jaw = await startRobot({ chassis: box, gripper: 'compact-crab-claw' }), j = await jaw.build(); check('反例：不能直接立在底盤上的夾爪，說明要裝在手臂末端', j.failed.length === 1 && /手臂末端/.test(j.said.join('')));
ball.robot.space.lock = { cols: 18, rows: 16, wall: 7 }; const small = planRobot(ball.work, ball.robot); check('反例：鎖定太小的底盤，只回報放不下', !small.plan.ok && /超出艙內/.test(small.plan.issues.map(i => i.text).join('')));
ball.robot.space.lock = undefined; const side = ball.work.comps.find(c => /輪架側板/.test(c.name)); ball.work = { ...ball.work, comps: ball.work.comps.map(c => c.id === side.id ? { ...c, holes: c.holes.map((h, i) => i === 20 ? { ...h, manufactured: true } : h) } : c) }; Object.assign(ball.robot.electronics, { kit: 'three', battery: 'battery-3s' });
const edited = await ball.build(); check('反例：底盤已逐片改過，不自動改尺寸並說明', edited.said.some(t => /已逐片改過/.test(t)) && ball.work.comps.some(c => c.id === side.id), edited.said.join(''));
// 三板的主控 R2 要轉接托板；托板裝好後再換進料座板，尺寸不能讀到舊資料（2026-12-28 修正）
const shot = await startRobot({ chassis: box, intake: 'dual-roller-intake', shooter: 'flywheel-hood' }, { electronics: { kit: 'three', battery: 'battery-3s-compact' }, limit: { lengthMm: 490, widthMm: 320, heightMm: 320 } });
const bc = await shot.build(); check('投球車：三板含 R2 托板，進料與發射都裝上，在最大外形內', !bc.failed.length && bc.plan.ok && /R2.*轉接托板/.test(bc.said.join('')), bc.said.join('') + bc.plan.issues.map(i => i.text).join(''));
check('進料車的整疊放頂板，艙內維持 39 mm', bc.plan.ch.cabin.height === 39 && ['drive', 'blockly'].every(id => bc.plan.items.find(i => i.key === `board-${id}`).zone === 'deck'));
check('存檔重開不互撞', await shot.clash(shot.reopen()) === '');
const duo = await startRobot({ chassis: box, shooter: 'flywheel-hood' }, { electronics: { kit: 'three', battery: 'battery-3s-compact' }, limit: { lengthMm: 340, widthMm: 340, heightMm: 400 } }), dc = await duo.build(), inside = dc.plan.items.filter(i => i.board);
check('車艙排不下一排時，兩塊板並排', !dc.failed.length && inside.filter(i => Math.abs(i.y) > 20).length >= 2, dc.said.join('') + inside.map(i => `${i.x},${i.y}`).join(' '));
check('並排後存檔重開不互撞', await duo.clash(duo.reopen()) === '');
report('robot-assemble');

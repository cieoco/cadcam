// 電控模組（SDD-ROBOT-MODULE-SPACE B 包）：直接鎖上、轉接托板、路數與電池提醒；待量不當成 0。
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork } from '../tools/blocks-agent-api.mjs';
import { BOARDS, boardById, onGrid } from '../js/blocks/board-specs.js';
import { ELECTRONICS_DEFAULTS as D, batteryFor, blocklyAddress, blocklyCount, boardInfo, boardsFor, checkOutputs, powerNotes, seatBoard, turned, trayRecipe, unmeasured, wiringNotes, addBoardsToPack } from '../js/blocks/electronics.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject } from '../js/blocks/project-envelope.js';
import { solidsAt } from '../js/blocks/seat-rule.js';
import { layersOf, stackOf, stackParts, standOf } from '../js/blocks/board-stack.js';
import { boardBoxes } from '../js/blocks3d/board-boxes.js';

const deck = { cols: 25, rows: 18 }, mid = { x: 96, y: 68 }, direct = BOARDS.filter(onGrid);
check('八款板子四個方向都能直接鎖上，孔位全在 8 mm 孔格', direct.length === 8 && direct.every(b => [0, 1, 2, 3].every(q => { const s = seatBoard(boardInfo(b.id), deck, mid, q); return s && s.sites.length === 4 && s.sites.flat().every(v => v % 8 === 0) && Math.abs(s.x + s.w / 2 - mid.x) <= 4.01 && Math.abs(s.y + s.h / 2 - mid.y) <= 4.01; })));
const drive = seatBoard(boardInfo('drive'), deck, mid), left = drive.sites[0][0] - drive.x, right = drive.x + drive.w - drive.sites[1][0];
check('以孔定位：DRIVE 左右邊距是 4 與 12，不置中', left === 4 && right === 12, `${left} ${right}`);
const q1 = turned(boardInfo('drive'), 1); check('轉 90°：外形、孔位與 USB 方向一起轉', q1.w === 72 && q1.h === 96 && q1.usb === '下' && Math.abs(Math.max(...q1.holes.map(p => p.y)) - 84) < 1e-9);
check('反例：板外、R2 與孔位待量的板子不能直接鎖', !seatBoard(boardInfo('blockly'), { cols: 9, rows: 9 }, { x: 32, y: 32 }) && !seatBoard(boardInfo('r2'), deck, mid) && !seatBoard(boardInfo('host-direct'), deck, mid));

for (const id of ['r2', 'battery-2s-slim']) {
  const recipe = trayRecipe(id), b = await buildRecipe({ recipe, check: false }), w = b.ok && normalizeSnapshot(readStoredProject(saveWork({ workId: b.workId }).payload)), g = w && solidsAt({ ...w, params: w.params }, {})?.model.materialParts[0].geometry;
  const want = boardById(id).holes, spans = hs => hs.flatMap((p, i) => hs.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y))).map(v => v.toFixed(2)).sort().join(), m3 = g?.holes.filter(h => Math.abs(h.r - 1.6) < 1e-6) || [];
  const own = m3.filter(h => !(Math.abs(h.x / 8 - Math.round(h.x / 8)) < 1e-6 && Math.abs(h.y / 8 - Math.round(h.y / 8)) < 1e-6));
  check(`${boardById(id).name}：托板加工出板子的孔與四個 8 mm 腳孔`, own.length === want.length && spans(own) === spans(want) && recipe.feet.every(([c, r]) => m3.some(h => Math.hypot(h.x - (c - 1) * 8, h.y - (r - 1) * 8) < 1e-6)), b.message || `${own.length}/${m3.length}`);
}
check('不用托板的板子不產生托板', trayRecipe('drive') === null && trayRecipe('host-nodemcu') === null);

const claw = { chassis: 4, motors: 0, servos: 2 }, ball = { chassis: 4, motors: 1, servos: 0 }, throwing = { chassis: 4, motors: 2, servos: 1 };
check('三台驗收車的路數，二板與三板都夠', [claw, ball, throwing].every(n => ['two', 'three'].every(kit => checkOutputs({ ...D, kit }, n).ok)));
const short = checkOutputs(D, { chassis: 4, motors: 5, servos: 3 });
check('反例：路數不足時說出差幾路、要加哪塊板', !short.ok && /馬達差 1 路.*DRIVE/.test(short.lines[0]) && /舵機差 1 路.*PCA9685/.test(short.lines[1]));
check('加一塊底盤板就補足馬達', checkOutputs({ ...D, extra: ['drive'] }, { chassis: 4, motors: 5, servos: 2 }).ok);
const only = { chassis: 4, motors: 0, servos: 0 }, three = { ...D, kit: 'three', battery: 'battery-3s' };
check('選了套組就整組裝上：只有底盤也有 Blockly 板', boardsFor(D, only).join() === 'host-direct,blockly,battery-2s-compact' && boardsFor(three, only).join() === 'r2,drive,blockly,battery-3s');
check('三板可以裝好幾塊 Blockly 板，最多 6 塊；二板只有 1 塊', boardsFor({ ...three, blockly: 3 }, only).join() === 'r2,drive,blockly,blockly-2,blockly-3,battery-3s' && blocklyCount({ ...three, blockly: 9 }, only) === 6 && blocklyCount({ ...D, blockly: 3 }, only) === 1);
check('可以不裝 Blockly 板；有機構要用時至少一塊', !boardsFor({ ...three, blockly: 0 }, only).includes('blockly') && boardsFor({ ...three, blockly: 0 }, claw).includes('blockly'));
const lots = { chassis: 4, motors: 6, servos: 5 }, few = checkOutputs(three, lots); check('三板路數不足：說要再加幾塊 Blockly 板，加了就夠', !few.ok && few.more === 2 && /馬達差 2 路、舵機差 3 路.*2 塊 Blockly/.test(few.lines[0]) && checkOutputs({ ...three, blockly: 3 }, lots).ok, few.lines[0]);
const over = checkOutputs({ ...three, blockly: 6 }, { chassis: 4, motors: 30, servos: 0 }); check('反例：超過 6 塊就說不夠，不建議再加', !over.ok && over.more === 0 && /最多 6 塊/.test(over.lines[0]), over.lines[0]);
check('第 2 塊的外形、孔位和量到的尺寸跟第 1 塊相同，名稱分得出來', (b => b.w === 96 && b.holes.length === 4 && b.heightMm === 45 && /第 2 塊/.test(b.name))(boardInfo('blockly-2', { sizes: { blockly: { heightMm: 45 } } })));
check('多塊 Blockly 板：列出每塊的 I²C 位址', /第 1 塊 0x36、第 2 塊 0x37、第 3 塊 0x38/.test(wiringNotes(boardsFor({ ...three, blockly: 3 }, only)).join('')) && blocklyAddress('blockly-6') === '0x3B' && !/0x36/.test(wiringNotes(boardsFor(three, only)).join('')));
check('選套組時配好電池：三板配 3 串完整版', batteryFor('three', false) === 'battery-3s' && batteryFor('two', false) === 'battery-2s-compact');
const has = (e, n, re) => powerNotes({ ...D, ...e }, n).some(t => re.test(t));
check('電池提醒：2 串配 6～12 V 不提醒，3 串略高', !has({}, ball, /TT/) && has({ battery: 'battery-3s' }, ball, /12\.6 V.*12 V/));
check('電池提醒：3～6 V 馬達兩種電池都超過', ['battery-2s', 'battery-3s'].every(battery => has({ battery, ttVolts: '3-6' }, ball, /會超過/)));
check('電池提醒：低電壓保護的三板配 2 串不會動；沒開或 3 串不提醒', has({ kit: 'three', cutoff: true }, ball, /不會動/) && !has({ kit: 'three' }, ball, /不會動/) && !has({ kit: 'three', cutoff: true, battery: 'battery-3s' }, ball, /不會動/));
check('有 MG995 才提醒另外供電', has({}, claw, /舵機電源/) && !has({}, ball, /舵機電源/));
check('板子之間只列 I²C 接法', wiringNotes(boardsFor(D, claw)).length === 1 && !wiringNotes(['host-direct', 'battery-2s']).length);

const host = boardInfo('host-direct'), node = boardInfo('host-nodemcu');
check('待量：二板主控就是 D1 R32，外形與固定孔同 R2；NodeMCU 沒有外形，不當成 0', host.w === 68.58 && JSON.stringify(host.holes) === JSON.stringify(boardInfo('r2').holes) && unmeasured(host).join() === '重量' && node.unknown && unmeasured(node).join() === '外形,固定孔,總高,重量' && unmeasured(boardInfo('drive')).join() === '重量' && unmeasured(boardInfo('battery-3s')).join() === '總高,重量');
const e = { ...D, sizes: { 'host-nodemcu': { w: 60, h: 40, heightMm: 25, massG: 30 } }, custom: [{ name: '學校的板子', w: 50, h: 40 }] };
check('可自填量到的尺寸與其他控制板', !boardInfo('host-nodemcu', e).unknown && unmeasured(boardInfo('host-nodemcu', e)).join() === '固定孔' && boardInfo('custom-0', e).name === '學校的板子');
const snap = toSnapshot([], { params: {}, robot: { task: '', slots: { electronics: [] }, electronics: { ...e, bad: () => 1, x: NaN }, space: { place: { M1: { x: 8, y: -4 } } } } }, 0, { modules: [] }), again = normalizeSnapshot(JSON.parse(JSON.stringify(snap)));
check('電控與空間的選擇會存檔，壞資料不留', JSON.stringify(again.robot.electronics) === JSON.stringify(e) && again.robot.space.place.M1.y === -4, JSON.stringify(again.robot));
const pack = addBoardsToPack('<body></body>', { electronics: { ...D }, space: { place: { 'board-host-direct': {}, 'board-blockly': {} }, boards: [{ id: 'blockly' }] } });
// 每塊控制板下面都有 D1 R32，推馬達的上面再疊馬達盾板（使用者 2026-12-29 確認）
const count = ids => stackParts(ids).map(p => `${p.kind}${p.count}`).join();
check('要另外買的板子：二板各 2 塊，三板多一塊 D1 R32，電池不算', count(['host-direct', 'blockly', 'battery-2s']) === 'd12,shield2' && count(['r2', 'drive', 'blockly', 'battery-3s']) === 'd13,shield2' && !count(['battery-3s', 'host-nodemcu']));
check('由下往上：D1 R32、自己的板子、馬達盾板；主控 R2 不疊盾板', /^Wemos D1 R32,底盤板,Adafruit Motor Shield V1/.test(layersOf('drive', '底盤板').join()) && layersOf('r2', 'R2').join() === 'Wemos D1 R32,R2' && layersOf('host-direct', '主控').length === 2 && !layersOf('battery-2s', '電池').length);
check('疊馬達盾板的整疊要 59 mm 淨高；下面有 D1 R32 的板子墊高 20 mm，與 3D 相同', boardInfo('drive').clearMm === 59 && boardInfo('host-direct').clearMm === 59 && !boardInfo('r2').clearMm && !boardInfo('battery-3s').clearMm && BOARDS.every(b => { const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], [q] = boardBoxes([{ partId: 'p', pose: { matrix: m }, geometry: { thicknessMm: 3 } }], [{ id: b.id, part: 'p', x: 0, y: 0, w: 10, h: 10 }]); return Math.abs(q.center.z - 3 - standOf(b.id) - 0.8) < 1e-9; }));
check('D1 R32 與馬達盾板都落在自己的板子範圍內，下面留得出銅柱高度', BOARDS.every(b => stackOf(b.id).every(s => s.x >= 0 && s.y >= 0 && s.x + 68.58 <= b.w + 0.01 && s.y + 53.34 <= b.h + 0.01 && standOf(b.id) + s.z - 1.6 >= 3 || !s.z)));
check('製作包寫出整疊與要買的板子', /Wemos D1 R32 2 塊、Adafruit Motor Shield V1（或相容板） 2 塊/.test(pack) && /淨高要 59 mm/.test(pack) && /墊高 20 mm/.test(pack));
check('四輪馬達提醒盾板的電流上限', powerNotes({ kit: 'three', battery: 'battery-3s' }, { chassis: 4, motors: 0, servos: 0 }, 4).some(t => /0\.6 A/.test(t)));
check('製作包列出板子、固定方式與待量項目', /Blockly[^]*4 顆 M3/.test(pack) && /固定孔待量/.test(pack) && /I²C/.test(pack));
report('electronics');

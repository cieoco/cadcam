// 電控模組（SDD-ROBOT-MODULE-SPACE B 包）：直接鎖上、轉接托板、路數與電池提醒；待量不當成 0。
import { check, report } from './_harness.mjs';
import { buildRecipe, saveWork } from '../tools/blocks-agent-api.mjs';
import { BOARDS, boardById, onGrid } from '../js/blocks/board-specs.js';
import { ELECTRONICS_DEFAULTS as D, boardInfo, boardsFor, checkOutputs, powerNotes, seatBoard, turned, trayRecipe, unmeasured, wiringNotes, addBoardsToPack } from '../js/blocks/electronics.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { readStoredProject } from '../js/blocks/project-envelope.js';
import { solidsAt } from '../js/blocks/seat-rule.js';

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
check('不用托板的板子不產生托板', trayRecipe('drive') === null && trayRecipe('host-direct') === null);

const claw = { chassis: 4, motors: 0, servos: 2 }, ball = { chassis: 4, motors: 1, servos: 0 }, throwing = { chassis: 4, motors: 2, servos: 1 };
check('三台驗收車的路數，二板與三板都夠', [claw, ball, throwing].every(n => ['two', 'three'].every(kit => checkOutputs({ ...D, kit }, n).ok)));
const short = checkOutputs(D, { chassis: 4, motors: 5, servos: 3 });
check('反例：路數不足時說出差幾路、要加哪塊板', !short.ok && /馬達差 1 路.*DRIVE/.test(short.lines[0]) && /舵機差 1 路.*PCA9685/.test(short.lines[1]));
check('加一塊底盤板就補足馬達', checkOutputs({ ...D, extra: ['drive'] }, { chassis: 4, motors: 5, servos: 2 }).ok);
check('控制板跟著功能走：只有底盤時不用 Blockly 板', boardsFor(D, { chassis: 4, motors: 0, servos: 0 }).join() === 'host-direct,battery-2s-compact' && boardsFor({ ...D, kit: 'three' }, claw).join() === 'host-nodemcu,drive,blockly,battery-2s-compact');
const has = (e, n, re) => powerNotes({ ...D, ...e }, n).some(t => re.test(t));
check('電池提醒：2 串配 6～12 V 不提醒，3 串略高', !has({}, ball, /TT/) && has({ battery: 'battery-3s' }, ball, /12\.6 V.*12 V/));
check('電池提醒：3～6 V 馬達兩種電池都超過', ['battery-2s', 'battery-3s'].every(battery => has({ battery, ttVolts: '3-6' }, ball, /會超過/)));
check('電池提醒：低電壓保護的三板配 2 串不會動；沒開或 3 串不提醒', has({ kit: 'three', cutoff: true }, ball, /不會動/) && !has({ kit: 'three' }, ball, /不會動/) && !has({ kit: 'three', cutoff: true, battery: 'battery-3s' }, ball, /不會動/));
check('有 MG995 才提醒另外供電', has({}, claw, /舵機電源/) && !has({}, ball, /舵機電源/));
check('板子之間只列 I²C 接法', wiringNotes(boardsFor(D, claw)).length === 1 && !wiringNotes(['host-direct', 'battery-2s']).length);

const host = boardInfo('host-direct'), node = boardInfo('host-nodemcu');
check('待量：二板主控外形是估的，NodeMCU 沒有外形，不當成 0', host.estimated && host.w === 68.58 && node.unknown && unmeasured(node).join() === '外形,固定孔,總高,重量' && unmeasured(boardInfo('drive')).join() === '總高,重量');
const e = { ...D, sizes: { 'host-nodemcu': { w: 60, h: 40, heightMm: 25, massG: 30 } }, custom: [{ name: '學校的板子', w: 50, h: 40 }] };
check('可自填量到的尺寸與其他控制板', !boardInfo('host-nodemcu', e).unknown && unmeasured(boardInfo('host-nodemcu', e)).join() === '固定孔' && boardInfo('custom-0', e).name === '學校的板子');
const snap = toSnapshot([], { params: {}, robot: { task: '', slots: { electronics: [] }, electronics: { ...e, bad: () => 1, x: NaN }, space: { place: { M1: { x: 8, y: -4 } } } } }, 0, { modules: [] }), again = normalizeSnapshot(JSON.parse(JSON.stringify(snap)));
check('電控與空間的選擇會存檔，壞資料不留', JSON.stringify(again.robot.electronics) === JSON.stringify(e) && again.robot.space.place.M1.y === -4, JSON.stringify(again.robot));
const pack = addBoardsToPack('<body></body>', { electronics: { ...D }, space: { place: { 'board-host-direct': {}, 'board-blockly': {} }, boards: [{ id: 'blockly' }] } });
check('製作包列出板子、固定方式與待量項目', /Blockly[^]*4 顆 M3/.test(pack) && /固定孔待量/.test(pack) && /I²C/.test(pack));
report('electronics');

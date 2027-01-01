// 空間配置與底盤推算（SDD-ROBOT-MODULE-SPACE C、D 包）：方塊檢查的反例、外包底盤公式與立體模型一致、底盤跟著空間變。
import { check, report } from './_harness.mjs';
import { inspectModule } from '../tools/blocks-agent-api.mjs';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { templateWork } from '../js/blocks/seat-rule.js';
import { CELLS, ROWS, cellsProblem } from '../js/blocks/machines/ball-car.js';
import { MODULE_CARDS as M } from '../js/blocks/module-card-data.js';
import { ELECTRONICS_DEFAULTS as D, boardInfo, boardsFor } from '../js/blocks/electronics.js';
import { autoPlace, balance, boxChassis, checkSpace, intakeCells, planSpace } from '../js/blocks/space.js';
import { chassisSpace } from '../js/blocks/robot-space.js';

await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });
const facts = async id => { const t = builtinTemplate(id); await prepareMotorParts(t); const w = templateWork(t); await prepareMotorParts(w); return chassisSpace(w, w.modules.map(m => m.id)); };
const box = await facts('four-wheel-box-chassis'), formula = boxChassis(box.spec), near = (a, b) => Math.abs(a - b) < 0.11;
check('外包側板底盤：公式與立體模型相同', box.resizable && near(box.A, formula.A) && near(box.B, formula.B) && near(box.deckZ, formula.deckZ) && ['width', 'z0', 'height'].every(k => near(box.cabin[k], formula.cabin[k])) && [0, 1, 2].every(i => near(box.box.lo[i], formula.box.lo[i]) && near(box.box.hi[i], formula.box.hi[i])), JSON.stringify([box, formula]));
check('艙內實測：淨高 39、長 205、可用寬 117', formula.cabin.height === 39 && formula.A === 205 && formula.cabin.width === 117);
const plain = await facts('four-wheel-chassis'); check('四輪雙層底盤：尺寸由模型量出，可改長寬', plain && plain.resizable && plain.A === 165 && plain.cabin.height > 30, JSON.stringify(plain?.cabin));
const wideDeck = planSpace([{ key: 'wide', label: '發射座', card: M['flywheel-hood'], zone: 'deck' }], { kind: 'double', atLeast: plain.spec });
check('雙層底盤跟著機構加寬，保持原本的艙高', wideDeck.ok && wideDeck.ch.B > plain.B && wideDeck.ch.cabin.height === 45 && wideDeck.spec.kind === 'double');
const every = Array.from({ length: ROWS[1] - ROWS[0] + 1 }, (_, i) => ROWS[0] + i), widest = rows => { for (let c = CELLS[1]; c >= CELLS[0]; c--) if (!cellsProblem(c, { ballMm: 42, rows })) return c; return null; };
check('進料寬與撿球車同一規則', every.every(r => intakeCells(r) === widest(r)));

const mod = (id, zone, more = {}) => ({ key: id, label: id, zone, moduleId: id, card: M[id], ...more }), e = more => ({ ...D, ...more }), boards = (sel, need) => boardsFor(sel, need).map(id => ({ key: `board-${id}`, label: boardInfo(id, sel).name, zone: 'cabin', board: boardInfo(id, sel) })).filter(b => !b.board.unknown);
const ch = boxChassis(), kinds = r => r.issues.map(i => i.kind).join(), text = r => r.issues.map(i => i.text).join('');
const arm = mod('swap-tool-arm', 'deck', { x: -16, y: 0 });
check('單獨一支手臂放得下', checkSpace(ch, [arm]).ok, text(checkSpace(ch, [arm])));
const two = checkSpace(ch, [arm, mod('barrier-gate', 'deck', { x: 24, y: 0 })]);
check('反例：重疊說出是誰、哪個方向、差幾 mm', !two.ok && /「swap-tool-arm」與「barrier-gate」在(前後|左右)方向重疊 [\d.]+ mm/.test(text(two)), text(two));
const wide = checkSpace(ch, [mod('flywheel-hood', 'deck', { x: 0, y: 0 })]); check('反例：發射座太寬，碰到側板，差 7 mm', !wide.ok && kinds(wide).includes('seat') && / 7 mm/.test(text(wide)), text(wide));
const gate = M['barrier-gate'], sweep = { ...gate, active: { lo: [-150, ...gate.rest.lo.slice(1)], hi: gate.active.hi } }, near1 = { rest: { lo: [-20, -20, 0], hi: [20, 20, 60] }, active: { lo: [-20, -20, 0], hi: [20, 20, 60] }, seatMm: [40, 40], posture: 'flat', forward: { a: 1, b: 0 }, massG: 10 };
const motion = checkSpace(boxChassis({ cols: 40 }), [{ key: 'g', label: '柵欄', zone: 'deck', x: 40, y: 0, card: sweep }, { key: 'b', label: '盒子', zone: 'deck', x: -80, y: 0, card: near1 }]);
check('反例：靜止不碰、動作時才碰，標成活動範圍', motion.ok && kinds(motion) === 'motion' && /動作時/.test(text(motion)), text(motion));
const tight = checkSpace(ch, [arm], { lengthMm: 260, widthMm: 220, heightMm: 300 }); check('反例：超出最大外形，寫出差值', !tight.ok && /長度超出 [\d.]+ mm/.test(text(tight)), text(tight));
check('底下有凸出的機構不能直接放頂板', kinds(checkSpace(ch, [{ key: 'f', label: '有腳', zone: 'deck', x: 0, y: 0, card: { ...near1, rest: { lo: [-20, -20, -30], hi: [20, 20, 60] } } }])).includes('below'));

const need = { chassis: 4, motors: 0, servos: 2 }, kit = boards(e(), need), flat = checkSpace(ch, autoPlace(ch, kit));
check('現在的底盤平鋪不下二板＋2 串精簡版：差 18 mm，孔位對齊孔格後差 30.5 mm', !flat.ok && /艙內前緣 30\.5 mm/.test(text(flat)), text(flat));
const p1 = planSpace([mod('swap-tool-arm', 'deck'), ...kit]), A1 = p1.ch.A;
check('底盤跟著空間算：加了電控，車身自動變長到放得下', p1.ok && A1 === 237, `${A1}`);
const p2 = planSpace([mod('swap-tool-arm', 'deck'), ...boards(e({ battery: 'battery-2s' }), need)]); check('換較大的電池，底盤跟著變長', p2.ok && p2.ch.A > A1);
const p3 = planSpace([mod('flywheel-hood', 'deck')]); check('換較寬的機構，底盤跟著變寬', p3.ok && p3.ch.B >= 163 && p3.ch.B > planSpace([mod('swap-tool-arm', 'deck')]).ch.B, `${p3.ch.B}`);
const small = planSpace([mod('swap-tool-arm', 'deck'), ...kit], { limit: { lengthMm: 230, widthMm: 210, heightMm: 300 } });
check('反例：最大外形放不下時不硬做，說差多少與三種做法', !small.ok && /長度超出/.test(text(small)) && small.fixes.length >= 3 && /放寬最大外形/.test(small.fixes.join()), small.fixes.join('；'));
const lock = planSpace([mod('swap-tool-arm', 'deck'), ...kit], { lock: { cols: 25, rows: 18, wall: 7 } }); check('鎖定底盤尺寸：不改底盤，只回報放不下', lock.spec.cols === 25 && !lock.ok && /解除鎖定/.test(lock.fixes.join()));
const high = planSpace(kit, { layerMm: 60 }); check('層高由使用者填，淨高取到下一階', high.ch.cabin.height === 63 && high.ch.deckZ === 79);
const measured = planSpace(boards(e({ sizes: { blockly: { heightMm: 45 } } }), need)); check('量到板子高度後，艙內自動加高', measured.ok && measured.ch.cabin.height >= 53);
const tallUp = list => list.map(b => b.board.clearMm ? { ...b, zone: 'deck' } : b);   // 進料要貼地，車艙不能加高：整疊 59 mm 的板子放頂板（readSpace 的預設）
const ball = [mod('dual-roller-intake', 'front', { fitted: true }), ...tallUp(boards(e(), { chassis: 4, motors: 1, servos: 0 }))], b1 = planSpace(ball);
check('雙滾輪進料放車頭：座板寬度依底盤推算，放得下', b1.ok && b1.at.get('dual-roller-intake').cells === intakeCells(b1.spec.rows), text(b1));
const b2 = planSpace(ball, { layerMm: 60 }); check('反例：進料要貼地，艙內不能加高', !b2.ok && /貼近地面/.test(text(b2)), text(b2));
const thr = planSpace([mod('dual-roller-intake', 'front', { fitted: true }), mod('flywheel-hood', 'deck'), ...tallUp(boards(e({ kit: 'three', battery: 'battery-3s-compact' }), { chassis: 4, motors: 2, servos: 1 }))]);
const low = planSpace([ball[0], ...boards(e(), { chassis: 4, motors: 1, servos: 0 })]); check('反例：進料車硬把整疊放艙內，說出差 20 mm', !low.ok && low.ch.cabin.height === 39 && /整疊要 59 mm，艙內淨高 39 mm，差 20 mm/.test(text(low)) && /頂板後段/.test(low.fixes.join()), text(low));
check('疊馬達盾板的車艙自動加高到 63 mm（孔格一次 8 mm），鎖定原高度時說差 20 mm', p1.ch.cabin.height === 63 && /差 20 mm/.test(text(lock)) && planSpace(boards(e({ kit: '' }), need)).ch.cabin.height === 39);
check('投球車：進料與發射同時放得下', thr.ok && thr.issues.length === 0, `${JSON.stringify(thr.spec)} ${text(thr)}`);
const moved = autoPlace(ch, [{ ...arm, x: 8, y: -16 }, mod('barrier-gate', 'rear')]); check('使用者放的位置不會被自動改掉', moved[0].x === 8 && moved[0].y === -16);
const w = balance(b1.ch, b1.items, M['four-wheel-box-chassis']); check('整車重量：沒秤過的板子列出來，不當成 0', w.massG > 500 && w.missing.length === 3 && w.cg[0] > 0 && w.cg[2] > 0, JSON.stringify(w));
report('space');

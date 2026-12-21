// 角碼撞到既有孔、太靠邊或超出材料時，組立固定面板請主畫面就近試移那一顆（每 1 mm、最多 12 mm），
// 找到就把偏移寫進選擇（存檔可重現）；找不到時說明該怎麼改，不會偷偷略過或改動既有孔。
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
globalThis.document = { getElementById: () => null, createElement: () => ({ style: {}, append() {}, setAttribute() {} }), addEventListener() {} };
globalThis.window = globalThis; globalThis.location = { origin: 'http://localhost' };
const { fitBracketOffsets } = await import('../js/blocks/face-wizard-ui.js');
const { faceBracketPlan } = await import('../js/blocks/face-bracket-extras.js');
const fx = JSON.parse(readFileSync(new URL('./fixtures/claw-arm-bracket.json', import.meta.url), 'utf8'));
const work = { ...fx, stockMm: 3 }, mod = () => work.modules.find(m => m.id === 'Mod4');
const at = offsets => { const w = structuredClone(work), m = w.modules.find(x => x.id === 'Mod4'); m.mount.face.selection.brackets.offsets = offsets; return faceBracketPlan(w.comps, w.modules, w.params, m, { stockMm: 3 }); };
check('起點：左 1 偏 5 mm 時角碼底面超出材料', !at({ L1: 5, R1: 0, L2: 0 }).ok);
const fit = fitBracketOffsets(work, 'Mod4', { ...mod().mount.face.selection.brackets, offsets: { L1: 5, R1: 0, L2: 0 } });
check('就近試移找到 3 mm，偏移回傳給面板填入', fit && fit.offsets.L1 === 3 && fit.moved.length === 1 && !fit.stuck.length && at(fit.offsets).ok, JSON.stringify(fit));
check('原作不被改動', JSON.stringify(work) === JSON.stringify({ ...fx, stockMm: 3 }));
const all = structuredClone(work); all.comps.find(c => c.id === 'Blank140').standardBlank.drill = 'all';
const stuck = fitBracketOffsets(all, 'Mod4', { ...mod().mount.face.selection.brackets, offsets: { L1: 0, R1: 0, L2: 0 } });
check('臂桿選「全部格孔」：找不到位置就回報，不略過格孔', stuck && !stuck.moved.length && stuck.stuck.length === 1 && stuck.stuck[0].edge === false, JSON.stringify(stuck));
report('bracket-fit');

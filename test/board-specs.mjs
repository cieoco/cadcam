// 電控板資料：孔位在板內、8 mm 孔格是否相容、套組路數，以及未量測的值不得當成 0。
import { check, report } from './_harness.mjs';
import { BOARDS, KITS, boardById, onGrid, outputsOf, missingOf } from '../js/blocks/board-specs.js';

const known = BOARDS.filter(b => b.holes), span = b => ['x', 'y'].map(k => Math.max(...b.holes.map(p => p[k])) - Math.min(...b.holes.map(p => p[k]))).join('×');
check('編號不重複', new Set(BOARDS.map(b => b.id)).size === BOARDS.length);
check('每個孔都完整落在板內', known.every(b => b.holes.every(p => p.x > p.d / 2 && p.y > p.d / 2 && b.w - p.x > p.d / 2 && b.h - p.y > p.d / 2)));
check('可直接鎖在 8 mm 孔格的板子', known.filter(onGrid).map(b => b.id).join() === 'drive,blockly,arm,sorter,battery-2s,battery-3s,battery-2s-compact,battery-3s-compact');
check('要轉接的只有 R2、二板主控（都是 UNO 孔位）與窄版電源板；孔位未知的不下結論', known.filter(b => !onGrid(b)).map(b => b.id).join() === 'r2,host-direct,battery-2s-slim' && onGrid(boardById('host-nodemcu')) === null);
check('孔距與設計檔相同', [['drive', '80×48'], ['blockly', '80×80'], ['battery-2s', '64×80'], ['battery-3s', '64×88'], ['battery-2s-compact', '72×56'], ['battery-3s-compact', '72×72']].every(([id, s]) => span(boardById(id)) === s));
check('兩種套組都是 8 路馬達、2 路舵機', KITS.every(k => { const o = outputsOf(k); return o.motors === 8 && o.servos === 2; }));
check('二板套組不含 R2（GPIO27 衝突）', !KITS.find(k => k.id === 'two').boards.includes('r2'));
check('沒有量過的高度與重量是 null，不是 0', BOARDS.every(b => b.heightMm === null && b.massG === null && missingOf(b).includes('總高') && missingOf(b).includes('重量')));
report('board-specs');

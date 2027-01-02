// 機構描述語言：從作品讀出關係模型（docs/SDD-MECH-LANG.md）。這是規格，只能增加、不能放寬。
import { check, report } from './_harness.mjs';
import { describe } from '../js/blocks/mech-lang/read.js';
import { drawn, exampleWorks, gripperCar, noIds } from './_mech-works.mjs';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rig = await gripperCar(), before = JSON.stringify(rig.work), m = describe(rig.work), by = t => m.parts.find(p => p.name.includes(t)), part = id => m.parts.find(p => p.id === id);
const rel = (kind, x, y) => m.relations.find(r => r.kind === kind && [r.a, r.b].includes(x?.id) && [r.a, r.b].includes(y?.id)), at = (r, p) => r?.at?.[r.a === p.id ? 'a' : 'b'];
check('不改輸入', JSON.stringify(rig.work) === before);
const seat = by('舉臂座板'), arm = by('舉臂板'), end = by('末端座板'), jaw = by('平行夾爪座板'), small = by('主動齒輪'), big = by('從動齒輪'), M = id => m.motors.find(q => q.id === id);
check('板寫孔數', same([seat?.kind, seat?.cols, seat?.rows, arm?.cols, arm?.rows], ['plate', 19, 18, 16, 3]), JSON.stringify(seat));
check('六顆馬達，四顆 TT 帶輪子', m.motors.length === 6 && ['M1', 'M2', 'M3', 'M4'].every(id => M(id)?.type === 'tt' && part(M(id).drives)?.kind === 'wheel'));
check('M5：裝在座板 (5,12)，-60～60 度，帶動 12 齒', same([M('M5')?.type, M('M5')?.range, M('M5')?.on, M('M5')?.drives], ['mg995', [-60, 60], { part: seat?.id, at: [5, 12] }, small?.id]), JSON.stringify(M('M5')));
check('兩個齒輪咬合', !!rel('mesh', small, big) && small.teeth === 12 && big.teeth === 24);
check('大齒輪的轉軸在座板 (14,12)', same(at(rel('pivot', big, seat), seat), [14, 12]) && same(at(rel('pivot', big, seat), big), [0, 0]), JSON.stringify(rel('pivot', big, seat)));
check('舉臂和大齒輪共用兩個孔，是鎖在一起', rel('fixed', arm, big)?.by === 'shared-holes' && !rel('pivot', arm, big));
check('末端座板鎖在舉臂，夾爪鎖在末端座板', !!rel('fixed', end, arm) && !!rel('fixed', jaw, end));
check('座板用榫槽鎖在底座', rel('fixed', seat, by('固定底座'))?.by === 'tab-nut');
for (const side of ['左側', '右側']) { const a = by(side + '平行主動臂'), b = by(side + '平行從動桿'), c = by(side + '單體平行內折爪'); check(`${side}爪接在兩根桿子上（繞一圈的機構）`, a?.kind === 'bar' && a.holes === 8 && b.holes === 6 && !!rel('pivot', a, c) && !!rel('pivot', b, c)); }
check('這台車沒有寫不出來的零件', m.unknown.length === 0 && !m.parts.some(p => p.kind === 'custom'), JSON.stringify(m.unknown));
check('重畫後結果相同', same(noIds(describe(drawn(rig.work))), noIds(m)));
check('存檔重開後結果相同', same(noIds(describe(rig.reopen())), noIds(m)));
for (const [name, w] of exampleWorks()) {
  const raw = JSON.stringify(w), q = describe(w), ids = new Set([...q.parts.map(p => p.id), ...q.unknown.map(u => u.id)]), names = q.parts.map(p => p.name);
  const linked = c => c.type === 'belt' && q.relations.some(r => /chain/i.test(r.kind) && [c.driver, c.driven].every(k => k === r.a || k === r.b));   // 鏈條寫成兩顆鏈輪的關係
  const lost = w.comps.filter(c => c.type !== 'motor' && !ids.has(c.id) && !linked(c)).map(c => c.id), ends = q.relations.filter(r => !ids.has(r.a) || !ids.has(r.b) || r.a === r.b), count = new Set(w.comps.flatMap(c => c.motorMount ? [String(c.motorMount.motor)] : [])).size;
  check(`${name}：零件不遺漏、名稱不重複、關係兩端都在`, !lost.length && new Set(names).size === names.length && !ends.length && q.motors.length >= count && q.unknown.every(u => u.why) && JSON.stringify(w) === raw, JSON.stringify({ lost: lost.slice(0, 4), ends: ends.slice(0, 2), motors: [q.motors.length, count] }));
}
report('mech-read');

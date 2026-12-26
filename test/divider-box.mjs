// 十字插接分隔盒：7 片生成／擺放、五片↔七片往返、保存能力標記、兩條匯出路徑與刀徑反例。
import { check, report } from './_harness.mjs';
const B = '../js/plugins/box-maker/';
const { buildBox, checkedBox } = await import(B + 'box-generator.js');
const { planBoxChange } = await import(B + 'box-operations.js');
const { boxFile } = await import(B + 'box-files.js');
const { FINGER_BOX_DEFAULTS, normalizeBoxSettings } = await import(B + 'box-config.js');
const { defaultDivider } = await import(B + 'divider-geometry.js');
const { prepareScopedExport } = await import('../js/blocks/export-scope.js');
const { buildNestedDxf, readDxf } = await import('../js/blocks/dxf-nest.js');
const { FABRICATION_DEFAULTS } = await import('../js/blocks/fabrication-profile.js');
const { storedProject, readStoredProject } = await import('../js/blocks/project-envelope.js');

const settings = (patch = {}) => { const s = { ...FINGER_BOX_DEFAULTS }; s.divider = { ...defaultDivider(s), x: 70, y: 32, ...patch }; return s; };
check('隔板厚度預設等於盒板厚', defaultDivider(FINGER_BOX_DEFAULTS).thicknessMm === 3);
const built = await checkedBox(settings());
check('七片可存檔、整盒干涉通過', built.ok && built.saveable && built.validation.status === 'pass' && built.work.comps.length === 7, built.reason);
const world = role => { const c = built.work.comps.find(c => c.boxPanel.role === role), f = built.work.modules.find(m => m.id === c.moduleId).mount.face; return f.translation; };
check('長隔板距前內面 32、短隔板距左內面 70，底緣貼底板', Math.abs(world('dividerLong').y - 8) < 1e-6 && Math.abs(world('dividerShort').x - 10) < 1e-6 && Math.abs(world('dividerLong').z - 24) < 1e-6 && Math.abs(world('dividerShort').z - 24) < 1e-6);
check('非法隔板整筆拒絕，不靜默丟掉', normalizeBoxSettings(settings({ x: 1 })) === null);

const empty = { kind: 'blocks', v: 1, counter: 0, comps: [], modules: [], params: {} };
const five = await planBoxChange(empty, FINGER_BOX_DEFAULTS);
const seven = five.ok && await planBoxChange(five.work, settings(), { rootPart: five.rootPart });
const ids = w => w.comps.map(c => c.id);
check('五片加隔板成七片，原五片 ID 不變', seven.ok && seven.work.comps.length === 7 && ids(five.work).every(id => ids(seven.work).includes(id)), seven.reason);
const back = seven.ok && await planBoxChange(seven.work, FINGER_BOX_DEFAULTS, { rootPart: five.rootPart });
check('取消隔板回五片，不留模組或參數', back.ok && back.work.comps.length === 5 && back.work.modules.length === 5 && Object.keys(back.work.params).length === 5, back.reason);
const full = { ...empty, modules: Array.from({ length: 16 }, (_, i) => ({ id: 'X' + i })) };
const over = await planBoxChange(full, settings());
check('超過模組上限整筆不寫入', !over.ok && /目前 16 件，還要加 1 件/.test(over.reason), over.reason);

const work = seven.work, stored = storedProject(structuredClone(work));
check('保存標記 box-divider-v1，可讀回', stored.requires?.includes('box-divider-v1') && readStoredProject(JSON.parse(JSON.stringify(stored)))?.comps.length === 7, JSON.stringify(stored.requires));

const source = { ...work, topo: { ...work, params: work.params }, fabrication: structuredClone(FABRICATION_DEFAULTS) };
const prepared = prepareScopedExport(source, { scope: 'assembly' }, 'dxf');
check('逐件匯出七件', prepared.files.length === 7, prepared.files.map(f => f.name).join());
const count = (text, layer) => readDxf(text).entities.filter(e => e.layer === layer && e.type === 'LWPOLYLINE').length;
const nest = (files, method, d) => { try { return buildNestedDxf(files, { method, toolDiameterMm: d }); } catch (e) { return { error: e.message }; } };
const bad = nest(prepared.files, 'cnc', 3.175);
check('3.15 槽配 3.175 刀拒絕並說明差值', /隔板.*3\.15.*0\.025/.test(bad.error || ''), bad.error);
for (const [method, d] of [['cnc', 2], ['laser', 3.175]]) {
  const n = nest(prepared.files, method, d);
  check(`${method} ${d}：一般匯出七件各自成線`, !n.error && n.parts.length === 7 && count(n.text, method === 'cnc' ? 'CNC_ONLINE' : 'CUT') === 7, n.error);
}
const thick = await planBoxChange(work, settings({ thicknessMm: 3.2 }), { rootPart: five.rootPart });
const { normalizeSnapshot } = await import('../js/blocks/schema.js');
const reopened = normalizeSnapshot(JSON.parse(JSON.stringify(storedProject(thick.work))));
check('重開保留不同板厚', reopened?.comps.map(c=>c.stock.thicknessMm).join() === '3,3,3,3,3,3.2,3.2');
const crowded = await planBoxChange({...five.work, modules:[...five.work.modules,...full.modules]}, settings(), {rootPart:five.rootPart});
check('同一盒加隔板不多占一件；總片數超過 64 才拒絕', crowded.ok === false && /17 件|16 件/.test(crowded.reason));
const sixty = await planBoxChange({...five.work, comps:[...five.work.comps,...Array.from({length:59},(_,i)=>({id:'P'+i,moduleId:'Q'+i,type:'bar',p1:{},p2:{},boxPanel:{rootPart:'Z',role:'front',settings:{}}}))], modules:[...five.work.modules,...Array.from({length:59},(_,i)=>({id:'Q'+i}))]}, settings(), {rootPart:five.rootPart});
check('六十四片時不能再加兩片隔板', !sixty.ok && /最多 64 片，目前 64 片，還要加 2 片/.test(sixty.reason), sixty.reason);
const tf = thick.ok && prepareScopedExport({ ...reopened, topo: reopened, fabrication: source.fabrication }, { scope: 'assembly' }, 'dxf').files;
const n32 = thick.ok && nest(tf, 'cnc', 3.175);
check('3.2 隔板（槽 3.35）配 3.175 刀可出刀路，依板厚分板', n32 && !n32.error && n32.thicknesses.join() === '3,3.2' && count(n32.text, 'CNC_ONLINE') === 7, n32?.error || thick.reason);
for (const [w, d] of [[work, 2], [thick.work, 3.175]]) {
  let text = '', error = ''; try { text = boxFile(w, 'dxf', { method: 'cnc', toolDiameterMm: d }); } catch (e) { error = e.message; }
  check(`盒體視窗下載（刀徑 ${d}）七件`, !error && count(text, 'CNC_ONLINE') === 7, error);
}
let error = ''; try { boxFile(work, 'dxf', { method: 'cnc', toolDiameterMm: 3.175 }); } catch (e) { error = e.message; }
check('盒體視窗下載同樣拒絕 3.15 槽', /3\.15/.test(error), error);
report('divider-box');

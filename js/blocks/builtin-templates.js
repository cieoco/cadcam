import { referencedParamKeys, compositeToTemplate, moduleToTemplate } from './module-operations.js';
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { BLOCK_EXAMPLES } from './examples.js';
import { blockifyFourbarLift, blockifyHydraulicLift, blockifyHydraulicGripper, blockifyHydraulicBase } from './module-block-recipes.js';
const clone = value => JSON.parse(JSON.stringify(value));

// 測試夾具用：凍結的舊版模組範本（test/fixtures/legacy-*.mjs 寫入）；產品程式不寫入。
export const BUILTIN_TEMPLATE_OVERRIDES = new Map();

// 2026-11-28 料斗模組積木化：按需載入（載入前 builtinTemplate 回 null，insertBuiltin 會先載入）。
const LAZY_TEMPLATE_BUILDERS = new Map();
export async function loadModuleTemplates() {
  if (LAZY_TEMPLATE_BUILDERS.size) return;
  const m = await import('./bucket-module-templates.js');
  const snap = id => BLOCK_EXAMPLES.find(e => e.id === id).snapshot;
  const tipping = () => { const s = snap('tipping-bucket'); return m.blockifyTippingBucket(compositeToTemplate(s.comps, s.modules, s.params, 'Driver')); };
  const lift = () => { const s = m.blockifyLiftBucket(tipping(), snap('parallel-fourbar')); return compositeToTemplate(s.comps, s.modules, s.params, 'Lift'); };
  const cache = new Map();
  for (const [id, build] of [['tipping-bucket', tipping], ['lift-bucket', lift]])
    LAZY_TEMPLATE_BUILDERS.set(id, () => clone(cache.get(id) || cache.set(id, build()).get(id)));
}

export function builtinTemplate(id) {
  if (BUILTIN_TEMPLATE_OVERRIDES.has(id)) return clone(BUILTIN_TEMPLATE_OVERRIDES.get(id));
  const entry = BUILTIN_MODULES.find(m => m.id === id);
  if (!entry) return null;
  const example = BLOCK_EXAMPLES.find(e => e.id === entry.source);
  if (!example) return null;
  if (entry.root) {
    const composite = compositeToTemplate(example.snapshot.comps, example.snapshot.modules, example.snapshot.params, entry.root);
    if (composite && entry.blocks) { const build = LAZY_TEMPLATE_BUILDERS.get(id); return build ? { ...build(), name: entry.name } : null; }
    if (composite?.modules?.[0] && !composite.modules[0].source) composite.modules[0] = { ...composite.modules[0], source: entry.id };
    return composite ? { ...composite, name: entry.name, ...(example.snapshot.fabrication ? { fabrication: clone(example.snapshot.fabrication) } : {}) } : null;
  }
  if (entry.part) {   // 整機裡可單獨取用的一個設計：幾何、輸出端與加工規格都取自範例，對外接合不帶走
    const part = moduleToTemplate(example.snapshot.comps, example.snapshot.modules, example.snapshot.params, entry.part);
    return part.comps.length ? { ...part, name: entry.name, source: entry.id, fabrication: clone(example.snapshot.fabrication) } : null;
  }
  const comps = clone(example.snapshot.comps || []);
  const refKeys = referencedParamKeys(comps);
  const srcParams = example.snapshot.params || {};
  const params = {};
  refKeys.forEach(k => { if (k in srcParams) params[k] = srcParams[k]; });
  const template = { kind: 'blocks-module', v: 1, name: entry.name, source: entry.source, comps, params };
  if (id === 'rack-lift') {
    template.base = 'LPC';
    // 滑台輸出端兩顆 M3 螺絲孔（LiftOutput＋LiftOutputB，v 同為 -16，u 96 在長槽之外、齒條本體之內），
    // 夾爪鎖上去才不會繞單一孔轉。
    const rackComp = comps.find(c => c.type === 'rack');
    if (rackComp && Array.isArray(rackComp.holes) && !rackComp.holes.some(h => h.id === 'LiftOutputB')) {
      rackComp.holes.push({ id: 'LiftOutputB', type: 'floating', u: 96, v: -16, diameter: 3.2 });
    }
    template.outputs = [{ id: 'carriage', name: '滑台', at: 'LiftOutput', body: { kind: 'rack', id: 'LiftRackGear' }, bolts: ['LiftOutput', 'LiftOutputB'] }];
    template.mates = { attach: { normalDeg: 180 }, receive: [{ id: 'r1', name: '滑台', ref: { kind: 'bolt', output: 'carriage' } }] };   // M1：與 suggestMates 規則一致（有 2 個對鎖孔的輸出端）
  } else if (id === 'fourbar-lift') {
    // 拿掉手腕馬達：工具架 ToolPlate 變成一般桿，靠平行四連桿保持水平；補斜撐 ToolDiag（B–D）避免 A-B-C-D 晃動。
    const plate = comps.find(c => c.id === 'ToolPlate');
    const brace = comps.find(c => c.id === 'ToolBrace');
    if (plate) {
      ['isInput', 'physicalMotor', 'motorType', 'motorCarrier', 'motorMount', 'phaseOffset'].forEach(k => { delete plate[k]; });
      if (plate.p1) delete plate.p1.physicalMotor;
    }
    // 放大到能吊得動夾爪的比例（範例臂長 48 mm 太小，夾爪約 180 mm）：臂長 140、工具架 80，立桿維持 72。
    // 2026-11-28 積木化：臂長 140→136、工具架 80→96，斜撐 96×72 的對角正好 120 mm（3-4-5），全部落在 8 mm 格上。
    const SCALE_PTS = { A: [40, 0], B: [40, 72], C: [136, 72], D: [136, 0] };
    comps.forEach(c => ['p1', 'p2', 'p3'].forEach(k => {
      const q = c[k];
      if (q && SCALE_PTS[q.id]) { q.x = SCALE_PTS[q.id][0]; q.y = SCALE_PTS[q.id][1]; }
    }));
    Object.assign(params, { LIFT_ARM: 136, LIFT_ARM_2: 136, LIFT_TOOL_TOP: 96, LIFT_TOOL_BOTTOM: 96 });
    const pB = plate && plate.p1 ? { ...plate.p1, type: 'floating' } : null;
    const pD = brace && brace.p2 ? { ...brace.p2, type: 'floating' } : null;
    if (pB && pD) {
      delete pB.physicalMotor; delete pD.physicalMotor;
      const diag = Math.hypot(pD.x - pB.x, pD.y - pB.y);
      comps.push({
        type: 'bar', id: 'ToolDiag', color: '#f39c12', p1: pB, p2: pD,
        lenParam: 'LIFT_TOOL_DIAG', fixedLen: true, isInput: false
      });
      params.LIFT_TOOL_DIAG = diag;
    }
    const crank = comps.find(c => c.isInput);
    if (crank) { crank.motorType = 'mg995'; crank.servoStart = -60; crank.servoEnd = 60; }
    blockifyFourbarLift(template);
    template.base = 'O1';
    template.outputs = [{ id: 'tool', name: '工具架', at: 'D', body: { kind: 'bar', id: 'ToolBrace' }, orthogonal: { side: -1 } }];
    template.mates = { attach: { normalDeg: 180 }, receive: [
      { id: 'r1', name: '工具架上緣', ref: { kind: 'bar', id: 'ToolBrace', side: 1 } },
      { id: 'r2', name: '工具架下緣', ref: { kind: 'bar', id: 'ToolBrace', side: -1 } }] };
  } else if (id === 'gear-gripper') {
    // 專用安裝點 GripMount：避開伺服軸（GCA 是 MG995 輸出軸心，鎖不了），夾爪以它為基準裝到滑台孔上。
    comps.push({ type: 'anchor', id: 'GripMount', p1: { id: 'GripMount', type: 'fixed', x: 0, y: 40 } });
    template.base = 'GripMount';
    template.outputs = [];
    template.mates = { attach: { normalDeg: 90 }, receive: [] };   // 爪往 −y 伸，朝宿主的那一側是 +90°
    // 以實際爪尖（jawCenterline 末端）扣板寬量淨距：0° 約 134 mm，24° 約 9 mm，約 25.7° 兩爪相碰、之後交錯；
    // 故夾爪馬達用 MG995 限 0～24°（接點 p3 是折彎處，不是爪尖，不能拿來量）。
    // 爪臂接齒輪用 M3
    comps.forEach(c => {
      if (c.type === 'gear') c.pinHoleDiameter = 3.2;
    });
    const drive = comps.find(c => c.type === 'gear' && c.p1 && c.p1.physicalMotor);
    if (drive) { drive.motorType = 'mg995'; drive.servoStart = 0; drive.servoEnd = 24; }
  } else if (id === 'swing-intake') {
    // 示範物件屬於工作環境，不隨機構安裝；基準取底座端點，避免把馬達軸當安裝孔。
    template.comps = comps.filter(c => c.type !== 'workpiece');
    template.base = 'FRAME_BL';
    template.outputs = [{ id: 'tip', name: '取物端', at: 'INTAKE_TIP', body: { kind: 'triangle', id: 'IntakeArm' } }];
    template.fabrication = clone(example.snapshot.fabrication);   // MG995 線槽 6×2：標準座板上 8×4 會碰到相鄰格孔
  } else if(example.catalog==='blocks'){
    template.outputs=[];template.fabrication=clone(example.snapshot.fabrication);
  } else if (id === 'parallel-gripper') {
    template.base = 'PGMount';
    template.outputs = []; template.fabrication = clone(example.snapshot.fabrication);
  } else if (id === 'single-servo-claw') {
    template.base = 'ClawMount';
    template.outputs = [];
  } else if (id === 'hydraulic-lift') {
    template.base = 'H2A';
    template.outputs = [{id:'tool',name:'臂端',at:'H2C',body:{kind:'triangle',id:'H2Arm'}}];
    blockifyHydraulicLift(template);   // 2026-11-28 積木化（H02 教學範例不變）
  } else if (id === 'hydraulic-gripper') {
    template.base = 'H3O';
    template.outputs = [];
    blockifyHydraulicGripper(template);   // 2026-11-28 積木化（H03 教學範例不變）
  } else if (id === 'hydraulic-base') {
    template.base = 'H7O';
    template.outputs = [{id:'turn',name:'轉盤',at:'H7O',body:{kind:'bar',id:'H7Turn'}}];
    blockifyHydraulicBase(template);   // 2026-11-28 積木化（H07 教學範例不變）
  } else if (id === 'single-axis-wrist') {
    template.base = 'WristMount';
    template.outputs = [{ id: 'tool', name: '工具端', at: 'WristTip', body: { kind: 'bar', id: 'WristArm' } }];
  } else {
    template.outputs = [];
  }
  return template;
}

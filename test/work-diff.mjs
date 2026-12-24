// AI 提案的差異描述與內容指紋（js/blocks/work-diff.js）。
import { check, report } from './_harness.mjs';
import { diffWorks, workKey, changedMembers } from '../js/blocks/work-diff.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { createWork, addPart, mountMotor, panelProduct, setDrawer, saveWork } from '../tools/blocks-agent-api.mjs';

const snap = async workId => {
  const raw = saveWork({ workId }).payload;
  await prepareMotorParts(raw);
  return normalizeSnapshot(raw);
};

const w = createWork({ name: '差異' }).workId;
const empty = await snap(w);
const added = await panelProduct({ workId: w, kind: 'cabinet' });
check('新增抽屜櫃成功', added.ok, added.message);
const cabinet = await snap(w);
let diff = diffWorks(empty, cabinet);
check('新增整組合併成一項並寫片數', diff.length === 1 && /^新增 抽屜櫃（\d+ 片）$/.test(diff[0]), diff.join('｜'));
check('沒有改動就沒有項目', diffWorks(cabinet, structuredClone(cabinet)).length === 0);

check('加寬抽屜櫃成功', (await panelProduct({ workId: w, part: added.part, settings: { l: 140 } })).ok);
const wide = await snap(w);
diff = diffWorks(cabinet, wide);
check('整組修改只有一項，寫出欄位與數值', diff.length === 1 && /^抽屜櫃：.*內長 120 → 140 mm/.test(diff[0]), diff.join('｜'));

const drawer = (await snap(w)).comps.find(c => c.boxPanel?.role === 'base');
check('拉開抽屜成功', setDrawer({ workId: w, part: drawer.id, open: 30 }).ok);
diff = diffWorks(wide, await snap(w));
check('抽屜開度以層與毫米描述', diff.length === 1 && /第 [12] 層抽屜拉出 0 → 30 mm/.test(diff[0]), diff.join('｜'));
diff = diffWorks(cabinet, empty);
check('移除整組', diff.length === 1 && /^移除 抽屜櫃（\d+ 片）$/.test(diff[0]), diff.join('｜'));

const m = createWork({ name: '馬達' }).workId;
addPart({ workId: m, design: '手臂', id: '座', kind: 'plate', cols: 12, rows: 7, ground: true });
addPart({ workId: m, design: '手臂', id: '臂', name: '左側板', kind: 'bar', holes: 6 });
const before = await snap(m);
const longer = structuredClone(before), bar = longer.comps.find(c => c.name === '左側板');
bar.p2.x += 20; longer.params[bar.lenParam] += 20;
diff = diffWorks(before, longer);
check('桿長用零件名稱與尺寸描述', diff.length === 1 && diff[0] === '左側板 長 40 → 60 mm', diff.join('｜'));
check('尺寸改變使指紋改變', workKey(before) !== workKey(longer));

mountMotor({ workId: m, design: '手臂', motorType: 'mg995', on: '座', hole: [6, 4], servo: [0, 30], drives: '臂' });
const motor30 = await snap(m), motor45 = structuredClone(motor30);
for (const c of motor45.comps) if (c.servoEnd !== undefined) c.servoEnd = 45;
diff = diffWorks(motor30, motor45);
check('馬達角度', diff.includes('馬達 終角 30° → 45°'), diff.join('｜'));
diff = diffWorks(before, motor30);
check('描述不露內部 id', diff.length > 0 && !/Mod\d|Blank\d|_H\d/.test(diff.join()), diff.join('｜'));

const view = structuredClone(motor30);
view.params.theta = 77; view.motorAngles = { 2: 10 }; view.activeMotor = '2'; view.counter += 9; view.projectName = '另一個名字';
check('播放角度、目前馬達、編號與自動名稱不算改變', workKey(view) === workKey(motor30));
const root = structuredClone(motor30);
delete root.modules; root.comps.forEach(c => delete c.moduleId); delete root.assemblyMembers;
const { prepareRootDesign } = await import('../js/blocks/module-operations.js');
const wrapped = prepareRootDesign(root.comps, [], root);
check('組立模式自動收成設計不算改變', wrapped.ok && workKey({ ...root, comps: wrapped.comps, modules: wrapped.modules }) === workKey(root));
const moved = structuredClone(motor30);
moved.assemblyMembers = moved.modules.map(m => m.id);
check('放入／移出組立算改變', workKey(moved) !== workKey(motor30));
check('有變動的設計可列出', changedMembers(before, longer).length === 1);
report('work-diff');

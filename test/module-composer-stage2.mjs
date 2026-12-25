/**
 * End-to-end acceptance test for Stage 2 module suggestion, composition proposal,
 * commit, undo, refusal guards, and real stdio MCP server (SDD-MODULE-TO-MACHINE Stage 2).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { check, report } from './_harness.mjs';
import { BLOCK_EXAMPLES, getExample, loadUnitStarts } from '../js/blocks/examples.js';
import { MODULE_SOURCES } from '../js/blocks/module-sources.js';
import { registerJsonEntry } from '../js/blocks/json-examples.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { normalizeSnapshot } from '../js/blocks/schema.js';
import { loadModuleTemplates } from '../js/blocks/builtin-templates.js';
import { VERDICT } from '../js/blocks/module-compatibility.js';
import {
  workRevision,
  suggestModules,
  proposeModuleComposition,
  applyModuleComposition,
  undoModuleComposition
} from '../js/blocks/module-composer.js';

await loadUnitStarts();
const rootDir = new URL('../', import.meta.url);
for (const e of JSON.parse(readFileSync(new URL('examples/index.json', rootDir), 'utf8')).examples) {
  if (MODULE_SOURCES[e.id]?.module || MODULE_SOURCES[e.id]?.parts) {
    const raw = JSON.parse(readFileSync(new URL(e.file, rootDir), 'utf8'));
    await prepareMotorParts(raw);
    registerJsonEntry(e, raw, BLOCK_EXAMPLES, {});
  }
}
await loadModuleTemplates();

const clone = v => JSON.parse(JSON.stringify(v));
const chassisSnap = getExample('four-wheel-chassis').snapshot;
const normChassis = normalizeSnapshot(clone(chassisSnap));
const chassisWork = {
  ...normChassis,
  topo: { params: normChassis.params, assemblyMembers: normChassis.modules.map(m => m.id) }
};

// ---------------------------------------------------------------------------
// Scenario 1 (SDD §1 Hero Case): four-wheel-chassis + Ø42 mm ball lifted 250 mm to rear
// ---------------------------------------------------------------------------
{
  const beforeStr = JSON.stringify(chassisWork);
  const beforeRev = workRevision(chassisWork);
  const goal = {
    task: { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' }
  };

  const suggested = suggestModules(goal, { work: chassisWork });
  const top = suggested.candidates[0];
  check(
    'S1.1 suggestModules 將 roller-frame 排在首位並誠實保留 unverified 與 caveats',
    suggested.ok &&
      suggested.matched === true &&
      top?.id === 'roller-frame' &&
      top?.exactMatch === true &&
      Array.isArray(top?.unverified) &&
      top.unverified.length >= 1 &&
      Array.isArray(suggested.caveats) &&
      suggested.caveats.length >= 1,
    JSON.stringify(suggested)
  );

  const proposal = await proposeModuleComposition(chassisWork, {
    moduleId: 'roller-frame',
    offsetV: -66,
    task: goal.task,
    chassisForward: { x: 0, y: -1, z: 0 }
  });
  const taskDim = proposal.compatibility?.dimensions?.task;
  const fabDim = proposal.compatibility?.dimensions?.fabrication;
  check(
    'S1.2 proposeModuleComposition 唯讀不改原底盤，250 mm 世界 Z 升程與後送出口通過，實體運球待核對且輸出 5 件 DXF 板材',
    proposal.ok === true &&
      proposal.canApply === true &&
      proposal.mounted === true &&
      JSON.stringify(chassisWork) === beforeStr &&
      taskDim?.status === VERDICT.PASS &&
      Math.abs((taskDim?.details?.liftCheck?.actualMm ?? 0) - 250) < 0.01 &&
      taskDim?.details?.exitDirectionCheck?.status === VERDICT.PASS &&
      taskDim?.details?.physicalHandling?.status === VERDICT.NEEDS_CHECK &&
      fabDim?.details?.platesExport?.fileCount === 5 &&
      fabDim?.details?.physicalTest?.physicalTested === false,
    JSON.stringify({ code: proposal.code, reason: proposal.reason, taskDim, fabDim })
  );

  const undoStack = [];
  const applied = applyModuleComposition(chassisWork, proposal, { undoStack });
  check(
    'S1.3 applyModuleComposition 提交 9 模組並寫入 1 筆復原紀錄（原物件不變）',
    applied.ok === true &&
      undoStack.length === 1 &&
      applied.addedMemberIds.length === 5 &&
      applied.work.modules.length === 9 &&
      JSON.stringify(chassisWork) === beforeStr,
    JSON.stringify({ ok: applied.ok, undoLen: undoStack.length, mods: applied.work?.modules?.length })
  );

  const later = clone(applied.work);
  later.topo.assemblyMembers.pop();
  const blocked = undoModuleComposition(undoStack, later);
  check('S1.3a 組立成員變更後拒絕復原，保留紀錄', blocked.code === 'stale_undo' && undoStack.length === 1);
  const secondProposal = await proposeModuleComposition(applied.work, { moduleId: 'scissor-lift', mount: false });
  const second = applyModuleComposition(applied.work, secondProposal, { undoStack });
  assert.equal(second.ok, true);
  const firstUndo = undoModuleComposition(undoStack, second.work);
  check('S1.3b 連續套用後逐筆復原，先回到輸送架與底盤', firstUndo.ok &&
    firstUndo.remainingUndo === 1 && workRevision(firstUndo.work) === workRevision(applied.work));
  const undone = undoModuleComposition(undoStack, firstUndo.work);
  check(
    'S1.4 undoModuleComposition 完整還原原始四輪底盤（4 模組與原修訂碼一致）',
    undone.ok === true &&
      undone.remainingUndo === 0 &&
      undone.work.modules.length === 4 &&
      undone.work.comps.length === chassisWork.comps.length &&
      workRevision(undone.work) === beforeRev,
    JSON.stringify({ ok: undone.ok, remaining: undone.remainingUndo, revMatch: workRevision(undone.work) === beforeRev })
  );
}

// ---------------------------------------------------------------------------
// Scenario 2: scissor-lift fastener pass (tab-nut) vs conflict (bracket)
// ---------------------------------------------------------------------------
{
  const beforeStr = JSON.stringify(chassisWork);
  const beforeRev = workRevision(chassisWork);

  const tabProp = await proposeModuleComposition(chassisWork, {
    moduleId: 'scissor-lift',
    fastenerKind: 'tab-nut'
  });
  check(
    'S2.1 scissor-lift 使用 tab-nut 候選通過且不修改原底盤',
    tabProp.ok === true &&
      tabProp.canApply === true &&
      tabProp.fastenerApplied === 'tab-nut' &&
      JSON.stringify(chassisWork) === beforeStr,
    JSON.stringify({ ok: tabProp.ok, code: tabProp.code, reason: tabProp.reason, fastener: tabProp.fastenerApplied })
  );

  const undoStack = [];
  const tabApplied = applyModuleComposition(chassisWork, tabProp, { undoStack });
  const tabUndone = undoModuleComposition(undoStack, tabApplied.work);
  check(
    'S2.2 scissor-lift + tab-nut 套用與復原皆正確還原原底盤',
    tabApplied.ok === true &&
      tabApplied.work.modules.length === 5 &&
      tabUndone.ok === true &&
      workRevision(tabUndone.work) === beforeRev,
    JSON.stringify({ applied: tabApplied.ok, undone: tabUndone.ok })
  );

  const brkProp = await proposeModuleComposition(chassisWork, {
    moduleId: 'scissor-lift',
    fastenerKind: 'bracket'
  });
  check(
    'S2.3 scissor-lift 使用 bracket 回傳 fastener_conflict (positionedOk: true, canApply: false) 且不改動原底盤',
    brkProp.ok === false &&
      brkProp.canApply === false &&
      brkProp.code === 'fastener_conflict' &&
      brkProp.positionedOk === true &&
      brkProp.fastenerConflict === true &&
      JSON.stringify(chassisWork) === beforeStr,
    JSON.stringify({ ok: brkProp.ok, code: brkProp.code, reason: brkProp.reason, positionedOk: brkProp.positionedOk })
  );
}

// ---------------------------------------------------------------------------
// Scenario 3: Stale proposal, impossible goal, reversed exit refusal, 16-slot limit
// ---------------------------------------------------------------------------
{
  const beforeStr = JSON.stringify(chassisWork);

  // 3a. Stale proposal
  const prop = await proposeModuleComposition(chassisWork, {
    moduleId: 'roller-frame',
    offsetV: -66
  });
  assert.equal(prop.canApply, true);
  const mutatedWork = clone(chassisWork);
  mutatedWork.params.theta = 15;
  mutatedWork.topo.params.theta = 15;
  const mutatedBefore = JSON.stringify(mutatedWork);
  const staleStack = [];
  const staleRes = applyModuleComposition(mutatedWork, prop, { undoStack: staleStack });
  check(
    'S3.1 預覽後作品被變更時 applyModuleComposition 拒絕並回傳 stale_proposal',
    staleRes.ok === false &&
      staleRes.code === 'stale_proposal' &&
      staleStack.length === 0 &&
      JSON.stringify(mutatedWork) === mutatedBefore,
    JSON.stringify(staleRes)
  );

  for (const [key, modify] of [
    ['topo.assemblyMembers', w => w.topo.assemblyMembers.pop()],
    ['assemblyMembers', w => { w.assemblyMembers = []; }],
    ['motorAngles', w => { w.motorAngles = { '1': 29 }; }]
  ]) {
    const changed = clone(chassisWork);
    modify(changed);
    const before = JSON.stringify(changed);
    const result = applyModuleComposition(changed, prop, { undoStack: staleStack });
    check('S3.1a 修改 ' + key + ' 後舊候選不可套用', result.code === 'stale_proposal' &&
      staleStack.length === 0 && JSON.stringify(changed) === before);
  }

  const lift = suggestModules({ task: { kind: 'lift', liftHeightMm: 900 } });
  check('S3.1b 升降用途可推薦，未核對 900 mm 升程不得列為符合',
    !lift.matched && lift.candidates.length > 0 && lift.gaps.some(s => s.includes('900')) &&
    lift.candidates.every(c => !c.exactMatch && c.mismatchReasons.some(s => s.includes('升程'))));
  check('S3.1c 未指定升程仍可按升降用途推薦', suggestModules({ task: { kind: 'lift' } }).matched);
  const ballMatch = dims => suggestModules({ task: { kind: 'ball-transfer', ...dims } }).matched;
  check('S3.1d 送球推薦與任務核對共用球徑及升程容差，保留自訂與零容差',
    ballMatch({ ballDiameterMm: 42.5, liftHeightMm: 251 }) &&
    !ballMatch({ ballDiameterMm: 42.6 }) && !ballMatch({ liftHeightMm: 251.1 }) &&
    !ballMatch({ liftHeightMm: 250.1, liftTolMm: 0 }) &&
    ballMatch({ ballDiameterMm: 43, diameterTolMm: 1, liftHeightMm: 252, liftTolMm: 2 }));
  check('S3.1e 送球需求尺寸無效不視為完全符合',
    !ballMatch({ ballDiameterMm: null }) && !ballMatch({ liftHeightMm: '900' }));
  const liftRequest = { moduleId: 'scissor-lift', task: { kind: 'lift', liftHeightMm: 900 }, mount: false };
  const draftLift = await proposeModuleComposition(chassisWork, liftRequest);
  const strictLift = await proposeModuleComposition(chassisWork, { ...liftRequest, strictTask: true });
  check('S3.1f 未核對升程可保留設計並提示，嚴格核對不得直接套用',
    draftLift.canApply && draftLift.compatibility.dimensions.task.status === VERDICT.NEEDS_CHECK &&
    draftLift.warnings.some(w => w.includes('900')) &&
    !strictLift.canApply && strictLift.code === 'task_needs_check');

  // 3b. Impossible ball task
  const impossible = suggestModules(
    { task: { kind: 'ball-transfer', ballDiameterMm: 120, liftHeightMm: 900, exitDirection: 'rear' } },
    { work: chassisWork }
  );
  check(
    'S3.2 無法滿足的球路需求（120 mm / 900 mm）誠實回傳 matched: false 與明確 gaps',
    impossible.ok === true &&
      impossible.matched === false &&
      Array.isArray(impossible.gaps) &&
      impossible.gaps.length >= 1,
    JSON.stringify(impossible)
  );

  // 3c. Reversed chassisForward
  const reversedProp = await proposeModuleComposition(chassisWork, {
    moduleId: 'roller-frame',
    offsetV: -66,
    task: { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
    chassisForward: { x: 0, y: 1, z: 0 }
  });
  check(
    'S3.3 反向車頭方向時 proposeModuleComposition 拒絕並回傳 task_incompatible（原作品不動）',
    reversedProp.ok === false &&
      reversedProp.canApply === false &&
      reversedProp.code === 'task_incompatible' &&
      /反向出口/.test(reversedProp.reason || '') &&
      JSON.stringify(chassisWork) === beforeStr,
    JSON.stringify({ code: reversedProp.code, reason: reversedProp.reason })
  );

  // 3d. 16-slot limit (14 existing modules + 5-slot roller-frame)
  const full14Work = clone(chassisWork);
  while (full14Work.modules.length < 14) {
    const idx = full14Work.modules.length + 1;
    full14Work.modules.push({ id: `DummyMod${idx}`, name: `Dummy${idx}`, base: null, outputs: [], mount: null });
  }
  const slotBlocked = await proposeModuleComposition(full14Work, {
    moduleId: 'roller-frame',
    offsetV: -66
  });
  check(
    'S3.4 已有 14 個模組時加入 5 名額 roller-frame 回傳 join_blocked（remainingSlots: 2）',
    slotBlocked.ok === false &&
      slotBlocked.canApply === false &&
      slotBlocked.code === 'join_blocked' &&
      slotBlocked.joinVerdict?.details?.remainingSlots === 2,
    JSON.stringify({ code: slotBlocked.code, details: slotBlocked.joinVerdict?.details })
  );
}

// ---------------------------------------------------------------------------
// Scenario 4: Real stdio tools/blocks-mcp.mjs JSON-RPC 2.0 end-to-end
// ---------------------------------------------------------------------------
async function testMcpStage2EndToEnd() {
  const proc = spawn(process.execPath, [resolve('tools/blocks-mcp.mjs')], { stdio: ['pipe', 'pipe', 'pipe'] });
  const responses = new Map();
  let buf = '';
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', chunk => {
    buf += chunk;
    for (let nl = buf.indexOf('\n'); nl >= 0; nl = buf.indexOf('\n')) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.id != null && responses.has(msg.id)) {
        responses.get(msg.id)(msg);
        responses.delete(msg.id);
      }
    }
  });
  const call = (id, method, params = {}) => new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`MCP timeout on ${method}`)), 30000);
    responses.set(id, msg => { clearTimeout(timer); res(msg); });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const callTool = async (id, name, args = {}) => {
    const resp = await call(id, 'tools/call', { name, arguments: args });
    assert.ok(resp.result?.content?.[0]?.text, `Tool ${name} missing text payload: ${JSON.stringify(resp)}`);
    return { isError: !!resp.result.isError, data: JSON.parse(resp.result.content[0].text) };
  };

  try {
    const init = await call(1, 'initialize', { protocolVersion: '2024-11-05', clientInfo: { name: 'stage2-test', version: '1.0' } });
    assert.equal(init.result?.serverInfo?.name, 'cadcam-blocks');
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const listed = await call(2, 'tools/list');
    const toolNames = (listed.result?.tools || []).map(t => t.name);
    check('S4.1 MCP tools/list 回傳 24 個工具', toolNames.length === 24);

    const loaded = await callTool(3, 'load_work', { json: clone(chassisSnap) });
    assert.equal(loaded.isError, false);
    const workId = loaded.data.workId;
    const modCount = s => (s.designs?.length || 0) + (s.instances?.length || 0);
    check('S4.2 MCP load_work 載入四輪底盤（4 個模組）', loaded.data.ok && modCount(loaded.data.summary) === 4);

    const catalog = await callTool(4, 'list_modules', {});
    check('S4.3 MCP list_modules 列舉 32 個已驗收模組', !catalog.isError && catalog.data.acceptedCount === 32);

    const suggested = await callTool(5, 'suggest_modules', {
      workId,
      goal: { task: { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' } }
    });
    check(
      'S4.4 MCP suggest_modules 為 Ø42/250 球路推薦 roller-frame 首位',
      !suggested.isError && suggested.data.matched === true && suggested.data.candidates?.[0]?.id === 'roller-frame'
    );

    const proposeArgs = {
      workId,
      moduleId: 'roller-frame',
      offsetV: -66,
      task: { kind: 'ball-transfer', ballDiameterMm: 42, liftHeightMm: 250, exitDirection: 'rear' },
      chassisForward: { x: 0, y: -1, z: 0 }
    };
    const proposed = await callTool(6, 'propose_module_composition', proposeArgs);
    check(
      'S4.5 MCP propose_module_composition 成功產生精簡候選方案且不帶 candidateWork',
      !proposed.isError &&
        proposed.data.canApply === true &&
        typeof proposed.data.proposalId === 'string' &&
        !('candidateWork' in proposed.data)
    );

    const beforeApply = await callTool(7, 'inspect_work', { workId });
    check('S4.6 apply 前 inspect_work 仍維持 4 個模組（候選階段唯讀）', modCount(beforeApply.data) === 4);

    const applied = await callTool(8, 'apply_module_composition', { workId, proposalId: proposed.data.proposalId });
    const addedModuleId = applied.data.addedModuleId;
    check(
      'S4.7 MCP apply_module_composition 套用後變成 9 個模組',
      !applied.isError && applied.data.ok && modCount(applied.data.summary) === 9 && applied.data.undoDepth === 1
    );

    const inspected = await callTool(9, 'inspect_module', { workId, moduleId: addedModuleId, includeGeometry: true });
    const liftMm = (inspected.data.transfer?.peak?.z ?? 0) - (inspected.data.transfer?.inlet?.z ?? 0);
    check(
      'S4.8 MCP inspect_module 檢視新加入的 roller-frame（5 成員、250 mm 世界 Z 升程、physicalTested: false）',
      !inspected.isError &&
        inspected.data.ok &&
        inspected.data.identity?.memberCount === 5 &&
        Math.abs(liftMm - 250) < 0.01 &&
        inspected.data.evidence?.physicalTested === false,
      JSON.stringify({ memberCount: inspected.data.identity?.memberCount, liftMm, evidence: inspected.data.evidence })
    );

    const undone = await callTool(10, 'undo_work', { workId });
    check(
      'S4.9 MCP undo_work 復原回 4 個模組',
      !undone.isError && undone.data.ok && undone.data.remainingUndo === 0 && modCount(undone.data.summary) === 4
    );

    const proposed2 = await callTool(11, 'propose_module_composition', proposeArgs);
    assert.equal(proposed2.data.canApply, true);
    const applied2 = await callTool(12, 'apply_module_composition', { workId, proposalId: proposed2.data.proposalId });
    assert.equal(applied2.data.ok, true);

    const saved = await callTool(13, 'save_work', { workId });
    assert.equal(saved.data.ok, true);
    const reloaded = await callTool(14, 'load_work', { json: saved.data.payload });
    check(
      'S4.10 MCP 重新候選套用並 save_work → load_work 往返完整保留全部 9 個模組',
      !reloaded.isError && reloaded.data.ok && modCount(reloaded.data.summary) === 9,
      JSON.stringify(reloaded.data.summary)
    );
    const extra = await callTool(15, 'add_part', { workId, design: '新設計', id: '新桿', kind: 'bar', holes: 6 });
    assert.equal(extra.data.ok, true);
    const beforeUndo = await callTool(16, 'save_work', { workId });
    const refused = await callTool(17, 'undo_work', { workId });
    const afterUndo = await callTool(18, 'save_work', { workId });
    check('S4.11 MCP 套用後新增的桿件不會被整份復原覆蓋',
      refused.isError && refused.data.code === 'stale_undo' && beforeUndo.data.ok && afterUndo.data.ok &&
      JSON.stringify(beforeUndo.data.payload) === JSON.stringify(afterUndo.data.payload));
  } finally {
    proc.stdin.end();
    proc.kill();
  }
}

await testMcpStage2EndToEnd();
report('module-composer-stage2');

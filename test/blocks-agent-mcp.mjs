/**
 * Acceptance test for tools/blocks-agent-api.mjs and tools/blocks-mcp.mjs.
 * Covers:
 * 1. 2D standard-block recipe (plate + MG995 output plate + bar + bent arm)
 * 2. 3D assembly recipe (shared designInstance + faceRelations + tab-nut fastener)
 * 3. Refusal / negative cases without corrupting session state
 * 4. Real child-process stdio JSON-RPC 2.0 MCP handshake, tools/list, and tools/call
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { check, report } from './_harness.mjs';
import {
  createWork, loadWork, inspectWork, addPart, mountMotor,
  insertPin, placeDesign, mateDesigns, buildRecipe, checkWork, saveWork
} from '../tools/blocks-agent-api.mjs';
import sweeperRecipe from '../recipes/block-servo-sweeper.mjs';

// 1. 2D pilot recipe end-to-end
const r2d = await buildRecipe({ recipe: sweeperRecipe, check: true });
check('2D 單伺服撥桿配方建構與健檢全數通過', r2d.ok && r2d.check.motion.initialValid && r2d.check.motion.motors[0]?.ok && r2d.check.machining.ok && r2d.check.material.status === 'pass' && r2d.check.export.svg.fileCount === 4 && r2d.check.export.dxf.fileCount === 4);

const savedPayload = saveWork({ workId: r2d.workId });
check('saveWork 產出標準 blocks-envelope 與 motor-part-v2', savedPayload.ok && savedPayload.payload.kind === 'blocks-envelope' && savedPayload.requires.includes('motor-part-v2'));
const reloaded = await loadWork({ json: savedPayload.payload });
check('loadWork 可無損回讀 saveWork 產出並重驗通過', reloaded.ok && (await checkWork({ workId: reloaded.workId })).ok);

// 2. 3D assembly recipe with shared instance + faceRelations + tab-nut fastener
const r3d = await buildRecipe({
  recipe: {
    name: '3D 測試小框架',
    thicknessMm: 3,
    designs: {
      底板: { parts: [{ id: '板', kind: 'plate', cols: 16, rows: 10, ground: true }] },
      立板: { parts: [{ id: '板', kind: 'plate', cols: 16, rows: 5, ground: true }] }
    },
    assembly: [
      { place: '底板', as: '主底板', plane: 'xy' },
      { place: '立板', as: '前立板', plane: 'xz' },
      { place: '立板', as: '後立板', plane: 'xz' },
      {
        mate: '前立板',
        to: '主底板',
        relations: [
          { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
          { kind: 'flush', host: 'back', child: 'top', offsetMm: -10 },
          { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
        ],
        fastener: { kind: 'tab-nut', setCount: 2 }
      },
      {
        mate: '後立板',
        to: '主底板',
        relations: [
          { kind: 'mate', host: 'top', child: 'back', offsetMm: 0 },
          { kind: 'flush', host: 'front', child: 'bottom', offsetMm: -10 },
          { kind: 'center', host: ['left', 'right'], child: ['left', 'right'], offsetMm: 0 }
        ],
        fastener: { kind: 'tab-nut', setCount: 2 }
      }
    ]
  },
  check: true
});
check('3D 組立配方支援共用實例、三組面關係與 2 組榫槽固定',
  r3d.ok && r3d.summary.instances.length === 1 && r3d.check.material.status === 'pass' && r3d.check.export.dxf.ok);

// 3. Negative / refusal cases leave session state uncorrupted
const neg = createWork({ name: '反例測試' });
addPart({ workId: neg.workId, design: 'D1', id: 'P', kind: 'plate', cols: 8, rows: 6, ground: true });
addPart({ workId: neg.workId, design: 'D1', id: 'B1', kind: 'bar', holes: 3 });
addPart({ workId: neg.workId, design: 'D1', id: 'B2', kind: 'bar', holes: 3 });
const snapBeforeBad = JSON.stringify(inspectWork({ workId: neg.workId }));
const badHole = insertPin({ workId: neg.workId, design: 'D1', partA: 'P', holeA: [99, 99], partB: 'B1', holeB: 1 });
check('無效孔位被明確拒絕且不破壞原作品', !badHole.ok && badHole.code === 'hole_not_found' && JSON.stringify(inspectWork({ workId: neg.workId })) === snapBeforeBad);

assert.equal(insertPin({ workId: neg.workId, design: 'D1', partA: 'P', holeA: [1, 1], partB: 'B1', holeB: 1 }).ok, true);
assert.equal(insertPin({ workId: neg.workId, design: 'D1', partA: 'P', holeA: [8, 1], partB: 'B2', holeB: 1 }).ok, true);
const snapBeforeUnreach = JSON.stringify(inspectWork({ workId: neg.workId }));
const unreach = insertPin({ workId: neg.workId, design: 'D1', partA: 'B1', holeA: 3, partB: 'B2', holeB: 3 });
check('兩桿長度不足無法閉環時明確拒絕且保留原狀態', !unreach.ok && unreach.code === 'closure_unreachable' && JSON.stringify(inspectWork({ workId: neg.workId })) === snapBeforeUnreach);

// 4. Real stdio MCP server child-process test
async function testMcpStdio() {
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
    const timer = setTimeout(() => rej(new Error(`MCP timeout on ${method}`)), 15000);
    responses.set(id, msg => { clearTimeout(timer); res(msg); });
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });

  try {
    const init = await call(1, 'initialize', { protocolVersion: '2024-11-05', clientInfo: { name: 'test', version: '1.0' } });
    check('MCP initialize 回傳 serverInfo 與 tools capability', init.result?.serverInfo?.name === 'cadcam-blocks' && !!init.result?.capabilities?.tools);
    proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

    const listed = await call(2, 'tools/list');
    const names = (listed.result?.tools || []).map(t => t.name);
    check('MCP tools/list 完整暴露 17 個積木工具', names.length === 17 && ['create_work', 'add_part', 'mount_motor', 'insert_pin', 'place_design', 'mate_designs', 'build_recipe', 'check_work', 'save_work', 'list_modules', 'inspect_module', 'suggest_modules', 'propose_module_composition', 'apply_module_composition', 'undo_work'].every(n => names.includes(n)));

    const created = await call(3, 'tools/call', { name: 'create_work', arguments: { name: 'MCP 單桿試轉' } });
    const createdObj = JSON.parse(created.result.content[0].text);
    const workId = createdObj.workId;
    await call(4, 'tools/call', { name: 'add_part', arguments: { workId, design: '單桿', id: '座', kind: 'plate', cols: 12, rows: 7, ground: true } });
    await call(5, 'tools/call', { name: 'add_part', arguments: { workId, design: '單桿', id: '臂', kind: 'bar', holes: 6 } });
    await call(6, 'tools/call', { name: 'mount_motor', arguments: { workId, design: '單桿', motorType: 'mg995', on: '座', hole: [6, 4], servo: [0, 45], drives: '臂', outputPlate: true } });
    const checked = await call(7, 'tools/call', { name: 'check_work', arguments: { workId } });
    const checkedObj = JSON.parse(checked.result.content[0].text);
    check('MCP stdio 實機建構單伺服擺臂並通過 check_work', !checked.result.isError && checkedObj.ok && checkedObj.motion.motors[0]?.ok && checkedObj.machining.ok);

    const badTool = await call(8, 'tools/call', { name: 'no_such_tool', arguments: {} });
    check('MCP 未知工具回傳標準 JSON-RPC -32601', badTool.error?.code === -32601);
  } finally {
    proc.stdin.end();
    proc.kill();
  }
}

// Gear assembly recipes must reject mismatched pitches and unsupported mounting holes.
const pair = createWork({name:'同步夾爪'});
const addGearPart = spec => addPart({workId:pair.workId,design:'夾爪',...spec});
assert.ok(addGearPart({id:'座板',kind:'plate',cols:17,rows:10,ground:true}).ok);
const baseGear={kind:'gear',on:'座板',teeth:16,module:4,pinRadius:16};
assert.ok(addGearPart({...baseGear,id:'主輪',hole:[5,6]}).ok);
const follower={...baseGear,id:'從輪',mesh:'主輪',hole:[13,6]};
const beforePair=saveWork({workId:pair.workId}).payload;
assert.equal(addGearPart({...follower,hole:[12,6]}).code,'invalid_mesh');
assert.equal(addGearPart({...follower,module:2,teeth:32}).code,'invalid_mesh');
assert.equal(addGearPart({...follower,mountHoles:[[28,0]]}).code,'invalid_gear_holes');
assert.deepEqual(saveWork({workId:pair.workId}).payload,beforePair);
check('雙齒輪配方拒絕錯誤軸距、模數及齒根開孔後仍可加入正確從輪',
  addGearPart({...follower,mountHoles:[[16,16],[16,-16]]}).ok);

// 彎臂與直桿可指定疊放層，讓出齒輪軸頭；沒指定時不寫入。
{
  const lift = createWork({name:'疊放'}), add = spec => addPart({workId:lift.workId,design:'D',...spec});
  assert.ok(add({id:'座',kind:'plate',cols:6,rows:6,ground:true}).ok && add({id:'爪',kind:'arms',arms:[{holes:5,angleDeg:0},{holes:3,angleDeg:120}],zlift:1}).ok && add({id:'桿',kind:'bar',holes:4}).ok);
  const payload = saveWork({workId:lift.workId}).payload, comps = (payload.project || payload).comps;
  check('配方的疊放層套用到彎臂，未指定者不寫入', comps[1].zlift === 1 && comps[2].zlift === undefined);
}

await testMcpStdio();
report('blocks-agent-mcp');

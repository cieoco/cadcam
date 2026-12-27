// 本機橋接＋MCP：安全反例、讀取、提案狀態、過期、取代、逾時、無套用工具、行程結束。
// 真實 MCP 子程序；「網頁」以 Node 模擬（真瀏覽器流程在 test/browser/ai-proposals.cjs）。
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { check, report } from './_harness.mjs';
import { createLiveBridge } from '../tools/blocks-live.mjs';
import { createWork, addPart, saveWork } from '../tools/blocks-agent-api.mjs';

const server = fileURLToPath(new URL('../tools/blocks-mcp.mjs', import.meta.url));
const sleep = ms => new Promise(done => setTimeout(done, ms));
const http = (port, path, { method = 'GET', headers = {}, body } = {}) => new Promise((done, fail) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, res => {
    const chunks = [];
    res.on('data', c => chunks.push(c));
    res.on('end', () => done({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
  });
  req.on('error', fail);
  req.end(body);
});

/** 模擬一個瀏覽器分頁。 */
async function page(port, token, id, canvas) {
  const abort = new AbortController(), state = { canvas, busy: '', active: false, proposal: null, proposals: [] };
  const post = (path, body) => http(port, `/ai-api/${path}`, { method: 'POST', headers: { 'x-blocks-token': token }, body: JSON.stringify({ tabId: id, ...body }) });
  const res = await fetch(`http://127.0.0.1:${port}/ai-api/events?tab=${id}`, { headers: { 'x-blocks-token': token }, signal: abort.signal });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  (async () => {
    for (let buffer = '';;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      for (let end; (end = buffer.indexOf('\n\n')) >= 0; buffer = buffer.slice(end + 2)) {
        const event = buffer.slice(0, end);
        if (!event.startsWith('data: ')) continue;
        const m = JSON.parse(event.slice(6));
        if (m.type === 'read') await post('canvas', { requestId: m.requestId, ok: !state.busy, reason: state.busy, snapshot: state.canvas, selection: state.selection || [] });
        else { state.active = m.active; state.proposal = m.proposal; if (m.proposal) state.proposals.push(m.proposal.id); }
      }
    }
  })().catch(() => {});
  await sleep(80);
  return Object.assign(state, { post, close: async () => { abort.abort(); await sleep(80); }, decide: (proposalId, status, reason) => post('decision', { proposalId, status, reason }) });
}

// ---- 橋接本身 ----
const bridge = await createLiveBridge({ port: 0, readTimeoutMs: 300 });
const { port } = bridge;
const html = await http(port, '/blocks.html');
const token = html.text.match(/startAiReview\(\{"token":"([0-9a-f]{48})"\}\)/)?.[1];
check('橋接回傳的 blocks.html 插入 AI 面板與隨機權杖', html.status === 200 && !!token);
check('repo 內的 blocks.html 不含任何 AI 程式', !/startAiReview|src="[^"]*ai-review/.test(readFileSync(new URL('../blocks.html', import.meta.url), 'utf8')));
check('只綁 127.0.0.1 並回本機網址', bridge.url === `http://127.0.0.1:${port}/blocks.html`);
check('靜態模組可讀、沒有 CORS 標頭', (await http(port, '/js/blocks/ai-review-ui.js')).status === 200 && !html.headers['access-control-allow-origin']);
check('錯誤 Host 被拒', (await http(port, '/blocks.html', { headers: { Host: `evil.example:${port}` } })).status === 403);
check('跨站 Origin 被拒', (await http(port, '/blocks.html', { headers: { Origin: 'https://evil.example' } })).status === 403);
check('缺權杖的寫入與事件串流被拒', (await http(port, '/ai-api/decision', { method: 'POST', body: '{}' })).status === 401
  && (await http(port, '/ai-api/events?tab=a')).status === 401
  && (await http(port, '/ai-api/focus', { method: 'POST', headers: { 'x-blocks-token': 'x'.repeat(48) }, body: '{}' })).status === 401);
const escapes = ['/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/js/..%2f..%2f..%2fetc%2fpasswd', '/js/%5c..%5c..%5cetc'];
check('路徑跳脫被拒', (await Promise.all(escapes.map(p => http(port, p)))).every(r => r.status === 403 && !r.text.includes('root:')));
const dots = ['/.git/config', '/.mcp.json', '/.github/workflows/jekyll-gh-pages.yml', '/js/%2ehidden'];
check('.git 與點檔被拒', (await Promise.all(dots.map(p => http(port, p)))).every(r => r.status === 403));
check('靜態檔不接受寫入', (await http(port, '/blocks.html', { method: 'PUT', body: 'x' })).status === 405);
const big = await http(port, '/ai-api/canvas', { method: 'POST', headers: { 'x-blocks-token': token }, body: 'x'.repeat(5 * 1024 * 1024) }).catch(() => ({ status: 413 }));
check('過大內容被拒', big.status === 413);
check('沒有分頁時讀取逾時，訊息請使用者開啟網址', (await bridge.requestCanvas()).message.includes('開啟'));
const second = await createLiveBridge({ port, readTimeoutMs: 300 });
check('連接埠被占用時往後找', second.port > port);
await second.close();
await bridge.close();

// ---- MCP 子程序 ----
const proc = spawn(process.execPath, [server], { stdio: ['pipe', 'pipe', 'pipe'] });
const replies = new Map(), bad = [];
let buf = '', stderr = '';
proc.stderr.on('data', d => { stderr += d; });
proc.stdout.setEncoding('utf8');
proc.stdout.on('data', chunk => {
  buf += chunk;
  for (let nl; (nl = buf.indexOf('\n')) >= 0; buf = buf.slice(nl + 1)) {
    let msg;
    try { msg = JSON.parse(buf.slice(0, nl)); } catch { bad.push(buf.slice(0, nl)); continue; }
    if (msg.jsonrpc !== '2.0') bad.push(msg);
    replies.get(msg.id)?.(msg);
  }
});
let seq = 0;
const rpc = (method, params = {}) => new Promise((done, fail) => {
  const id = ++seq, timer = setTimeout(() => fail(new Error(`timeout ${method} ${stderr}`)), 60000);
  replies.set(id, m => { clearTimeout(timer); done(m); });
  proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
});
const tool = async (name, args = {}) => JSON.parse((await rpc('tools/call', { name, arguments: args })).result.content[0].text);

const init = await rpc('initialize');
check('initialize 回傳使用說明', /open_canvas/.test(init.result.instructions) && /read_canvas/.test(init.result.instructions) && /未驗證/.test(init.result.instructions));
const tools = (await rpc('tools/list')).result.tools;
const names = tools.map(t => t.name);
check('新工具齊全', ['open_canvas', 'read_canvas', 'propose_to_canvas', 'proposal_status', 'list_panel_products', 'panel_product', 'set_drawer_open'].every(n => names.includes(n)));
check('沒有任何套用或覆蓋畫布的工具', !names.some(n => /canvas/.test(n) && /apply|save|write|commit|accept|decide/.test(n)) && !names.some(n => /apply_(proposal|canvas)|decide/.test(n)));
const panelHelp = tools.find(t => t.name === 'panel_product').description;
check('板件設定說明由欄位表產生', ['l=內長', 'frameT=櫃板厚', 'toolCount=工具槽數量', 'lengthMm=內長', '預設 120'].every(s => panelHelp.includes(s)));
check('未開畫布時讀取回明確錯誤', (await tool('read_canvas')).code === 'canvas_not_open');

const opened = await tool('open_canvas');
const live = Number(new URL(opened.url).port);
check('open_canvas 回本機網址與連線狀態', opened.ok && opened.connected === false && opened.url.startsWith('http://127.0.0.1:'));
const liveToken = (await http(live, '/blocks.html')).text.match(/"token":"([0-9a-f]+)"/)[1];

// 空白畫布提案。
const blank = saveWork({ workId: createWork({ name: '空白' }).workId }).payload;
const tab1 = await page(live, liveToken, 'tab1', blank);
const draft = await tool('create_work', { name: '抽屜櫃' });
const cabinet = await tool('panel_product', { workId: draft.workId, kind: 'cabinet' });
check('panel_product 新增抽屜櫃', cabinet.ok, cabinet.message);
const invalid = await tool('panel_product', { workId: draft.workId, part: cabinet.part, settings: { l: 9999 } });
check('生成器的錯誤原因原樣回傳', !invalid.ok && invalid.code === 'panel_failed' && !!invalid.message, invalid.message);
check('未知設定鍵被拒', (await tool('panel_product', { workId: draft.workId, part: cabinet.part, settings: { width: 1 } })).code === 'unknown_setting');
const parts = (await tool('list_panel_products', { workId: draft.workId })).inWork;
const drawer = parts.find(p => p.drawer);
check('set_drawer_open 調整開度', (await tool('set_drawer_open', { workId: draft.workId, part: drawer.part, open: 25 })).parts.some(p => p.drawer?.openMm === 25));
const organizer = await tool('create_work', { name: '整理盒' });
const made = await tool('panel_product', { workId: organizer.workId, kind: 'organizer', settings: { lengthMm: 150 } });
check('整理盒可新增並整組修改', made.ok && (await tool('panel_product', { workId: organizer.workId, part: made.part, settings: { widthMm: 100 } })).parts[0].settings.widthMm === 100, made.message);

const first = await tool('propose_to_canvas', { workId: draft.workId, title: '抽屜櫃', reason: '收納用' });
check('空白畫布可用 create_work 提案', first.ok && first.changes.some(c => /新增 抽屜櫃/.test(c)) && first.check.applicable, JSON.stringify(first));
check('檢查含固定未驗證項目與預設刀徑', first.check.unverified.join() === '實物配合,承載,磨耗' && first.check.cncDiameterMm === 3.175, JSON.stringify(first.check));
const coarse = await tool('check_work', { workId: draft.workId, cncDiameterMm: 25 });
check('check_work 依指定刀徑寫出每片不可行原因', coarse.machining.cnc.toolDiameterMm === 25 && coarse.machining.cnc.warnings.length >= 10 && coarse.machining.cnc.warnings.every(w => w.includes('刀徑')) && coarse.machining.ok === true, JSON.stringify(coarse.machining.cnc.warnings.slice(0, 3)));
await sleep(100);
check('提案送到畫面', tab1.proposal?.id === first.proposalId);
check('狀態 waiting', (await tool('proposal_status', { proposalId: first.proposalId })).status === 'waiting');

await tab1.close();
const tab2 = await page(live, liveToken, 'tab2', blank);
check('重新整理後未決定的提案再出現', tab2.proposal?.id === first.proposalId);
const tab3 = await page(live, liveToken, 'tab3', blank);
check('多分頁以最近連上者為準', tab3.proposal?.id === first.proposalId && tab2.active === false && tab2.proposal === null);
await tab2.post('focus', {});
await sleep(80);
check('有操作的分頁接手', tab2.proposal?.id === first.proposalId && tab3.active === false);
check('非使用中分頁不能決定', (await tab3.decide(first.proposalId, 'rejected')).status === 409);
await tab3.close();

const next = await tool('propose_to_canvas', { workId: draft.workId, title: '抽屜櫃二' });
check('新提案取代未決定的舊提案', next.ok && (await tool('proposal_status', { proposalId: first.proposalId })).status === 'superseded');
const waiting = tool('proposal_status', { proposalId: next.proposalId, waitSeconds: 30 });
await sleep(200);
await tab2.decide(next.proposalId, 'rejected', '抽屜太淺');
const rejected = await waiting;
check('waitSeconds 等到退回並讀到原因', rejected.status === 'rejected' && rejected.userReason === '抽屜太淺');

// 已有作品。
const base = createWork({ name: '手臂' }).workId;
addPart({ workId: base, design: '手臂', id: '板', name: '左側板', kind: 'plate', cols: 8, rows: 4, ground: true });
tab2.canvas = saveWork({ workId: base }).payload.project || saveWork({ workId: base }).payload;
const boardId = tab2.canvas.comps[0].id;
tab2.selection = [boardId];
const read = await tool('read_canvas');
check('read_canvas 回 workId、摘要與選取零件', read.ok && read.summary.designs.length === 1 && read.selected[0]?.name === '左側板', JSON.stringify(read));
check('沒改就不能提案', (await tool('propose_to_canvas', { workId: read.workId, title: '沒改' })).code === 'no_change');
check('畫布有作品時空白草稿不能提案', (await tool('propose_to_canvas', { workId: draft.workId, title: '蓋掉' })).code === 'read_canvas_first');
check('load_work 的會話不能提案', (await tool('propose_to_canvas', { workId: (await tool('load_work', { json: tab2.canvas })).workId, title: '載入' })).code === 'read_canvas_first');
check('過長標題被拒', (await tool('propose_to_canvas', { workId: read.workId, title: '長'.repeat(81) })).code === 'text_too_long');

// 互撞：兩片板放在同一位置。
for (const design of ['板甲', '板乙']) {
  await tool('add_part', { workId: read.workId, design, kind: 'plate', cols: 8, rows: 4, ground: true });
  await tool('place_design', { workId: read.workId, design, plane: 'xy' });
}
const clash = await tool('propose_to_canvas', { workId: read.workId, title: '互撞' });
check('材料互撞的提案可預覽但標為不可套用', clash.ok && !clash.check.applicable && clash.check.errors.length > 0, JSON.stringify(clash.check));

const changed = structuredClone(tab2.canvas);
changed.params.theta = 33;
tab2.canvas = changed;
await tool('add_part', { workId: read.workId, design: '手臂', kind: 'bar', holes: 4 });
check('只改播放角度不算過期', (await tool('propose_to_canvas', { workId: read.workId, title: '加桿' })).ok);
tab2.canvas = structuredClone(changed);
tab2.canvas.comps[0].color = '#123456';
const stale = await tool('propose_to_canvas', { workId: read.workId, title: '過期' });
check('使用者中途改過：送出時回過期', stale.code === 'stale_canvas');
const reread = await tool('read_canvas');
await tool('add_part', { workId: reread.workId, design: '手臂', kind: 'bar', holes: 5 });
const last = await tool('propose_to_canvas', { workId: reread.workId, title: '加桿' });
await sleep(80);
await tab2.decide(last.proposalId, 'stale');
check('頁面回報過期後狀態為 stale', (await tool('proposal_status', { proposalId: last.proposalId })).status === 'stale');

// 使用者作品原本就有未接好的零件：無關的提案不可因此被擋，新增的錯誤仍要擋。
const loose = createWork({ name: '未完成' }).workId;
addPart({ workId: loose, design: '未完成', kind: 'plate', cols: 8, rows: 4, ground: true });
addPart({ workId: loose, design: '未完成', kind: 'bar', holes: 6, origin: { x: 200, y: 0 } });
tab2.canvas = saveWork({ workId: loose }).payload.project || saveWork({ workId: loose }).payload;
const looseRead = await tool('read_canvas');
await tool('panel_product', { workId: looseRead.workId, kind: 'cabinet', settings: {} });
const beside = await tool('propose_to_canvas', { workId: looseRead.workId, title: '另加抽屜櫃' });
check('原本就有的問題只提醒、不擋無關提案', beside.ok && beside.check.applicable && beside.check.warnings.some(w => w.startsWith('原本就有：')), JSON.stringify(beside.check || beside));
check('沒接上組立的設計要說明未檢查', beside.check.warnings.some(w => w.startsWith('沒接上組立，未檢查互撞：')), JSON.stringify(beside.check.warnings));
const again = await tool('read_canvas');
for (const design of ['板丙', '板丁']) {
  await tool('add_part', { workId: again.workId, design, kind: 'plate', cols: 8, rows: 4, ground: true });
  await tool('place_design', { workId: again.workId, design, plane: 'xy' });
}
const worse = await tool('propose_to_canvas', { workId: again.workId, title: '互撞' });
check('有零散桿件時，提案新增的互撞仍然不可套用', worse.ok && !worse.check.applicable, JSON.stringify(worse.check || worse));

// 兩個都還沒進組立的設計：座標重疊不算互撞。
const apart = createWork({ name: '各自獨立' }).workId;
for (const design of ['甲', '乙']) addPart({ workId: apart, design, kind: 'plate', cols: 8, rows: 4, ground: true });
const apartCheck = (await tool('check_work', { workId: (await tool('load_work', { json: saveWork({ workId: apart }).payload })).workId, checkExport: false })).material;
check('未進組立的設計逐個檢查，不互相誤判', apartCheck.checked && apartCheck.status === 'pass' && !apartCheck.notChecked.length, JSON.stringify(apartCheck));

// 設計數超過上限會在存檔時遺失，不能當成可套用。
const many = await tool('read_canvas');
await tool('panel_product', { workId: many.workId, kind: 'cabinet', settings: {} });
// 櫃體按組計算，另加 17 個獨立設計才確定超過 16 件上限。
for (const design of Array.from({length:17},(_,i)=>'獨立板'+i)) await tool('add_part', { workId: many.workId, design, kind: 'plate', cols: 4, rows: 4, ground: true });
const over = await tool('propose_to_canvas', { workId: many.workId, title: '太多設計' });
check('設計數超過上限時不可套用並說明', !(over.ok && over.check.applicable) && /上限/.test(JSON.stringify(over)), JSON.stringify(over).slice(0, 400));

tab2.busy = '組立預覽進行中';
const busy = await tool('read_canvas');
check('畫面忙碌時回原因', busy.code === 'canvas_busy' && busy.message === '組立預覽進行中');
await tab2.close();
const started = Date.now(), gone = await tool('read_canvas');
check('沒有分頁：約 5 秒後回明確錯誤', gone.code === 'canvas_timeout' && Date.now() - started >= 4500 && gone.message.includes('開啟'));
check('stdout 只有 JSON-RPC', bad.length === 0, JSON.stringify(bad.slice(0, 2)));

// 有等待中的提案與連線時關閉 stdin：行程要結束、連接埠要釋放。
await page(live, liveToken, 'tab4', blank);
const exited = new Promise(done => proc.on('exit', done));
proc.stdin.end();
const code = await Promise.race([exited, sleep(10000).then(() => 'hung')]);
if (code === 'hung') proc.kill();
check('stdin 關閉後行程結束', code === 0, String(code));
check('橋接連接埠已關閉', await http(live, '/blocks.html').then(() => false, () => true));
report('blocks-live');
process.exit(0);

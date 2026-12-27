/**
 * blocks-live — 本機橋接（SDD-AI-LIVE-PROPOSALS）。只綁 127.0.0.1。
 *   靜態檔：repo 內檔案；回傳 blocks.html 時插入 AI 面板。
 *   GET  /ai-api/events?tab=ID   事件串流（需權杖標頭）
 *   POST /ai-api/canvas          頁面回傳目前作品
 *   POST /ai-api/decision        頁面回報 applied／rejected／stale（套用只發生在頁面）
 *   POST /ai-api/focus           此分頁剛有操作
 * 這裡沒有任何修改使用者作品的路徑。
 */
import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, relative, resolve, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.stl': 'model/stl', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm' };
const MAX_BODY = 4 * 1024 * 1024;
export const NOT_CONNECTED = '沒有畫面回應。請先開啟 open_canvas 回傳的網址，再試一次。';

export async function createLiveBridge({ root = ROOT, port = 8791, tries = 30, readTimeoutMs = 5000 } = {}) {
  const base = await realpath(root), token = randomBytes(24).toString('hex');
  const tabs = new Map();        // tabId → {res, seen}
  const reads = new Map();       // requestId → {done, timer, tab}
  const proposals = new Map();   // id → record
  const waiters = new Set();
  let seq = 0, order = 0, current = null, actualPort = 0;

  const active = () => [...tabs.entries()].sort((a, b) => b[1].seen - a[1].seen)[0]?.[0] || null;
  const push = (id, message) => tabs.get(id)?.res.write(`data: ${JSON.stringify(message)}\n\n`);
  const pending = () => {
    const p = proposals.get(current);
    return p?.status === 'waiting' ? { id: p.id, title: p.title, reason: p.reason, base: p.base, work: p.work, check: p.check } : null;
  };
  function broadcast() {
    const id = active();
    for (const tab of tabs.keys()) push(tab, { type: 'state', active: tab === id, proposal: tab === id ? pending() : null });
    for (const [requestId, read] of reads) if (id && read.tab !== id) { read.tab = id; push(id, { type: 'read', requestId }); }
  }
  function touch(id) {
    const tab = tabs.get(id);
    if (!tab) return;
    const was = active();
    tab.seen = ++order;
    if (was !== id) broadcast();
  }
  const report = id => {
    const p = proposals.get(id);
    return p ? { ok: true, proposalId: id, status: p.status, ...(p.userReason ? { userReason: p.userReason } : {}), connected: tabs.size > 0 } : { ok: false, code: 'proposal_not_found', message: `找不到提案 ${id}。` };
  };
  const wake = () => { for (const w of [...waiters]) w(); };

  function events(req, res, id) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    tabs.get(id)?.res.end();
    const tab = { res, seen: ++order };
    tabs.set(id, tab);
    const ping = setInterval(() => res.write(': ping\n\n'), 15000);
    res.on('close', () => {
      clearInterval(ping);
      if (tabs.get(id) !== tab) return;
      tabs.delete(id);
      broadcast();
    });
    broadcast();
  }

  function receive(path, body) {
    const { tabId } = body;
    if (!tabs.has(tabId)) return [409, { ok: false, code: 'unknown_tab' }];
    if (path === 'focus') { touch(tabId); return [200, { ok: true }]; }
    if (path === 'canvas') {
      const read = reads.get(body.requestId);
      if (!read || tabId !== active()) return [409, { ok: false, code: 'not_requested' }];
      read.done(body.ok ? { ok: true, snapshot: body.snapshot, selection: Array.isArray(body.selection) ? body.selection : [] }
        : { ok: false, code: 'canvas_busy', message: String(body.reason || '畫面目前無法取得作品。') });
      return [200, { ok: true }];
    }
    if (path === 'decision') {
      const p = proposals.get(body.proposalId);
      if (!p || !['applied', 'rejected', 'stale'].includes(body.status)) return [400, { ok: false, code: 'invalid_decision' }];
      // applied 是頁面已經做完的事實，即使同時被新提案取代也照實記錄。
      if (body.status !== 'applied' && (p.status !== 'waiting' || tabId !== active())) return [409, { ok: false, code: 'not_waiting', status: p.status }];
      p.status = body.status;
      if (body.status === 'rejected' && body.reason) p.userReason = String(body.reason).slice(0, 300);
      wake();
      return [200, { ok: true, status: p.status }];
    }
    return [404, { ok: false }];
  }

  async function serveFile(res, pathname) {
    let parts;
    try { parts = pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { return send(res, 400, 'bad path'); }
    if (!parts.length) parts = ['blocks.html'];
    if (parts.some(p => p.startsWith('.') || /[\\/\0:]/.test(p))) return send(res, 403, 'forbidden');
    try {
      const file = await realpath(resolve(base, ...parts)), rel = relative(base, file);
      if (isAbsolute(rel) || rel.split(sep).some(p => p.startsWith('.'))) return send(res, 403, 'forbidden');
      if (!(await stat(file)).isFile()) return send(res, 404, 'not found');
      let data = await readFile(file);
      if (rel === 'blocks.html') {
        const tag = `<script type="module">import {startAiReview} from './js/blocks/ai-review-ui.js';startAiReview(${JSON.stringify({ token })});</script>\n`;
        const html = data.toString('utf8'), at = html.lastIndexOf('</body>');
        data = Buffer.from(at < 0 ? html + tag : html.slice(0, at) + tag + html.slice(at));
      }
      send(res, 200, data, TYPES[extname(file).toLowerCase()] || 'application/octet-stream');
    } catch { send(res, 404, 'not found'); }
  }
  function send(res, status, body, type = 'text/plain; charset=utf-8') {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "frame-ancestors 'self'", 'Referrer-Policy': 'no-referrer' });
    res.end(body);
  }
  const json = (res, status, body) => send(res, status, JSON.stringify(body), TYPES['.json']);
  const authorised = req => {
    const given = Buffer.from(String(req.headers['x-blocks-token'] || '')), want = Buffer.from(token);
    return given.length === want.length && timingSafeEqual(given, want);
  };

  const server = createServer((req, res) => {
    const host = req.headers.host, origin = req.headers.origin;
    if (host !== `127.0.0.1:${actualPort}` && host !== `localhost:${actualPort}`) return send(res, 403, 'bad host');
    if (origin !== undefined && origin !== `http://${host}`) return send(res, 403, 'bad origin');
    const [pathname, query = ''] = String(req.url).split('?');
    if (!pathname.startsWith('/ai-api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
      return void serveFile(res, pathname);
    }
    if (!authorised(req)) return json(res, 401, { ok: false, code: 'bad_token' });
    const path = pathname.slice('/ai-api/'.length);
    if (req.method === 'GET' && path === 'events') {
      const id = new URLSearchParams(query).get('tab') || '';
      return /^[\w-]{1,64}$/.test(id) ? events(req, res, id) : json(res, 400, { ok: false, code: 'bad_tab' });
    }
    if (req.method !== 'POST') return json(res, 405, { ok: false });
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= MAX_BODY) return void chunks.push(chunk);
      if (!res.writableEnded) json(res, 413, { ok: false, code: 'too_large' });
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { ok: false, code: 'bad_json' }); }
      json(res, ...receive(path, body || {}));
    });
  });

  for (let i = 0; ; i++) {
    try {
      await new Promise((done, failed) => {
        server.once('error', failed);
        server.listen(port ? port + i : 0, '127.0.0.1', () => { server.off('error', failed); done(); });
      });
      break;
    } catch (error) {
      server.removeAllListeners('listening');
      if (error.code !== 'EADDRINUSE' && error.code !== 'EACCES' || i >= tries) throw error;
    }
  }
  actualPort = server.address().port;

  return {
    port: actualPort,
    url: `http://127.0.0.1:${actualPort}/blocks.html`,
    connected: () => tabs.size > 0,
    requestCanvas() {
      return new Promise(resolveRead => {
        const requestId = `read_${++seq}`;
        const done = result => { clearTimeout(read.timer); reads.delete(requestId); resolveRead(result); };
        const read = { done, tab: active(), timer: setTimeout(() => done({ ok: false, code: 'canvas_timeout', message: NOT_CONNECTED }), readTimeoutMs) };
        reads.set(requestId, read);
        if (read.tab) push(read.tab, { type: 'read', requestId });
      });
    },
    propose({ title, reason, base: baseWork, work, check }) {
      const old = proposals.get(current);
      if (old?.status === 'waiting') old.status = 'superseded';
      const id = `ai_${++seq}_${randomBytes(3).toString('hex')}`;
      proposals.set(id, { id, title, reason, base: baseWork, work, check, status: 'waiting' });
      current = id;
      broadcast();
      wake();
      return id;
    },
    status(id, waitMs = 0) {
      if (proposals.get(id)?.status !== 'waiting' || !(waitMs > 0)) return Promise.resolve(report(id));
      return new Promise(done => {
        const finish = force => {
          if (!force && proposals.get(id).status === 'waiting') return;
          clearTimeout(timer); waiters.delete(finish); done(report(id));
        };
        const timer = setTimeout(() => finish(true), waitMs);
        waiters.add(finish);
      });
    },
    async close() {
      for (const read of [...reads.values()]) read.done({ ok: false, code: 'canvas_closed', message: '畫布已關閉。' });
      for (const w of [...waiters]) w(true);
      server.closeAllConnections();
      await new Promise(done => server.close(done));
    }
  };
}

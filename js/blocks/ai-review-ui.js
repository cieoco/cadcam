/**
 * blocks / ai-review-ui
 *
 * AI 提案面板（SDD-AI-LIVE-PROPOSALS）。只由本機橋接伺服器插入 blocks.html，公開網站不載入。
 * 這裡是唯一的套用入口：使用者按下「套用」後，頁面重新正規化、核對基準，再走 applySnapshot（一筆復原）。
 * AI 傳來的文字一律用 textContent。
 */
import {diffWorks, workKey, changedMembers} from './work-diff.js';

// 手機版面：面板收在頂端列，使用者點開才蓋到畫面下方。
const NARROW = '(max-width:700px),(max-width:1099px) and (max-height:500px)';
const CSS = `
#aiReview{position:fixed;z-index:60;right:8px;top:76px;width:300px;max-height:calc(100dvh - 88px);display:flex;flex-direction:column;background:var(--s1);color:var(--t1);border:1px solid var(--ac);border-radius:var(--r);box-shadow:0 8px 24px #18324b33;font-size:14px;line-height:1.55}
#aiReview button{min-height:44px;min-width:44px;font:inherit;border:1px solid var(--l1);background:var(--s1);color:inherit;border-radius:var(--r);padding:6px 12px;cursor:pointer}
#aiReview button:disabled{opacity:.45;cursor:default}
#aiReview button[aria-pressed=true]{background:var(--s2);border-color:var(--ac);font-weight:800}
#aiReview button.primary{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:800}
#aiReview .ai-head{border:0;border-radius:inherit;font-weight:800;text-align:left;flex:none}
#aiReview:not(.open){width:auto;border-radius:var(--r)}
#aiReview .ai-body{overflow:auto;overscroll-behavior:contain;padding:0 12px 8px;min-height:0}
#aiReview h2{font-size:16px;margin:0 0 6px;overflow-wrap:anywhere}
#aiReview h3{font-size:13px;margin:10px 0 2px;color:var(--t2)}
#aiReview p{margin:4px 0;overflow-wrap:anywhere;white-space:pre-wrap}
#aiReview ul{margin:2px 0;padding-left:18px;overflow-wrap:anywhere}
#aiReview summary{min-height:44px;display:flex;align-items:center;cursor:pointer}
#aiReview .ai-bad{color:var(--bd)}#aiReview .ai-warn{color:var(--wn)}
#aiReview .ai-row{display:flex;gap:8px;margin:8px 0}#aiReview .ai-row>*{flex:1}
#aiReview .ai-foot{flex:none;padding:0 12px;border-top:1px solid var(--l1)}
#aiReview input{box-sizing:border-box;width:100%;min-height:44px;font-size:16px}
@media ${NARROW}{
 #aiReview{top:6px;right:80px;max-width:calc(100vw - 220px);font-size:12px;line-height:1.3}
 #aiReview.open{max-width:none;font-size:14px;line-height:1.55}
 #aiReview.open{top:auto;left:8px;right:8px;width:auto;bottom:calc(8px + env(safe-area-inset-bottom));max-height:56dvh}
 #aiReview.previewing .ai-body{max-height:88px}
}`;

export async function startAiReview({ token }) {
  const host = window.blocks?.host;
  if (!host) return;
  await host.ready;
  const tab = crypto.randomUUID();
  let connected = false, active = true, expired = false, open = false, proposal = null, previewing = false, rejecting = false, note = '', wasIn3D = false;

  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  const root = document.createElement('section');
  root.id = 'aiReview';
  root.setAttribute('aria-label', 'AI 提案');
  document.body.append(root);

  const post = async (path, body) => {
    const res = await fetch(`/ai-api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-blocks-token': token }, body: JSON.stringify({ tabId: tab, ...body }) });
    return res.json();
  };
  const unsent = new Map();   // 斷線時先記著，重連後補送
  const report = (status, reason) => {
    const body = { proposalId: proposal.id, status, reason };
    unsent.set(body.proposalId, body);
    return post('decision', body).then(() => unsent.delete(body.proposalId)).catch(() => {});
  };
  const clone = v => structuredClone(v);
  const keyNow = () => workKey(host.norm(host.work()));

  async function endPreview() {
    if (!previewing) return;
    previewing = false;
    await host.preview(null);
    if (!wasIn3D) await host.set3D(false);
  }
  async function showProposal() {
    const busy = host.busy();
    if (busy) { note = busy; return render(); }
    const next = proposal.next, params = clone(next.params || {});
    const known = new Set((next.modules || []).map(m => m.id));
    // 沒放入組立的設計只要有變動，預覽也要看得到。
    const members = next.assemblyMembers && [...new Set([...next.assemblyMembers, ...changedMembers(proposal.before, next)])].filter(id => id === '#root' || known.has(id));
    wasIn3D = host.is3D();
    previewing = true;
    let shown = false;
    try {
      shown = await host.preview({ comps: clone(next.comps), modules: clone(next.modules || []), params, topo: { params, assemblyMembers: members }, fabrication: clone(next.fabrication) });
    } catch (e) { console.warn('AI 提案預覽失敗', e); }
    if (!shown) { await endPreview(); note = '這份提案目前無法顯示 3D 預覽（姿態解不出來或材料資料不足）。'; }
    else note = wasIn3D ? '' : '以 3D 預覽顯示提案（設計畫布不畫候選）。';
    render();
    fit();
  }
  /** 把提案框在面板沒蓋到的畫面裡（手機面板在下方）。 */
  function fit() {
    const view = document.getElementById('view3d');
    if (!previewing || !view) return;
    const covered = matchMedia(NARROW).matches && open ? view.getBoundingClientRect().bottom - root.getBoundingClientRect().top : 0;
    host.fit(Math.max(0, covered));
  }

  async function receive(incoming) {
    const before = await host.load(clone(incoming.base)), next = await host.load(clone(incoming.work));
    proposal = { ...incoming, status: 'waiting', before: before.norm, next: next.norm };
    open = !matchMedia(NARROW).matches; rejecting = false; note = '';
    if (!before.norm || !next.norm) {
      proposal.changes = [];
      proposal.check = { ...proposal.check, applicable: false, errors: [`提案資料無法讀取：${before.error || next.error}`] };
    } else {
      proposal.baseKey = workKey(before.norm);
      proposal.changes = diffWorks(before.norm, next.norm);
    }
  }
  function expire() {
    if (proposal?.status !== 'waiting' || !proposal.baseKey || host.busy() || keyNow() === proposal.baseKey) return false;
    proposal.status = 'stale';
    report('stale');
    endPreview().then(render);
    return true;
  }

  async function apply() {
    const target = proposal;
    if (target?.status !== 'waiting' || !target.check.applicable || target.working) return;
    const busy = host.busy();
    if (busy || !connected) { note = busy || '與 AI 的連線中斷，暫時不能套用。'; return render(); }
    target.working = true;
    try {
      const { norm, error } = await host.load(clone(target.work));   // 按下時重新正規化
      if (!norm) { note = `提案資料無法讀取：${error}`; return; }
      await endPreview();
      if (proposal !== target || target.status !== 'waiting' || expire()) return;
      const current = host.work();
      for (const key of ['projectName', 'rootDesignName']) if (current[key]) norm[key] = current[key];
      if (!host.apply(norm)) { note = '已保留原孔位，沒有套用。'; return; }
      target.status = 'applied';
      note = '';
      report('applied');
    } catch (e) {
      console.error(e);
      note = `沒有套用：${e.message}`;
    } finally { target.working = false; render(); }
  }
  async function reject(reason) {
    if (proposal?.status !== 'waiting') return;
    await endPreview();
    proposal.status = 'rejected';
    report('rejected', reason);
    rejecting = false;
    render();
  }

  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const button = (label, click, cls) => {
    const b = el('button', label, cls);
    b.type = 'button';
    b.addEventListener('click', click);
    return b;
  };
  const list = (rows, cls, limit) => {
    const box = el('div', undefined, cls), ul = el('ul');
    for (const row of rows.slice(0, limit)) ul.append(el('li', row));
    box.append(ul);
    if (rows.length > limit) {
      const more = el('details'), rest = el('ul');
      for (const row of rows.slice(limit)) rest.append(el('li', row));
      more.append(el('summary', `其餘 ${rows.length - limit} 項`), rest);
      box.append(more);
    }
    return box;
  };

  function render() {
    const waiting = active && proposal?.status === 'waiting';
    const expanded = open && (!active || !!proposal);
    const state = expired ? 'AI 未連線（請重新整理）' : !connected ? 'AI 未連線' : !active ? 'AI：另一個分頁使用中' : waiting ? 'AI 提案待決定' : 'AI 已連線';
    const head = button(state + (proposal || !active ? expanded ? ' ▾' : ' ▴' : ''), () => { open = !open; render(); fit(); }, 'ai-head');
    head.setAttribute('aria-expanded', String(expanded));
    head.dataset.aiHead = '';
    root.className = expanded ? previewing ? 'open previewing' : 'open' : '';
    root.replaceChildren(head);
    if (!expanded) return;
    const body = el('div', undefined, 'ai-body'), foot = el('div', undefined, 'ai-foot');
    root.append(body);
    if (!active) { body.append(el('p', '提案顯示在最近使用的分頁。點一下這裡，就改用這個分頁。')); return; }
    const p = proposal, check = p.check;
    body.append(el('h2', String(p.title).slice(0, 80)));
    if (p.reason) body.append(el('h3', 'AI 說明（由 AI 撰寫，未經軟體核對）'), el('p', String(p.reason).slice(0, 600)));
    body.append(el('h3', '改了什麼'), list(p.changes, 'ai-changes', 12));
    body.append(el('h3', '軟體檢查'));
    if (check.errors.length) body.append(el('p', '不可套用：', 'ai-bad'), list(check.errors, 'ai-bad', 4));
    else body.append(el('p', '可套用（幾何與材料檢查未發現錯誤）'));
    if (check.warnings.length) body.append(el('p', `提醒（加工以刀徑 ${check.cncDiameterMm} mm 檢查）：`, 'ai-warn'), list(check.warnings, 'ai-warn', 3));
    body.append(el('p', `未驗證：${check.unverified.join('、')}。`));
    if (note) { const n = el('p', note); n.setAttribute('role', 'status'); body.append(n); }
    root.append(foot);
    if (p.status !== 'waiting') {
      const text = { applied: '已套用。按「復原」可一步還原。', rejected: '已退回，AI 會收到。', stale: '已過期：出發後作品改過了，不能套用。請 AI 重新讀取。' }[p.status];
      const status = el('p', text, p.status === 'stale' ? 'ai-bad' : '');
      status.dataset.aiResult = p.status;
      const row = el('div', undefined, 'ai-row');
      row.append(button('關閉', () => { proposal = null; note = ''; render(); }));
      foot.append(status, row);
      return;
    }
    const toggle = el('div', undefined, 'ai-row');
    for (const [label, on] of [['目前', false], ['提案', true]]) {
      const b = button(label, async () => { if (on === previewing) return; if (on) await showProposal(); else { await endPreview(); note = ''; render(); } });
      b.setAttribute('aria-pressed', String(on === previewing));
      b.disabled = on && !p.next;
      toggle.append(b);
    }
    const actions = el('div', undefined, 'ai-row');
    if (rejecting) {
      const input = el('input');
      input.maxLength = 300;
      input.placeholder = '退回原因（可不填）';
      input.setAttribute('aria-label', '退回原因');
      actions.append(button('取消', () => { rejecting = false; render(); }), button('確定退回', () => reject(input.value.trim()), 'primary'));
      foot.append(input, actions);
      input.focus();
      return;
    }
    const yes = button('套用', apply, 'primary');
    yes.disabled = !check.applicable;
    actions.append(yes, button('退回', () => { rejecting = true; render(); }));
    foot.append(toggle, actions);
  }

  async function handle(message) {
    if (message.type === 'read') {
      const reason = host.busy();
      await post('canvas', reason ? { requestId: message.requestId, ok: false, reason }
        : { requestId: message.requestId, ok: true, snapshot: host.work(), selection: host.selection() });
      return;
    }
    if (message.type !== 'state') return;
    active = message.active;
    const incoming = message.proposal;
    if (!active) { await endPreview(); proposal = null; open = !matchMedia(NARROW).matches; }
    else if (incoming && incoming.id !== proposal?.id) { await endPreview(); await receive(incoming); expire(); }
    else if (!incoming && proposal?.status === 'waiting') { await endPreview(); proposal = null; }
    render();
  }

  // 有操作的分頁接手。
  for (const type of ['pointerdown', 'keydown', 'focus']) window.addEventListener(type, () => { if (!active && connected) post('focus', {}).catch(() => {}); }, true);
  setInterval(() => {
    // 別的流程取消了候選（例如復原、開檔），按鈕狀態要跟上。
    if (previewing && !host.previewing()) { previewing = false; if (!wasIn3D) host.set3D(false); render(); }
    try { if (active && expire()) render(); } catch (e) { console.warn(e); }
  }, 600);

  render();
  let queue = Promise.resolve();
  for (;;) {
    try {
      const res = await fetch(`/ai-api/events?tab=${tab}`, { headers: { 'x-blocks-token': token }, cache: 'no-store' });
      if (res.status === 401) { expired = true; connected = false; render(); return; }
      if (!res.ok) throw new Error(String(res.status));
      connected = true;
      for (const body of unsent.values()) post('decision', body).then(() => unsent.delete(body.proposalId)).catch(() => {});
      render();
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let buffer = '';;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        for (let end; (end = buffer.indexOf('\n\n')) >= 0; buffer = buffer.slice(end + 2)) {
          const event = buffer.slice(0, end);
          if (event.startsWith('data: ')) { const message = JSON.parse(event.slice(6)); queue = queue.then(() => handle(message)).catch(e => console.error(e)); }
        }
      }
    } catch (_) { /* 橋接暫時不在：稍後重連 */ }
    connected = false;
    render();
    await new Promise(done => setTimeout(done, 1500));
  }
}

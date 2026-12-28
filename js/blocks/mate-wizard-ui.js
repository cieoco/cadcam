import {assemblyWork} from './assembly-membership.js';
import {fastenerPanel} from './fastener-panel.js';
import {closedAssemblies, closedAssemblyIds} from './assembly-view.js';
import { faceBracketStatus } from './face-bracket-extras.js';
/**
 * blocks / mate-wizard-ui
 *
 * 組立台的「接合精靈」（SDD-MATE-FACES §5.2，M4）：手機與電腦同一套，取代預設的接口面板；工程面板收進「進階」。
 * 結構清單（#mateTree）→ 選一個機構 → 選承接面（卡片或 3D 裡亮起的面）→ 預覽（換接法、微調、看干涉）→ 接上／取消。
 * 資料全部走 mate-connect.js（mateTargets／mateConnect／mateAdjust／mateStyles／setMateStyle）。
 * 預覽的候選作品不寫進 S（沒有復原紀錄、不存檔）：由 app.js 的 setCandidate 持有獨立場景；
 * 接上時才經 bench-ui 的 commit（一筆復原，與工程面板同一條重建流程）。
 * bench-ui 把它需要的內部放在 h（見 createBench 結尾）；這裡不碰 3D 與 S 以外的全域。
 */
import { S } from './state.js';
import { validateSupports } from './support-validation.js';
import { assemblyRoles, setAssemblyRoot } from './assembly-roles.js';
import { mateTargets, mateConnect, mateAdjust, mateOfMount, mateStyle, mateStyles, setMateStyle } from './mate-connect.js?v=20261007_8_final';


const KIND = t => t.kind === 'bolt' ? '平貼對鎖' : '角碼直角';
const ADJ = { 'slide-': '◀ 沿邊移 5 mm', 'slide+': '沿邊移 5 mm ▶', side: '換邊', reverse: '掉頭' };
const DONE = { 'slide-': '已沿邊往起點移 5 mm', 'slide+': '已沿邊往終點移 5 mm', side: '已換到宿主的另一邊', reverse: '已掉頭（前後反過來）' };
const NO_SLIDE = '已經滑到邊的盡頭了';

export function createMateWizard(h) {
  const { el, st, deps } = h;
  let adv = false;
  // 統一使用精靈，不再沿用舊工程模式偏好。
  const body = () => document.body && document.body.classList;
  body()?.toggle('mate-wizard', !adv);
  let pv = null;   // 預覽：{ childId, mateId, host, name, refs, cand:{comps,modules}, hits, rev }
  let inlinePanel = null;
  let cache = { key: '', targets: new Map(), styles: new Map() };
  let treeSig = '', panelSig = '', panelAt = '';
  const seenBoxes = new Set();         // 盒子的牆板預設收合一次；使用者展開後不再收回。
  const collapsedBranches = new Set(); // 僅收合清單，不改作品、3D 可見性或組立成員。
  const liveLine = el('details', 'mate-live'); liveLine.id = 'mateLive';   // 摘要與檢查細節共用一個入口。
  const liveSummary=el('summary'),liveMessage=el('div','mate-live-message');
  liveSummary.setAttribute('aria-live','polite');liveLine.appendChild(liveSummary);liveLine.appendChild(liveMessage);
  const sel = () => assemblyWork(S.comps,S.modules,S.topo).modules.find(m=>m.id===st.selected) || null;
  const params = () => S.topo.params;
  const opts = () => ({ joint: S.fabrication?.joint });
  const hostsOthers = m => S.modules.some(x => x && x.mount && x.mount.to && x.mount.to.module === m.id);
  const state = () => pv ? 'preview' : !sel() ? 'idle' : sel().mount ? 'mounted' : 'pick';
  const stale = () => !!pv && (S.comps !== pv.refs.comps || S.modules !== pv.refs.modules);   // 預覽期間作品被復原／讀檔／刪除換掉了

  // ---------------------------------------------------------------- 資料（同一份作品只算一次）
  function fresh() {
    const key = JSON.stringify(S.modules.map(m => [m.id, m.name, m.mount || 0, m.mates || 0]));
    if (cache.key !== key) cache = { key, targets: new Map(), styles: new Map() };
  }
  function targetsOf(id) {
    fresh();
    if (!cache.targets.has(id)) cache.targets.set(id, mateTargets(S.comps, S.modules, id, params()));
    return cache.targets.get(id).filter(t=>assemblyWork(S.comps,S.modules,S.topo).modules.some(m=>m.id===t.module)&&!closedAssemblyIds(S.modules).has(t.module));
  }
  const okTargets = id => targetsOf(id).filter(t => t.ok);
  function stylesOf(id) {
    fresh();
    if (!cache.styles.has(id)) cache.styles.set(id, mateStyles(S.comps, S.modules, id, params(), opts()));
    return cache.styles.get(id);
  }
  const offsetOf = (modules, id) => { const m = modules.find(x => x.id === id); return (m && m.mount && m.mount.orient && m.mount.orient.offsetMm) || 0; };
  // 這個微調現在能不能做（滑到頭也算不能）；{ ok, reason? }。
  function canAdj(comps, modules, id, act) {
    const r = mateAdjust(comps, modules, id, act, params(), opts());   // M5a：滑到別人的位置會被擋下並說是誰
    if (!r.ok) return { ok: false, reason: r.reason || '這個動作現在不能用' };
    if ((act === 'slide+' || act === 'slide-') && offsetOf(r.modules, id) === offsetOf(modules, id)) return { ok: false, reason: NO_SLIDE };
    return { ok: true, r };
  }

  // ---------------------------------------------------------------- 預覽
  function setCand(comps, modules) {
    pv.cand = deps.setCandidate({ comps, modules }); pv.rev++;
    const child = pv.cand.modules.find(m => m.id === pv.childId);
    h.setGhost(h.ghostFor(child, pv.cand.comps));
    deps.draw(); h.liveCheck(true); pv.hits = h.liveCount();
    h.syncUI(true); h.drawMarkers();
  }
  function pickKey() { return false; } // 新接合須先選平行／垂直。
  function cancel({ silent = false } = {}) {
    if(inlinePanel){inlinePanel.close();return true;}
    if (!pv) return false;
    pv = null;
    deps.setCandidate(null); h.clearGhost(); deps.draw(); h.liveCheck(true);
    if (!silent) h.say('已取消，機構回到原位', { toast: false });
    h.syncUI(true); h.drawMarkers();
    return true;
  }
  function commit() {
    if (!pv) return false;
    if (stale()) { cancel({ silent: true }); return false; }
    const p = pv;
    if(h.commit(p.cand.comps, p.cand.modules, `已接上「${h.displayName(p.childId)}」：${h.displayName(p.host)}・${p.name}`)===false)return false;
    pv = null;h.syncUI(true);
    return true;
  }
  // 預覽中調整：換接法、微調（都只改候選）。已接好的則直接生效（各一筆復原）。
  function setStyle(style) {
    const id = pv ? pv.childId : st.selected;
    const r = setMateStyle(pv ? pv.cand.comps : S.comps, pv ? pv.cand.modules : S.modules, id, style, params(), opts());
    if (!r.ok) { h.say(r.reason || '這個接法現在不能用'); return; }
    const label = (pv ? mateStyles(pv.cand.comps, pv.cand.modules, id, params(), opts()) : stylesOf(id)).find(x => x.style === style);
    if (pv) { setCand(r.comps, r.modules); h.say(`已改成「${label ? label.label : style}」`, { toast: false }); }
    else h.apply(r, `已改成「${label ? label.label : style}」`);
  }
  function adjust(act) {
    if (!pv) { h.adjust(act); return; }
    const c = canAdj(pv.cand.comps, pv.cand.modules, pv.childId, act);
    if (!c.ok) { h.say(c.reason); return; }
    setCand(c.r.comps, c.r.modules);
    h.say(DONE[act] || '完成', { toast: false });
  }

  // ---------------------------------------------------------------- 結構清單
  // 清單順序＝assemblyRoles().order：底座那串在前，未安裝的各串在後；role＝root｜machine｜spare。
  function treeRows() {
    const r = assemblyRoles(assemblyWork(S.comps,S.modules,S.topo).modules), spare = new Set(r.spare);
    return r.order.map(id => ({ m: h.modOf(id), depth: r.depth[id], parent: r.parent[id], role: id === r.root ? 'root' : spare.has(id) ? 'spare' : 'machine' })).filter(x => x.m && !closedAssemblyIds(S.modules).has(x.m.id));
  }
  function describe(m, role, depth) {
    const mate = m.mount ? mateOfMount(S.comps, S.modules, m.id, params()) : null;
    const sty = mate ? stylesOf(m.id).find(x => x.current) : null;
    const note = !m.mount ? '' : mate ? `→ ${[h.displayName(mate.module), mate.name, sty && sty.label].filter(Boolean).join('・\u200b')}` : h.statusOf(m);
    return { mate, sty, note, tag: role === 'root' ? '底座' : role === 'spare' && !depth ? '未安裝' : '' };
  }
  function renderTree() {
    let tree = document.getElementById('mateTree');
    if (!tree) {
      tree = el('div', 'mate-tree'); tree.id = 'mateTree'; tree.setAttribute('aria-label', '結構清單');
      h.listEl().prepend(tree);
    }
    const rows = treeRows().map(r => ({ ...r, ...describe(r.m, r.role, r.depth) }));
    const names = rows.filter(r => r.role === 'spare').map(r => h.displayName(r.m.id));
    const parents = new Map(rows.map(r => [r.m.id, r.parent]));
    const ancestors = id => {
      const chain = [], seen = new Set([id]);
      for (let p = parents.get(id); p && !seen.has(p); p = parents.get(p)) { chain.push(p); seen.add(p); }
      return chain;
    };
    for (const c of S.comps) if (c.boxPanel?.role === 'base' && c.boxPanel.settings.jointKind === 'finger' && parents.has(c.moduleId) && !seenBoxes.has(c.moduleId)) {
      seenBoxes.add(c.moduleId);
      if (!ancestors(st.selected).includes(c.moduleId)) collapsedBranches.add(c.moduleId);
    }
    // 從 3D 或其他入口選取時，自動展開通往該板件的路徑。
    if (tree.dataset.selection !== (st.selected || '')) {
      ancestors(st.selected).forEach(id => collapsedBranches.delete(id));
      tree.dataset.selection = st.selected || '';
    }
    for (const id of collapsedBranches) if (!parents.has(id)) collapsedBranches.delete(id);
    const sig = JSON.stringify([rows.map(r => [r.m.id, h.displayName(r.m.id), r.parent, r.depth, r.note, r.tag]), st.selected, names, S.topo.assemblyMembers, S.topo.rootDesignName, S.topo.robot, S.topo.projectName, [...closedAssemblies], [...collapsedBranches]]);
    if (sig === treeSig) return;
    treeSig = sig;
    let note = document.getElementById('mateSpareNote');   // 還沒接上的提醒（沒有時整行藏起來）
    if (!note) { note = el('div', 'mate-spare-note'); note.id = 'mateSpareNote'; tree.after(note); }
    note.hidden = !names.length;
    note.textContent = names.length ? `還沒接上：${names.join('、')}（不會進製作包）` : '';
    let actions=document.getElementById('mateTreeActions');
    if(!actions){actions=el('div');actions.id='mateTreeActions';tree.after(actions);}
    actions.replaceChildren();
    let membership=document.getElementById('assemblyMembership');
    if(!membership){membership=el('div');membership.id='assemblyMembership';tree.before(membership);}
    membership.replaceChildren();
    const active=assemblyWork(S.comps,S.modules,S.topo);
    if(active.comps.some(c=>!c.moduleId)){
      const root=el('div');root.append(el('b',null,S.topo.rootDesignName || '未命名設計'));
      const prepare=btn('準備接合','primary',()=>h.deps.prepareRoot?.());
      prepare.style.minHeight='44px';prepare.title='保留這個設計的尺寸與動力，建立可選取的接合項目';
      root.append(prepare,btn('從組立移除…','',()=>h.deps.changeMembership('#root',false)));membership.append(root);
    }
    membership.append(btn('管理設計…','',()=>h.deps.openDesignList()));
    const closed=active.modules.filter(m=>closedAssemblies.has(m.id));
    if(closed.length){
      const list=el('details');list.id='closedAssemblyList';
      list.appendChild(el('summary',null,`已關閉組立（${closed.length}）`));
      list.appendChild(el('p',null,'僅收起畫面；仍參與組立驗證與輸出。'));
      closed.forEach(m=>list.appendChild(btn(`重新開啟：${h.displayName(m.id)}`,'',()=>h.reopenAssembly(m.id))));
      actions.appendChild(list);
    }
    while (tree.firstChild) tree.removeChild(tree.firstChild);
    if (!rows.length&&!active.comps.some(c=>!c.moduleId)) tree.appendChild(el('div', 'bench-empty', closed.length?'組立已收起，可由下方重新開啟。':'從上方拖入設計，或點 ＋ 加入。'));
    rows.forEach(({ m, depth, note, tag }) => {
      const row = el('div', 'mate-tree-row' + (m.id === st.selected ? ' selected' : ''));
      row.dataset.module = m.id;
      row.hidden = ancestors(m.id).some(id => collapsedBranches.has(id));
      row.style.marginLeft = `${Math.min(depth, 4) * 14}px`;
      const children = rows.filter(r => r.parent === m.id);
      if (children.length) {
        const toggle = el('button', 'mate-tree-toggle', collapsedBranches.has(m.id) ? '▸' : '▾');
        toggle.type = 'button'; toggle.dataset.branch = m.id;
        toggle.setAttribute('aria-label', `${collapsedBranches.has(m.id) ? '展開' : '收合'} ${h.displayName(m.id)}的子件`);
        toggle.setAttribute('aria-expanded', String(!collapsedBranches.has(m.id)));
        toggle.onclick = e => {
          e.stopPropagation();
          if (collapsedBranches.has(m.id)) collapsedBranches.delete(m.id); else collapsedBranches.add(m.id);
          h.syncUI(true);
          [...tree.querySelectorAll('[data-branch]')].find(b => b.dataset.branch === m.id)?.focus();
        };
        row.append(toggle);
      } else row.append(el('span', 'mate-tree-leaf', '·'));
      const content = el('div', 'mate-tree-content'); content.tabIndex = 0;
      content.setAttribute('role', 'button'); content.setAttribute('aria-pressed', m.id === st.selected ? 'true' : 'false');
      const top = el('span', 'mate-tree-name'); top.appendChild(el('b', null, (depth ? '└ ' : '') + h.displayName(m.id)));
      if (tag) top.appendChild(el('small', 'mate-tree-tag', tag));
      content.appendChild(top);
      if (note) content.appendChild(el('small', 'mate-tree-note', note));
      row.append(content);
      const go = () => { h.say('', { toast: false }); h.select(m.id); };
      row.addEventListener('click', go);
      content.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      tree.appendChild(row);
      const more=el('details');more.append(el('summary',null,'更多'));
      if(m.id===st.selected){
        const removeMember=btn('從組立移除…','',()=>h.deps.changeMembership(m.id,false));removeMember.style.minHeight='44px';actions.appendChild(removeMember);
        if(!m.mount){const close=btn('收起畫面','',()=>h.closeAssembly(m.id));close.style.minHeight='44px';close.title='僅隱藏，仍參與模擬與檢查';more.append(close);}
      }
      if(m.id===st.selected && (m.mount || S.modules.some(child=>child.mount?.to?.module===m.id))){
        const remove=btn(m.mount?'從組立拆下…':'解除整組接合…','danger',()=>h.requestDetach(m.id));
        remove.style.minHeight='44px';more.append(remove);
      }
      if(more.children.length>1)actions.appendChild(more);
    });
    sizeTree(tree); h.deps.groupTree?.(tree);
  }
  // 手機：清單最多長到 3 列，再多就在清單裡捲動（選中的列捲進來）；3D 畫面的上緣跟著清單的高度。
  function sizeTree(tree) {
    const rs = [...tree.children].filter(x => x.classList.contains('mate-tree-row') && !x.hidden), list = h.listEl();
    tree.style.removeProperty('--mate-tree-h');
    if (rs.length > 3) { const t = tree.getBoundingClientRect(); tree.style.setProperty('--mate-tree-h', `${Math.round(rs[2].getBoundingClientRect().bottom - t.top + 2)}px`); }
    const sel = rs.find(x => x.classList.contains('selected'));
    if (sel) {
      const t = tree.getBoundingClientRect(), r = sel.getBoundingClientRect();
      if (r.top < t.top) tree.scrollTop -= t.top - r.top; else if (r.bottom > t.bottom) tree.scrollTop += r.bottom - t.bottom;
    }
    const set = () => document.documentElement.style.setProperty('--mate-list-h', `${Math.round(list.getBoundingClientRect().height)}px`);
    set();
    if (!listWatch && 'ResizeObserver' in window) { listWatch = new ResizeObserver(set); listWatch.observe(list); }
  }

  // ---------------------------------------------------------------- 面板
  function head(title, sub) {
    const d = el('div', 'bench-head');
    d.appendChild(el('div', 'bench-title', title));
    if (sub) d.appendChild(el('div', 'bench-sub', sub));
    return d;
  }
  const btn = (text, cls, onClick) => { const b = el('button', 'bench-btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  // 按不動的鈕不用 disabled／aria-disabled（輔助工具會拒絕點它，就看不到原因了）：灰掉，點了在訊息列說明。
  const soft = (b, c, onOk) => { b.addEventListener('click', () => { if (!c.ok) h.say(c.reason); else onOk(); }); if (!c.ok) { b.classList.add('is-disabled'); b.title = c.reason; } return b; };

  function styleBox(comps, modules, id, list) {
    if (!list.length) return null;
    const sec = el('div', 'bench-section');
    sec.appendChild(el('div', 'bench-label', list.length > 1 ? '接法（點一下換）' : '接法'));
    const seg = el('div', 'bench-seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', '接法');
    list.forEach(s => {
      const b = btn(s.label, 'bench-seg-btn mate-style' + (s.current ? ' is-on' : ''), () => {});
      b.dataset.style = s.style; b.setAttribute('aria-pressed', String(!!s.current));
      soft(b, s.ok ? { ok: true } : { ok: false, reason: `「${s.label}」現在不能用：${s.reason}` }, () => { if (!s.current) setStyle(s.style); });
      seg.appendChild(b);
    });
    sec.appendChild(seg);
    return sec;
  }
  function fastenerBox(comps, modules, id) {
    const mod = modules.find(m => m.id === id);
    if (!mod?.mount?.orient) return null;
    return fastenerPanel({
      current: mod.mount.orient.joint?.kind === 'bracket-m3' ? 'bracket' : 'printed',
      isCurrent: () => (pv ? pv.cand.modules : S.modules) === modules && st.selected === id,
      onChange: kind => adjust(`joint:${kind === 'bracket' ? 'bracket-m3' : kind}`),
      onSelectFaces: () => { cancel({silent:true}); h.openFaces(h.modOf(id), true); }
    });
  }

  function adjustBox(comps, modules, id) {
    const m = modules.find(x => x.id === id), to = m && m.mount && m.mount.to;
    if (!m || !m.mount || !m.mount.orient) return null;   // 對鎖不能沿邊滑動
    const style = mateStyle(modules, id), grid = el('div', 'bench-grid');
    Object.keys(ADJ).forEach(act => {
      if (act === 'side' && to && (to.frame !== undefined || to.edge !== undefined)) return;   // 板邊、機架邊只有朝外一側
      if (act === 'reverse' && style !== 'hang') return;                                      // 立在面上時站立邊已決定方向
      const b = btn(ADJ[act], 'mate-adj', () => {}); b.dataset.act = act;
      soft(b, canAdj(comps, modules, id, act), () => adjust(act));
      grid.appendChild(b);
    });
    const sec = el('div', 'bench-section');
    sec.appendChild(el('div', 'bench-label', `微調位置（沿邊 ${offsetOf(modules, id)} mm）`));
    sec.appendChild(grid);
    return sec;
  }

  function sheetOptions(root,mod){
    if(!S.comps.some(c=>c.moduleId===mod.id&&c.boxPanel))return false;
    if(S.comps.some(c=>c.moduleId===mod.id&&c.boxPanel&&!['sheet','lid','dividerLong','dividerShort'].includes(c.boxPanel.role))){
      const panel=root.appendChild(el('div'));
      const own=(close,fresh)=>{
        inlinePanel?.close();
        const owner={close,fresh,modId:mod.id,showing:false};inlinePanel=owner;
        return {
          clear(){if(owner.showing){owner.showing=false;deps.setCandidate(null);deps.draw();}},
          show(work){if(inlinePanel!==owner)return;const {params=S.topo.params,assemblyMembers=S.topo.assemblyMembers}=work;
            deps.pause?.();owner.showing=true;deps.setCandidate({...work,topo:{...S.topo,params,assemblyMembers}});deps.draw();},
          release(){if(inlinePanel===owner){inlinePanel=null;this.clear();}}
        };
      };
      import('./stack-wall-ui.js').then(m=>{if(panel.isConnected)m.stackWallOptions(panel,mod,S,h,btn,own);}).catch(e=>{if(panel.isConnected)panel.textContent=e.message;});
    }
    const active=assemblyWork(S.comps,S.modules,S.topo),lap=active.comps.find(c=>c.moduleId===mod.id)?.boxPanel?.settings.lap;
    const panel=el('div');root.append(panel);
    import('./sheet-lap-ui.js').then(m=>{if(panel.isConnected)m.sheetOptions(panel,mod,S,active,h,btn);});
    return !!lap;
  }
  function pickView(root, mod) {
    root.appendChild(head(`安裝「${h.displayName(mod.id)}」`));
    if(sheetOptions(root,mod))return;
    for(const [kind,label]of [['parallel','▱ ║ ▱ 平行 · 插銷'],['vertical','▱ ⟂ ▱ 垂直 · 選面']]){const b=btn(label,'primary',()=>h.openFaces(mod,false,false,kind));b.id=kind==='vertical'?'benchFaceWizard':'benchParallelPin';root.appendChild(b);}
    if (assemblyRoles(assemblyWork(S.comps,S.modules,S.topo).modules).root !== mod.id) {
      const mk = btn('設為底座', 'mate-root', () => h.apply({ comps: S.comps, modules: setAssemblyRoot(S.modules, mod.id) }, `「${h.displayName(mod.id)}」現在是底座`));
      mk.id = 'mateMakeRoot'; root.appendChild(mk);
    }
  }

  function previewView(root, mod) {
    root.appendChild(head(`預覽：「${h.displayName(mod.id)}」`, `接到 ${h.displayName(pv.host)}・${pv.name}`));
    const row = el('div', 'bench-row');
    const ok = btn('接上', 'primary', commit); ok.id = 'mateCommit';
    const no = btn('取消', '', () => cancel()); no.id = 'mateCancel';
    row.appendChild(ok); row.appendChild(no); root.appendChild(row);
    const { comps, modules } = pv.cand;
    [styleBox(comps, modules, pv.childId, mateStyles(comps, modules, pv.childId, params(), opts())), fastenerBox(comps, modules, pv.childId), adjustBox(comps, modules, pv.childId)].forEach(x => x && root.appendChild(x));
  }
  function mountedView(root, mod) {
    const mate = mateOfMount(S.comps, S.modules, mod.id, params());
    root.appendChild(mate ? head(`接在：${h.displayName(mate.module)}・${mate.name}`, h.displayName(mod.id)) : head(h.displayName(mod.id), h.statusOf(mod)));
    const row = el('div', 'bench-row');
    const panel=S.comps.find(c=>c.moduleId===mod.id&&c.boxPanel)?.boxPanel;
    const stackOrHang=panel&&(panel.role==='guide'||panel.role.startsWith('hanger')||panel.settings.hangBin||panel.role==='base'&&S.comps.some(c=>c.moduleId===mod.mount.to.module&&c.boxPanel?.role==='base'));
    const off = btn('拆下', 'danger', () => h.requestDetach(st.selected)); off.id = 'mateDetach';
    const edit = btn(st.createdPlate===mod.id?'編輯這張板（2D）':'回設計修改', '', () => h.adjust('edit')); edit.id = 'mateEdit';
    if(!stackOrHang)row.appendChild(off);
    row.appendChild(edit); root.appendChild(row);
    if (sheetOptions(root,mod)||stackOrHang)return;
    if (mod.mount?.face) {
      if(S.comps.some(c=>c.moduleId===mod.id&&c.type==='bar'))h.supportControls?.(root.appendChild(el('div','bench-row')),btn,mod.id);
      if(mod.mount.face.selection.pin){root.appendChild(el('p','',mod.mount.face.selection.pin.locked?'插銷已鎖固':'可轉插銷 · 可調整相對方向'));root.appendChild(btn('修改孔位與插銷','primary',()=>h.openFaces(mod,true,false,'parallel')));return;}
      const status = faceBracketStatus(S.comps,S.modules,params(),mod,{exportSettings:S.fabrication?.export || {},stockMm:S.fabrication?.cnc?.stockThicknessMm || 3,joint:S.fabrication?.joint});
      root.appendChild(el('div','bench-note',status.fixed?(mod.mount.face.selection.fastener?'榫槽與五金已生成（試作）':'角碼與固定孔已確認'):'已定位，尚未固定'));
      if(mod.mount.face.selection.fastener||mod.mount.face.selection.brackets)root.appendChild(el('div','bench-note',status.reason));
      if(status.fixed)root.appendChild(btn('改固定方式：榫接／角碼…','primary',()=>h.openFaces(mod,true,true)));
      else if(h.deps.directOps)import('./mount-adjust.js').then(m=>m.renderMountAdjust(root,mod,{btn,el,say:h.say,open:h.openFaces,row},h.deps.directOps()));
      const change = btn('修改定位與組立關係', 'primary', () => h.openFaces(mod, true)); root.appendChild(change);
      const f = mod.mount.face.selection;
      root.appendChild(el('div', 'bench-note', f.faceRelations?.length
        ? f.faceRelations.map(r=>`${({mate:'面對面',flush:'貼齊',center:'置中對齊'})[r.kind]} · 偏差 ${r.offsetMm} mm`).join('；')
        : f.edgeRelations?.length
        ? `間距 ${f.gap} mm · ${f.edgeRelations.map(r=>`${r.kind==='center'?'兩邊之間置中':'板邊對齊'} · 偏移 ${r.offsetMm} mm`).join('；')}`
        : `間距 ${f.gap} mm · 偏移 ${f.offsetU} / ${f.offsetV} mm`));
      return;
    }
    if (mate) [styleBox(S.comps, S.modules, mod.id, stylesOf(mod.id)), fastenerBox(S.comps, S.modules, mod.id), adjustBox(S.comps, S.modules, mod.id)].forEach(x => x && root.appendChild(x));
    else root.appendChild(el('div', 'bench-note', '此接合保留原安裝資料；可拆下重新接合，或回設計修改零件。'));
  }

  function renderPanel(force) {
    const root = h.panelEl();
    if (!root || root.querySelector('[data-pulling]')) return;
    const mod = sel(), s = state();
    if(inlinePanel){
      if(inlinePanel.modId===mod?.id&&inlinePanel.fresh()){syncLive();return;}
      inlinePanel.close();
    }
    const sig = JSON.stringify([s, st.selected, mod?.mount, cache.key, pv && [pv.mateId, pv.rev, pv.hits], st.msg, adv]);
    if (!force && sig === panelSig && root.contains(h.liveBox)) return;
    panelSig = sig;
    const at = s + '|' + st.selected;
    while (root.firstChild) root.removeChild(root.firstChild);
    if (at !== panelAt) { panelAt = at; root.scrollTop = 0; }   // 換了畫面：從頭看起（接上／干涉狀態在最上面）
    syncLive();
    if (s === 'preview') previewView(root, h.modOf(pv.childId));
    else if (s === 'pick') pickView(root, mod);
    else if (s === 'mounted') mountedView(root, mod);
    else {
      const active=assemblyWork(S.comps,S.modules,S.topo),base=assemblyRoles(active.modules).root;
      const pending=active.modules.filter(m=>m.id!==base&&!m.mount);
      root.appendChild(head(pending.length?'選擇要組立的設計':'接合精靈',pending.length?'平行點孔；垂直選面。':active.modules.length<2?'加入另一個設計，就能開始接合。':'點選已接合的零件，可修改位置。'));
      for(const item of pending){
        const b=btn(`開始接合「${h.displayName(item.id)}」`,'primary',async()=>{await h.select(item.id);const current=h.modOf(item.id);if(current&&!current.mount&&st.selected===item.id)h.openFaces(current);});
        b.setAttribute('aria-label',`開始接合 ${h.displayName(item.id)}`);root.appendChild(b);
      }
    }
    if(mod && s!=='preview'){
      const spawn=btn('＋ 在此面建立新板','',()=>deps.spawnPlate(mod.id));
      spawn.id='benchSpawnPlate';root.appendChild(spawn);
    }
    const msg = el('div', 'bench-msg', st.msg); msg.id = 'benchMsg'; msg.setAttribute('aria-live', 'polite');
    root.firstChild.after(liveLine, msg);   // 標題底下：一行干涉狀態，再來是訊息（拒絕的原因、拆下說明）
    liveLine.appendChild(h.liveBox);   // 點摘要後才展開檢查與行程；錯誤時自動展開。
    liveLine.querySelector('#supportValidation')?.remove();
    const support=validateSupports(assemblyWork(S.comps,S.modules,S.topo));
    if(support.fixedPoints.length || support.motors.length){
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.id='supportValidation';summary.textContent=support.ok?'實體固定待驗證':'動力支撐有誤';details.appendChild(summary);
      for(const item of support.issues){const p=document.createElement('p');p.textContent=`${item.targets.join('、')}：${item.message}`;details.appendChild(p);}
      liveLine.appendChild(details);
    }
    ensureToggle(root);
  }
  function render(force, autoFit = true) {
    if (stale()) cancel({ silent: true });
    if (force) cache.key = '';
    renderTree(); renderPanel(force);
    if (force && autoFit && !inlinePanel) fit();
  }
  // 一行干涉狀態：✔ 沒有干涉／✖ 撞到 n 處＋撞到的是哪個機構的什麼（名字由 bench 換好，不露零件 id）。
  // 「還沒接到底座」只在預覽接到未安裝的宿主時說；其他時候講目前這台機器的狀況。
  function syncLive() {
    const i = h.liveInfo();
    let state = i.state, text = i.message;
    if (pv && assemblyRoles(pv.cand.modules).spare.includes(pv.childId)) { state = 'none'; text = '還沒接到底座，要接到底座上才會檢查干涉'; }
    if(state==='hit'&&liveLine.dataset.state!=='hit')liveLine.open=true;
    liveLine.dataset.state = state;
    liveSummary.textContent=state==='hit'?'！有干涉，點開查看':state==='ok'?'目前姿態：已檢查範圍無干涉':'檢查摘要 · 尚有待核對項目';
    liveMessage.textContent=text;
    if (state === 'hit' && !pv) h.collisionActions?.(liveMessage);
  }

  // ---------------------------------------------------------------- 3D 鏡頭：框住相關的機構（保留視角，只調距離與目標）
  const fitIds = () => pv ? [pv.host, pv.childId] : null;   // 預覽：宿主＋要接的；其餘：全部
  function keyTest(ids) {
    if (!ids) return undefined;
    const set = new Set(ids), part = new Set(), comps = pv ? pv.cand.comps : S.comps;
    comps.filter(c => c && set.has(c.moduleId)).forEach(c => { part.add(c.id); ['p1', 'p2', 'p3', 'p4'].forEach(k => c[k] && c[k].id && part.add(c[k].id)); });
    return key => {
      const slash = key.indexOf('/');
      if (slash >= 0 && set.has(key.slice(0, slash))) return true;
      const rest = key.slice(slash + 1), id = rest.slice(rest.indexOf(':') + 1);
      return [...set].some(m => id === m || id === `${m}-frame`) || part.has(id) || id.split('-').some(t => part.has(t));
    };
  }
  let watched = null, fitTimer = 0, listWatch = null;
  function bottomInset(v) {   // 播放列蓋住畫布下方的高度
    const bar = document.querySelector('.controls'), cr = bar && bar.getBoundingClientRect(), vr = v.canvas.getBoundingClientRect();
    return cr && cr.height > 0 && cr.top < vr.bottom && cr.bottom > vr.top ? Math.max(0, vr.bottom - cr.top + 4) : 0;
  }
  let keepReturnView = false;
  function fit(fromResize = false) {
    if (deps.placementActive?.() || (fromResize && keepReturnView)) return;
    keepReturnView = false;
    const v = h.viewer();
    if (adv || !v || !v.fitTo || !h.isBench()) return;
    if (watched !== v.canvas && 'ResizeObserver' in window && v.canvas.parentElement) {   // 畫布大小變了（面板長高、轉向）就重新框
      watched = v.canvas;
      new ResizeObserver(() => { clearTimeout(fitTimer); fitTimer = setTimeout(() => fit(true), 120); }).observe(v.canvas.parentElement);
    }
    const o = { insetBottom: bottomInset(v) };
    v.fitTo(keyTest(fitIds()), o) || v.fitTo(undefined, o);
  }

  // ---------------------------------------------------------------- 進階（工程模式）開關
  // 組立只保留平行／垂直兩個入口，不再提供工程模式切換。
  function ensureToggle() {}

  // ---------------------------------------------------------------- 3D 承接面標記
  // 選了還沒安裝的機構（還沒進預覽）時，亮起所有「可接」的承接面；點它就是選那張卡片。
  function markers() { return []; } // 選擇類別後才啟用該類的孔／面標記。
  function debug() {
    const v = h.viewer(), mod = sel(), s = state(), ms = markers();
    const targets=s==='pick'?[{kind:'parallel'},{kind:'vertical'}]:[];
    const roles = assemblyRoles(assemblyWork(S.comps,S.modules,S.topo).modules);
    const tree = treeRows().map(({ m, depth, parent, role }) => {
      const d = describe(m, role, depth);
      return { id: m.id, name: h.displayName(m.id), role, depth, parent, mateName: d.mate ? d.mate.name : '', style: mateStyle(S.modules, m.id), unmounted: !m.mount };
    });
    const fill = v && v.viewFill ? v.viewFill(keyTest(fitIds())) || v.viewFill() : 0;
    return {
      advanced: adv, selected: st.selected, state: s, root: roles.root, spare: roles.spare, targets, tree, view: { fill: Math.round(fill * 1000) / 1000 },
      preview: pv ? { mateId: pv.mateId, style: mateStyle(pv.cand.modules, pv.childId), offsetMm: offsetOf(pv.cand.modules, pv.childId), hits: pv.hits } : null
    };
  }
  // 進組立：只有一個未安裝的機構有地方可接 → 直接選它（沒選東西，或選的已經接好了）。
  function onEnter(restoring = false) {
    cache.key = ''; treeSig = ''; panelSig = '';
    keepReturnView = restoring;
    if (restoring) return;
    const cur = st.selected && h.modOf(st.selected);
    if (adv || (cur && !cur.mount)) return;   // 沒選、或選的已經接好了（沒事可做）才自動選
    const cs = assemblyWork(S.comps,S.modules,S.topo).modules.filter(m => m && !m.mount && okTargets(m.id).length);
    if (cs.length === 1) h.select(cs[0].id);
  }

  return { holdView(){keepReturnView=true;}, resetTree() { inlinePanel?.close(); collapsedBranches.clear(); seenBoxes.clear(); treeSig = ''; }, advanced: () => adv, render, markers, pickKey, cancel, previewOf: () => pv?.childId||inlinePanel?.modId||null, ensureToggle, onEnter, debug, fit, syncLive };
}

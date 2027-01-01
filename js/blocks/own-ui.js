/** 直接在車上設計：在 3D 裡立板、從孔拉桿、裝舵機，做過的每一步都能點回去改（docs/SDD-OWN-IN-CAR.md）。
 *  這裡只有點選、拖曳、預覽與面板；能不能做、會不會撞由 own-ops.js 算，存的是一般的零件。用到才載入。 */
import { S } from './state.js';
import { el, button, busy, nameOf, isWorking, workNow, apply, refresh } from './my-robot-ui.js';
import { functionById, groupsOf, owners } from './my-robot.js';
import { actuatorHostPoints } from './actuator-installation.js';
import { motorRanges, solidsAt } from './seat-rule.js';
import { placeAside } from './my-robot-place.js';
import { planPinLock, planPinUnlock, pinPairs } from './pin-ops.js';
import { OWN_UPRIGHT } from './module-card.js';
import { fitSlide, dropSlide, slidesOf, fitSyringe, dropSyringe, resizeSyringe, BAR, END, P, PLATE, TEETH, addMirror, mirrorsOf, dropMirror, addBar, addMotor, addPlate, addReduction, dropMotor, dropPart, dropReduction, isOwn, joinEnd, pointsOf, reductionsOf, resizePart, safeSwing, settle, sizeMm, standOwn, startOwn, stepsOf, turnBar } from './own-ops.js';

const NS = 'http://www.w3.org/2000/svg', ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], SWING = new Set(['arm', 'gripper', 'aim', 'lift', 'storage']);
const CSS = `#ownLines{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden}#ownLines text{font:700 15px var(--num);paint-order:stroke;stroke-width:4px}
.own-mirror{min-height:44px;max-width:100%}#ownSteps{position:absolute;left:364px;right:16px;bottom:16px;z-index:5;display:flex;align-items:center;gap:8px;overflow-x:auto;padding:8px 12px;background:var(--s1);border:1px solid var(--l2);box-sizing:border-box}#ownSteps[hidden]{display:none}#ownSteps b{flex:none;font-size:14px;color:var(--t2);font-weight:500}#ownSteps button{flex:none;min-height:44px;padding:0 14px;font:inherit;font-size:14px;border:1px solid var(--l1);border-radius:var(--r);background:var(--s2);color:var(--t1);cursor:pointer}#ownSteps button small{color:var(--t2);font:13px var(--num);margin-left:6px}#ownSteps [aria-current]{border-color:var(--ac);background:var(--s3);font-weight:700}
.own-tools{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}#stagePanel .own-tools button{min-height:44px;padding:4px}#stagePanel :is(.own-tools,.sg-two) [aria-pressed=true]{border-color:var(--ac);background:var(--s3);font-weight:700}
@media(max-width:899px){#ownSteps{left:8px;right:8px;bottom:calc(58% + 6px);padding:3px 6px}#ownSteps b{display:none}body.own-making :is(.machine-summary,#stagePanel .sg-sel>:is(h3,.sg-where)){display:none}}@media(max-width:899px) and (max-height:500px){#ownSteps{right:calc(50% + 8px);bottom:8px}}`;

/** hooks：{ box(), redo(), ask(root, step) 建議放哪裡, asking() 還在選位置, shift() 預覽位置的矩陣, visible() 這一步看得到 3D, ink(), trial(fn), flat(root) 到平面圖, catalog() } */
export function createOwn(api, hooks) {
  let id = '', fn = '', tool = '', draft = null, step = null, note = null, cand = null, over = null, drag = null, svg, strip, viewer = null, off = null, ticket = 0, asked = false, spots = null, spotKey = '';
  const mod = () => S.modules.find(m => m.id === id), on = () => !!id && !!mod() && owners(S.modules, S.topo.robot).get(id) === fn, mine = () => S.comps.filter(c => c.moduleId === id), base = () => mine()[0];
  const live = () => on() && hooks.visible() && !isWorking(), group = () => groupsOf(S.modules, S.topo.robot, fn).find(g => g.ids.includes(id)), count = (c, k) => Math.round(S.topo.params[c[k]] / P) + 1;
  const reset = () => { tool = ''; draft = cand = over = drag = null; ticket++; api.viewer()?.glow?.ghostSolids?.(null); };
  const tell = (text, bad = false) => { note = text ? { text, bad } : null; };

  // ---- 開始與結束 ----
  async function start(f) {
    close(); const made = startOwn(workNow(), S.topo.robot, f.id, { up: f.id !== 'gripper' || !('arm' in S.topo.robot.slots), name: `自己設計的${nameOf(f)}` }); if (!made.ok) { api.notify(made.reason); return; }
    api.pause(); window.blocks.pushUndo(); const step0 = S.undoStack.length; apply(placeAside(made.work, [made.root]), made.robot); id = made.root; fn = f.id; step = { kind: 'plate', id: base().id }; refresh();
    if (!hooks.ask(id, step0)) { tool = 'bar'; tell('車體還沒選，先放在旁邊做；選好車體就會裝上去。'); } hooks.redo();
  }
  function open(root, f) { const g = groupsOf(S.modules, S.topo.robot, f).find(q => q.root === root || q.ids.includes(root)), m = g && S.modules.find(q => g.ids.includes(q.id) && isOwn(q)); if (!m) return false; close(); id = m.id; fn = f; tell(''); rest(); hooks.redo(); return true; }
  function close() { reset(); id = ''; step = null; tell(''); paint(); }
  /** 馬達轉回 0 度：畫面上的零件和設計時的位置一樣，拉桿才對得準。 */
  function rest() { const zero = Object.fromEntries([...motorRanges(mine()).keys()].map(m => [m, 0])); api.pause(); if (Object.keys(zero).length) api.pose(zero); }
  /** 孔太小點不到，或有孔在畫面外：鏡頭對準這個機構；都看得到就不動。 */
  function closer(fill = .5, more = []) { hooks.hush(); setTimeout(() => { const f = live() && !hooks.asking() && frame(), q = f && flat(f, [f.a, { x: f.a.x + P, y: f.a.y }, { x: f.a.x, y: f.a.y + P }]); const r = document.getElementById('view3d').getBoundingClientRect(), out = q && flat(f, [...holes(), ...more])?.some(k => k.x < r.left + 12 || k.x > r.right - 12 || k.y < r.top + 12 || k.y > r.bottom - 84); if (!q || !out && Math.max(Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), Math.hypot(q[2].x - q[0].x, q[2].y - q[0].y)) > 17) return; const ids = new Set(group().ids), of = new Map(S.comps.map(c => [c.id, c.moduleId])); api.viewer().fitTo((k, part) => ids.has(of.get(part) || of.get(String(part || '').split('/')[0]) || /Mod\d+/.exec(k || '')?.[0]), { fill, insetBottom: 90 }); }, 60); }
  function pickTool(t) { reset(); step = null; tell(''); tool = t; rest(); closer(); if (t === 'syringe' && !mine().some(c => c.type === 'bar' && !c.motorMount)) { tool = ''; tell('先拉一根沒有裝馬達的桿子。', true); } if (t === 'plate' && !grips().length) { tool = ''; tell('先從板上的孔拉一根桿子，才能在桿子上加板。', true); } if (t === 'mg995' || t === 'tt') { const q = nodes(); if (q.length === 1) offer(q[0].id); else if (!q.length) { tool = ''; tell(mine().length > 1 ? '每個軸都裝好馬達了。' : '先從板上的孔拉一根桿子，才知道馬達要帶動什麼。', true); } } hooks.redo(); }

  // ---- 改作品 ----
  /** 執行一個動作：會撞就說明、不改；成功就寫入，一次復原。 */
  function run(label, work, done) {
    if (hooks.asking()) { const r = work(workNow()); if (!r.ok) { tell(r.reason, true); hooks.redo(); return; } tell(''); apply(r.work, S.topo.robot); refresh(); hooks.redo(); return; }   // 還沒放上車：連同放入一起算一步
    ticket++; return busy(hooks.box(), api, label, async tick => {
      const view = api.viewer()?.getCameraPose?.(), r = await work(workNow(), tick); if (!r.ok) { tell(r.reason, true); return ''; }
      const s = r.hit === undefined ? await settle(r.work, r.robot || S.topo.robot, fn, id, { redo: r.redo, tick }) : r; if (s.hit) { tell(`沒有改：${why(s.hit)}`, true); return ''; }
      window.blocks.pushUndo(); apply(s.work, s.robot || S.topo.robot); reset(); tell(done(r, s)); if (view) setTimeout(() => api.viewer()?.setCameraPose(view)); return '';
    }).then(() => { rest(); hooks.redo(); });
  }
  const why = t => t.replace(/connection:[^、]*/g, '固定用的螺絲').replace(/joint:[^、]*/g, '插銷').replace(/servo-body:[^、]*/g, '舵機').replace(/motor-body:[^、]*/g, '馬達').replace(/pivot::[^、]*/g, '插銷').replace(/，長邊右端為車頭/g, '').replace(/^互撞：(.*)、(.*)$/, '$1會撞到$2');
  function putBar() {
    const d = draft; if (!d) return;
    run('正在放桿子並檢查互撞…', w => { const r = addBar(w, id, d); if (!r.ok) return r; let more = ''; if (d.join) { const j = joinEnd(r.work, id, r.id, d.join.hostId, d.join.holeId); if (j.ok) r.work = j.work; else more = '另一端沒有接上：' + j.reason; } return { ...r, more, joined: d.join && !more }; },
      r => { step = { kind: 'bar', id: r.id }; return `桿子 ${d.holes} 孔放好了，${r.joined ? '兩端都加了插銷' : '這個孔加了插銷'}。${r.more}`; });
  }
  /** 末端板：先給看，按「放好板子」才加。 */
  function offerPlate(hole, cols = END.cols, rows = END.rows) {
    const work = workNow(), r = addPlate(work, id, { hostId: hole.hostId, holeId: hole.holeId, cols, rows }); cand = { plate: true, hole, cols, rows, work: r.ok ? r.work : null, bad: !r.ok }; tell(r.ok ? '' : r.reason, true);
    const now = new Set(solidsAt(work, {})?.solids.map(p => p.partId)); api.viewer()?.glow?.ghostSolids?.(r.ok ? solidsAt(r.work, {})?.solids.filter(p => !now.has(p.partId)) : null, ONE, hooks.ink().target); hooks.redo();
  }
  function putPlate() { const c = cand; run('正在放板子並檢查互撞…', w => addPlate(w, id, { hostId: c.hole.hostId, holeId: c.hole.holeId, cols: c.cols, rows: c.rows }), r => { step = { kind: 'plate', id: r.id }; return '板子用兩個插銷固定在桿子上，會跟著一起動。夾爪可以裝在這片板上。'; }); }
  // ---- 馬達 ----
  const nodes = () => { const comps = mine(), P0 = pointsOf(workNow(), id), n = new Map(); for (const c of comps) for (const q of new Set(actuatorHostPoints(c).map(p => p.id))) n.set(q, (n.get(q) || 0) + 1); const has = new Set(comps.map(c => c.motorMount?.center)); return [...n].filter(([q, k]) => k > 1 && !has.has(q)).map(([q]) => ({ id: q, ...P0[q] })); };
  /** 先算好、先給看；按「確認」才裝。 */
  async function offer(nodeId, more = {}) {
    const mineTicket = ++ticket, work = workNow(), robot = S.topo.robot; cand = { nodeId, wait: true, start: more.start ?? 0, end: more.end ?? 90, face: more.face }; tell(''); hooks.redo(); await new Promise(r => setTimeout(r, 20));
    const r = await safeSwing(work, robot, fn, id, { nodeId, type: tool === 'tt' ? 'tt' : 'mg995', ...more }); if (mineTicket !== ticket || !on()) return;
    if (!r.ok) { cand = { ...cand, wait: false, bad: true }; tell(tool === 'tt' && r.hit ? `馬達會一直轉整圈，${why(r.hit)}。桿子縮短、換一個孔，或改用舵機。` : `這樣裝不下：${why(r.reason || '')}`, true); api.viewer()?.glow?.ghostSolids?.(null); }
    else {
      cand = { ...r, nodeId, exact: more.exact }; if (r.was) tell(`轉 ${more.start ?? 0}～${more.end ?? 90} 度時${why(r.was)}，已改成 ${r.start}～${r.end} 度。`);
      const rest0 = Object.fromEntries([...motorRanges(r.work.comps).keys()].map(m => [m, m === r.motor ? r.start : 0])), now = new Set(solidsAt(work, {})?.solids.map(p => p.partId)), fresh = solidsAt(r.work, rest0)?.solids.filter(p => !now.has(p.partId) || r.moved && S.comps.find(c => c.id === p.partId)?.moduleId === id); api.viewer()?.glow?.ghostSolids?.(fresh, ONE, hooks.ink().target);
    }
    hooks.redo(); const k = knobs()[0]; if (k?.kind === 'swing') closer(.3, [k]);   // 要拖的角度圓點在畫面外就退遠一點
  }
  function putMotor() { const c = cand; if (!c?.work) return; run('正在裝上…', () => ({ ok: true, hit: '', work: c.work, robot: c.robot }), () => { step = { kind: 'motor', id: String(c.motor) }; return `${tool === 'tt' ? '馬達' : '舵機'}裝好了，沒有互撞。`; }); }

  // ---- 座標：這個機構自己的 2D 座標 ↔ 畫面 ----
  function frame() {
    const c = base(), part = c && api.model()?.materialParts?.find(p => p.partId === c.id); if (!part) return null;
    const m = part.pose.matrix, t = Math.atan2(c.p2.y - c.p1.y, c.p2.x - c.p1.x) - (part.geometry.binding?.seedAngle || 0), cs = Math.cos(t), sn = Math.sin(t), W = hooks.asking() ? hooks.shift() : null; if (hooks.asking() && !W) return null;
    const X = [0, 1, 2].map(i => m[i] * cs - m[4 + i] * sn), Y = [0, 1, 2].map(i => m[i] * sn + m[4 + i] * cs), n = [m[8], m[9], m[10]], o = [m[12], m[13], m[14]], eye = api.viewer().getCameraPose().position, move = p => W ? [0, 1, 2].map(i => W[i] * p[0] + W[4 + i] * p[1] + W[8 + i] * p[2] + W[12 + i]) : p, thick = part.geometry.thicknessMm;
    const o1 = move(o), n1 = move(o.map((v, i) => v + n[i])).map((v, i) => v - o1[i]), front = eye.reduce((s, v, i) => s + (v - o1[i]) * n1[i], 0) > 0;
    /** 某片零件朝鏡頭那一面離底板多高。 */
    const lift = cid => { const q = api.model().materialParts.find(p => p.partId === cid); return q ? (q.pose.matrix[12] - o[0]) * n[0] + (q.pose.matrix[13] - o[1]) * n[1] + (q.pose.matrix[14] - o[2]) * n[2] + (front ? q.geometry.thicknessMm : 0) : front ? thick : 0; };
    return { at: (q, z = front ? thick : 0) => { const p = move([0, 1, 2].map(i => o[i] + X[i] * (q.x - c.p1.x) + Y[i] * (q.y - c.p1.y) + n[i] * z)); return { x: p[0], y: p[1], z: p[2] }; }, lift, a: c.p1 };
  }
  const flat = (f, list, z) => { const q = api.viewer().projectPoints(list.map(p => f.at(p, z))); return q.every(Boolean) ? q : null; };
  /** 畫面上的一點落在板面的哪裡。 */
  function under(f, [x, y], z) {
    const a = f.a, q = flat(f, [a, { x: a.x + 100, y: a.y }, { x: a.x + 100, y: a.y + 100 }, { x: a.x, y: a.y + 100 }], z); if (!q) return null; const [p0, b, c, d] = q;
    const dx1 = b.x - c.x, dx2 = d.x - c.x, dy1 = b.y - c.y, dy2 = d.y - c.y, sx = p0.x - b.x + c.x - d.x, sy = p0.y - b.y + c.y - d.y, det = dx1 * dy2 - dx2 * dy1; if (Math.abs(det) < 1e-6) return null;
    const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det, A = b.x - p0.x + g * b.x - g * x, B = d.x - p0.x + h * d.x - h * x, C = b.y - p0.y + g * b.y - g * y, D = d.y - p0.y + h * d.y - h * y, n = A * D - B * C; if (Math.abs(n) < 1e-6) return null;
    const ex = x - p0.x, ey = y - p0.y; return { x: a.x + (ex * D - B * ey) / n * 100, y: a.y + (A * ey - ex * C) / n * 100 };
  }
  const device = () => tool === 'slide' || tool === 'syringe';
  const deviceName = k => k === 'slide' ? '滑軌' : '針筒';
  function targets() {
    if (tool === 'bar') return holes();
    if (tool === 'plate') return cand ? [] : grips();
    if (!device() || cand?.wait || cand?.work || cand?.edit) return [];
    if (tool === 'syringe' && cand?.hole) return grips().filter(h => !mine().find(c => c.id === h.hostId)?.motorMount);
    return holes().filter(h => h.hostId === base().id);
  }
  async function suggest(kind, opts, edit) {
    const token = ++ticket, work = workNow(), source = mirrorSource();
    tool = kind; over = null; cand = { ...opts, edit, wait: true }; tell('');
    api.viewer()?.glow?.ghostSolids?.(null); hooks.redo();
    await new Promise(resolve => setTimeout(resolve, 20));
    if (ticket !== token) return;
    const bare = edit && kind === 'slide' ? dropSlide(work, id, edit) : { ok: true, work };
    const tick = () => new Promise(resolve => setTimeout(resolve)), robot = S.topo.robot;
    const r = !bare.ok ? bare : kind === 'slide' ? await fitSlide(bare.work, robot, fn, id, opts, tick)
      : edit ? await resizeSyringe(work, id, edit, opts.stroke) : await fitSyringe(work, robot, fn, id, opts, tick);
    if (ticket !== token || !on()) return;
    const seated = r.ok && (edit && kind === 'syringe' ? await settle(r.work, robot, fn, id) : r);
    if (ticket !== token || !on()) return;
    if (source !== mirrorSource()) { reset(); tell('作品改過了，請再選一次。', true); }
    else if (!r.ok || seated.hit) {
      cand = { ...opts, edit, bad: true }; tell(why(r.reason || seated.hit), true);
    } else {
      cand = { ...opts, ...r, ...seated, edit, source };
      if (r.moved || r.size) tell('您選的位置放不下，建議改成半透明的樣子：' + [r.size && '底板加大到 ' + sizeText(r.work), r.moved && '換到附近的孔'].filter(Boolean).join('，') + '。');
      const old = new Set(solidsAt(work, {})?.solids.map(p => p.partId));
      // 改行程時顯示終點，避免建議與原來的零件完全重疊。
      const preview = edit && kind === 'syringe' ? { ...cand.work,
        comps: cand.work.comps.map(c => c.id === edit ? { ...c, extension: r.stroke } : c) } : cand.work;
      const angles = edit && kind === 'slide' ? { [r.motor]: r.end } : {};
      const fresh = solidsAt(preview, angles)?.solids.filter(p => !old.has(p.partId) || r.size && p.partId === base().id ||
        edit && (p.moduleId === 'syringe:' + edit || [r.gear, r.rack, r.plate].includes(p.partId)));
      api.viewer()?.glow?.ghostSolids?.(fresh, ONE, hooks.ink().target);
      if (r.size) api.viewer()?.fitTo?.(null, { fill: .62, insetBottom: 70 });   // 加大後常高過畫面
    }
    hooks.redo();
  }
  const sizeText = w => { const c = w.comps.find(q => q.moduleId === id), n = k => Math.round(w.params[c[k]] / P) + 1; return `${n('gParam')} × ${n('r1Param')} 孔`; };
  function putDevice() {
    const c = cand, kind = tool;
    const invalid = document.querySelector('#stagePanel input[data-key^="own/"]:invalid');
    if (invalid) { invalid.reportValidity(); return; }
    if (!c?.work) return;
    if (c.source !== mirrorSource()) { reset(); tell('作品改過了，請再選一次。', true); hooks.redo(); return; }
    run('正在裝上…', () => c, () => {
      step = { kind, id: c.id };
      return deviceName(kind) + '裝好了。';
    });
  }
  function deviceFields(body, kind, opts, edit) {
    const change = patch => suggest(kind, { ...opts, ...patch }, edit);
    const slide = kind === 'slide';
    const length = num('行程（mm）', 'stroke', opts.stroke, stroke => change({ stroke }),
      slide ? { required: true, min: 8, max: 64, step: 8 } : { required: true, min: Math.max(1, Math.ceil(mine().find(c => c.id === edit)?.extension ?? 0)), max: 20 });
    if (slide) body.append(pair(length, num('方向（度）', 'direction', opts.deg, deg => change({ deg }), { required: true, step: 90, min: -360, max: 360 })));
    else body.append(length);
  }
  const grips = () => holes().filter(h => h.hostId !== base().id && mine().find(c => c.id === h.hostId)?.type === 'bar');   // 末端板只能裝在會動的桿子上
  /** 可以拉桿的孔。 */
  function holes() {
    const key = JSON.stringify([id, S.undoStack.length, mine().map(c => [c.id, c.p1, c.p2, c.holes?.length])]); if (spots && spotKey === key) return spots; spotKey = key;
    const at = pointsOf(workNow(), id), busyAt = new Set(mine().map(c => c.motorMount?.center)), seen = new Set(); spots = [];
    for (const c of [...mine()].reverse()) for (const p of actuatorHostPoints(c)) { if (seen.has(p.id) || busyAt.has(p.id) || (c.standardBlank?.mountHoles || []).some(h => h.id === p.id) || c.type !== 'triangle' && c.type !== 'bar') continue; seen.add(p.id); if (at[p.id]) spots.push({ hostId: c.id, holeId: p.id, ...at[p.id] }); }
    return spots;
  }
  function near(f, list, [x, y], reach) { let best = null; for (const h of list) { const q = flat(f, [h], h.hostId ? f.lift(h.hostId) : undefined); if (!q) continue; const d = Math.hypot(q[0].x - x, q[0].y - y); if (d <= reach && (!best || d < best.d - .5)) best = { ...h, d }; } return best; }

  // ---- 把手 ----
  function knobs() {
    if (!live() || cand?.wait) return []; const out = [], asking = hooks.asking(), pts = asking ? null : pointsOf(workNow(), id);
    if (cand?.work && tool === 'mg995') { const bar = cand.work.comps.find(c => c.id === cand.outputId), a = cand.end * Math.PI / 180; if (bar) { const c = pts[cand.nodeId], far = bar.p1.id === cand.nodeId ? bar.p2 : bar.p1, q = pts[far.id] || far; if (c && q) out.push({ kind: 'swing', c, r: Math.hypot(q.x - c.x, q.y - c.y), from: Math.atan2(q.y - c.y, q.x - c.x), x: c.x + (q.x - c.x) * Math.cos(a) - (q.y - c.y) * Math.sin(a), y: c.y + (q.x - c.x) * Math.sin(a) + (q.y - c.y) * Math.cos(a), hostId: bar.id }); } return out; }
    if (tool === 'bar') { if (draft?.held) out.push({ kind: 'end', ...endOf(draft), hostId: draft.hostId }); return out; }
    const c = step && mine().find(q => q.id === step.id); if (!c || tool) return out;
    if (step.kind === 'plate') { const L = S.topo.params[c.gParam], H = S.topo.params[c.r1Param], a = asking ? c.p1 : pts[c.p1.id]; if (c === base()) out.push({ kind: 'cols', part: c.id, x: a.x + L + 6.5, y: a.y + H / 2 }, { kind: 'rows', part: c.id, x: a.x + L / 2, y: a.y + H + 6.5 }); }
    if (step.kind === 'bar') { const end = freeEnd(c), hold = c[end === 'p1' ? 'p2' : 'p1']; if (end) out.push({ kind: 'bar', part: c.id, from: pts[hold.id], x: pts[c[end].id].x, y: pts[c[end].id].y, hostId: c.id, turn: !c.motorMount }); }
    return out;
  }
  const freeEnd = c => { const used = p => mine().some(o => o !== c && actuatorHostPoints(o).some(q => q.id === p.id)); return used(c.p1) && !used(c.p2) ? 'p2' : used(c.p2) && !used(c.p1) ? 'p1' : ''; };
  const startOf = d => holes().find(h => h.holeId === d.holeId), endOf = d => { const h = startOf(d), a = d.deg * Math.PI / 180, L = (d.holes - 1) * P; return { x: h.x + L * Math.cos(a), y: h.y + L * Math.sin(a) }; };
  /** 桿子跟著游標：孔數取整、角度靠近 15 度的倍數就吸附；末端碰到別的孔就接上。 */
  function pull(d, q, snap = true) {
    const h = d.from || startOf(d); let dx = q.x - h.x, dy = q.y - h.y, join = null;
    const hit = snap && holes().filter(k => k.hostId !== d.hostId && k.holeId !== d.holeId).map(k => ({ ...k, d: Math.hypot(k.x - q.x, k.y - q.y) })).sort((a, b) => a.d - b.d)[0]; if (hit && hit.d < 4.5) { const L = Math.hypot(hit.x - h.x, hit.y - h.y); if (L > 7 && Math.abs(L / P - Math.round(L / P)) * P < .02) { join = { hostId: hit.hostId, holeId: hit.holeId }; dx = hit.x - h.x; dy = hit.y - h.y; } }
    let deg = Math.atan2(dy, dx) * 180 / Math.PI; const near15 = Math.round(deg / 15) * 15; if (!join && Math.abs(deg - near15) < 4) deg = near15; if (!join) deg = Math.round(deg);
    return { ...d, holes: Math.max(BAR.least, Math.min(BAR.most, Math.round(Math.hypot(dx, dy) / P) + 1)), deg, join };
  }

  // ---- 畫線 ----
  function paint() {
    if (!svg) return; document.body.classList.toggle('own-making', on() && hooks.visible()); svg.replaceChildren(); strip.hidden = !on() || !hooks.visible() || hooks.asking(); if (!live() || !api.viewer()) return; const f = frame(); if (!f) return;
    const host = svg.getBoundingClientRect(), ink = hooks.ink(), put = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text) n.textContent = text; svg.append(n); }, xy = (list, z) => flat(f, list, z)?.map(p => [p.x - host.left, p.y - host.top]), path = (list, z, attrs, shut) => { const q = xy(list, z); if (q) put('path', { d: `M${q.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}${shut ? 'Z' : ''}`, fill: 'none', 'stroke-linejoin': 'round', ...attrs }); }, dot = (p, z, r, attrs) => { const q = xy([p], z); if (q) put('circle', { cx: q[0][0].toFixed(1), cy: q[0][1].toFixed(1), r, ...attrs }); }, word = (p, z, text, dy = -16) => { const q = xy([p], z); if (q) put('text', { x: q[0][0] + 12, y: q[0][1] + dy, fill: ink.target, stroke: ink.halo }, text); };
    const bar = (a, b, z, bad) => { const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L * 6.5, uy = (b.y - a.y) / L * 6.5, ring = []; for (let k = 0; k <= 8; k++) { const t = Math.PI / 2 + Math.PI * k / 8; ring.push({ x: a.x + ux * Math.cos(t) - uy * Math.sin(t), y: a.y + uy * Math.cos(t) + ux * Math.sin(t) }); } for (let k = 0; k <= 8; k++) { const t = -Math.PI / 2 + Math.PI * k / 8; ring.push({ x: b.x + ux * Math.cos(t) - uy * Math.sin(t), y: b.y + uy * Math.cos(t) + ux * Math.sin(t) }); } path(ring, z, { stroke: bad ? ink.bad : ink.target, 'stroke-width': 2.5, 'stroke-dasharray': '8 5', fill: bad ? ink.bad : ink.pick, 'fill-opacity': .32, 'data-own': 'bar' }, true); };
    if (tool === 'bar' || tool === 'plate' || device()) { const [g0, g1] = xy([f.a, { x: f.a.x + P, y: f.a.y }]) || [[0, 0], [16, 0]], small = Math.max(2, Math.min(5, Math.hypot(g1[0] - g0[0], g1[1] - g0[1]) * .28)); for (const h of targets()) dot(h, f.lift(h.hostId), over?.holeId === h.holeId ? small + 5 : small, { fill: over?.holeId === h.holeId ? ink.pick : 'none', 'fill-opacity': .5, stroke: ink.pick, 'stroke-width': over?.holeId === h.holeId ? 3 : 1.6, 'data-hole': h.holeId }); }
    if (device() && cand?.hole) dot(cand.hole, f.lift(cand.hole.hostId), 7, { fill: ink.target, stroke: ink.halo, 'stroke-width': 2 });
    if ((tool === 'mg995' || tool === 'tt') && !cand) for (const n of nodes()) dot(n, undefined, over?.id === n.id ? 13 : 10, { fill: ink.pick, 'fill-opacity': .4, stroke: ink.pick, 'stroke-width': 3, 'data-node': n.id });
    if (draft) { const h = startOf(draft); if (h) { const z = f.lift(draft.hostId), e = endOf(draft); bar(h, e, z, note?.bad); dot(h, z, 7, { fill: ink.halo, stroke: ink.pick, 'stroke-width': 3 }); if (draft.join) dot(e, z, 10, { fill: 'none', stroke: ink.pick, 'stroke-width': 3, 'data-join': '' }); word(e, z, `${draft.holes} 孔・${sizeMm(draft.holes)} mm・${draft.deg}°`); } }
    for (const k of knobs()) {
      const z = k.hostId ? f.lift(k.hostId) : undefined, move = drag?.kind === k.kind ? drag.now : null, at = move?.at || k;
      if (k.kind === 'swing') { const end = move ? move.end : cand.end, arc = Array.from({ length: 25 }, (_, i) => { const a = k.from + (cand.start + (end - cand.start) * i / 24) * Math.PI / 180; return { x: k.c.x + k.r * Math.cos(a), y: k.c.y + k.r * Math.sin(a) }; }); path(arc, z, { stroke: '#ffb858', 'stroke-width': 4, 'stroke-dasharray': '10 7', 'data-own': 'arc' }); word(arc.at(-1), z, `${end}°`); dot(arc.at(-1), z, 11, { fill: ink.halo, stroke: '#ffb858', 'stroke-width': 4, 'data-knob': k.kind }); continue; }
      if (move && (k.kind === 'cols' || k.kind === 'rows')) { const c = base(), a = c.p1, L = (move.cols - 1) * P, H = (move.rows - 1) * P; path([[-6.5, -6.5], [L + 6.5, -6.5], [L + 6.5, H + 6.5], [-6.5, H + 6.5]].map(([x, y]) => ({ x: a.x + x, y: a.y + y })), undefined, { stroke: ink.target, 'stroke-width': 2.5, 'stroke-dasharray': '8 5', fill: ink.pick, 'fill-opacity': .2 }, true); }
      if (move && k.kind === 'bar') bar(k.from, at, z);
      const c = k.part && mine().find(q => q.id === k.part), n = k.kind === 'cols' ? move?.cols ?? count(c, 'gParam') : k.kind === 'rows' ? move?.rows ?? count(c, 'r1Param') : k.kind === 'bar' ? move?.holes ?? count(c, 'lenParam') : 0; if (n) word(at, z, `${n} 孔・${sizeMm(n)} mm`); dot(at, z, 10, { fill: ink.halo, stroke: ink.pick, 'stroke-width': 4, 'data-knob': k.kind });
    }
    if (step?.kind === 'pin') { const q = pointsOf(workNow(), id)[step.id]; if (q) dot(q, undefined, 13, { fill: 'none', stroke: ink.pick, 'stroke-width': 4 }); }
  }

  // ---- 滑鼠與手指 ----
  function build() {
    if (svg) return; document.head.append(Object.assign(el('style', '', CSS), { id: 'ownCss' })); const host = document.getElementById('view3d'); svg = document.createElementNS(NS, 'svg'); svg.id = 'ownLines'; svg.setAttribute('aria-hidden', 'true'); host.append(svg);
    strip = Object.assign(el('div'), { id: 'ownSteps', hidden: true }); strip.setAttribute('aria-label', '做過的步驟'); document.querySelector('.canvas-wrap').append(strip);
    const swallow = e => { e.stopImmediatePropagation(); e.preventDefault(); };
    host.addEventListener('pointerdown', e => { if (!live() || e.button > 0 || !e.isPrimary || e.target.closest?.('button,input,select,a,summary,#pickBar')) return; if (down([e.clientX, e.clientY], e.pointerType === 'mouse')) { swallow(e); try { host.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有指標可以抓 */ } } }, true);
    host.addEventListener('pointermove', e => { if (!live()) return; if (move([e.clientX, e.clientY], e)) swallow(e); }, true);
    host.addEventListener('pointerup', e => { if (drag && e.isPrimary) { swallow(e); up([e.clientX, e.clientY], e.pointerType === 'mouse'); } }, true);
    host.addEventListener('pointercancel', () => { if (drag) { drag = null; paint(); } }, true);
    document.addEventListener('keydown', e => {
      if (!live() || document.querySelector('dialog[open]')) return; const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
      if (e.key === 'Escape' && (tool || draft || cand)) { e.stopImmediatePropagation(); if (draft) { draft = drag = null; tell(''); } else reset(); hooks.redo(); }
      if (e.key === 'Enter' && !typing && !/^(BUTTON|SUMMARY|A)$/.test(document.activeElement?.tagName) && (draft?.held || cand?.work)) { e.preventDefault(); draft ? putBar() : device() ? putDevice() : cand.mirror ? putMirror() : cand.plate ? putPlate() : putMotor(); }
    }, true);
  }
  function down(p, mouse) {
    const f = frame(); if (!f) return false; const reach = mouse ? 12 : 24, k = near(f, knobs(), p, reach + 4); if (k) { drag = { ...k, p, mouse, now: null }; over = null; return true; }
    if (hooks.asking()) return false;
    if (tool === 'bar') {
      if (draft?.follow) { draft = { ...draft, follow: false }; putBar(); return true; }
      const h = near(f, holes(), p, reach); if (!h) return false; tell(''); draft = { hostId: h.hostId, holeId: h.holeId, holes: 8, deg: 0, join: null }; drag = { kind: 'end', hostId: h.hostId, p, mouse, fresh: true }; paint(); return true;
    }
    if (device()) {
      const h = near(f, targets(), p, reach);
      if (!h) return false;
      if (tool === 'slide') suggest(tool, { hole: h, hostId: h.hostId, holeId: h.holeId, stroke: cand?.stroke ?? 64, deg: cand?.deg ?? 90 });
      else if (!cand?.hole) { cand = { hole: h }; tell(''); over = null; hooks.redo(); }
      else suggest(tool, { hole: cand.hole, hostId: cand.hole.hostId, holeId: cand.hole.holeId, barId: h.hostId, barHoleId: h.holeId });
      return true;
    }
    if (tool === 'plate' && !cand) { const h = near(f, grips(), p, reach); if (h) { offerPlate(h); return true; } }
    if ((tool === 'mg995' || tool === 'tt') && !cand) { const n = near(f, nodes(), p, reach + 6); if (n) { offer(n.id); return true; } }
    return false;
  }
  function move(p, e) {
    const f = frame(); if (!f) return false; const host = document.getElementById('view3d');
    if (!drag) {
      if (draft?.follow && !e.buttons) { const q = under(f, p, f.lift(draft.hostId)); if (q) { draft = pull(draft, q); tell(''); paint(); } return true; }
      if (e.pointerType !== 'mouse' || e.buttons || !tool || hooks.asking()) return false; const was = over; over = device() ? near(f, targets(), p, 12) : tool === 'bar' ? near(f, holes(), p, 12) : tool === 'plate' ? !cand && near(f, grips(), p, 12) || null : !cand ? near(f, nodes(), p, 18) : null; if ((was?.holeId || was?.id) !== (over?.holeId || over?.id)) { host.style.cursor = over ? 'pointer' : ''; paint(); } return !!over;
    }
    if (drag.fresh && Math.hypot(p[0] - drag.p[0], p[1] - drag.p[1]) < 6) return true; drag.fresh = false; drag.moved = true;
    const q = under(f, p, drag.hostId ? f.lift(drag.hostId) : undefined); if (!q) return true; const a = base().p1, near1 = (v, lim) => Math.max(lim.least, Math.min(lim.most, Math.round((v - 6.5) / P) + 1));
    if (drag.kind === 'end') { draft = pull(draft, q); tell(''); }
    else if (drag.kind === 'cols' || drag.kind === 'rows') { const c = base(), cols = drag.kind === 'cols' ? near1(q.x - a.x, PLATE) : count(c, 'gParam'), rows = drag.kind === 'rows' ? near1(q.y - a.y, PLATE) : count(c, 'r1Param'); drag.now = { cols, rows, at: drag.kind === 'cols' ? { x: a.x + (cols - 1) * P + 6.5, y: a.y + (rows - 1) * P / 2 } : { x: a.x + (cols - 1) * P / 2, y: a.y + (rows - 1) * P + 6.5 } }; }
    else if (drag.kind === 'bar') { const d = pull({ from: drag.from, hostId: drag.part, holeId: '' }, q, false), deg = drag.turn ? d.deg : Math.atan2(drag.y - drag.from.y, drag.x - drag.from.x) * 180 / Math.PI, r = (d.holes - 1) * P; drag.now = { holes: d.holes, deg, at: { x: drag.from.x + r * Math.cos(deg * Math.PI / 180), y: drag.from.y + r * Math.sin(deg * Math.PI / 180) } }; }
    else if (drag.kind === 'swing') { let deg = (Math.atan2(q.y - drag.c.y, q.x - drag.c.x) - drag.from) * 180 / Math.PI; while (deg - cand.end > 180) deg -= 360; while (deg - cand.end < -180) deg += 360; deg = Math.max(-180, Math.min(180, Math.round(deg / 5) * 5)); drag.now = { end: deg === cand.start ? deg + 5 : deg, at: q }; }
    paint(); return true;
  }
  function up(p, mouse) {
    const d = drag; drag = null;
    if (d.kind === 'end') { if (d.moved) { draft = { ...draft, held: true }; if (mouse) { putBar(); return; } } else if (mouse) draft = { ...draft, follow: true }; else draft = { ...draft, held: true }; hooks.redo(); return; }
    if (!d.now) { paint(); return; }
    if (d.kind === 'swing') { offer(cand.nodeId, { start: cand.start, end: d.now.end, face: cand.face, exact: true }); return; }
    if (d.kind === 'bar') reshapeBar(d.part, d.now.holes, d.turn ? d.now.deg : undefined); else reshape(d.part, d.kind === 'cols' ? { cols: d.now.cols } : { rows: d.now.rows });
  }
  const reshape = (part, size) => run('正在換成新尺寸…', w => { const r = resizePart(w, id, part, size); return r.ok ? { ...r, redo: part === base().id } : r; }, (r, s) => `尺寸改好了，${part === base().id ? '已重新裝好' : '沒有互撞'}。${(s.said || []).filter(t => /底盤改成/.test(t)).join('')}`);
  const reshapeBar = (part, holesNow, deg) => run('正在改桿子…', w => { const r = resizePart(w, id, part, { cols: holesNow }); return r.ok && deg !== undefined ? turnBar(r.work, id, part, deg) : r; }, () => '桿子改好了，沒有互撞。');

  // ---- 面板 ----
  const say = (cls, text) => el('div', `sg-note ${cls}`, text), num = (label, key, value, commit, more = {}) => { const l = el('label', '', label), i = Object.assign(el('input'), { type: 'number', inputMode: 'numeric', step: 1, value, ...more }); i.dataset.key = `own/${key}`; i.onchange = () => { if (!i.checkValidity()) { i.reportValidity(); return; } commit(Number(i.value)); }; l.append(i); return l; };
  const pair = (...n) => { const d = el('div', 'sg-two'); d.append(...n); return d; }, toggle = (list, now, set) => { const d = el('div', 'sg-two'); for (const [v, t] of list) { const b = button(t, () => { if (v !== now) set(v); }); b.dataset.own = v; b.setAttribute('aria-pressed', String(v === now)); d.append(b); } return d; };
  function panel(body) {
    const asking = hooks.asking(), only = mine().length < 2, hasMotor = mine().some(c => c.motorMount || c.type === 'syringe');
    if (!asking) { const t = el('div', 'own-tools'); for (const [k, name] of [['plate', '板子'], ['bar', '桿子'], ['mg995', '舵機'], ['tt', '馬達'], ['slide', '滑軌'], ['syringe', '針筒']]) { const b = button(name, () => tool === k ? (reset(), tell(""), hooks.redo()) : pickTool(k)); b.dataset.tool = k; b.setAttribute('aria-pressed', String(tool === k)); t.append(b); } const more = button('更多', () => hooks.flat(group().root)); more.title = '齒輪：到平面圖加'; more.setAttribute('aria-label', '更多：到平面圖加齒輪'); more.dataset.tool = 'more'; t.append(more); body.append(t); }
    if (note) body.append(say(note.bad ? 'bad' : 'ok', note.text));
    if (asking) { const c = base(), up = mod().source === OWN_UPRIGHT; body.append(toggle([['up', '立起來'], ['flat', '平放']], up ? 'up' : 'flat', v => run('', w => ({ ok: true, work: standOwn(w, id, v === 'up') }))), plateFields(c, up)); return ['板子多大、放哪裡', '拖藍色圓點或打數字；要換地方就點 3D 上亮起來的面。']; }
    if (device()) {
      const name = deviceName(tool);
      if (!cand) return ['點底板上的一個孔', tool === 'slide' ? '這裡會裝舵機。' : '先選固定端，再點沒有馬達的桿子。'];
      if (tool === 'slide' || cand.edit) {
        const { hole, hostId, holeId, stroke, deg } = cand;
        deviceFields(body, tool, { hole, hostId, holeId, stroke, deg }, cand.edit);
      }
      body.append(button('取消', () => { reset(); tell(''); hooks.redo(); }, 'own-mirror'));
      if (cand.wait) return ['正在試裝…', '檢查會不會撞到。'];
      if (tool === 'syringe' && !cand.edit && !cand.work) return ['點桿子上的一個孔', '選推桿要接的地方。'];
      return [cand.bad ? '請調整行程或換孔' : name + '這樣裝好嗎？', tool === 'slide' ? '行程每格 8 mm，方向每次轉 90 度。' : '行程 ' + cand.stroke + ' mm。'];
    }
    if (cand?.mirror) {
      body.append(button('取消', () => { reset(); hooks.redo(); }, 'own-mirror'));
      return ['左右這樣開合好嗎？', `兩根桿子一起開合。齒輪各 ${cand.teeth} 齒。${cand.size ? `底板會加大到 ${cand.size.cols} × ${cand.size.rows} 孔。` : ''}`];
    }
    if (tool === 'bar') { if (draft) { body.append(pair(num('孔數', 'holes', draft.holes, v => { draft = { ...draft, holes: v, join: null, held: true, follow: false }; hooks.redo(); }, { min: BAR.least, max: BAR.most }), num('方向（度）', 'deg', draft.deg, v => { draft = { ...draft, deg: v, join: null, held: true, follow: false }; hooks.redo(); }, { min: -360, max: 360 }))); return [draft.follow ? '再點一下放好' : '桿子多長、朝哪裡', '一孔 8 mm。拉到別的孔上，兩端都會接起來。']; } return ['從一個孔拉出桿子', '按住一個孔往外拉，或點一下孔再點終點。']; }
    if (tool === 'plate') { if (!cand) return ['點桿子上的一個孔', '板子會用兩個插銷固定，跟著桿子一起動。']; body.append(pair(num('長（孔）', 'pc', cand.cols, v => offerPlate(cand.hole, v, cand.rows), { min: PLATE.least, max: PLATE.most }), num('寬（孔）', 'pr', cand.rows, v => offerPlate(cand.hole, cand.cols, v), { min: PLATE.least, max: PLATE.most }), el('small', 'sg-head', `${sizeMm(cand.cols)} × ${sizeMm(cand.rows)} mm`))); return ['板子這樣放好嗎', '要裝夾爪：小夾爪 9 × 7 孔，大一點的 11 × 9 孔。']; }
    if (tool) {
      if (!cand) return ['點一個插銷', '馬達會裝在板子背面，帶動這根桿子。'];
      if (tool === 'mg995') body.append(pair(num('從（度）', 'start', cand.start, v => offer(cand.nodeId, { start: v, end: cand.end, face: cand.face, exact: true }), { min: -180, max: 180 }), num('轉到（度）', 'end', cand.end, v => offer(cand.nodeId, { start: cand.start, end: v, face: cand.face, exact: true }), { min: -180, max: 180 })));
      if (cand.face || cand.bad) body.append(toggle([['back', '裝在背面'], ['front', '裝在正面']], cand.face || '', v => offer(cand.nodeId, { start: cand.start, end: cand.end, face: v })));
      return [cand.wait ? '正在找裝得下的方向…' : cand.bad ? '這裡裝不下' : `看一下${tool === 'tt' ? '馬達' : '舵機'}這樣裝好嗎`, tool === 'tt' ? '馬達會一直轉。要停在角度上請用舵機。' : '拖黃色圓點改角度，或直接打數字。'];
    }
    const s = step && stepsOf(workNow(), id).find(q => q.kind === step.kind && q.id === step.id); if (!s) step = null;
    if (s?.kind === 'slide' || s?.kind === 'syringe') {
      const c = mine().find(q => q.id === s.id), slide = s.kind === 'slide';
      const gear = slide && mine().find(q => q.id === c.pinion);
      deviceFields(body, s.kind, slide ? { hostId: gear.motorMount.frameBody, holeId: gear.p1.id, stroke: parseInt(s.size, 10), deg: c.axisDeg } : { stroke: c.spec.stroke }, s.id);
      body.append(button('拿掉' + s.name, () => run('正在拿掉…', w => (slide ? dropSlide : dropSyringe)(w, id, s.id), () => { step = null; return '已拿掉，可以復原。'; }), 'own-mirror'));
      return ['改「' + s.name + '」', slide ? '行程每格 8 mm。' : '行程至少要和目前伸出的一樣長。'];
    }
    if (s?.kind === 'plate') { body.append(plateFields(mine().find(c => c.id === s.id), s.id === base().id && mod().source === OWN_UPRIGHT)); if (s.id !== base().id) { body.append(button('拿掉這片板子', () => run('正在拿掉…', w => dropPart(w, id, s.id), () => { step = null; return '已拿掉，可以復原。'; }))); return [`改「${s.name}」`, '用兩個插銷固定在桿子上。']; } return [`改「${s.name}」`, '拖藍色圓點或打數字，會重新裝好並檢查互撞。']; }
    if (s?.kind === 'bar') { const c = mine().find(q => q.id === s.id), pts = pointsOf(workNow(), id), e = freeEnd(c), from = pts[c[e === 'p1' ? 'p2' : 'p1'].id], to = pts[c[e || 'p2'].id], deg = Math.round(Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI), list = [num('孔數', 'len', count(c, 'lenParam'), v => reshapeBar(c.id, v), { min: BAR.least, max: BAR.most })]; if (e && !c.motorMount) list.push(num('方向（度）', 'turn', deg, v => reshapeBar(c.id, count(c, 'lenParam'), v), { min: -360, max: 360 })); body.append(pair(...list), button('拿掉這根桿子', () => run('正在拿掉…', w => dropPart(w, id, c.id), r => { step = null; return `已拿掉${r.gone > 1 ? `，連同接在上面的 ${r.gone - 1} 片` : ''}，可以復原。`; }))); return [`改「${s.name}」`, `整根 ${sizeMm(count(c, 'lenParam'))} mm。${e ? '拖藍色圓點也可以。' : ''}`]; }
    if (s?.kind === 'pin') { const pairs = pinPairs(workNow(), s.id), locked = pairs.every(q => q.locked), act = locked ? planPinUnlock : planPinLock; if (pairs.length) body.append(toggle([['turn', '可以轉'], ['lock', '鎖住不轉']], locked ? 'lock' : 'turn', () => run('正在改插銷…', w => { let comps = w.comps; for (const q of pairs) { const r = act({ ...w, comps, points: pointsOf(w, id) }, q); if (!r.ok) return { ok: false, reason: r.message }; comps = r.comps || comps; } return { ok: true, work: { ...w, comps } }; }, () => locked ? '改成可以轉。' : '鎖住了，兩片會一起動。'))); return ['改插銷', '可以轉的才會被馬達帶動。']; }
    const gears = reductionsOf(workNow(), id), geared = s && gears.find(g => s.kind === 'motor' ? g.motor === s.id : s.kind === 'gear' && [g.small, g.big].includes(s.id));
    const mirror = s && mirrorsOf(workNow(), id).find(q => s.kind === 'motor' ? q.motor === s.id :
      s.kind === 'mirror' ? q.bar === s.id : s.kind === 'gear' && (geared?.motor === q.motor || [q.driver, q.follower].includes(s.id)));
    if (mirror) {
      body.append(button('拿掉對開', () => run('正在拿掉…', w => dropMirror(w, id, mirror.bar), () => {
        step = { kind: 'motor', id: mirror.motor };
        return '已拿掉對開，原來的桿子還在。';
      }), 'own-mirror'));
      return ['左右對開', '舵機讓兩根桿子一起開合。要改角度或減速，先拿掉對開。'];
    }
    if (s?.kind === 'motor' || geared) {
      const c = mine().find(q => q.id === (geared ? geared.bar : s.part)), motor = geared ? geared.motor : s.id, host = geared ? mine().find(q => q.id === geared.small) : c, servo = host.motorType === 'mg995', face = host.motorMount.face, from = geared ? geared.start : c.servoStart, to = geared ? geared.end : c.servoEnd;
      const swing = (a, b) => run('正在檢查新的角度…', async (w, tick) => { let r = geared ? dropReduction(w, id, motor) : { ok: true, work: w }; const n = geared ? mine().find(q => q.id === geared.big).p1.id : c.motorMount.center; if (r.ok) r = dropMotor(r.work, id, motor); if (r.ok) r = addMotor(r.work, id, { nodeId: n, type: servo ? 'mg995' : 'tt', face, start: a, end: b, outputId: c.id }); return r.ok && geared ? addReduction(r.work, id, { motor: r.motor, teeth: geared.teeth }, tick) : r; }, () => '角度改好了，沒有互撞。');
      if (servo) body.append(pair(num('從（度）', 'from', from, v => swing(v, to), { min: -180, max: 180 }), num('轉到（度）', 'to', to, v => swing(from, v), { min: -180, max: 180 })));
      if (servo && c.type === 'bar') body.append(gearBox(motor, geared), button('做成左右對開', () => offerMirror(c.id), 'own-mirror'));
      body.append(button(`拿掉${servo ? '舵機' : '馬達'}`, () => run('正在拿掉…', w => { const r = geared ? dropReduction(w, id, motor) : { ok: true, work: w }; return r.ok ? dropMotor(r.work, id, motor) : r; }, () => { step = null; return '已拿掉，桿子和插銷留著。可以復原。'; })));
      return [geared ? `舵機帶 12 齒，再帶 ${geared.teeth} 齒` : `改「${s.name}」`, geared ? `桿子轉得比較慢，力氣是原來的 ${f1(geared.teeth / 12)} 倍。角度是桿子轉的角度。` : `外殼裝在${face === 'back' ? '背面' : '正面'}。`];
    }
    return hasMotor ? ['做好了，試動看看', '已經在車上，不用再裝一次。點下面任何一步都能回去改。'] : only ? ['從板上的孔拉出桿子', '桿子會自動用插銷接在那個孔。'] : ['裝上會動的來源', SWING.has(fn) ? '舵機轉到指定的角度，適合手臂和夾爪。' : '馬達一直轉，適合滾輪。'];
  }
  const mirrorSource = () => JSON.stringify([workNow(), S.topo.robot]);
  async function offerMirror(bar) {
    reset(); tell('');
    const token = ticket, source = S.comps, work = workNow();
    let proposal;
    await busy(hooks.box(), api, '正在試裝對開齒輪…', async tick => {
      const r = await addMirror(work, id, { bar }, tick);
      if (token !== ticket || source !== S.comps) return '';
      if (!r.ok) { tell(why(r.reason), true); return ''; }
      const seated = await settle(r.work, S.topo.robot, fn, id, { redo: r.redo, tick });
      if (token !== ticket || source !== S.comps) return '';
      if (seated.hit) { tell(why(seated.hit), true); return ''; }
      proposal = { ...r, ...seated, mirror: true };
      return '';
    });
    if (token !== ticket || !on()) return;
    // busy 結束會重建作品，從這時才開始檢查預覽期間有沒有改動。
    if (proposal) cand = { ...proposal, source: mirrorSource() };
    hooks.redo();
    if (cand?.mirror && token === ticket) {
      const parts = new Set([cand.driver, cand.follower, cand.other]);
      const fresh = solidsAt(cand.work, {})?.solids.filter(p => parts.has(p.partId));
      api.viewer()?.glow?.ghostSolids?.(fresh, ONE, hooks.ink().target);
    }
  }
  function putMirror() {
    const c = cand;
    if (!c?.mirror) return;
    if (c.source !== mirrorSource()) { reset(); tell('作品改過了，請再試一次對開。', true); hooks.redo(); return; }
    run('正在裝上…', () => c, () => {
      step = { kind: 'mirror', id: c.bar };
      return '裝好了，試試左右開合。';
    });
  }
  /** 齒輪減速：選大齒輪幾齒；底板不夠大會自動加大，再檢查互撞。 */
  function gearBox(motor, now) {
    const d = el('div', 'sg-props'), s = el('select'), l = el('label', '', '齒輪減速（大齒輪）'); s.dataset.key = 'own/teeth'; s.append(new Option('不加，舵機直接帶動', '0'), ...TEETH.map(n => new Option(`${n} 齒：力氣 ${f1(n / 12)} 倍，慢 ${f1(n / 12)} 倍`, String(n)))); s.value = String(now?.teeth || 0); l.append(s); d.append(l);
    s.onchange = () => { const teeth = Number(s.value); run(teeth ? '正在找放得下的位置…' : '正在拿掉齒輪…', async (w, tick) => { const r = now ? dropReduction(w, id, motor) : { ok: true, work: w, motor }; if (!r.ok || !teeth) return r; return addReduction(r.work, id, { motor: r.motor, teeth }, tick); }, r => { const m = reductionsOf(r.work, id)[0]; step = { kind: 'motor', id: String(m?.motor || r.motor || motor) }; return teeth ? `裝好了，力氣是原來的 ${f1(teeth / 12)} 倍。${r.size ? `底板加大到 ${r.size.cols} × ${r.size.rows} 孔。` : ''}${r.note || ''}` : '改回舵機直接帶動。'; }); };
    return d;
  }
  const f1 = v => Math.round(v * 10) / 10;
  function plateFields(c, up) { return pair(num('長（孔）', 'cols', count(c, 'gParam'), v => reshape(c.id, { cols: v }), { min: PLATE.least, max: PLATE.most }), num(up ? '高（孔）' : '寬（孔）', 'rows', count(c, 'r1Param'), v => reshape(c.id, { rows: v }), { min: PLATE.least, max: PLATE.most }), el('small', 'sg-head', `${sizeMm(count(c, 'gParam'))} × ${sizeMm(count(c, 'r1Param'))} mm`)); }
  /** 主要按鈕：下一步該做什麼。 */
  function next() {
    if (device()) return cand?.work ? ['確認裝' + deviceName(tool), putDevice, 0] : [cand?.wait ? '正在試裝…' : cand?.edit ? '請調整行程' : tool === 'syringe' && cand ? '點桿子上的孔' : '點底板上的孔', () => {}, 0];
    if (cand?.mirror) return ['確認對開', putMirror, 0];
    if (tool === 'bar') return draft?.held ? ['放好桿子', () => putBar(), 0] : ['點一個孔開始拉', () => {}, 0];
    if (tool === 'plate') return cand?.work ? ['放好板子', () => putPlate(), 0] : ['點桿子上的一個孔', () => {}, 0];
    if (tool) return cand?.work ? [`確認裝${tool === 'tt' ? '馬達' : '舵機'}`, () => putMotor(), 0] : cand?.bad && tool === 'tt' ? ['改用舵機', () => { const n = cand.nodeId; pickTool('mg995'); if (!cand) offer(n); }, 0] : [cand?.wait ? '正在試裝…' : cand ? '改角度或換一面' : '點一個亮起來的插銷', () => {}, 0];
    if (mine().length < 2) return ['拉一根桿子', () => pickTool('bar'), 0]; if (!mine().some(c => c.motorMount || c.type === 'syringe')) return SWING.has(fn) ? ['裝舵機', () => pickTool('mg995'), 0] : ['裝馬達', () => pickTool('tt'), 0]; return ['試動看看', () => { const f = fn; close(); hooks.trial(f); }, 3];
  }
  function steps() {
    if (!strip || strip.hidden) return; const list = stepsOf(workNow(), id), key = JSON.stringify([list, step, tool]); if (strip.dataset.key === key) return; strip.dataset.key = key;
    strip.replaceChildren(el('b', '', '做過的步驟'), ...list.map(q => { const b = button(q.name, () => { reset(); step = { kind: q.kind, id: q.id }; tell(''); rest(); hooks.redo(); }); if (q.size) b.append(el('small', '', q.size)); if (!tool && step?.kind === q.kind && step.id === q.id) b.setAttribute('aria-current', 'step'); return b; })); strip.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return {
    on, fn: () => fn, start, open, close, panel, next, busy: () => on() && !!(tool || drag), root: () => group()?.root,
    tap(x, y) { if (!on() || hooks.asking()) return false; if (tool) return true; const got = (api.viewer()?.partsAt?.(x, y)?.ids || []).map(q => String(q || '').split('/')[0]).find(q => S.comps.some(c => c.id === q)), c = mine().find(q => q.id === got); if (!c) return false; const slide = slidesOf(workNow(), id).find(s => s.parts.includes(c.id)); step = slide ? { kind: 'slide', id: slide.id } : { kind: c.type === 'syringe' ? 'syringe' : c.standardBlank?.kind === 'plate' ? 'plate' : c.type === 'gear' ? 'gear' : 'bar', id: c.id }; tell(''); hooks.redo(); return true; },
    /** 直接到某顆馬達那一步（「馬達夠不夠力」不夠時用）。 */ motor(m) { reset(); tell(''); step = { kind: 'motor', id: String(m) }; hooks.redo(); },
    /** 每次畫面更新後：接上目前的 3D；零件不見了就收起來。 */
    sync() { build(); const v = api.viewer(); if (v && v !== viewer) { off?.(); viewer = v; off = v.subscribeProjection(() => { if (live()) paint(); }); } if (id && !on()) { close(); return; } if (draft && !startOf(draft)) draft = null; if (hooks.asking()) asked = true; else if (asked && !isWorking()) { asked = false; if (on() && !tool && mine().length < 2) { step = null; tell(S.modules.find(m => m.id === group()?.root)?.mount ? '板子裝好了。' : '板子先放在旁邊，還是可以繼續做。'); tool = 'bar'; closer(); hooks.redo(); return; } } paint(); steps(); }
  };
}

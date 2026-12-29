/** 工作台的模擬列：照順序動每個馬達，途中取樣檢查互撞。角度與姿態走原本的求解，不另寫運動計算。 */
import { S, motorAnglesNow } from './state.js';
import { owners, functionById } from './my-robot.js';
import { el, button, nameOf } from './my-robot-ui.js';
import { icon } from './icons.js';

const SPEED = 60, SPIN = 180, CHECK_DEG = 8, CHECK_MS = 130;
const workKey = () => { const { theta, ...params } = S.topo.params || {}; return JSON.stringify([S.comps, S.modules.map(m => [m.id, m.mount]), params]); };

export function createSimulation(api, changed) {
  const bar = Object.assign(el('div'), { id: 'simBar', hidden: true }), go = button('', () => run ? stop() : start(pick), 'sim-go'), list = el('div', 'sim-tracks'), rail = el('div', 'sim-bar'), fill = el('i'), out = el('div', 'sim-out');
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', '模擬'); rail.append(fill); bar.append(go, list, rail, out);
  let tracks = [], pick = 'all', run = null, done = null, shown = '', check = null;
  const paintGo = () => { go.innerHTML = `${icon(run ? 'stop' : 'play', 18)}${run ? '停止' : '模擬'}`; };
  function sync(next) {
    tracks = next; bar.hidden = !next.length; const key = JSON.stringify([next, pick]); if (key === shown) return; shown = key; paintGo();
    if (pick !== 'all' && !next.some(t => t.ids[0] === pick)) pick = 'all';
    list.replaceChildren(...[{ id: 'all', label: '整套動作' }, ...next.map(t => ({ id: t.ids[0], label: t.label }))].map(t => { const b = button(t.label, () => start(t.id)); b.setAttribute('aria-pressed', String(t.id === pick)); return b; })); read(motorAnglesNow());
  }
  const read = a => { out.replaceChildren(...tracks.filter(t => !t.spin).map(t => { const v = a[t.ids[0]] || 0, s = el('span', '', `  ${`M${t.ids[0]}`} ${(v > 0 ? '+' : v < 0 ? '−' : ' ') + Math.abs(v).toFixed(0).padStart(3)}°`); s.style.color = t.color; return s; })); };
  /** 一條軌道的路線：原位 → 上限 → 下限 → 原位；連續轉的走一圈。 */
  function legs(t, rest, ranges) {
    const at = rest[t.ids[0]] || 0, r = ranges[t.ids[0]], full = t.spin || !r || r.hi - r.lo >= 359;
    return (full ? [[at, at + 360]] : [[at, r.hi], [r.hi, r.lo], [r.lo, at]]).filter(([a, b]) => Math.abs(a - b) > 0.01).map(([from, to]) => ({ t, from, to, ms: Math.abs(to - from) / (full ? SPIN : SPEED) * 1000 }));
  }
  async function start(id) {
    stop(); const model = api.model(); if (!tracks.length || !model) return; api.pause();
    check ||= (await import('./material-interference.js')).checkMaterialInterference;
    pick = id; const rest = { ...motorAnglesNow() }, ranges = api.ranges(), plan = tracks.filter(t => id === 'all' || t.ids[0] === id).flatMap(t => legs(t, rest, ranges)), total = plan.reduce((a, l) => a + l.ms, 0);
    const mine = run = { rest, key: workKey(), hits: [], samples: 0, last: {}, at: 0, raf: 0 }; S.holdDraw = true; shown = ''; sync(tracks); changed();
    let t0 = null, held = 0;
    const step = ts => {
      if (run !== mine) return; t0 ??= ts; let t = ts - t0 - held, i = 0; while (i < plan.length && t > plan[i].ms) t -= plan[i++].ms;
      if (i >= plan.length) { finish(mine, id === 'all'); return; }
      const leg = plan[i], a = leg.from + (leg.to - leg.from) * (t / leg.ms), angles = { ...rest }; for (const m of leg.t.ids) angles[m] = a;
      api.pose(angles); read(angles); fill.style.width = `${Math.min(100, (ts - t0 - held) / total * 100)}%`;
      // 輪子整圈轉時外形不變，只檢查會改變位置的馬達。檢查花掉的時間不算進動畫。
      if (!leg.t.spin && Math.abs(a - (mine.last[leg.t.ids[0]] ?? 1e9)) >= CHECK_DEG && ts - mine.at >= CHECK_MS) { mine.last[leg.t.ids[0]] = a; mine.at = ts; const c0 = performance.now(); inspect(mine, leg.t, a); held += performance.now() - c0; }
      mine.raf = requestAnimationFrame(step);
    };
    mine.raf = requestAnimationFrame(step);
  }
  /** 每個功能的實體最低到哪裡（世界座標）。 */
  function lowest(model) {
    const own = owners(S.modules, S.topo.robot), out = {};
    for (const p of [...model.materialParts, ...(model.collisionParts || [])]) { const fn = own.get(p.moduleId) || own.get(/Mod\d+/.exec(p.moduleId || '')?.[0]), m = p.pose?.matrix; if (!fn || !m) continue; for (const loop of p.geometry.outlines || []) for (const q of loop) for (const h of [0, p.geometry.thicknessMm]) { const z = m[2] * q.x + m[6] * q.y + m[10] * h + m[14]; if (!(out[fn] <= z)) out[fn] = z; } }
    return out;
  }
  function inspect(r, t, angle) {
    const model = api.model(); let res; try { res = check(model); } catch (e) { console.error(e); return; } r.samples++;
    // 手臂會不會插進地面：地面＝車體（輪子）的最低點
    const at = Object.entries(lowest(model)).filter(([fn]) => fn !== 'chassis' && fn !== 'electronics'), floor = lowest(model).chassis, deep = Number.isFinite(floor) ? floor - Math.min(...at.map(([, z]) => z)) : 0;
    if (deep > 0.5 && !r.floor?.has(t.ids[0])) { (r.floor ||= new Set()).add(t.ids[0]); r.hits.push({ motor: `floor-${t.ids[0]}`, angle, text: `${t.label} 轉到 ${angle.toFixed(0)}° 會碰到地面（到「機構 → 改零件」把這個方向的角度縮小）` }); }
    if (!res.findings?.length) return; const own = owners(S.modules, S.topo.robot), byId = new Map(S.comps.map(c => [c.id, c])), names = new Set();
    for (const f of res.findings) for (const id of [f.a, f.b, f.partA, f.partB, ...(f.partIds || [])].filter(Boolean).map(String)) { const c = byId.get(id) || byId.get(id.split('/')[0]), fn = own.get(c?.moduleId || /Mod\d+/.exec(id)?.[0]); if (fn) names.add(nameOf(functionById(fn))); }
    if (!r.hits.some(h => h.motor === t.ids[0])) r.hits.push({ motor: t.ids[0], angle, text: `${t.label} 轉到 ${angle.toFixed(0)}°${names.size ? `（${[...names].join('、')}）` : ''}` });
  }
  function release(r) { cancelAnimationFrame(r.raf); run = null; S.holdDraw = false; api.pose(r.rest); read(r.rest); fill.style.width = '0'; paintGo(); window.blocks.draw(); }
  function finish(r, whole) { if (whole || r.hits.length) done = { key: r.key, hits: r.hits, samples: r.samples }; release(r); changed(); }
  function stop() { if (!run) return; const r = run; release(r); changed(); }
  paintGo();
  return { bar, sync, start, stop, result: () => done && done.key === workKey() ? done : null, state: () => [!!run, pick, done?.key === workKey() ? [done.hits.length, done.samples] : 0] };
}

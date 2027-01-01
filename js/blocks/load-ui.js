/** 「組立」那一步的「馬達夠不夠力」：填夾著的東西多重，列出每顆馬達最吃力時的情形。計算在 load-check.js，用到才載入。 */
import { S } from './state.js';
import { button, el, isWorking, workNow } from './my-robot-ui.js';

/** hooks：{ redo(), number(), say(), commit(props), fix(row) 有辦法直接改就回傳動作 } */
export function createLoad(hooks) {
  let key = '', got = null, busy = false;
  const grams = () => Number(S.topo.robot.props?.loadG) || 0, sign = () => { const { theta, ...params } = S.topo.params || {}; return JSON.stringify([S.comps, S.modules.map(m => [m.id, m.mount]), params, S.topo.robot.slots, grams()]); };
  function read() {
    const now = sign(); if (now === key) return got; if (busy || isWorking()) return null; busy = true;
    setTimeout(async () => { try { const { loadCheck, tellLoad, loadHint } = await import('./load-check.js'), r = loadCheck(workNow(), S.topo.robot, { loadG: grams() }); got = { rows: (r?.rows || []).map(q => ({ ...q, text: tellLoad(q), hint: loadHint(q) })), held: !!r?.load }; } catch (e) { console.error(e); got = { rows: [] }; } key = now; busy = false; hooks.redo(); }, 80); return null;
  }
  return {
    panel(body) {
      const r = read(), stale = r || got; if (stale && !stale.rows.length) return; const box = el('div', 'sg-props'); box.id = 'loadCheck'; box.append(el('div', 'sg-head', '馬達夠不夠力'));
      box.append(hooks.number('夾著的東西（g）', 'load', grams() || '', v => { const next = { ...S.topo.robot.props }; if (v > 0) next.loadG = v; else delete next.loadG; hooks.commit(Object.keys(next).length ? next : undefined); }, { min: 0, max: 5000 }));
      if (!r) { box.append(hooks.say('', '正在算…')); body.append(box); return; }
      const bad = r.rows.filter(q => q.level !== 'green'); if (bad.length) for (const q of bad) { const n = hooks.say(q.level === 'red' ? 'bad' : 'warn', q.text + q.hint); n.dataset.load = q.level; box.append(n); const fix = hooks.fix?.(q); if (fix) { const b = button('加齒輪減速…', fix); b.dataset.act = 'gear'; box.append(b); } }
      const fine = r.rows.filter(q => q.level === 'green'); if (fine.length) { const top = [...fine].sort((a, b) => b.use - a.use)[0], n = hooks.say('ok', bad.length ? `其他 ${fine.length} 顆夠力。` : `${fine.length > 1 ? `${fine.length} 顆都夠力，最吃力的是` : ''}${top.text}`); n.dataset.load = 'green'; box.append(n); }
      box.append(el('small', 'sg-head', '估算：MG995 用 4.8 V、TT 用 6 V 的標示值；沒算摩擦、加速和夾緊的力，要實際試。')); body.append(box);
    }
  };
}

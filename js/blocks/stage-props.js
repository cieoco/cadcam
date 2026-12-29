/** 工作台的比賽道具：填球與籃子的尺寸，算這台車拿不拿得到，並在 3D 畫出來。計算在 prop-check.js，這裡只有畫面。 */
import { S } from './state.js';
import { groupsOf } from './my-robot.js';
import { el } from './my-robot-ui.js';
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { judge, lowestOf, reachOf } from './prop-check.js';

const FIELDS = [['ballMm', '球直徑', 10, 200], ['rimMm', '籃口離地', 1, 1000], ['openMm', '籃口寬', 20, 1000]], NAMES = Object.fromEntries(BUILTIN_MODULES.map(m => [m.id, m.name]));
export function createProps(api, redo) {
  let key = '', reach = null;
  const now = () => S.topo.robot?.props || {}, set = () => FIELDS.some(([k]) => now()[k] > 0);
  const sign = () => { const { theta, ...params } = S.topo.params || {}; return JSON.stringify([S.comps, S.modules.map(m => [m.id, m.mount]), params, S.topo.robot.slots, now().ballMm]); };
  /** 量一次要一兩秒：東西改過才重算，算好再重畫。 */
  function read() {
    const k = sign(); if (k === key) return reach; key = k; reach = null; if (!(now().ballMm > 0)) return null;
    setTimeout(() => { if (key !== k) return; try { reach = reachOf({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, assemblyMembers: S.topo.assemblyMembers }, S.topo.robot, now().ballMm); } catch (e) { console.error(e); reach = { why: 'unknown' }; } redo(); api.redraw3D(); }, 40);
    return null;
  }
  return {
    set, ready: () => !!reach,
    fields(body, number, commit) {
      const row = el('div', 'sg-three'); row.id = 'propFields';
      for (const [k, label, min, max] of FIELDS) row.append(number(label, `prop/${k}`, now()[k], v => { const next = { ...now() }; if (v) next[k] = v; else delete next[k]; commit(Object.keys(next).length ? next : undefined); }, { min, max }));
      body.append(el('div', 'sg-head', '比賽道具 mm（要拿球、放籃子才填）'), row);
    },
    /** 檢查結果；沒填就什麼都不顯示。brief：全部通過時只留一行。 */
    result(body, say, brief = false) {
      if (!set()) return; const got = read(); if (now().ballMm > 0 && !got) { body.append(say('', '正在算這台車拿不拿得到…')); return; }
      const claw = groupsOf(S.modules, S.topo.robot, 'gripper')[0], from = id => S.modules.find(m => m.id === id)?.source || '', list = judge(now(), got, { gripper: claw ? from(claw.root) : '', intake: groupsOf(S.modules, S.topo.robot, 'intake').flatMap(g => g.ids.map(from)), names: NAMES });
      if (brief && list.length && list.every(q => q.ok)) { const n = say('ok', `球 ${now().ballMm} mm${now().rimMm ? `、籃口 ${now().rimMm} mm` : ''}：${now().rimMm ? '夾得住、拿得到、放得進。' : '夾得住、拿得到。'}`); n.dataset.prop = 'all'; body.append(n); return; }
      const box = el('div', 'sg-props'); for (const q of list) { const n = say(q.ok === false ? 'bad' : q.ok ? 'ok' : '', q.text); n.dataset.prop = q.kind; box.append(n); }
      if (list.some(q => q.ok !== null)) box.append(el('small', 'sg-head', '只算形狀和高度；夾不夾得緊、會不會滑掉，要實際試。')); body.append(box);
    },
    /** 每次重畫：球跟著夾爪，另外在地上畫一顆虛影，籃子放在手臂掃不到的前方。 */
    dress(scene, on, color) {
      const v = api.viewer(), o = v?.stageOverlay; if (!o?.props) return; const { ballMm: d, rimMm: rim, openMm } = now();
      if (!on || !set() || !reach?.car) { o.props(null); return; }
      const c = reach.car, at = (x, y, z) => [0, 1, 2].map(i => c.o[i] + c.x[i] * (c.front + x) + c.y[i] * y + c.z[i] * (c.ground + z)), part = reach.at && scene.materialParts.find(p => p.partId === reach.plateId), m = part?.pose.matrix, low = lowestOf(reach, (d || 0) / 2), loose = c.tip + 20 + (d || 0) / 2, far = (low ? Math.max(...reach.rows.map(q => q.x)) : loose) + (d || 0) / 2 + 30, side = low?.y || 0;
      o.props({ axes: [c.x, c.y, c.z], ball: d ? { d, at: m ? [0, 1, 2].map(i => m[i] * reach.at[0] + m[4 + i] * reach.at[1] + m[8 + i] * reach.at[2] + m[12 + i]) : at(low ? low.x : loose, side, d / 2), spot: m && low ? at(low.x, low.y, d / 2) : null } : null,
        basket: rim > 0 ? { open: openMm || Math.max(80, (d || 0) + 40), h: rim, at: at(far + (openMm || Math.max(80, (d || 0) + 40)) / 2, side, 0), text: `籃口 ${rim} mm` } : null, ...color });
    }
  };
}

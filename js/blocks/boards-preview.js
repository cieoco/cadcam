/** 選了控制板之後，先看每塊板建議放哪裡，按確認才裝；每塊都可以改放別的地方。
 *  位置由 robot-space.js 算（和真的裝上是同一套），這裡只有清單與 3D 外框。用到才載入。 */
import { el } from './my-robot-ui.js';
import { planRobot } from './robot-space.js';

const NS = 'http://www.w3.org/2000/svg', short = t => t.replace(/（.*）/, '');
/** 兩個方塊的 12 條邊。 */
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
const errors = p => p.issues.filter(i => i.level === 'error' && i.keys?.some(k => k.startsWith('board-')));
/** 依目前的作品排一次；robot 不會被改。 */
export function tryBoards(work, robot) { const r = structuredClone(robot), p = planRobot(work, r); return p.plan ? { robot: r, ...p } : null; }
/** 換一塊板的位置：{ ok, … } 或 { ok:false, why }。 */
export function moveBoard(work, draft, key, zone) {
  const robot = structuredClone(draft.robot), place = { ...robot.space?.place }; place[key] = { zone }; const old = draft.plan.items.find(i => i.key === key)?.zone, other = /^side|^cabin$/.test(zone) && draft.ch.decks && draft.plan.items.find(i => i.board && i.key !== key && i.zone === zone); if (other) place[other.key] = { zone: old };   // 那裡已經有板子：兩塊對調
  robot.space = { ...robot.space, place }; const next = tryBoards(work, robot), bad = next && errors(next.plan).find(i => i.keys.includes(key)) || next && errors(next.plan).length > errors(draft.plan).length && errors(next.plan)[0];
  if (!next) return { ok: false, why: '這個車體不能排板子。' }; const got = next.plan.items.find(i => i.key === key); return bad || got?.zone !== zone ? { ok: false, why: bad?.text || '這裡放不下。' } : { ok: true, ...next };
}
/** hooks：{ work(), choose(label,key,options,value,commit), say(cls,text), zones() [[id,名稱]], flat(plan, points) → 畫面座標, host() 3D 容器, viewer(), ink(), redo() } */
export function createBoardsPreview(hooks) {
  let draft = null, note = '', svg = null, viewer = null, off = null;
  const zoneName = z => hooks.zones().find(([id]) => id === z)?.[1] || z, boards = () => draft.plan.items.filter(i => i.board);
  const close = () => { draft = null; note = ''; svg?.replaceChildren(); };
  return {
    on: () => !!draft, close, robot: () => draft?.robot,
    /** 排不出來就回 false，由呼叫端照原來的方式處理。 */
    open(robot) { close(); draft = tryBoards(hooks.work(), robot); if (!draft) return false; hooks.redo(); return true; },
    panel(body) {
      const list = el('div', 'sg-more'); list.id = 'boardsPreview'; list.style.padding = '0';
      for (const i of boards()) { const c = hooks.choose(short(i.label), `boards/${i.key}`, hooks.zones(), i.zone, zone => { const r = moveBoard(hooks.work(), draft, i.key, zone); if (r.ok) { draft = r; note = ''; } else note = `「${short(i.label)}」不能放${zoneName(zone)}：${r.why}`; hooks.redo(); }); list.append(c); }
      body.append(list); if (note) body.append(hooks.say('bad', note)); const r = draft.resize; if (r?.to) body.append(hooks.say('', `車體會改成 ${(r.to.cols - 1) * 8 + 13} × ${(r.to.rows - 1) * 8 + 13} mm，才放得下。`));
      for (const i of errors(draft.plan)) body.append(hooks.say('bad', i.text)); for (const b of draft.unplaced) body.append(hooks.say('', `「${short(b.name)}」還沒有尺寸，先不排。`));
      return ['看板子放哪裡', '3D 上的框是建議的位置。要換地方就在這裡選，裝好後也能搬。'];
    },
    draw() {
      const v = hooks.viewer(); if (v && v !== viewer) { off?.(); viewer = v; off = v.subscribeProjection(() => { if (draft) this.draw(); }); }
      if (!svg) { const host = hooks.host(); if (!host) return; svg = document.createElementNS(NS, 'svg'); svg.id = 'boardsGhost'; svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;overflow:hidden'; host.append(svg); }
      svg.replaceChildren(); if (!draft) return; const r = svg.getBoundingClientRect(), ink = hooks.ink(), put = (tag, attrs, text) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text) n.textContent = text; svg.append(n); }, tags = [];
      for (const i of boards()) {
        const b = draft.plan.at.get(i.key)?.rest?.[0]; if (!b) continue; const [x0, y0, z0] = b.lo, [x1, y1] = b.hi, z1 = Math.min(b.hi[2], z0 + (/^side/.test(i.zone) ? 200 : 45)), q = hooks.flat(draft.plan, [z0, z1].flatMap(z => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x, y, z })))); if (!q) continue;
        const p = q.map(v => [v.x - r.left, v.y - r.top]); put('path', { d: `M${p.slice(0, 4).map(v => v.join(' ')).join('L')}Z`, fill: ink.fill, 'fill-opacity': .3, stroke: 'none' }); put('path', { d: EDGES.map(([a, c]) => `M${p[a].join(' ')}L${p[c].join(' ')}`).join(''), fill: 'none', stroke: ink.line, 'stroke-width': 2, 'stroke-dasharray': '7 5', 'data-board': i.key });
        tags.push([p.slice(4).reduce((s, v) => [s[0] + v[0] / 4, s[1] + v[1] / 4], [0, 0]), short(i.label)]);
      }
      tags.sort((a, b) => a[0][1] - b[0][1]); let last = -1e9; for (const [[x, y], text] of tags) { const at = Math.max(y, last + 20); last = at; put('text', { x, y: at, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 700, fill: ink.text, stroke: ink.halo, 'stroke-width': 4, 'paint-order': 'stroke' }, text); }
    }
  };
}

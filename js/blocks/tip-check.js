/** 靜態翻車估計。車頭沿 +X，左方為上軸叉乘車頭，和重心共用世界原點。 */
import { motorRanges, solidsAt } from './seat-rule.js';
import { summarizeMachine } from './machine-summary.js';
import { assemblyWork } from './assembly-membership.js';
import { groupsOf } from './my-robot.js';

const top = (model, p) => ({ x: p[0], y: model.viewUp === 'z' ? p[1] : -p[2] });
const cross = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const wheel = c => c.wheelWidthMm > 0;

export function supportOf(model, comps) {
  const wheels = new Map(comps.filter(wheel).map(c => [c.id, c]));
  const up = model.viewUp === 'z' ? 2 : 1, contacts = [];
  for (const part of model.materialParts) {
    const c = wheels.get(part.partId);
    if (!c) continue;
    const m = part.pose.matrix, ring = part.geometry.outlines[0];
    // 圓輪用輪心沿輪面向下投影一個半徑，避免離散輪廓隨馬達角度跳動。
    const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
    const down = Math.hypot(m[up], m[4 + up]);
    if (down < 1e-8) continue;
    const r = (c.diameterMm || Math.max(...xs) - Math.min(...xs)) / 2;
    const u = (Math.max(...xs) + Math.min(...xs)) / 2 - r * m[up] / down;
    const v = (Math.max(...ys) + Math.min(...ys)) / 2 - r * m[4 + up] / down;
    for (const z of [0, c.wheelWidthMm]) {
      contacts.push([0, 1, 2].map(i => m[12 + i] + u * m[i] + v * m[4 + i] + z * m[8 + i]));
    }
  }
  const floor = Math.min(...contacts.map(p => p[up]));
  const points = contacts.filter(p => p[up] <= floor + 0.05).map(p => top(model, p))
    .sort((a, b) => a.x - b.x || a.y - b.y);
  const half = ps => {
    const h = [];
    for (const p of ps) {
      while (h.length >= 2 && cross(h.at(-2), h.at(-1), p) <= 1e-8) h.pop();
      h.push(p);
    }
    return h.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())];
}

/** 最近線段的距離，凸包外為負。 */
export function tipOf(polygon, point) {
  if (polygon.length < 3) return null;
  const winding = Math.sign(polygon.reduce((s, a, i) => s + cross(point, a, polygon[(i + 1) % polygon.length]), 0));
  if (!winding) return null;
  let distance = Infinity, outside = false, direction;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length], dx = b.x - a.x, dy = b.y - a.y;
    const x = point.x - a.x, y = point.y - a.y;
    if (winding * cross(a, b, point) < -1e-8) outside = true;
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy)));
    const d = Math.hypot(x - t * dx, y - t * dy);
    if (d < distance) {
      distance = d;
      direction = Math.abs(dy) >= Math.abs(dx) ? (winding * dy > 0 ? '車頭' : '車尾')
        : (winding * dx < 0 ? '左邊' : '右邊');
    }
  });
  return { marginMm: outside ? -distance : distance, direction };
}

function samples(comps) {
  const drives = new Set(comps.filter(wheel).map(c => String(c.p1?.physicalMotor ?? c.physicalMotor)));
  let poses = [{}];
  for (const [id, [lo, hi]] of motorRanges(comps)) {
    if (lo === hi || drives.has(id)) continue;
    const values = [...new Set([lo, 0, hi])];
    // 超過上限時仍讓後面的軸取到各端點。
    if (poses.length * values.length > 27) {
      poses = poses.map((p, i) => ({ ...p, [id]: values[(i + Math.floor(i / 3)) % values.length] }));
    } else poses = poses.flatMap(p => values.map(v => ({ ...p, [id]: v })));
  }
  return poses;
}

/** 有的底盤最上面那片板是反著放的，車頭在 -X；和工作台標「車頭」用同一個規則。 */
function frontSign(model, comps, modules, robot) {
  const ids = robot && new Set(groupsOf(modules, robot, 'chassis')[0]?.ids), plates = new Set(comps.filter(c => c.standardBlank?.kind === 'plate' && (!ids?.size || ids.has(c.moduleId))).map(c => c.id));
  const deck = model.materialParts.filter(p => plates.has(p.partId) && Math.abs(p.pose.matrix[10]) > .9).sort((a, b) => b.pose.matrix[14] - a.pose.matrix[14])[0];
  return deck && deck.pose.matrix[0] < -.5 ? -1 : 1;
}
const OPPOSITE = { 車頭: '車尾', 車尾: '車頭', 左邊: '右邊', 右邊: '左邊' };
const unknown = reason => ({ marginMm: null, reason });
export function worstTip(work) {
  const { fabrication } = work;
  const topo = work.topo || { params: work.params || {}, assemblyMembers: work.assemblyMembers };
  const { comps, modules } = assemblyWork(work.comps, work.modules || [], topo);
  if (!comps.some(wheel)) return unknown('沒有輪子');
  const source = { ...work, topo, comps, modules };
  let worst;
  for (const angles of samples(comps)) {
    const at = solidsAt(source, angles);
    if (!at) return unknown('有姿勢無法求解');
    const summary = summarizeMachine(at.model, comps, fabrication);
    if (summary?.missing.length) return unknown('沒有重量資料：' + summary.missing.join('、'));
    if (!summary?.cgAt?.every(Number.isFinite)) return unknown('缺少重心資料');
    const tip = tipOf(supportOf(at.model, comps), top(at.model, summary.cgAt));
    if (!tip) return unknown('輪子接地點不足三個或在同一直線上');
    if (!worst || tip.marginMm < worst.marginMm) worst = { ...tip, direction: frontSign(at.model, comps, modules, work.robot) < 0 ? OPPOSITE[tip.direction] : tip.direction, angles };
  }
  return worst;
}

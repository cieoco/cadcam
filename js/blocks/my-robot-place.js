/** 還沒接上的機構並排放好，不疊在別的機構裡。只在 2D 平面往右移，不改零件尺寸與內部接合。純資料，無 DOM。 */
import { faceCandidateModel } from './face-candidate.js';
import { withPivotHardware } from '../blocks3d/pivot-hardware.js';
import { motorCollisionParts } from '../blocks3d/motor-collision.js';
import { translateComposite } from './module-operations.js';

export const GAP_MM = 40;
/** 立體外形的左右範圍（含馬達與輪子）；解不出來回 null。 */
export function spanX(work) {
  if (!work.comps.length) return null;
  const s = faceCandidateModel({ work: { ...work, topo: { params: { ...work.params } } } }), base = s?.model; if (!base) return null;
  const model = withPivotHardware(base), xs = [...model.materialParts, ...(model.collisionParts || []), ...motorCollisionParts(model, work.fabrication)].flatMap(p => {
    const m = p.pose.matrix, t = p.geometry.thicknessMm;
    return p.geometry.outlines.flat().flatMap(q => [0, t].map(z => m[0] * q.x + m[4] * q.y + m[8] * z + m[12]));
  });
  return xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : null;
}
/** 把 ids 這一組移到其他機構右邊；原本就分開、或算不出外形時原樣傳回。without＝即將移除、不必避開的設計。 */
export function placeAside(work, ids, without = []) {
  const mine = c => ids.includes(c.moduleId), part = pick => ({ ...work, comps: work.comps.filter(c => pick(c.moduleId)), modules: work.modules.filter(m => pick(m.id)) });
  const a = spanX(part(id => ids.includes(id))), b = spanX(part(id => !ids.includes(id) && !without.includes(id)));
  if (!a || !b || a.min >= b.max || a.max <= b.min) return work;
  const moved = translateComposite(work.comps.filter(mine), work.modules.filter(m => ids.includes(m.id)), Math.ceil((b.max + GAP_MM - a.min) / 8) * 8, 0);
  const comps = new Map(moved.comps.map(c => [c.id, c])), modules = new Map(moved.modules.map(m => [m.id, m]));
  return { ...work, comps: work.comps.map(c => comps.get(c.id) || c), modules: work.modules.map(m => modules.get(m.id) || m) };
}

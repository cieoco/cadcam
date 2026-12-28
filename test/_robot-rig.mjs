// 不用瀏覽器組一台「我的機器人」：放入目錄機構、排空間、組立。
import { inspectModule } from '../tools/blocks-agent-api.mjs';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { instantiateComposite, instantiateTemplate } from '../js/blocks/module-operations.js';
import { motorRanges, motionIssue } from '../js/blocks/seat-rule.js';
import { assign, groupsOf, setFunctions } from '../js/blocks/my-robot.js';
import { removeGroup } from '../js/blocks/my-robot-join.js';
import { ELECTRONICS_DEFAULTS } from '../js/blocks/electronics.js';
import { assembleRobot } from '../js/blocks/robot-assemble.js';

await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });
export async function startRobot(picks, { electronics = null, limit = null } = {}) {
  const rig = { work: { ...normalizeSnapshot({ v: 1, comps: [], modules: [], params: {}, counter: 0 }), ...(limit ? { sizeLimit: limit } : {}) }, robot: { ...setFunctions(null, '', [...Object.keys(picks), ...(electronics ? ['electronics'] : [])]), ...(electronics ? { electronics: { ...ELECTRONICS_DEFAULTS, ...electronics } } : {}) } };
  Object.assign(rig, {
    group: fn => groupsOf(rig.work.modules, rig.robot, fn).at(-1),
    async put(fn, id) {
      const t = builtinTemplate(id); await prepareMotorParts(t);
      const tokens = new Set(rig.work.modules.map(m => m.id)); JSON.stringify(rig.work.comps, (k, v) => { if (k === 'id') tokens.add(v); return v; });
      const w = rig.work, ctx = { counter: w.counter, existingTokens: tokens, usedMotorIds: [...motorRanges(w.comps).keys()] }, one = t.kind !== 'blocks-composite', r = one ? instantiateTemplate(t, ctx) : instantiateComposite(t, ctx), mods = one ? [r.module] : r.modules;
      rig.work = { ...w, comps: [...w.comps, ...r.comps], modules: [...w.modules, ...mods], params: { ...w.params, ...r.params }, counter: r.counter, fabrication: w.fabrication || t.fabrication, assemblyMembers: [...w.assemblyMembers || [], ...mods.map(m => m.id)] };
      rig.robot = assign(rig.robot, fn, mods.map(m => m.id)); return rig.group(fn);
    },
    async swap(fn, id) { const old = rig.group(fn), place = rig.robot.space?.place?.[old.root]; rig.work = removeGroup(rig.work, old.ids).work; rig.robot = assign(rig.robot, null, old.ids); const g = await rig.put(fn, id); if (place) rig.robot.space.place[g.root] = { zone: place.zone }; return g; },
    async build() { let steps = 0; const t = Date.now(), r = await assembleRobot(rig.work, rig.robot, { tick: () => { steps++; } }); rig.work = r.work; rig.robot = r.robot; return { ...r, ms: Date.now() - t, steps }; },
    reopen: () => { const w = rig.work; return normalizeSnapshot(JSON.parse(JSON.stringify(toSnapshot(w.comps, { params: w.params, assemblyMembers: w.assemblyMembers, robot: rig.robot, sizeLimit: w.sizeLimit }, w.counter, { modules: w.modules, fabrication: w.fabrication })))); },
    clash: async w => { for (const fn of Object.keys(rig.robot.slots)) for (const g of groupsOf(w.modules, rig.robot, fn)) { const t = await motionIssue(w, new Set(g.ids)); if (t) return t; } return ''; }
  });
  for (const [fn, id] of Object.entries(picks)) await rig.put(fn, id);
  return rig;
}

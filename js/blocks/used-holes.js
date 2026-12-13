/** Standard parts drill used lattice holes only, unless drill='all'. */
import {attachmentPoint} from '../core/syringe.js';
import {holeWorld,idCounts} from '../core/local-holes.js';
import {pointKeysFor} from './part-types.js';
const hasFaceMount=modules=>Array.isArray(modules)&&modules.some(m=>m?.mount?.face);
const physicalOutput=(m,o,modules)=>o&&typeof o==='object'&&String(o.id||'').startsWith('face-part-')&&o.body&&!modules.some(x=>x?.mount&&!x.mount.face&&x.mount.to?.module===m.id&&x.mount.to?.output===o.id)?{...o,at:undefined}:o;
export const physicalModules=modules=>{if(!Array.isArray(modules))return modules;const face=hasFaceMount(modules);return modules.map(m=>m&&typeof m==='object'?({...m,designInstance:undefined,...(face&&(!m.mount||m.mount.face)?{base:undefined}:{}),...(Array.isArray(m.outputs)?{outputs:m.outputs.map(o=>physicalOutput(m,o,modules))}:{})}):m);};
const faceAssemblyAnchor=(c,p,modules)=>c?.type==='triangle'&&c.standardBlank?.kind==='plate'&&(p?.id===c.p1?.id||p?.id===c.p2?.id)&&p.type==='fixed'&&hasFaceMount(modules);
// The one machining rule (relations.holeRoles delegates here). Used = id seen beyond itself, ground, motor or syringe joint.
// refs：針筒等元件掛在零件上的接點（a／b）；孔位只在有接點掛在此零件時才換算（大作品逐孔逐件換算會很慢）。
const attachRefs=comps=>comps.flatMap(o=>[o?.a,o?.b]).filter(r=>r?.componentId);
export const isHoleUsed=(c,p,comps,{modules,params,use=idCounts(comps,physicalModules(modules)),refs=attachRefs(comps)}={})=>p.manufactured===true||(!faceAssemblyAnchor(c,p,modules)&&['fixed','motor','linear'].includes(p.type))||!!p.physicalMotor||use.get(p.id)>1||refs.some(r=>{const a=r.componentId==c.id&&attachmentPoint(r,comps,params);if(!a)return false;const q=p.u==null?p:holeWorld(c,p);return Math.hypot(a.x-q.x,a.y-q.y)<.001});
export function machinedComps(comps=[],modules,params){const o={modules,params,use:idCounts(comps,physicalModules(modules)),refs:attachRefs(comps)},u=(c,p)=>isHoleUsed(c,p,comps,o);return comps.map(c=>!c?.standardBlank||c.drilled||c.standardBlank.drill=='all'?c:{...c,drilled:1,holes:(c.holes||[]).filter(h=>u(c,h)),undrilled:pointKeysFor(c).filter(k=>c[k]&&!u(c,c[k]))})}
export function undrilledIds(comps,modules,params){const s=new Set;machinedComps(comps,modules,params).forEach((m,i,_,c=comps[i])=>{if(m!=c)for(const p of [...c.holes||[],...m.undrilled.map(k=>m[k])])m.holes.includes(p)||s.add(p.id)});return s}

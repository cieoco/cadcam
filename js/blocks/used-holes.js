/** Standard parts drill used lattice holes only, unless drill='all'. */
import {attachmentPoint} from '../core/syringe.js';
import {holeWorld,holeSide,idCounts} from '../core/local-holes.js';
import {pointKeysFor} from './part-types.js';
import {axleMotors,flangeBolts,axleSpacers} from './axle-set.js';

// 五金的非格孔與軸孔同源。只在加工與顯示時展開，不增加求解節點。
export function axleHoles(comps){
  const rows=new Map();
  for(const c of comps)if(c?.axleSet){
    const a=c.axleSet;
    const add=(p,d,x=0,y=0,layer='AXLE_HOLE')=>{
      const list=rows.get(p.part)||[];
      const u=p.u+x,v=p.v+y;
      if(!list.some(h=>Math.hypot(h.u-u,h.v-v)<.001&&h.diameterMm===d))
        list.push({id:p.part+'.axle'+list.length,u,v,diameterMm:d,layer});
      rows.set(p.part,list);
    };
    for(const p of [a.near,a.far])add(p,22);
    for(const seat of [a.motor,a.motor?.farSeat].filter(Boolean)){
      add(seat,7.2);
      for(const [x,y] of axleMotors[a.motor.type].bolts)add(seat,3.2,x,y,a.motor.type==='jga25'?'M3_COUNTERSINK':'M3_CLEARANCE');
    }
    const rider={part:c.id,u:0,v:0};
    add(rider,8.2);
    if(a.hub)for(const [x,y] of flangeBolts(a.pitch))add(rider,4.3,x,y);
  }
  return rows;
}
const hasFaceMount=modules=>Array.isArray(modules)&&modules.some(m=>m?.mount?.face);
const physicalOutput=(m,o,modules)=>o&&typeof o==='object'&&String(o.id||'').startsWith('face-part-')&&o.body&&!modules.some(x=>x?.mount&&!x.mount.face&&x.mount.to?.module===m.id&&x.mount.to?.output===o.id)?{...o,at:undefined}:o;
export const physicalModules=modules=>{if(!Array.isArray(modules))return modules;const face=hasFaceMount(modules);return modules.map(m=>m&&typeof m==='object'?({...m,designInstance:undefined,...(face&&(!m.mount||m.mount.face)?{base:undefined}:{}),...(Array.isArray(m.outputs)?{outputs:m.outputs.map(o=>physicalOutput(m,o,modules))}:{})}):m);};
const faceAssemblyAnchor=(c,p,modules)=>c?.type==='triangle'&&c.standardBlank?.kind==='plate'&&(p?.id===c.p1?.id||p?.id===c.p2?.id)&&p.type==='fixed'&&hasFaceMount(modules);
// The one machining rule (relations.holeRoles delegates here). Used = id seen beyond itself, ground, motor or syringe joint.
// refs：針筒等元件掛在零件上的接點（a／b）；孔位只在有接點掛在此零件時才換算（大作品逐孔逐件換算會很慢）。
const attachRefs=comps=>comps.flatMap(o=>[o?.a,o?.b]).filter(r=>r?.componentId);
function spacerSites(comps,modules){
  const sites=new Map();
  for(const {a,b} of axleSpacers(comps,modules||[]))for(const [id,u,v] of [a,b]){
    if(!sites.has(id))sites.set(id,[]);
    sites.get(id).push({u,v});
  }
  return sites;
}
function seatsSpacer(c,p,sites){
  if(!sites?.length)return false;
  const side=holeSide(c);
  if(p.u!=null)return sites.some(q=>Math.hypot(q.u-p.u,q.v-p.v*side)<.001);
  return sites.some(({u,v})=>{
    const q=holeWorld(c,{u,v:v*side});
    return Math.hypot(q.x-p.x,q.y-p.y)<.001;
  });
}
export const isHoleUsed=(c,p,comps,{modules,params,use=idCounts(comps,physicalModules(modules)),refs=attachRefs(comps),sites}={})=>p.manufactured===true||(!faceAssemblyAnchor(c,p,modules)&&['fixed','motor','linear'].includes(p.type))||!!p.physicalMotor||use.get(p.id)>1||refs.some(r=>{const a=r.componentId==c.id&&attachmentPoint(r,comps,params);if(!a)return false;const q=p.u==null?p:holeWorld(c,p);return Math.hypot(a.x-q.x,a.y-q.y)<.001})||seatsSpacer(c,p,(sites??spacerSites(comps,modules)).get(c.id));
export function machinedComps(comps=[],modules,params){
  const o={modules,params,use:idCounts(comps,physicalModules(modules)),refs:attachRefs(comps),sites:spacerSites(comps,modules)};
  const u=(c,p)=>isHoleUsed(c,p,comps,o),bores=axleHoles(comps);
  return comps.map(c=>{
    const cut=!c?.standardBlank||c.drilled||c.standardBlank.drill==='all'?c:
      {...c,drilled:1,holes:(c.holes||[]).filter(h=>u(c,h)),undrilled:pointKeysFor(c).filter(k=>c[k]&&!u(c,c[k]))};
    const features=bores.get(c?.id);
    if(!features||!['bar','triangle'].includes(c.type))return cut;
    // 全格開孔時，五金占用的格孔不能再切第二個同心或相交的小孔。
    const holes=(cut.holes||[]).filter(h=>!features.some(p=>
      Math.hypot(p.u-h.u,p.v-h.v*(c.sign||1))<(p.diameterMm+(h.diameter||3.2))/2));
    return {...cut,holes,axleBores:features,undrilled:cut.undrilled||[]};
  });
}
export function undrilledIds(comps,modules,params){const s=new Set;machinedComps(comps,modules,params).forEach((m,i,_,c=comps[i])=>{if(m!=c)for(const p of [...c.holes||[],...m.undrilled.map(k=>m[k])])m.holes.includes(p)||s.add(p.id)});return s}

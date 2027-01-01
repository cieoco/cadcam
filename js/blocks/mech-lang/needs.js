import { motorRanges, solidsAt } from '../seat-rule.js';
import { summarizeMachine } from '../machine-summary.js';
import { polygonProps } from '../part-mass.js';
import { ringDistance } from '../tab-nut-geometry.js';
import { loadCheck, tellLoad } from '../load-check.js';
import { describe } from './read.js';
import { needText } from './text.js';

// 各軸單獨掃描，其他馬達停在範圍內最接近零的位置。
export function* samples(work) {
  const ranges = motorRanges(work.comps);
  const rest = Object.fromEntries([...ranges].map(([id,[lo,hi]]) => [id,Math.max(lo,Math.min(hi,0))]));
  yield { angles:rest, at:solidsAt(work,rest) };
  for (const [id,[lo,hi]] of ranges) {
    if (lo === hi) continue;
    const steps = Math.min(180,Math.max(12,Math.ceil(Math.abs(hi-lo)/2)));
    for (let i=0;i<=steps;i++) {
      const angle = lo + (hi-lo)*i/steps;
      if (angle === rest[id]) continue;
      const angles = {...rest,[id]:angle};
      yield { angles, at:solidsAt(work,angles) };
    }
  }
}

const axes = [0,1,2];
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const world = (m,{x,y},z=0) => axes.map(i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12]);
const distance = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
const rotation = (a,b) => {
  const trace = axes.reduce((s,i)=>s+dot(a.slice(i*4,i*4+3),b.slice(i*4,i*4+3)),0);
  return Math.acos(Math.max(-1,Math.min(1,(trace-1)/2)))*180/Math.PI;
};
function center(p) {
  const {outlines,thicknessMm} = p.geometry;
  const rings = outlines.map(polygonProps);
  const area = rings.reduce((s,r)=>s+r.area,0);
  const mean = k => rings.reduce((s,r)=>s+r.area*r[k],0)/area;
  return world(p.pose.matrix,{x:mean('x'),y:mean('y')},thicknessMm/2);
}

// 將第二片外形放到第一片的局部平面，另算厚度方向的淨距。
export function gap(a,b,planar=false) {
  const m = a.pose.matrix, n = b.pose.matrix;
  if (Math.abs(dot(m.slice(8,11),n.slice(8,11))) < 1-1e-7) return NaN;
  const local = (v,i) => dot(v.map((x,j)=>x-m[12+j]),m.slice(i,i+3));
  const z = [0,b.geometry.thicknessMm].map(h=>local(world(n,{x:0,y:0},h),8));
  const dz = Math.max(0,Math.min(...z)-a.geometry.thicknessMm,-Math.max(...z));
  const clean = ring => ring.filter((p,i)=>{
    const q = ring[(i+1)%ring.length];
    return Math.hypot(p.x-q.x,p.y-q.y)>1e-8;
  });
  let d = Infinity;
  for (const ring of b.geometry.outlines) {
    const projected = clean(ring.map(p=>{
      const v = world(n,p);
      return {x:local(v,0),y:local(v,4)};
    }));
    for (const outer of a.geometry.outlines) d = Math.min(d,ringDistance(clean(outer),projected));
  }
  return planar?d:Math.hypot(d,dz);
}

export function estimate(work,loadG=0,robot=work.robot) {
  if (!robot || !work.modules?.length) return null;
  const result = loadCheck(work,robot,{loadG});
  if (!result?.rows.length || result.rows.some(r=>!Number.isFinite(r.use))) return null;
  if (loadG && (!(result.load?.d>0) || !result.rows.some(r=>['arm','lift'].includes(r.fn)))) return null;
  const peak = result.rows.reduce((a,b)=>a.use>b.use?a:b);
  return {ok:peak.use<1,value:peak.need,unit:'kg·cm',text:'估算：'+result.rows.map(tellLoad).join(' ')};
}

const dimensions = {長:'lengthMm',寬:'widthMm',高:'heightMm'};
const round = v => Number(v.toFixed(3));
export function measure(work,need) {
  const {kind,a,b,limit} = need;
  const title = needText(need), direction = kind==='保持方向';
  const unit = direction ? '度' : kind==='舉起' ? 'kg·cm' : 'mm';
  const missing = why => ({ok:false,value:null,unit,text:title+'，無法量測：'+why});
  try {
    if (kind==='舉起') {
      const r = limit>0 && estimate(work,limit);
      return r ? {...r,text:title+'，'+r.text} : missing('缺少估算所需的升降馬達或負載位置');
    }
    let value;
    if (Object.hasOwn(dimensions,kind)) {
      const {at} = samples(work).next().value;
      value = summarizeMachine(at?.model,work.comps,work.fabrication)?.size[dimensions[kind]];
    } else {
      const ids = new Map(describe(work).parts.map(p=>[p.name,p.id]));
      const history = [], pair = ['張開','閉合'].includes(kind);
      if (!pair && !direction && kind!=='移動') return missing('未知需求');
      value = kind==='閉合' ? Infinity : 0;
      for (const {at} of samples(work)) {
        if (!at) return missing('行程中有姿態無解');
        const find = name => at.solids.find(p=>p.partId===ids.get(name));
        const p = find(a), q = pair && find(b);
        if (!p || (pair && !q)) return missing('找不到零件外形');
        if (pair) {
          const d = gap(p,q);
          value = kind==='閉合' ? Math.min(value,d) : Math.max(value,d);
        } else {
          const current = direction ? p.pose.matrix : center(p);
          for (const prev of history) value = Math.max(value,(direction?rotation:distance)(current,prev));
          history.push(current);
        }
      }
      if (!pair && history.length<2) return missing('沒有可掃描的行程');
    }
    if (!Number.isFinite(value)) return missing('外形不足或板面不平行');
    const target = direction ? 1 : limit;
    const ok = direction ? value<1-1e-9 : ['張開','移動'].includes(kind) ? value>=target-1e-8 : value<=target+1e-8;
    const delta = ok ? '' : '，與門檻相差 '+round(Math.abs(value-target))+' '+unit;
    const whole = Math.round(value);
    const approx = !ok && unit==='mm' && whole!==round(value) && whole!==target
      ? '（約 '+whole+' mm）' : '';
    return {ok,value,unit,text:title+'，'+(direction?'須小於 1 度，':'')+'量得 '+round(value)+' '+unit+approx+delta};
  } catch (e) { return missing(e.message); }
}

import { relationIssues } from './check.js';
import { describe } from './read.js';
import { estimate, measure, samples } from './needs.js';
import { checkMaterialInterference } from '../material-interference.js';

const names = ['關係','自由度','運動','力','實作','一致'];
const result = (state,text) => ({state,text});
const unknown = text => result('unknown',text);
const fail = text => result('fail',text);
const pass = text => result('pass',text);
const incomplete = m => !m.parts.length || m.unknown.length || m.parts.some(p=>p.kind==='custom');

function connections(m,work) {
  const issues = relationIssues(m);
  if (issues.length) return fail(issues.map(i=>i.text).join(' '));
  if (incomplete(m)) return unknown('零件或接合資料不完整');
  const plates = m.parts.filter(p=>p.kind==='plate');
  const bases = plates.length===1 ? plates : plates.filter(p=>/底座|底板/.test(p.name));
  const roots = (work.modules || []).filter(q=>!q.mount);
  const anchored = roots.length===1 && roots[0].base && work.comps.find(c=>
    c.moduleId===roots[0].id && c.p1?.id===roots[0].base && c.standardBlank?.kind==='plate');
  const base = anchored?.id ?? (bases.length===1 ? bases[0].id : null);
  if (!base) return unknown('無法唯一判定底座，未核對懸空件');
  // 共用底座不代表傳動相通。從輸出件沿活動鏈檢查獨立的被動齒輪。
  if (m.motors.length && m.motors.every(q=>q.on?.part===base) && !m.parts.some(p=>p.kind==='syringe')) {
    const driven = new Set(m.motors.map(q=>q.drives));
    for (const id of driven) for (const {a,b} of m.relations) {
      if (a===id && b!==base) driven.add(b);
      if (b===id && a!==base) driven.add(a);
    }
    const idle = m.parts.find(p=>p.kind==='gear' && !driven.has(p.id) &&
      !m.relations.some(r=>r.kind==='fixed' && [r.a,r.b].includes(base) && [r.a,r.b].includes(p.id)));
    if (idle) return fail(idle.name+' 未連到馬達輸出，請核對咬合或鎖固');
  }
  return bases.length===1 ? pass('未發現懸空、安裝或輸出問題') : unknown('已核對馬達，關係檢查未判定懸空件');
}

function mobility(m) {
  if (incomplete(m) || m.relations.some(r=>r.kind==='push')) return unknown('關節資料不足，無法估算平面自由度');
  const body = new Map(m.parts.map(p=>[p.id,p.id]));
  for (const r of m.relations.filter(r=>r.kind==='fixed')) {
    const from = body.get(r.a), to = body.get(r.b);
    for (const [id,v] of body) if (v===from) body.set(id,to);
  }
  const n = new Set(body.values()).size;
  const j1 = m.motors.length + m.relations.filter(r=>['pivot','slide'].includes(r.kind) && body.get(r.a)!==body.get(r.b)).length;
  const j2 = m.relations.filter(r=>r.kind==='mesh').length;
  const M = 3*(n-1)-2*j1-j2;
  return unknown(`平面公式提示 M＝3×(${n}−1)−2×${j1}−${j2}＝${M}，與馬達數 ${m.motors.length} ${M===m.motors.length?'相同':'不同'}，實際以求解為準`);
}

function motion(work) {
  let count = 0;
  for (const {angles,at} of samples(work)) {
    if (!at) return fail('姿態無解 '+JSON.stringify(angles));
    count++;
  }
  return unknown(`逐軸取樣 ${count} 個姿態均有解，未排除取樣間死點或分支跳轉`);
}

function fabrication(at) {
  if (!at) return unknown('沒有可核對的靜止姿態');
  const {model,solids} = at;
  const invalid = model.geometryDiagnostics?.find(d=>['axle_invalid','tab_nut_invalid','face_fastener_invalid'].includes(d.code));
  if (invalid) return fail('接合失效：'+(invalid.reason || invalid.code));
  if (model.materialParts.some(p=>p.geometry.thicknessMm<=0)) return fail('板厚須為正數');
  const {findings,coverage} = checkMaterialInterference({...model,collisionParts:solids.slice(model.materialParts.length)});
  if (findings.length) return fail('靜止時互撞：'+findings[0].partIds.join('、'));
  return unknown(`靜止時核對跨模組與五金 ${coverage.pairsChecked} 對，未支援 ${coverage.notSupported.length} 項，未完整檢查孔邊距、榫槽、板厚與行程干涉`);
}

// 忽略重建後的內部編號，以名稱比較原理。
function principle(m) {
  const ids = new Map(m.parts.map(p=>[p.id,p.name]));
  const parts = m.parts.map(p=>[p.name,p.kind]).sort();
  const motors = m.motors.map(q=>[q.id,q.type,q.range,ids.get(q.on?.part),ids.get(q.drives)]).sort();
  const links = m.relations.map(r=>{
    const pair = [ids.get(r.a),ids.get(r.b)];
    if (['fixed','pivot','mesh'].includes(r.kind)) pair.sort();
    return [r.kind,r.by,...pair];
  }).sort();
  return JSON.stringify([parts,motors,links]);
}

function consistency(work,m,needs,original) {
  const checks = needs.map(n=>measure(work,n));
  const at = samples(work).next().value.at;
  const shown = new Set(at?.solids.map(p=>p.partId));
  const available = !!original && !incomplete(m) && !incomplete(original) && m.parts.every(p=>shown.has(p.id));
  const mismatch = available && principle(m)!==principle(original);
  const text = [!available?'缺少原始原理或完整立體零件':mismatch?'讀回原理不同':'讀回原理相同',
    ...checks.map(r=>(r.ok?'達標：':r.value===null?'待核對：':'未達標：')+r.text)];
  const state = mismatch || checks.some(r=>!r.ok && r.value!==null) ? 'fail'
    : !available || checks.some(r=>r.value===null) ? 'unknown' : 'pass';
  return result(state,text.join('。'));
}

export function verify(work,{needs=[],model}={}) {
  const m = describe(work);
  const gates = [
    ()=>connections(m,work),
    ()=>mobility(m),
    ()=>motion(work),
    ()=>{
      const r = estimate(work);
      return !r ? unknown('缺少機器人功能分組或可估算的馬達') : result(r.ok?'pass':'fail','空載'+r.text);
    },
    ()=>fabrication(samples(work).next().value.at),
    ()=>consistency(work,m,needs,model)
  ];
  return gates.map((run,i)=>{
    let row;
    try { row = run(); } catch (e) { row = unknown('無法核對：'+e.message); }
    return {gate:i+1,name:names[i],...row};
  });
}

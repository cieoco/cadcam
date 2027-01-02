import { relationIssues, chainDistanceError } from './check.js';
import { describe } from './read.js';
import { gap, estimate, measure, samples } from './needs.js';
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
    const idle = m.parts.find(p=>['gear','sprocket'].includes(p.kind) && !driven.has(p.id) &&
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
  // 同一根長軸上的件一起轉，只算一個轉動件和一個轉軸。
  const axles = Map.groupBy(m.relations.filter(r=>r.kind==='longAxle'), r=>JSON.stringify([r.b,r.near]));
  for (const group of axles.values()) for (const r of group.slice(1)) {
    const from = body.get(r.a), to = body.get(group[0].a);
    for (const [id,v] of body) if (v===from) body.set(id,to);
  }
  const n = new Set(body.values()).size;
  const joints=new Set();
  const joint=(a,b,at)=> {
    if (body.get(a)!==body.get(b)) joints.add(JSON.stringify([body.get(a),body.get(b),at]));
  };
  for (const q of m.motors) if (q.on && !q.coupled) joint(q.on.part,q.drives,q.on.at);
  for (const r of m.relations) if (r.kind==='pivot') joint(r.a,r.b,r.at?.a);
  for (const [r] of axles.values()) joint(r.a,r.b,r.near);
  const j1=joints.size+m.relations.filter(r=>r.kind==='slide').length;
  const j2 = m.relations.filter(r=>['mesh','chain'].includes(r.kind)).length;
  const M = 3*(n-1)-2*j1-j2;
  return unknown(`平面公式提示 M＝3×(${n}−1)−2×${j1}−${j2}＝${M}，與馬達數 ${m.motors.length} ${M===m.motors.length?'相同':'不同'}，實際以求解為準`);
}

function motion(work,m) {
  const chains=m.relations.filter(r=>r.kind==='chain');
  for (const r of chains) {
    const [a,b]=[r.a,r.b].map(id=>work.comps.find(c=>c.id===id));
    const error=chainDistanceError(a,b,r.links);
    if (error) return fail(error);
  }
  for (const r of m.relations.filter(r=>r.kind==='mesh')) {
    const [a,b]=[r.a,r.b].map(id=>work.comps.find(c=>c.id===id));
    if (a.type!=='gear'||b.type!=='gear') continue;
    const expected=(a.teeth*a.module+b.teeth*b.module)/2;
    const actual=Math.hypot(a.p1.x-b.p1.x,a.p1.y-b.p1.y);
    if (a.module!==b.module || Math.abs(expected-actual)>.001)
      return fail(a.name+'、'+b.name+' 須同模數，中心距應為 '+expected+' mm，現在 '+Number(actual.toFixed(3))+' mm');
  }
  let count = 0;
  const previous=new Map(), moving=new Set();
  for (const {angles,at} of samples(work)) {
    if (!at) return fail('姿態無解 '+JSON.stringify(angles));
    for (const r of chains) {
      const pair=[r.a,r.b].map(id=>at.solids.find(p=>p.partId===id)?.pose.matrix);
      if (pair.some(p=>!p)) return unknown('缺少鏈輪姿態');
      const last=previous.get(r);
      previous.set(r,pair);
      if (!last) continue;
      // 用相鄰取樣的有向轉角，跨過 ±180° 時仍能核對方向。
      const [da,db]=pair.map((p,i)=>{
        const q=last[i];
        return Math.atan2(q[0]*p[1]-q[1]*p[0],q[0]*p[0]+q[1]*p[1]);
      });
      const [a,b]=[r.a,r.b].map(id=>m.parts.find(p=>p.id===id));
      if (Math.abs(da*a.teeth-db*b.teeth)>1e-5) return fail(a.name+'、'+b.name+' 未依齒數比同向轉動');
      if (Math.abs(db)>1e-7) moving.add(r);
    }
    count++;
  }
  if (!count || !m.motors.length || incomplete(m)) return unknown('缺少完整運動資料');
  if (moving.size!==chains.length) return fail('有鏈條未隨馬達轉動');
  return pass(`逐軸取樣 ${count} 個姿態均有解，未排除取樣間死點或分支跳轉`);
}

function fabrication(work,m) {
  const at=samples(work).next().value.at;
  const names=new Map(m.parts.map(p=>[p.id,p.name]));
  const label=id=>names.get(id)||(/^axle-/.test(id)?'長軸組':'五金');
  const bars=new Map();
  for (const r of m.relations.filter(r=>r.kind==='fixed')) {
    const pair=[r.a,r.b].map(id=>m.parts.find(p=>p.id===id));
    const g=pair.find(p=>p.kind==='gear'), b=pair.find(p=>p.kind==='bar');
    if (g && b) bars.set(g.id,b.id);
  }
  if (!at) return unknown('沒有可核對的靜止姿態');
  const {model,solids} = at;
  for(const p of solids)if(p.rollerId)names.set(p.partId,names.get(p.rollerId));
  const invalid = model.geometryDiagnostics?.find(d=>['axle_invalid','tab_nut_invalid','face_fastener_invalid'].includes(d.code));
  if (invalid) return fail('接合失效：'+(invalid.reason || invalid.code));
  if (model.materialParts.some(p=>p.geometry.thicknessMm<=0)) return fail('板厚須為正數');
  const {findings,coverage} = checkMaterialInterference({...model,collisionParts:solids.slice(model.materialParts.length)});
  if (findings.length) return fail('靜止時互撞：'+findings[0].partIds.map(label).join('、'));
  // 軸穿過鎖在齒輪上的桿時，文字必須明列該轉軸，不能只靠自動生成的孔。
  for (const [gear,bar] of bars) {
    const axis=work.comps.find(c=>c.id===gear).p1.id;
    const shaft=solids.find(p=>p.partId==='pivot::'+axis+'/shaft');
    const arm=solids.find(p=>p.partId===bar);
    if (!shaft || !arm) continue;
    const s=shaft.pose.matrix,t=arm.pose.matrix;
    const local=i=>[0,1,2].reduce((v,j)=>v+(s[12+j]-t[12+j])*t[i+j],0);
    const z=local(8);
    const end=z+shaft.geometry.thicknessMm*(s[8]*t[8]+s[9]*t[9]+s[10]*t[10]);
    const c=work.comps.find(c=>c.id===bar);
    if (Math.max(z,end)>0 && Math.min(z,end)<arm.geometry.thicknessMm && local(0)>=0 && local(0)<=work.params[c.lenParam] &&
        Math.abs(local(4))<(c.stock?.widthMm??13)/2 &&
        ![c.p1,c.p2,...c.holes||[]].some(h=>h.id===axis))
      return fail(label(bar)+' 蓋住'+label(gear)+'的轉軸，請補上共軸孔連接');
  }
  const printed=new Set((work.modules||[]).filter(q=>q.mount?.face?.selection?.brackets?.angle).map(q=>'connection:'+q.id));
  let count=0;
  for (const {angles,at:pose} of samples(work)) {
    if (!pose) return unknown('姿態無解，無法檢查行程');
    const angle=Object.values(angles).map(a=>Number(a.toFixed(2))+'度').join('、');
    const pieces=pose.solids.filter(p=>printed.has(p.connectionId) || names.has(p.partId) || ['sprocket','chain','axle'].includes(p.geometry.kind));
    if (m.parts.some(q=>!pieces.some(p=>p.partId===q.id))) return unknown('缺少實體外形');
    // 材料檢查預設略過同組，為每片建立獨立的檢查群組，保留原世界姿態。
    const materialParts=pieces.map(p=>({...p,moduleId:p.partId}));
    const hit=checkMaterialInterference({materialParts}).findings.find(f=>
      !m.relations.some(r=>r.kind==='mesh' && f.partIds.includes(r.a) && f.partIds.includes(r.b)));
    if (hit) return fail(angle+' 互撞：'+hit.partIds.map(label).join('、'));
    for (const r of m.relations.filter(r=>r.kind==='mesh' && bars.has(r.a) && bars.has(r.b))) {
      const [a,b]=[r.a,r.b].map(id=>pieces.find(p=>p.partId===bars.get(id)));
      if (gap(a,b,true)<.001) return fail(angle+' '+label(a.partId)+'、'+label(b.partId)+' 的對開桿平面輪廓重疊');
    }
    count++;
  }
  return pass(`逐軸 ${count} 個姿態核對零件干涉（咬合副另查中心距）與對開桿平面淨空。靜止核對跨模組與五金 ${coverage.pairsChecked} 對，未支援 ${coverage.notSupported.length} 項。未全面核對孔邊距與加工條件`);
}

// 忽略重建後的內部編號，以名稱比較原理。
function principle(m) {
  const ids = new Map(m.parts.map(p=>[p.id,p.name]));
  const parts = m.parts.map(p=>[p.name,p.kind,p.teeth,p.module??4]).sort();
  const motors = m.motors.map(q=>[q.id,q.type,q.range,ids.get(q.on?.part),ids.get(q.drives),
    q.farOn && [ids.get(q.farOn.part),q.farOn.at]]).sort();
  const links = m.relations.map(r=>{
    const pair = [ids.get(r.a),ids.get(r.b)];
    if (['fixed','pivot','mesh'].includes(r.kind)) pair.sort();
    if(r.kind==='longAxle')return [r.kind,...pair,ids.get(r.farPart),r.near,r.far,!!r.hub];
    return [r.kind,r.by,...pair,r.links,...(r.bracketAngle && r.bracketAngle!==90?[r.bracketAngle]:[])];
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
    ()=>motion(work,m),
    ()=>{
      const r = estimate(work);
      return !r ? unknown('缺少機器人功能分組或可估算的馬達') : result(r.ok?'pass':'fail','空載'+r.text);
    },
    ()=>fabrication(work,m),
    ()=>consistency(work,m,needs,model)
  ];
  return gates.map((run,i)=>{
    let row;
    try { row = run(); } catch (e) { row = unknown('無法核對：'+e.message); }
    return {gate:i+1,name:names[i],...row};
  });
}

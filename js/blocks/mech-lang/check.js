import {TEETH_MIN,TEETH_MAX,checkChainDrive,centerForLinks,LINK_TOLERANCE_MM} from '../../core/chain-drive.js';

export function chainDistanceError(a,b,links) {
  const expected=centerForLinks(links,a.teeth,b.teeth);
  if (!Number.isFinite(expected)) return '節數不足，無法決定鏈輪中心距';
  const actual=Math.hypot(a.p1.x-b.p1.x,a.p1.y-b.p1.y);
  if (!(Math.abs(actual-expected)<=LINK_TOLERANCE_MM+1e-9))
    return '鏈輪中心距應為 '+Number(expected.toFixed(3))+' mm，目前 '+Number(actual.toFixed(3))+' mm';
  return checkChainDrive({center:actual,teeth1:a.teeth,teeth2:b.teeth}).issues.find(i=>i.code==='interference')?.message;
}

export function chainIssues({parts,relations,motors}) {
  const issues=[], byId=new Map(parts.map(p=>[p.id,p]));
  const driven=new Set(motors.map(m=>m.drives)), counts=new Map();
  for (const p of parts) if (p.kind==='sprocket' && !(Number.isInteger(p.teeth)&&p.teeth>=TEETH_MIN&&p.teeth<=TEETH_MAX))
    issues.push({kind:'sprocket',text:p.name+' 鏈輪齒數須為 '+TEETH_MIN+'～'+TEETH_MAX+' 齒',parts:[p.id]});
  for (const {a,b,links,kind} of relations) if (kind==='chain') {
    const pair=[a,b], error=text=>issues.push({kind,text,parts:pair});
    if (a===b || pair.some(id=>byId.get(id)?.kind!=='sprocket')) error('鏈條必須接兩顆不同的鏈輪');
    else if (!Number.isSafeInteger(links)||links<2||links%2) error('鏈條必須使用正偶數節');
    else if (driven.has(a)) error(byId.get(a).name+' 已有驅動來源');
    driven.add(a);
    for (const id of pair) {
      counts.set(id,(counts.get(id)||0)+1);
      if (counts.get(id)>2) error('同一顆鏈輪最多接兩條鏈條');
    }
  }
  return issues;
}

// 只檢查描述中看得出的連接，不推算運動。
export function relationIssues({ parts, motors, relations, unknown = [] }) {
  const issues = chainIssues({parts,motors,relations});
  const byId = new Map(parts.map(p => [p.id, p]));
  const links = new Map(parts.map(p => [p.id, []]));
  // 未辨識的安裝紀錄可能只留下原始元件編號，無法對回馬達。
  if (unknown.length) return issues;

  function connect(a, b, kind) {
    if (!links.has(a) || !links.has(b) || a === b) return;
    links.get(a).push({ id:b, kind });
    links.get(b).push({ id:a, kind });
  }
  for (const r of relations) {
    connect(r.a,r.b,r.kind);
    if(r.kind==='longAxle')connect(r.a,r.farPart,r.kind);
  }
  for (const m of motors) connect(m.on?.part, m.drives, 'motor');
  const hasCustom = parts.some(p => p.kind === 'custom');
  for (const m of motors) {
    const host = byId.get(m.on?.part), output = byId.get(m.drives);
    if (host?.kind === 'custom' || output?.kind === 'custom') continue;
    if (hasCustom && (!host || !output)) continue;
    if (!m.on || (host && host.kind !== 'plate')) {
      issues.push({ kind:'motor-mount', text:`${m.id} 沒有裝在板子上。`,
        parts:[m.id, ...(host ? [host.id] : [])] });
    }
    if (m.drives == null) {
      issues.push({ kind:'idle-motor', text:`${m.id} 沒有接上要帶動的零件。`, parts:[m.id] });
    } else if (['gear','sprocket'].includes(output?.kind) && links.get(output.id).every(edge =>
      edge.id === host?.id && (edge.kind === 'motor' || edge.kind === 'pivot'))) {
      issues.push({ kind:'idle-motor', text:`${m.id} 的${output.name} 沒有咬合或接上其他零件。`,
        parts:[m.id, output.id] });
    }
  }

  // 沒有指定底座的欄位。只有底座明確時才指認脫離的那一側。
  const plates = parts.filter(p => p.kind === 'plate');
  const bases = plates.length === 1 ? plates : plates.filter(p => /底座|底板/.test(p.name));
  if (bases.length !== 1 || hasCustom) return issues;
  const seen = new Set();
  function visit(start) {
    const ids = [start];
    seen.add(start);
    for (const id of ids) {
      for (const edge of links.get(id)) {
        if (seen.has(edge.id)) continue;
        seen.add(edge.id);
        ids.push(edge.id);
      }
    }
    return ids;
  }
  const base = bases[0];
  visit(base.id);
  for (const part of parts) {
    if (seen.has(part.id)) continue;
    const ids = visit(part.id);
    const lead = ids.map(id => byId.get(id)).find(p => p.kind === 'plate') ?? part;
    issues.push({ kind:'loose', text:`${lead.name} 沒有連到${base.name}。`, parts:ids });
  }
  return issues;
}

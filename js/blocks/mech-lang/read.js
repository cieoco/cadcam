import { rollerSections } from '../disk-plate.js';
import { readConnectionDescriptor } from '../connection-descriptor.js';
import { motorFacts, toMotorParts } from '../motor-part.js';
import { pinPairs } from '../pin-ops.js';
import { pointKeysFor } from '../part-types.js';
import { holeSide } from '../../core/local-holes.js';

const labels = { plate:'板', bar:'桿', gear:'齒輪', sprocket:'鏈輪', rack:'齒條', slide:'滑軌', wheel:'輪子', roller:'滾輪', syringe:'針筒', custom:'自訂' };
const distance = (p,q) => Math.hypot(q?.x-p?.x, q?.y-p?.y);
const grid = mm => Math.abs(mm/8-Math.round(mm/8)) < 1e-5;
const count = mm => grid(mm) ? Math.round(mm/8)+1 : undefined;

const heading = c => c.type==='rack' ? c.axisDeg : c.p2 && c.p1 ?
  Math.atan2(c.p2.y-c.p1.y,c.p2.x-c.p1.x)*180/Math.PI : 0;
function dimensions(c,params,base,kind) {
  const p={}, b=c.standardBlank;
  if (b?.kind==='arms') p.arms=b.arms.map(({holes,angleDeg})=>({holes,angleDeg}));
  if (b?.kind==='l') p.legs=[count(params[c.gParam]),count(params[c.r1Param])];
  const angle=Number(((heading(c)-heading(base))%360).toFixed(1));
  if (angle && c.type!=='slider') p.angle=angle;
  if (c.stock?.widthMm && c.stock.widthMm!==13) p.width=c.stock.widthMm;
  if (b?.rearMm!=null) p.rear=b.rearMm;
  if (c.stock?.thicknessMm && c.stock.thicknessMm!==3) p.thickness=c.stock.thicknessMm;
  if (c.zlift) p.lift=c.zlift;
  if (b?.armWidthMm) p.armWidth=b.armWidthMm;
  if (c.type==='gear' && c.module && c.module!==4) p.module=c.module;
  if (['slider','rack'].includes(c.type) && params[c.lenParam]) p.length=params[c.lenParam];
  if (c.type==='rack') {
    if (c.bodyHeight) p.height=c.bodyHeight;
    if (c.slot?.length) p.slotLength=c.slot.length;
    if (c.slot?.width) p.slotWidth=c.slot.width;
    if (c.slot?.offset) p.offset=c.slot.offset;
    if (c.endMargin) p.margin=c.endMargin;
  }
  if (c.type==='slider') {
    if (c.carriageLen) p.carriage=c.carriageLen;
    if (c.railOffset!=null) p.inset=c.railOffset;
  }
  if (c.type==='triangle' && holeSide(c)!==(p.arms?.[1]?.angleDeg>180?-1:1)) p.flipped=true;
  if (c.type==='rack' && c.sign===-1) p.opposite=true;
  if (kind==='roller') {
    p.diameter=c.diameterMm;
    p.length=c.rollerLengthMm??3;
  }
  if (c.wheelWidthMm!=null) {
    if (c.diameterMm) p.diameter=c.diameterMm;
    p.wheelWidth=c.wheelWidthMm;
  }
  return p;
}

function shape(c, params) {
  const blank = c.standardBlank?.kind;
  if (c.type === 'bar' && c.wheelWidthMm != null) return { kind:'wheel' };
  if (rollerSections(c)) return {kind:'roller'};
  if (c.type === 'bar' && blank === 'bar')
    return { kind:'bar', holes:count(params[c.lenParam] ?? distance(c.p1,c.p2)) };
  if (c.type === 'triangle' && blank === 'plate')
    return { kind:'plate', cols:count(params[c.gParam] ?? distance(c.p1,c.p2)),
      rows:count(params[c.r1Param] ?? distance(c.p1,c.p3)) };
  if (c.type === 'triangle' && ['l','arms'].includes(blank)) return { kind:'plate' };
  if (c.type==='pulley' && c.kind==='sprocket') return {kind:'sprocket',teeth:c.teeth};
  if (c.type === 'gear') return { kind:'gear', teeth:c.teeth };
  if (c.type === 'slider') return { kind:'slide' };
  if (['rack','syringe'].includes(c.type)) return { kind:c.type };
  if (['bar','triangle'].includes(c.type)) return { kind:'custom' };
  return null;
}

// 使用零件局部座標，避免把旋轉後的世界座標當成孔格。
function position(part, u, v) {
  if (![u,v].every(Number.isFinite)) return null;
  if (grid(u) && grid(v)) {
    if (part.kind === 'bar' && count(v) === 1) return count(u);
    if (part.cols) return [count(u),count(v)];
    if (['gear','sprocket'].includes(part.kind)) return [Math.round(u/8),Math.round(v/8)];
  }
  return [u,v].map(n => Number(n.toFixed(5))+'mm');
}

function points(c, part) {
  const out = new Map();
  const a = c.p1, b = c.p2, len = distance(a,b);
  for (const k of pointKeysFor(c)) {
    const p = c[k];
    if (!p?.id) continue;
    let at = null;
    if (p === a) at = position(part,0,0);
    else if (len && a) {
      const x = p.x-a.x, y = p.y-a.y, dx = b.x-a.x, dy = b.y-a.y;
      at = position(part,(x*dx+y*dy)/len,(y*dx-x*dy)*holeSide(c)/len);
    }
    out.set(p.id,at);
  }
  for (const h of [...c.holes || [], ...c.standardBlank?.mountHoles || []])
    if (h.id) out.set(h.id,position(part,h.u,h.v));
  return out;
}

function shortName(raw, kind) {
  const name = (raw || '').replace(/[（(].*?[）)]/g, '')
    .split(/[，,；;：]/)[0]
    .replace(/\d+(?:\.\d+)?(?:\s*[×xX]\s*\d+(?:\.\d+)?)+(?:\s*mm)?/gi, '')
    .replace(/[ØøΦφ]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:mm|毫米|°|孔|T|齒(?!輪))/gi, '')
    .replace(/\d+\s*齒輪/g, '齒輪')
    .replace(/\bTT\b|\s+/g, '');
  return name || labels[kind];
}

// 同名從 1 開始，預留原本就帶數字的名稱。
function numberParts(parts) {
  const counts = new Map(), next = new Map(), used = new Set();
  for (const p of parts) {
    if (p.name.length > 10) p.name = p.name.slice(0,4) + p.name.slice(-6);
    counts.set(p.name, (counts.get(p.name) || 0) + 1);
  }
  for (const p of parts) {
    const base = p.name;
    if (counts.get(base) === 1) continue;
    let i = next.get(base) || 1;
    do {
      const suffix = String(i++);
      p.name = base.length + suffix.length <= 10 ? base + suffix
        : base.slice(0,3) + base.slice(suffix.length - 7) + suffix;
    } while (counts.has(p.name) || used.has(p.name));
    next.set(base,i);
    used.add(p.name);
  }
}

export function describe(work) {
  const { comps = [], modules = [], params = {} } = work;
  const parts = [], motors = [], relations = [], unknown = [];
  const issue = (id,why) => unknown.push({id,why});
  const bodies = new Map(), holes = new Map();
  for (const c of comps) {
    if (c.type === 'motor' || c.type==='belt' && c.kind==='chain') continue;
    const info = shape(c,params);
    if (!info) { issue(c.id,'無法描述此零件類型'); continue; }
    const name = shortName(c.name,info.kind);
    const base=comps.find(q=>q.moduleId===c.moduleId && q.standardBlank?.kind==='plate' && q.p1.type==='fixed') || {};
    const part = { id:c.id, name, ...info, ...dimensions(c,params,base,info.kind), group:c.moduleId ?? null };
    parts.push(part);
    bodies.set(c.id,part);
    holes.set(c.id,points(c,part));
  }
  numberParts(parts);
  const owners = point => parts.filter(p => holes.get(p.id).has(point));
  const at = (id,point) => holes.get(id)?.get(point) ?? null;
  const valid = (a,b) => bodies.has(a) && bodies.has(b) && a !== b;
  const links = (r,a,b) => (r.a === a && r.b === b) || (r.a === b && r.b === a);
  const grid=p=>{
    const uv=[p.u,p.v*(comps.find(c=>c.id===p.part)?.sign||1)];
    return uv.every(gridValue=>gridValue%8===0)?uv.map(v=>v/8+1):uv.map(v=>v+'mm');
  };
  for(const {id,axleSet:a} of comps)if(a){
    relations.push({kind:'longAxle',a:id,b:a.near.part,near:grid(a.near),farPart:a.far.part,far:grid(a.far),hub:a.hub,
      ...(a.diameter!==19?{couplerDiameter:a.diameter}:{}),
      ...(a.length!==25?{couplerLength:a.length}:{}),
      ...(a.hub&&a.pitch!==24?{flangePitch:a.pitch}:{})});
    const m=a.motor;
    if(m)motors.push({id:m.id,type:m.type,coupled:true,range:Number.isFinite(m.start)?[m.start,m.end]:null,on:{part:m.part,at:grid(m)},
      ...(m.farSeat?{farOn:{part:m.farSeat.part,at:grid(m.farSeat)}}:{}),drives:id});
  }
  const converted = toMotorParts({comps:comps.filter(c=>!c.axleSet),modules,params});
  for (const c of converted.comps) {
    if (c.type === 'motor' && (!c.p1?.id || c.motor == null)) issue(c.id,'馬達缺少軸心或編號');
  }
  for (const f of motorFacts({comps:converted.comps.filter(c => c.p1?.id)})) {
    const id = 'M'+f.motor.replace(/^M/, '');
    const candidates = owners(f.centerId).filter(p => p.id !== f.bodyId);
    const host = f.carrierId ?? f.frameBodyId ?? (candidates.length === 1 ? candidates[0].id : null);
    const on = bodies.has(host) ? { part:host, at:at(host,f.centerId) } : null;
    if (host && on?.at == null) issue(f.id,'找不到馬達安裝孔');
    if (!f.type) issue(f.id,'無法辨識馬達型號');
    if (!host && candidates.length > 1) issue(f.id,'無法判定馬達安裝在哪個零件');
    if (f.bodyId && !bodies.has(f.bodyId)) issue(f.id,'找不到馬達輸出件');
    const range = f.servo && [f.servo.start,f.servo.end];
    motors.push({ id, type:f.type, range:range?.every(Number.isFinite) ? range : null,
      on, drives:bodies.has(f.bodyId) ? f.bodyId : null });
    const mount=converted.comps.find(q=>q.id===f.id).mount || {}, m=motors.at(-1);
    if (bodies.get(m.drives)?.cols && at(m.drives,f.centerId)) m.output=at(m.drives,f.centerId);
    if (mount.angleDeg) m.turn=Number(mount.angleDeg.toFixed(1))||0;
    if (mount.face==='front') m.front=true;
    if (mount.orientation==='vertical') m.vertical=true;
    if (mount.orientation==='follow-frame') m.follow=true;
    if (mount.reversed) m.reversed=true;
  }
  motors.sort((a,b) => Number(a.id.slice(1))-Number(b.id.slice(1)));
  for (const c of converted.comps) {
    if (c.motorMount && c.type !== 'motor') issue(c.id,'無法確認馬達軸心與輸出件');
  }

  // pinPairs 與接合描述只查 holes，暫時合併停放孔，不改存檔。
  const joined = comps.map(c => c.standardBlank?.mountHoles?.length
    ? {...c, holes:[...c.holes || [], ...c.standardBlank.mountHoles]} : c);
  // 依零件順序逐對彙整，孔移到 mountHoles 不會改變關係順序。
  for (let i=0; i<parts.length; i++) for (let j=i+1; j<parts.length; j++) {
    const a = parts[i].id, b = parts[j].id;
    const shared = [...holes.get(a).keys()].filter(p => holes.get(b).has(p));
    if (!shared.length) continue;
    const point = shared[0];
    const slide = comps.find(c => (c.id === a || c.id === b) && c.type === 'slider'
      && shared.some(p => p !== c.p3?.id));
    if (slide) {
      const host=slide.id===a?b:a;
      const anchors=[slide.m1,slide.m2].map(q=>at(host,q?.id));
      relations.push({kind:'slide',a:slide.id,b:host,...(anchors.every(Boolean)?{anchors}:{})});
    } else if (shared.length > 1) {
      const pairs=shared.map(q=>[at(a,q),at(b,q)]).filter(pair=>pair.every(Boolean))
        .sort((x,y)=>String(x).localeCompare(String(y),'en',{numeric:true}));
      relations.push({kind:'fixed',a,b,by:'shared-holes',...(pairs.length?{pairs}:{})});
    } else {
      const pair = pinPairs({comps:joined},point).find(p => p.ownerId === a && p.otherId === b);
      const where = {a:at(a,point),b:at(b,point)};
      if (pair?.locked) relations.push({kind:'fixed',a,b,at:where,by:'pin'});
      else if (!motors.some(m => m.on && links({a:m.on.part,b:m.drives},a,b)))
        relations.push({kind:'pivot',a,b,at:where});
    }
  }

  for (const c of comps) {
    if (c.type==='belt' && c.kind==='chain') {
      const {driven:a,driver:b,links}=c;
      if (!valid(a,b) || [a,b].some(id=>bodies.get(id).kind!=='sprocket')) issue(c.id,'鏈條需要兩顆不同的鏈輪');
      else relations.push({kind:'chain',a,b,links});
      continue;
    }
    const a = c.id;
    for (const lock of c.pinLocks || []) {
      if (!holes.get(a)?.has(lock.at) || !holes.get(lock.with)?.has(lock.at))
        issue(a,'插銷鎖固找不到共用孔');
    }
    const b = c.type === 'rack' ? c.pinion : c.mesh;
    if (b) {
      if (!valid(a,b) || bodies.get(b).kind !== 'gear') issue(a,'找不到咬合齒輪');
      else if (!relations.some(r => r.kind === 'mesh' && links(r,a,b))) relations.push({kind:'mesh',a,b});
    }
    const guides = new Set();
    for (const pin of c.framePins || []) {
      const hosts = owners(pin).filter(p => p.id !== a);
      if (!hosts.length) issue(a,'找不到齒條導槽的固定孔');
      for (const host of hosts) guides.add(host.id);
    }
    for (const host of guides) {
      const anchors=c.framePins.map(q=>at(host,q)).filter(Boolean);
      relations.push({kind:'slide',a,b:host,...(anchors.length?{anchors}:{})});
    }
    if (c.type === 'syringe') {
      for (const [ref,kind] of [[c.a,c.mountMode === 'fixed-axis' ? 'fixed' : 'pivot'],[c.b,'push']]) {
        const target = ref?.componentId;
        if (!valid(a,target)) { issue(a,'找不到針筒接點零件'); continue; }
        relations.push({kind,a,b:target,at:{a:null,b:position(bodies.get(target),ref.u,ref.v)}});
      }
    }
  }

  for (const m of modules) {
    if (!m.mount) continue;
    const d = readConnectionDescriptor({comps:joined,modules,childId:m.id});
    const endpoint = e => {
      if (bodies.has(e?.partId)) return e.partId;
      const found = owners(e?.pointId).filter(p => p.group === e?.moduleId);
      return found.length === 1 ? found[0].id : null;
    };
    const a = endpoint(d.child), b = endpoint(d.host);
    if (!valid(a,b) || !d.ok) { issue(m.id,'無法確認模組接合的兩端或姿態'); continue; }
    const s = d.placement?.selection;
    const axles = s?.axles || [];
    const free = s?.pin?.locked === false || (axles.length === 1 && !axles[0].locked);
    const by = d.fastener?.kind === 'tab-nut-m3' ? 'tab-nut' : d.fastener ? 'screw'
      : axles.length ? (free ? 'axle' : 'screw') : s?.pin ? 'pin' : 'face';
    const r={kind:free ? 'pivot' : 'fixed',a,b,by};
    const faces={top:'上面',bottom:'下面',front:'前面',back:'後面',left:'左面',right:'右面'};
    if (s?.quarterTurns) r.rotation=s.quarterTurns*90;
    if (by==='tab-nut') r.sets=s?.fastener?.setCount || 1;
    if (s?.gap) r.spacer=Number(s.gap.toFixed(1))||0;
    if (s?.fastener?.alongMm) r.along=s.fastener.alongMm;
    if (s?.brackets?.enabled) {
      r.bracket=true;
      if (s.brackets.angle) r.bracketAngle=s.brackets.angle;
      if (s.brackets.fitToEdge) r.fit=true;
    }
    if (faces[s?.childFace] && faces[s.hostFace]) r.faces=[faces[s.childFace],faces[s.hostFace]];
    const shift=[s?.offsetU,s?.offsetV].map(v=>Number((v||0).toFixed(1))||0);
    if (shift.some(Boolean)) r.shift=shift;
    if (s?.faceRelations?.length) {
      const side=list=>list.map(f=>faces[f][0]).join('');
      r.constraints=s.faceRelations.map(q=>[({mate:'貼合',flush:'齊邊',center:'置中'})[q.kind],
        side(q.childFaces),side(q.hostFaces),Number(q.offsetMm.toFixed(1))||0]);
    }
    // 輪軸以母件、子件的局部尺寸記錄；文字一律先子件再母件。
    const axleAt=(id,end)=>end?.[0]===id ? position(bodies.get(id),end[1],end[2]) : null;
    const pairs=(s?.pin?[s.pin]:axles).map(q=>[
      at(a,q.childHole)??axleAt(a,q.b),at(b,q.hostHole)??axleAt(b,q.a)
    ]).filter(pair=>pair.every(Boolean));
    if (pairs.length) r.pairs=pairs;
    relations.push(r);
    for (const peer of s?.fastener?.peers||[]) {
      if (!valid(a,peer.partId)) { issue(a,'榫槽同接板不明'); continue; }
      const extra={kind:'fixed',a,b:peer.partId,by:'tab-nut',sets:peer.settings.setCount||1};
      if (peer.settings.alongMm) extra.along=peer.settings.alongMm;
      relations.push({...extra,peer:true});
    }
  }
  return {parts,motors,relations,unknown};
}

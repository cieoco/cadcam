import '../arm-blank.js';
import { pitchDiameter } from '../../core/chain-drive.js';
import { chainIssues, chainDistanceError } from './check.js';
import { solveTopology } from '../../multilink/solver.js';
import { makeStandardBlank, standardGearHoles } from '../standard-blank.js';
import { actuatorHostPoints, planMotorInstallation } from '../actuator-installation.js';
import { pinPairs, planPinLock } from '../pin-ops.js';
import { normalizeSnapshot } from '../schema.js';
import { holeWorld } from '../../core/local-holes.js';
import { axleMotors, axleGeometry } from '../axle-set.js';
import { buildFaceCandidate, faceCandidateModel } from '../face-candidate.js';
import { transformMatePoint } from '../face-mate.js';
import { TAB_NUT_DEFAULTS } from '../tab-nut-geometry.js';

function reject(p,message) {
  throw Object.assign(new Error((p.name || p.id)+'：'+message),{part:p.id});
}
const pt=(id,x=0,y=0,type='floating')=>({id,x,y,type});
const rotate=(angle,x,y)=>{
  const a=angle*Math.PI/180;
  return {x:x*Math.cos(a)-y*Math.sin(a),y:x*Math.sin(a)+y*Math.cos(a)};
};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const keys=['p1','p2','p3','m1','m2'];
function move(c,x,y) {
  for (const k of keys) if (c[k]) { c[k].x+=x; c[k].y+=y; }
}
function make(p,n,params) {
  const angle=p.angle??0;
  if (p.width!=null && !(p.width>0) || p.thickness!=null && !(p.thickness>0)) reject(p,'板材尺寸必須大於零');
  if (p.legs && !p.armWidth) reject(p,'缺少 L 形臂寬');
  let c;
  if (p.kind==='plate'||p.kind==='bar') {
    const kind=p.arms?'arms':p.legs?'l':p.kind;
    const [columns,rows]=p.legs??[p.holes??p.cols,p.rows];
    if (!p.arms && (!columns || (kind!=='bar'&&!rows))) reject(p,'缺少孔數');
    const r=makeStandardBlank({n,kind,columns,rows,arms:p.arms,armWidthMm:p.armWidth,widthMm:p.width,rearMm:p.rear});
    if (!r.ok) reject(p,r.message);
    c=r.comp;
    Object.assign(params,r.params);
    if (p.width) c.stock.widthMm=p.width;
    if (p.thickness) c.stock.thicknessMm=p.thickness;
    if (p.flipped) c.sign*=-1;
    for (const q of [c.p2,c.p3]) if (q) Object.assign(q,rotate(angle,q.x,p.flipped?-q.y:q.y));
  } else if (p.kind==='roller') {
    if (!(p.diameter>35.2 && p.length>0)) reject(p,'滾輪輪徑或長度不足');
    const id='Disk'+n;
    c={id,type:'bar',shape:'disk',diameterMm:p.diameter,frameSeparate:true,
      fixedLen:true,snapLength:false,lenParam:id+'.R',rollerLengthMm:p.length,
      p1:pt(id+'.A'),p2:Object.assign(pt(id+'.B'),rotate(angle,16,0)),
      holes:[{id:id+'.H',type:'floating',u:-16,v:0,diameter:3.2}]};
    params[c.lenParam]=16;
  } else if (p.kind==='wheel') {
    if (!(p.diameter>0 && p.wheelWidth>0)) reject(p,'缺少輪徑或輪寬');
    const id='Wheel'+n;
    c={id,type:'bar',shape:'disk',diameterMm:p.diameter,wheelWidthMm:p.wheelWidth,
      fixedLen:true,frameSeparate:true,snapLength:false,lenParam:id+'.R',
      p1:pt(id+'.A'),p2:Object.assign(pt(id+'.B'),rotate(angle,8,0))};
    params[c.lenParam]=8;
  } else if (p.kind==='sprocket') {
    const id='Sprocket'+n, radius=pitchDiameter(p.teeth)/2, pinRadius=Math.round(radius*.65);
    c={id,type:'pulley',kind:p.kind,teeth:p.teeth,phase:angle,pinRadius,radiusParam:id+'.R',
      p1:pt(id+'.A',0,0,'fixed'),p2:Object.assign(pt(id+'.B'),rotate(angle,pinRadius,0))};
    params[c.radiusParam]=radius;
  } else if (p.kind==='gear') {
    const id='Gear'+n,module=p.module??4,radius=p.teeth*module/2;
    if (!(radius>0 && radius<=300 && Number.isInteger(p.teeth))) reject(p,'齒數或模數不合');
    c={id,type:'gear',p1:pt(id+'.A',0,0,'fixed'),p2:Object.assign(pt(id+'.B'),rotate(angle,16,0)),
      teeth:p.teeth,module,phase:angle,pinRadius:16,radiusParam:id+'.R',standardBlank:{kind:'gear'}};
    params[c.radiusParam]=radius;
    c.holes=standardGearHoles(c);
  } else if (p.kind==='slide'||p.kind==='rack') {
    const id='Guide'+n;
    if (!(p.length>0)) reject(p,'缺少長度');
    c={id,p1:pt(id+'.A'),lenParam:id+'.L',sign:p.opposite?-1:1};
    params[c.lenParam]=p.length;
    if (p.kind==='slide') {
      if (!(p.carriage>0 && p.inset>=0)) reject(p,'缺少滑塊或安裝尺寸');
      Object.assign(c,{type:'slider',baseEnd:'p1',carriageLen:p.carriage,carrierLen:p.length+2*p.inset,
        railOffset:p.inset,travelStart:0,travelEnd:p.length});
    } else {
      if (!(p.height>0 && p.slotLength>p.slotWidth && p.slotWidth>0 && p.margin>=0)) reject(p,'齒條尺寸不足');
      Object.assign(c,{type:'rack',axisDeg:angle,bodyHeight:p.height,endMargin:p.margin,holes:[],
        slot:{length:p.slotLength,width:p.slotWidth,offset:p.offset??0}});
    }
  } else reject(p,'尚未支援此零件');
  if (p.lift) c.zlift=p.lift;
  return Object.assign(c,{name:p.name,moduleId:'Mod1'});
}

// 只在已製作的孔中尋找。主孔已旋轉，局部孔由原有的座標轉換取得。
function locate(p,c,at,shaft=false) {
  if (at==null) reject(p,'缺少孔位');
  const [u,v]=typeof at==='number'?[(at-1)*8,0]:at.map(x=>typeof x==='string'?parseFloat(x):(x-(p.cols?1:0))*8);
  if (c.type==='slider') {
    if (u<0 || u>c.travelEnd || v!==0) reject(p,'滑塊位置超出行程');
    if (!c.p3) c.p3=pt(c.id+'.C',c.p1.x+(c.p2.x-c.p1.x)*u/c.travelEnd,c.p1.y+(c.p2.y-c.p1.y)*u/c.travelEnd);
    if (Math.abs(gap(c.p3,c.p1)-u)>.001) reject(p,'滑塊位置不一致');
    return {slot:c.p3,pos:c.p3};
  }
  const delta=rotate(p.angle??0,u,v*(c.sign||1));
  const target={x:c.p1.x+delta.x,y:c.p1.y+delta.y};
  if (shaft && c.standardBlank?.kind==='plate' && typeof at[0]==='string') {
    if (u<0 || v<0 || u>(p.cols-1)*8 || v>(p.rows-1)*8) reject(p,'軸心超出板面');
    if (shaft==='axle') return {slot:null,pos:target};   // 軸承孔由長軸組開，不另外留小孔
    if (!keys.some(k=>c[k] && gap(c[k],target)<.0001) && !c.holes.some(h=>Math.hypot(h.u-u,h.v-v)<.0001))
      c.holes.push({id:c.id+'.Axis'+c.holes.length,u,v,type:'floating',diameter:3.2});
  }
  if (c.type==='rack') {
    if (Math.abs(u)>p.length/2 || Math.abs(v)>p.height) reject(p,'孔位超出齒條');
    let slot=(c.holes??=[]).find(h=>h.u===u && h.v===v);
    if (!slot) {
      slot={id:c.id+'.H'+c.holes.length,type:'floating',u,v,diameter:3.2};
      c.holes.push(slot);
    }
    return {slot,pos:target};
  }
  for (const k of keys) if (!(k==='p2' && c.type==='gear') && c[k] && gap(c[k],target)<.0001) return {slot:c[k],pos:c[k]};
  const h=c.holes?.find(q=>Math.hypot(q.u-u,q.v-v)<.0001);
  if (!h) reject(p,'找不到孔位 '+at);
  return {slot:h,pos:holeWorld(c,h)};
}

function assemble({parts,motors,relations,unknown},number) {
  const byId=new Map(parts.map(p=>[p.id,p]));
  const part=id=>byId.get(id)??reject({id:id||'作品'},'找不到零件');
  const issue=chainIssues({parts,motors,relations})[0];
  if (issue) reject(part(issue.parts[0]),issue.text);
  const custom=parts.find(p=>p.kind==='custom');
  if (custom) reject(custom,'自訂外形無法重做');
  if (unknown.length) reject(byId.get(unknown[0].id)??unknown[0],unknown[0].why);
  const other=parts.find(p=>p.group!==parts[0].group);
  if (other) return joinModules(parts,motors,relations,part);
  const base=parts.find(p=>p.cols && motors.some(m=>m.on?.part===p.id))??parts.find(p=>p.cols);
  if (!base) reject(parts[0]??{id:'作品'},'缺少固定底板');
  let params={theta:0}, comps=parts.map((p,i)=>make(p,number?number(p):i+2,params));
  const body=id=>comps[parts.indexOf(part(id))];
  const find=(id,at,shaft)=>locate(part(id),body(id),at,shaft);
  const frame=body(base.id);
  frame.p1.type=frame.p2.type='fixed';
  const modules=[{id:'Mod1',base:frame.p1.id,name:base.name,outputs:[],mount:null}];
  const placed=new Set([base.id]);
  for(const p of parts)if(p.axle){
    const {b,near,motor}=p.axle;
    if(b!==base.id)reject(p,'長軸須以同組第一片側板定位');
    const out=body(p.id),pos=find(b,near,'axle').pos;
    move(out,pos.x-out.p1.x,pos.y-out.p1.y);
    if(motor){
      Object.assign(out.p1,{type:'motor',physicalMotor:motor.id.slice(1)});
      out.motorType=motor.type;
      if(out.type==='bar')out.phaseOffset=p.angle??0;
    }else{
      out.p1.type='fixed';
      if(p.kind!=='sprocket')out.p2.type='fixed';
    }
    out.frameSeparate=true;
    placed.add(p.id);
  }
  for (const m of motors) {
    if (m.type==='mg995' && !m.range?.every(Number.isFinite)) reject(m,'缺少舵機角度範圍');
    if (m.on?.part!==base.id || !m.drives || m.on.at==null) reject(m,'缺少底板安裝孔或輸出件');
    const host=body(base.id),out=body(m.drives),center=find(base.id,m.on.at,out.kind==='sprocket').slot;
    const hostEnd=actuatorHostPoints(host).find(q=>q.id===center.id)?.key;
    if (out.type==='gear' || out.kind==='sprocket') {
      const pos=find(base.id,m.on.at).pos;
      move(out,pos.x,pos.y);
      out.p1.id=center.id;
    }
    if (out.kind==='sprocket') {
      if (!['tt','n20'].includes(m.type) || m.output!=null || placed.has(m.drives)) reject(part(m.drives),'鏈輪需由 TT 或 N20 直接帶動軸心');
      Object.assign(out.p1,{type:'motor',physicalMotor:m.id.slice(1)});
      out.motorType=m.type;
      host.frameSeparate=true;
      host.motorMountPoint=center.id;
      placed.add(m.drives);
      continue;
    }
    let outputEnd='p1';
    if (m.output!=null) {
      if (!part(m.drives).cols) reject(part(m.drives),'輸出孔位需要標準板');
      const output=find(m.drives,m.output).slot;
      outputEnd=actuatorHostPoints(out).find(q=>q.id===output.id)?.key;
    }
    const result=planMotorInstallation({comps,params,modules},{
      hostId:host.id,hostEnd,outputId:out.id,outputEnd,motorId:m.id.slice(1),type:m.type,
      start:m.range?.[0],end:m.range?.[1],face:m.front?'front':'back',reversed:!!m.reversed,
      orientation:m.follow?'follow-frame':m.vertical?'vertical':'horizontal',angleDeg:m.turn??0
    });
    if (!result.ok) reject(part(m.drives),result.message);
    comps=result.comps; params=result.params;
    placed.add(m.drives);
  }

  // 首孔定位，第二孔閉環時只允許繞首孔轉動。兩端都能轉時由既有兩圓求解選最近分支。
  const pivots=new Map();
  function close(a,b,u,v) {
    const A=pivots.get(a), B=pivots.get(b);
    const r1=A?gap(A,u):0, r2=B?gap(B,v):0;
    const distance=gap(A||u,B||v);
    const miss=Math.max(distance-r1-r2,Math.abs(r1-r2)-distance,0);
    const error=()=>reject(part(b),'與'+part(a).name+'的孔位無法對齊，差 '+(miss||gap(u,v)).toFixed(3)+' mm');
    if (miss>.001) error();
    let target=r1?v:u;
    if (r1>.001 && r2>.001) {
      const steps=[{type:'ground',id:'A',x:A.x,y:A.y},{type:'ground',id:'B',x:B.x,y:B.y},
        {type:'dyad',id:'C',p1:'A',p2:'B',r1_param:'r1',r2_param:'r2'}];
      target=solveTopology({steps},{r1,r2,_prevPoints:{C:{x:(u.x+v.x)/2,y:(u.y+v.y)/2}}}).points.C;
      if (!target) error();
    }
    for (const [id,o,end] of [[a,A,u],[b,B,v]]) {
      if (!o || gap(o,end)<.001) continue;
      const x=end.x-o.x,y=end.y-o.y,X=target.x-o.x,Y=target.y-o.y;
      const delta=Math.atan2(x*Y-y*X,x*X+y*Y)*180/Math.PI;
      if (Math.abs(delta)>4.001) error();
      part(id).angle=(part(id).angle??0)+delta;
      for (const k of keys) {
        const q=body(id)[k];
        if (!q) continue;
        const d=rotate(delta,q.x-o.x,q.y-o.y);
        q.x=o.x+d.x; q.y=o.y+d.y;
      }
    }
  }
  const edges=[];
  for (const r of relations) {
    if (r.kind==='chain') continue;
    if (r.kind==='mesh') {
      const c=body(r.a),g=body(r.b);
      if (g.type!=='gear') reject(part(r.b),'咬合需要齒輪');
      if (c.type==='rack') {
        if (!placed.has(r.b)) reject(part(r.a),'缺少已定位的驅動輪');
        const d=rotate(c.axisDeg,0,-c.sign*params[g.radiusParam]);
        c.pinion=g.id;
        move(c,g.p1.x+d.x,g.p1.y+d.y);
        placed.add(r.a);
      } else if (c.type==='gear') c.mesh=g.id;
      else reject(part(r.a),'無法咬合');
      continue;
    }
    if (r.kind==='slide') {
      const c=body(r.a),p=part(r.a);
      if (r.b!==base.id || r.anchors?.length!==2) reject(p,'缺少兩個底板定位孔');
      const anchors=r.anchors.map(at=>find(r.b,at));
      if (c.type==='rack') c.framePins=anchors.map(q=>q.slot.id);
      else if (c.type==='slider') {
        const [a,b]=anchors.map(q=>pt(q.slot.id,q.pos.x,q.pos.y,'fixed'));
        const len=gap(a,b);
        if (Math.abs(len-c.carrierLen)>.001) reject(p,'滑軌安裝孔距不合');
        const rail=(key,u)=>pt(c.id+key,a.x+(b.x-a.x)*u/len,a.y+(b.y-a.y)*u/len,'fixed');
        Object.assign(c,{m1:a,m2:b,p1:rail('.A',p.inset),p2:rail('.B',len-p.inset)});
        placed.add(r.a);
      } else reject(p,'缺少滑軌或齒條');
      continue;
    }
    if (r.kind==='pivot' && !r.by || r.kind==='fixed' && r.by==='pin') edges.push({...r,left:r.at?.a,right:r.at?.b});
    else if (r.by==='shared-holes' && r.pairs?.length>=2)
      for (const [left,right] of r.pairs) edges.push({...r,left,right});
    else reject(part(r.a),'接合資料不足或尚未支援');
  }
  for (const p of parts) {
    const c=body(p.id);
    if (c.type==='rack' && (!c.pinion || !c.framePins)) reject(p,'缺少咬合或導銷');
    if (c.type==='slider' && !c.m1) reject(p,'缺少滑軌安裝孔');
  }
  const locks=[];
  while (edges.length) {
    let i=edges.findIndex(e=>placed.has(e.a)&&placed.has(e.b));
    if (i<0) i=edges.findIndex(e=>placed.has(e.a)||placed.has(e.b));
    if (i<0) reject(part(edges[0].a),'未連到底板');
    const [e]=edges.splice(i,1), forward=placed.has(e.a);
    const [a,b,x,y]=forward?[e.a,e.b,e.left,e.right]:[e.b,e.a,e.right,e.left];
    const shaft=e.kind==='pivot' && a===base.id && body(b).kind==='sprocket';
    const from=find(a,x,shaft),to=find(b,y);
    if (shaft && to.slot!==body(b).p1) reject(part(b),'鏈輪轉軸須在 (0,0)');
    if (!placed.has(b)) {
      move(body(b),from.pos.x-to.pos.x,from.pos.y-to.pos.y);
      placed.add(b);
      if (e.kind==='pivot' && ['bar','plate'].includes(part(b).kind)) pivots.set(b,{...from.pos});
    } else {
      if (gap(from.pos,to.pos)>.001) {
        close(a,b,{...from.pos},{...to.pos});
        const diff=gap(find(a,x).pos,find(b,y).pos);
        if (diff>.001) reject(part(b),'與'+part(a).name+'相差 '+diff.toFixed(3)+' mm');
      }
      if (pivots.has(b) && gap(pivots.get(b),to.pos)>.001) pivots.delete(b);
    }
    if (pivots.has(a) && gap(pivots.get(a),from.pos)>.001) pivots.delete(a);
    const old=to.slot.id;
    for (const c of comps) for (const q of [...keys.map(k=>c[k]),...c.holes||[]])
      if (q?.id===old) q.id=from.slot.id;
    if (e.kind==='fixed' && e.by==='pin') locks.push({ownerId:body(a).id,otherId:body(b).id,at:from.slot.id});
    else if (!shaft && ![body(a),body(b)].some(c=>c.type==='rack') && !pinPairs({comps},from.slot.id).length) reject(part(b),'插銷兩端無法辨識');
  }
  for (const p of parts) {
    if (!placed.has(p.id)) reject(p,'未連到底板');
    if (p.kind==='slide' && !body(p.id).p3) reject(p,'缺少滑塊接點');
  }
  for (const lock of locks) {
    const r=planPinLock({comps,params,modules},lock);
    if (!r.ok) reject(parts[comps.findIndex(c=>c.id===lock.ownerId)],r.message);
    comps=r.comps;
  }
  for (const {kind,a,b,links} of relations) if (kind==='chain') {
    const error=chainDistanceError(body(a),body(b),links);
    if (error) reject(part(a),error);
    comps.push({type:'belt',kind,standard:'25',id:'Chain'+body(a).id,moduleId:'Mod1',
      driver:body(b).id,driven:body(a).id,links});
  }
  const work=normalizeSnapshot({comps,params,modules});
  if (!work) reject(base,'組立資料無法正規化，請核對板孔與接合');
  return work;
}

function joinModules(parts,motors,relations,part) {
  const groups=Map.groupBy(parts,p=>p.group);
  const group=id=>part(id).group;
  const cross=relations.filter(r=>group(r.a)!==group(r.b));
  for (const m of motors) if (!m.on || !m.drives || group(m.on.part)!==group(m.drives))
    reject(m,'馬達須與安裝板及輸出件同組');
  const bodies=new Map(), modules=[], params={}, chains=[];
  for (const [g,list] of groups) {
    const local=assemble({parts:list,unknown:[],motors:motors.filter(m=>group(m.on.part)===g),
      relations:relations.filter(r=>group(r.a)===g && group(r.b)===g)},p=>parts.indexOf(p)+2);
    const id='Mod'+(modules.length+1);
    modules.push({...local.modules[0],id});
    Object.assign(params,local.params);
    for (const c of local.comps.slice(list.length)) if (c.kind==='chain') chains.push({...c,moduleId:id});
    list.forEach((p,i)=>bodies.set(p.id,{...local.comps[i],moduleId:id}));
  }
  const body=id=>bodies.get(id);
  // 齒條的孔由接點產生，第一次建立選面候選前就要納入材料輪廓。
  for (const r of cross) for (const [x,y] of r.pairs||[]) {
    if (part(r.a).kind==='rack') locate(part(r.a),body(r.a),x);
    if (part(r.b).kind==='rack') locate(part(r.b),body(r.b),y);
  }
  const pending=cross.filter(r=>!r.peer);
  const roots=parts.filter(p=>!pending.some(r=>group(r.a)===p.group));
  if (new Set(roots.map(p=>p.group)).size!==1 || pending.length!==groups.size-1)
    reject(roots.at(-1)??parts[0],'模組需連到同一底座且每組只能安裝一次');
  for (const r of cross) if (r.peer && (r.by!=='tab-nut'||!pending.some(q=>q.a===r.a&&q.by==='tab-nut')))
    reject(part(r.a),'缺少同接的主榫槽');
  const ready=new Set([roots[0].group]);
  const endpoint=id=>({moduleId:body(id).moduleId,partId:body(id).id});
  const sides={上:'top',下:'bottom',前:'front',後:'back',左:'left',右:'right'};
  const tab=r=>{
    if (!Number.isInteger(r.sets)||r.sets<1) reject(part(r.a),'缺少榫槽組數');
    return {...TAB_NUT_DEFAULTS,contactMode:'actual',setCount:r.sets,alongMm:r.along??0};
  };
  let work={comps:[...parts.map(p=>body(p.id)),...chains],modules,params};
  while (pending.length) {
    const i=pending.findIndex(r=>ready.has(group(r.b)) &&
      cross.filter(q=>q.peer&&q.a===r.a).every(q=>ready.has(group(q.b))));
    if (i<0) reject(part(pending[0].a),'模組接合循環');
    const [r]=pending.splice(i,1), {a,b}=r;
    if (!r.faces) reject(part(a),'缺少接合面');
    const [childFace,hostFace]=r.faces.map(f=>sides[f[0]]);
    const [offsetU,offsetV]=r.shift??[0,0], gap=r.spacer??0;
    const selection={childFace,hostFace,offsetU,offsetV,gap,alignU:0,alignV:0,quarterTurns:(r.rotation??0)/90};
    const faces=str=>Array.from(str,f=>sides[f]);
    if (r.constraints) selection.faceRelations=r.constraints.map(([kind,x,y,offsetMm])=>({
      kind:({貼合:'mate',齊邊:'flush',置中:'center'})[kind],childFaces:faces(x),hostFaces:faces(y),offsetMm
    }));
    if (r.by==='tab-nut') {
      selection.fastener=tab(r);
      const peers=cross.filter(q=>q.peer&&q.a===a).map(q=>({...endpoint(q.b),settings:tab(q)}));
      if (peers.length) selection.fastener.peers=peers;
    } else if (r.bracket) {
      selection.brackets={enabled:true,...(r.bracketAngle!==undefined?{angle:r.bracketAngle}:{}),childPart:body(a).id,fitToEdge:!!r.fit,offsets:{L1:0,R1:0,L2:0}};
    } else if (r.by==='pin' && r.pairs?.length===1) {
      const [[x,y]]=r.pairs;
      selection.pin={childHole:locate(part(a),body(a),x).slot.id,hostHole:locate(part(b),body(b),y).slot.id,
        locked:r.kind==='fixed',diameterMm:3};
    } else if (['screw','axle'].includes(r.by) && r.pairs?.length) {
      const end=(id,at)=>{
        locate(part(id),body(id),at);
        if (!part(id).cols) reject(part(id),'螺絲需要標準板孔');
        return [body(id).id,...at.map(v=>typeof v==='number'?(v-1)*8:parseFloat(v))];
      };
      selection.axles=r.pairs.map(([x,y])=>({a:end(b,y),b:end(a,x),locked:r.kind==='fixed',gap}));
    } else if (r.by!=='face') reject(part(a),'缺少固定件或對孔');
    const result=buildFaceCandidate(work,{childId:body(a).moduleId,childEndpoint:endpoint(a),hostEndpoint:endpoint(b),selection});
    if (!result.ok) reject(part(a),result.reason);
    // 選面決定姿態，額外螺絲不會自動拉齊兩片板。
    if (selection.axles) {
      const transform=result.placement.transform;
      const used=new Set();
      for (const {a:[,u,v],b:[,x,y]} of selection.axles) {
        const key=x+','+y;
        if (used.has(key)) reject(part(a),'對孔重複');
        used.add(key);
        const mapped=transformMatePoint(transform,{x,y,z:0});
        if (Math.abs(transform.rotation[2][2])<.999999 || Math.hypot(mapped.x-u,mapped.y-v)>.001)
          reject(part(a),'與'+part(b).name+'的螺絲孔不同軸');
      }
    }
    work=result.work;
    ready.add(group(a));
  }
  return normalizeSnapshot(work);
}

export function build(model) {
  try {
    const parts=model.parts.map(p=>({...p})),part=id=>parts.find(p=>p.id===id);
    const sets=model.relations.filter(r=>r.kind==='longAxle');
    for(const m of model.motors){
      if(m.farOn&&!m.coupled)reject(m,'雙座板須用聯軸器帶動長軸');
      if(Object.hasOwn(axleMotors,m.type)!==!!m.coupled)reject(m,'JGA25 與蝸輪馬達須用聯軸器帶動');
      if(m.coupled&&(m.turn||m.front||m.reversed||m.vertical||m.follow))reject(m,'聯軸器馬達僅支援座板背面固定方向');
      if(m.coupled&&(!m.on||!sets.some(r=>r.a===m.drives)||m.output!=null))reject(m,'聯軸器需指定馬達座板及長軸');
    }
    for(const r of sets){
      const p=part(r.a),drivers=model.motors.filter(m=>m.drives===r.a);
      if(p.axle||drivers.length>1||drivers.some(m=>!m.coupled))reject(p,'長軸只接受一組聯軸器驅動，雙馬達請並列兩片座板');
      if(!['roller','bar','sprocket'].includes(p.kind)||r.hub&&p.kind!=='bar')reject(p,'長軸需滾輪、鏈輪或臂桿');
      p.axle={...r,motor:drivers[0]};
      if(r.hub){
        p.width??=29;
        const margin=(r.flangePitch??24)/Math.sqrt(8)+2.15+0.5;
        if(p.width/2<margin||p.rear!=null&&p.rear+8-(p.thickness??3)/2<margin)reject(p,'臂板容納不下法蘭座孔');
      }
    }
    // 相同兩個支承孔代表同一根軸，只有主件記錄馬達與採購長度。
    const groups=Map.groupBy(sets,r=>JSON.stringify([r.b,r.near,r.farPart,r.far]));
    for(const group of groups.values()){
      const driven=group.filter(r=>part(r.a).axle.motor);
      if(driven.length>1)reject(part(driven[1].a),'同一根長軸只能有一個馬達編號，雙馬達請並列兩片座板');
      const owner=(driven[0]??group[0]).a;
      for(const r of group)if(r.a!==owner){
        Object.assign(part(r.a).axle,{shared:owner,motor:part(owner).axle.motor});
      }
    }
    let work=assemble({...model,parts,motors:model.motors.filter(m=>!m.coupled),relations:model.relations.filter(r=>r.kind!=='longAxle')});
    if(sets.length){
      const body=id=>work.comps[parts.indexOf(part(id))];
      const end=(id,at)=>{
        const c=body(id);
        if(!part(id).cols||!Array.isArray(at)||at.length!==2)reject(part(id),'需要座板孔位');
        locate(part(id),c,at,'axle');
        const [u,v]=at.map(n=>typeof n==='number'?(n-1)*8:parseFloat(n));
        return {part:c.id,u,v:v*(c.sign||1)};
      };
      for(const r of sets){
        const {motor:m,shared}=part(r.a).axle;
        body(r.a).axleSet={near:end(r.b,r.near),far:end(r.farPart,r.far),hub:r.hub,
          diameter:r.couplerDiameter,length:r.couplerLength,pitch:r.flangePitch,
          ...(shared?{shared:body(shared).id}:m?{motor:{id:m.id,type:m.type,...(m.range?{start:m.range[0],end:m.range[1]}:{}),
            ...end(m.on.part,m.on.at),...(m.farOn?{farSeat:end(m.farOn.part,m.farOn.at)}:{})}}:{})};
      }
      // assemble 已正規化過，未指定加工設定時回傳 null，讀入時須省略該欄。
      work=normalizeSnapshot({...work,fabrication:work.fabrication??undefined});
      if(!work)reject(part(sets[0].a),'長軸座板參照無效');
      const scene=faceCandidateModel({work});
      if(!scene.model)reject(part(sets[0].a),'長軸姿態無解');
      for(const c of work.comps)if(c.axleSet){
        const result=axleGeometry(c,scene.model.materialParts);
        if(!c.axleSet.shared)c.axleSet.cut=result.cut;
      }
    }
    return {ok:true,work};
  }
  catch (e) { return {ok:false,reason:e.message,part:e.part??null}; }
}

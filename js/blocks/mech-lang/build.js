import '../arm-blank.js';
import { makeStandardBlank, standardGearHoles } from '../standard-blank.js';
import { actuatorHostPoints, planMotorInstallation } from '../actuator-installation.js';
import { pinPairs, planPinLock } from '../pin-ops.js';
import { normalizeSnapshot } from '../schema.js';
import { holeWorld } from '../../core/local-holes.js';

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
function locate(p,c,at) {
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
  if (c.type==='rack') {
    if (Math.abs(u)>p.length/2 || Math.abs(v)>p.height) reject(p,'孔位超出齒條');
    let slot=c.holes.find(h=>h.u===u && h.v===v);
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

function assemble({parts,motors,relations,unknown}) {
  const byId=new Map(parts.map(p=>[p.id,p]));
  const part=id=>byId.get(id)??reject({id:id||'作品'},'找不到零件');
  const custom=parts.find(p=>p.kind==='custom');
  if (custom) reject(custom,'自訂外形無法重做');
  if (unknown.length) reject(byId.get(unknown[0].id)??unknown[0],unknown[0].why);
  const other=parts.find(p=>p.group!==parts[0].group);
  if (other) reject(other,'暫不支援多模組接合');
  const base=parts.find(p=>p.cols && motors.some(m=>m.on?.part===p.id))??parts.find(p=>p.cols);
  if (!base) reject(parts[0]??{id:'作品'},'缺少固定底板');
  let params={theta:0}, comps=parts.map((p,i)=>make(p,i+2,params));
  const body=id=>comps[parts.indexOf(part(id))];
  const find=(id,at)=>locate(part(id),body(id),at);
  const frame=body(base.id);
  frame.p1.type=frame.p2.type='fixed';
  const modules=[{id:'Mod1',base:frame.p1.id,name:base.name,outputs:[],mount:null}];
  const placed=new Set([base.id]);
  for (const m of motors) {
    if (m.type==='mg995' && !m.range?.every(Number.isFinite)) reject(m,'缺少舵機角度範圍');
    if (m.on?.part!==base.id || !m.drives || m.on.at==null) reject(m,'缺少底板安裝孔或輸出件');
    const host=body(base.id),out=body(m.drives),center=find(base.id,m.on.at).slot;
    const hostEnd=actuatorHostPoints(host).find(q=>q.id===center.id)?.key;
    if (out.type==='gear') {
      const pos=find(base.id,m.on.at).pos;
      move(out,pos.x,pos.y);
      out.p1.id=center.id;
    }
    const result=planMotorInstallation({comps,params,modules},{
      hostId:host.id,hostEnd,outputId:out.id,outputEnd:'p1',motorId:m.id.slice(1),type:m.type,
      start:m.range?.[0],end:m.range?.[1],face:m.front?'front':'back',reversed:!!m.reversed,
      orientation:m.follow?'follow-frame':m.vertical?'vertical':'horizontal',angleDeg:m.turn??0
    });
    if (!result.ok) reject(part(m.drives),result.message);
    comps=result.comps; params=result.params;
    placed.add(m.drives);
  }

  // 方向由文字給定，只平移對孔。閉環最後一孔必須吻合，不調整桿長。
  const edges=[];
  for (const r of relations) {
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
    const i=edges.findIndex(e=>placed.has(e.a)||placed.has(e.b));
    if (i<0) reject(part(edges[0].a),'未連到底板');
    const [e]=edges.splice(i,1), forward=placed.has(e.a);
    const [a,b,x,y]=forward?[e.a,e.b,e.left,e.right]:[e.b,e.a,e.right,e.left];
    const from=find(a,x),to=find(b,y);
    if (!placed.has(b)) {
      move(body(b),from.pos.x-to.pos.x,from.pos.y-to.pos.y);
      placed.add(b);
    } else if (gap(from.pos,to.pos)>.001) reject(part(b),'與'+part(a).name+'的孔位無法對齊');
    const old=to.slot.id;
    for (const c of comps) for (const q of [...keys.map(k=>c[k]),...c.holes||[]])
      if (q?.id===old) q.id=from.slot.id;
    if (e.kind==='fixed' && e.by==='pin') locks.push({ownerId:body(a).id,otherId:body(b).id,at:from.slot.id});
    else if (![body(a),body(b)].some(c=>c.type==='rack') && !pinPairs({comps},from.slot.id).length) reject(part(b),'插銷兩端無法辨識');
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
  return normalizeSnapshot({comps,params,modules});
}

export function build(model) {
  try { return {ok:true,work:assemble(model)}; }
  catch (e) { return {ok:false,reason:e.message,part:e.part??null}; }
}

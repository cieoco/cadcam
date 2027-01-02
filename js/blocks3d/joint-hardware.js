import {motorCollisionParts} from './motor-collision.js';
import {axleSpacer,axleSpacerPlan} from '../blocks/axle-set.js';

const ring = radius => Array.from({length:32}, (_,i) => ({
  x:radius*Math.cos(i*Math.PI/16), y:radius*Math.sin(i*Math.PI/16)
}));
function cylinder(id, moduleId, matrix, length, radius, kind='pin', bore=0) {
  const geometry={id,partId:id,kind,geometryVersion:1,thicknessMm:length,
    outlines:[ring(radius)],holes:bore?[{x:0,y:0,r:bore}]:[],cutouts:[]};
  return {partId:id,moduleId,pickKey:id,geometry,pose:{partId:id,matrix},color:kind==='pin'?'#ccd4dc':'#b38c55'};
}
function shifted(m,x,y,z) {
  const out=[...m];
  for(let i=0;i<3;i++)out[12+i]+=m[i]*x+m[4+i]*y+m[8+i]*z;
  return out;
}
function seat(parts,[id,x,y]){
  const p=parts.find(q=>q.partId===id);
  const h=p?.geometry.holes.find(h=>Math.hypot(h.x-x,h.y-y)<1e-4 && h.r>=1.5);
  if(!h)return null;
  const t=p.geometry.thicknessMm;
  return {m:shifted(p.pose.matrix,x,y,t/2),t};
}
// Each end must actually seat on the specified hole, including after edits.
function attachAxle(model,mod,r,index,longSpacer){
  const a=seat(model.materialParts,r.a),b=seat(model.materialParts,r.b);
  const id='connection:'+mod.id+'/axle:'+index;
  const invalid=reason=>model.geometryDiagnostics.push({status:'not_supported',code:'axle_invalid',reason,sourceIds:[r.a[0],r.b[0]]});
  if(!a||!b)return invalid('轉軸孔遺失或過小');
  const d=[0,1,2].map(i=>b.m[i+12]-a.m[i+12]);
  const span=r.gap+(a.t+b.t)/2;
  const sign=m=>Math.sign(d.reduce((s,v,i)=>s+v*m[i+8],0));
  if([a,b].some(({m})=>Math.hypot(...d.map((v,i)=>v-sign(m)*span*m[8+i]))>0.01))
    return invalid('轉軸孔不同軸或板距已改變');
  const dir=sign(a.m),at=z=>shifted(a.m,0,0,dir*z);
  const add=(suffix,start,length,radius,kind,bore)=>model.materialParts.push(cylinder(id+suffix,mod.id,
    at(start+(dir<0?length:0)),length,radius,kind,bore));
  const other=longSpacer?.through;
  const outer=other&&seat(model.materialParts,other.b);
  if(other&&!outer)return invalid('轉軸孔遺失或過小');
  const extension=other?other.gap+outer.t:0;
  if(!longSpacer?.shared)add('',-a.t/2-1.5-extension,a.t+b.t+r.gap+(r.locked?3.9:3)+extension,1.5);
  if(r.gap)add('/spacer',a.t/2,r.gap,longSpacer?axleSpacer.outer/2:3,'washer',longSpacer?axleSpacer.inner/2:1.6);
  if(longSpacer?.shared)return;
  if(!r.locked){
    add('/stopA',-a.t/2-1.5,1,2.5,'washer',1.6);
    add('/stopB',a.t/2+r.gap+b.t+0.5,1,2.5,'washer',1.6);
  }else{
    add('/head',-a.t/2-1.5-extension,1.5,2.8,'washer',1.6);
    add('/nut',a.t/2+r.gap+b.t,2.4,3.2,'nut',1.6);
  }
}

// For pin-equipped assemblies use the actual shared joints; free endpoints
// and support symbols do not represent extra pieces of metal.
export function attachJointHardware(model,modules) {
  const comps=model.holeDisplaySource?.comps||[];
  const spacers=axleSpacerPlan(comps,modules);
  for(const mod of modules)mod.mount?.face?.selection?.axles?.forEach((r,i)=>attachAxle(model,mod,r,i,spacers.get(r)));
  const represented=new Set();
  const mark=(kind,id)=>represented.add(kind+':'+id);
  for(const {id,matrix,model:child} of model.orthogonal||[]){
    const own=comps.filter(c=>c.moduleId===id);
    child.pins=child.pins.filter(p=>{
      const owners=own.filter(c=>[c.p1,c.p2,c.p3,...(c.holes||[])].some(h=>h?.id===p.id));
      if(!owners.length||!owners.every(c=>c.standardBlank))return true;
      mark('pins',p.id);
      if(p.ground)mark('grounds',p.id);
      if(owners.length<2)return false;
      const key='joint:'+id+'/'+p.id;
      const start=shifted(matrix,p.x,p.y,p.z0);
      let length=p.z1-p.z0;
      // A third board may lie flush against the far bearing (e.g. the elbow).
      // Extend through it only if the pin enters an actual coaxial bore.
      for(const board of model.materialParts){
        if(board.moduleId===id||!board.geometry.holes.length)continue;
        const m=board.pose.matrix;
        const dot=m[8]*start[8]+m[9]*start[9]+m[10]*start[10];
        if(Math.abs(dot)<0.999999)continue;
        for(const h of board.geometry.holes){
          if(!(h.r>=1.5))continue;
          const edge=shifted(m,h.x,h.y,dot>0?0:board.geometry.thicknessMm);
          const d=[0,1,2].map(i=>edge[12+i]-start[12+i]);
          const z=d.reduce((n,v,i)=>n+v*start[8+i],0);
          if(Math.abs(z-(p.z1-p.z0-1.5))<0.01&&Math.hypot(...d.map((v,i)=>v-z*start[8+i]))<0.01)
            length=Math.max(length,z+board.geometry.thicknessMm+1.5);
        }
      }
      model.materialParts.push(cylinder(key,id,start,length,1.5));
      return false;
    });
    child.grounds=child.grounds.filter(g=>!represented.has('grounds:'+g.id));
  }
  const existing=new Set((model.collisionParts||[]).map(p=>p.partId));
  for(const part of motorCollisionParts(model,model.holeDisplaySource?.fabrication)){
    if(!existing.has(part.partId))(model.collisionParts ||= []).push(part);
    if(part.pickKey?.startsWith('motor:'))mark('motors',part.pickKey.slice(6));
  }
  model.geometryDiagnostics=model.geometryDiagnostics.filter(d=>d.code!=='material_representation_not_supported'||
    !represented.has(d.kind+':'+d.sourceIds[0]));
}

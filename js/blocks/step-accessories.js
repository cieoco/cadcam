/** Simplified purchased components in the same coordinate frames as the preview. */
import {IDENTITY_4,multiply4,applyMatrix4} from '../blocks3d/orthogonal-3d.js';
import {motorStepParts} from './step-motors.js';
import {withPivotHardware} from '../blocks3d/pivot-hardware.js';
import {chainRollerPoints,SPROCKET_THICKNESS} from './chain-path.js';
import {CHAIN_25} from '../core/chain-drive.js';
import {sprocketOutline} from './transmission-geometry.js';

const circle=(p,r,n=32)=>Array.from({length:n},(_,i)=>{
  const a=i*2*Math.PI/n;
  return {x:p.x+r*Math.cos(a),y:p.y+r*Math.sin(a)};
});
const strip=(a,b,r,extend=0)=>{
  const length=Math.hypot(b.x-a.x,b.y-a.y);
  if(!length)return circle(a,r);
  const x=(b.x-a.x)/length,y=(b.y-a.y)/length;
  return [[-extend,-r],[length+extend,-r],[length+extend,r],[-extend,r]]
    .map(([u,v])=>({x:a.x+u*x-v*y,y:a.y+u*y+v*x}));
};
const kinds={pin:'插銷',screw:'螺絲','screw-head':'螺絲頭',nut:'螺母',washer:'墊片','bracket-wing':'角碼翼片',
  'screw-pivot-head':'軸頭','screw-pivot-shaft':'轉軸','pivot-spacer':'隔套','pivot-lock-nut':'鎖帽','pivot-jam-nut':'螺母','pivot-washer':'墊片'};
// Read the actual hole pattern in the moving plate frame. A TT flat-shaft
// drive has no HUB_CENTER, so it must not acquire an extra hub.
function drivePattern(model,motor,plane){
  const prefix={tt:'TT_HUB',mg995:'MG995_HORN',n20:'N20_HUB'}[motor.type||'tt'];
  const origin=applyMatrix4(plane,{x:motor.x,y:motor.y,z:motor.mountZ??0});
  const dot=(a,b,k)=>(a.x-b.x)*plane[k]+(a.y-b.y)*plane[k+1]+(a.z-b.z)*plane[k+2];
  let nearest;
  for(const p of model.materialParts||[]){
    const holes=p.geometry.holes||[],M=p.pose.matrix;
    const world=h=>applyMatrix4(M,{x:h.x,y:h.y,z:0});
    for(const center of holes.filter(h=>h.layer===prefix+'_CENTER')){
      const q=world(center);
      if(Math.hypot(dot(q,origin,0),dot(q,origin,4))>.05)continue;
      const sign=motor.shaftDirection||1;
      const dist=sign*dot(q,origin,8);
      const far=dist+sign*p.geometry.thicknessMm*(M[8]*plane[8]+M[9]*plane[9]+M[10]*plane[10]);
      const gap=Math.min(dist,far);
      if(gap<-.05||gap>=(nearest?.gap??Infinity))continue;
      const screws=holes.filter(h=>h.layer===prefix+'_SCREW'&&Math.hypot(h.x-center.x,h.y-center.y)<12)
        .map(h=>({x:dot(world(h),q,0),y:dot(world(h),q,4),r:h.r}));
      if(screws.length)nearest={gap,holes:[{x:0,y:0,r:center.r},...screws]};
    }
  }
  return nearest;
}

export function stepAccessories(scene,include,fabrication,plateKinds,warnings){
  const parts=[],covered=new Set(),motors=new Set();
  const model=include.hardware?withPivotHardware(scene.model):scene.model;
  function add(partId,label,geometry,matrix,category){
    if(!geometry.outlines?.length||!(geometry.thicknessMm>0)||!matrix?.every(Number.isFinite)){
      warnings.push(label+' '+partId+' 缺少尺寸或姿態，未匯出。');return false;
    }
    // Opposite bracket wings can have a left-handed local frame. Extrude
    // back from the far face so STEP keeps both faces at their world positions.
    const b=matrix;
    const det=b[0]*(b[5]*b[10]-b[6]*b[9])-b[1]*(b[4]*b[10]-b[6]*b[8])+b[2]*(b[4]*b[9]-b[5]*b[8]);
    if(det<0){
      matrix=b.slice();
      for(let i=0;i<3;i++){matrix[12+i]+=geometry.thicknessMm*b[8+i];matrix[8+i]=-b[8+i];}
    }
    parts.push({...geometry,partId,name:label+' '+partId+'（簡化）',matrix,category});
    return true;
  }
  if(include.hardware)for(const p of model.materialParts||[]){
    const g=p.geometry;
    if(!plateKinds.has(g.kind))add(p.partId,kinds[g.kind]||g.kind,g,p.pose.matrix,'hardware');
  }

  for(const plane of [{model,matrix:IDENTITY_4},...(model.orthogonal||[])]){
    const m=plane.model;
    const solid=(id,label,outline,z,t,category,holes=[],cutouts=[])=>{
      const matrix=plane.matrix.slice();
      for(let i=0;i<3;i++)matrix[12+i]+=z*matrix[8+i];
      return add(id,label,{outlines:[outline],holes,cutouts,thicknessMm:t},matrix,category);
    };
    if(include.motors)for(const a of m.motors||[]){
      if(motors.has(a.id))continue;
      const link=scene.comps.find(c=>c.type!=='motor'&&c.p1?.id===a.id&&c.p2);
      const tip=scene.points[link?.p2?.id];
      const phase=tip?Math.atan2(tip.y-a.y,tip.x-a.x):0;
      const components=motorStepParts(a,plane.matrix,fabrication,phase,drivePattern(model,a,plane.matrix));
      if(components.length){parts.push(...components);motors.add(a.id);}
    }
    if(include.hardware)for(const p of m.pins||[]){
      solid('pin:'+p.id,'插銷',circle(p,p.r,16),p.z0,p.z1-p.z0,'hardware');
    }
    if(!include.drive)continue;
    for(const p of m.pulleys||[]){
      const chain=p.kind==='sprocket',c=Math.cos(p.angle),s=Math.sin(p.angle);
      const outline=chain?sprocketOutline(p.teeth).map(({x,y})=>({x:p.center.x+c*x-s*y,y:p.center.y+s*x+c*y})):circle(p.center,p.radius,48);
      if(solid(p.id,chain?'鏈輪':'皮帶輪',outline,p.z,chain?SPROCKET_THICKNESS:p.thickness,'drive',[{...p.center,r:3.4*1.05}]))covered.add(p.id);
      if(p.rollerWidth>0)solid('roller:'+p.id,'滾輪',circle(p.center,p.radius),p.z+(p.thickness-p.rollerWidth)/2,p.rollerWidth,'drive');
    }
    for(const b of m.belts||[]){
      const {driver:a,driven:d}=b,chain=b.kind==='chain';
      const count=chain?Number(b.links):96;
      if(!Number.isSafeInteger(count)||count<3||count>1000){warnings.push(b.id+' 節數不適合匯出，已略過。');continue;}
      const path=(offset=0)=>chainRollerPoints(a.center,a.radius+offset,d.center,d.radius+offset,count);
      const pts=path();
      if(!pts.length)continue;
      if(chain){
        const {rollerDiameter,innerWidth,plateHeight,plateThickness}=CHAIN_25;
        const z=a.z+SPROCKET_THICKNESS/2-innerWidth/2;
        const rollers=pts.map(p=>circle(p,rollerDiameter/2,12));
        const plates=pts.map((p,i)=>strip(p,pts[(i+1)%count],plateHeight/2,plateHeight*.3));
        const row=(suffix,label,outlines,height,t)=>{
          const matrix=plane.matrix.slice();
          for(let i=0;i<3;i++)matrix[12+i]+=height*matrix[8+i];
          add(b.id+suffix,label,{outlines,thicknessMm:t},matrix,'drive');
        };
        row('/rollers','#25 鏈條滾子',rollers,z,innerWidth);
        row('/lower','鏈板下排',plates,z-plateThickness,plateThickness);
        row('/upper','鏈板上排',plates,z+innerWidth,plateThickness);
      }else{
        if(Math.min(a.radius,d.radius)<=b.thickness)continue;
        solid(b.id,'皮帶',path(b.thickness),b.z-b.thickness,b.thickness*2,'drive',[],[path(-b.thickness)]);
      }
      covered.add(b.id);
    }
    for(const r of m.rails||[]){
      solid(r.id,'滑軌',strip(r.a,r.b,r.r,r.r),r.z,r.thickness,'drive');
      covered.add(r.id);
    }
    for(const c of m.carriages||[])solid('slider:'+c.id,'滑塊',strip(c.bodyA,c.bodyB,c.bodyR,c.bodyR),c.z,c.thickness,'drive');
  }
  if(include.motors)for(const s of model.syringes||[]){
    const x=Math.cos(s.angle),y=Math.sin(s.angle);
    const segment=(label,start,end,r)=>{
      if(!(end>start))return;
      const matrix=multiply4(s.matrix||IDENTITY_4,[-y,x,0,0,0,0,1,0,x,y,0,0,s.a.x+x*start,s.a.y+y*start,s.z??16,1]);
      add(label+s.id,label,{outlines:[circle({x:0,y:0},r)],thicknessMm:end-start},matrix,'motors');
    };
    segment('針筒',s.start,s.end,s.r);
    segment('推桿',s.end,s.length,s.rodWidth/2);
    covered.add(s.id);
  }
  return {parts,covered,motors};
}

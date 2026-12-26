import * as T from '../js/vendor/three.module.js';
import {fixture,bearing608ZZ} from './roller-fixtures.js';
import {contact,upperDrive,motorBody,layerBolts} from './roller-layout.js';
// Shared closed path for the preview and static STEP reference.
export function rollerChainPath(step,R,links,turn=0){
  const arc=Math.PI*R,length=2*(step+arc);
  const path=[];
  for(let i=0;i<links;i++){
    const u=((i+turn*11/(2*Math.PI))%links)*length/links;
    const a=(u-step)/R,b=(u-2*step-arc)/R;
    const [x,y]=u<step?[R,u]:u<step+arc?[R*Math.cos(a),step+R*Math.sin(a)]:u<2*step+arc?[-R,2*step+arc-u]:[-R*Math.cos(b),-R*Math.sin(b)];
    path.push([x,y]);
  }
  return path;
}

function mesh(parent,geometry,color,x=0,y=0,z=0,opacity=1){
  const m=new T.Mesh(geometry,new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));
  parent.add(m);m.position.set(x,y,z);return m;
}
const box=(p,w,h,d,...args)=>mesh(p,new T.BoxGeometry(w,h,d),...args);
function disc(p,r,d,...args){
  return mesh(p,new T.CylinderGeometry(r,r,d,48).rotateX(Math.PI/2),...args);
}
const steel=0x698195,ink=0x203c51,teal=0x057e87,gold=0xf29934;

// Nominal envelope; race widths and metal shields are illustrative.
function bearing(root,shaft,y,z){
  const {bore,diameter,width}=bearing608ZZ;
  function ring(parent,inner,outer,depth,color){
    const h=depth/2;
    const contour=[[inner,-h],[outer,-h],[outer,h],[inner,h],[inner,-h]].map(([r,a])=>new T.Vector2(r,a));
    const geometry=new T.LatheGeometry(contour,48).rotateX(Math.PI/2);
    return mesh(parent,geometry,color,0,parent===root?y:0,z);
  }
  ring(root,9.5,diameter/2,width,steel).name='608ZZ';
  ring(root,6,9.5,width-.6,0xb8c6cd);
  ring(shaft,bore/2,6,width,steel);
}

export function rollerMotion(root,cfg,pitch=17,bore=22.1,pilot=11.5,upper=true,exit=true,double=true,assembly=null){
  const stage=assembly?.stage??3;
  const plane=double?100:97,shift=double?3:0;
  const {radius,strands,h,d,count,first,step,pitchRadius:R,links}=cfg;
  const shafts=[],bands=[],chains=[];
  let ball;
  for(let i=0;i<count;i++){
    if(assembly&&!(assembly.mask&(1<<i)))continue;
    const y=first+i*step,g=new T.Group();
    g.position.y=y;root.add(g);shafts.push(g);
    disc(g,4,205,steel).name='Ø8';
    for(const s of [-1,1]){
      if(!double)mesh(root,fixture('seat',pitch,bore,pilot),steel,0,y,s>0?80.5:-87.5);
      bearing(root,g,y,s*(double?90:84));
      if(!stage)continue;
      disc(g,radius,3,teal,0,0,s*46);
      disc(g,2,5,gold,radius-5,0,s*46);
    }
    if(!stage)continue;
    for(let j=0;j<strands;j++){
      const a=j*2*Math.PI/strands;
      const band=mesh(g,new T.CylinderGeometry(1,1,92,6,32).rotateX(Math.PI/2),j%3?ink:gold,(radius-1)*Math.cos(a),(radius-1)*Math.sin(a));
      bands.push({band,a,i,j,rest:band.geometry.attributes.position.array.slice()});
    }
    if(i===count-1)continue;
    const z=i%2?plane:-plane;

    addChain(y,z,step,links,0);
  }
  function addChain(y,z,step,links,angle){
    const chain=new T.InstancedMesh(new T.CylinderGeometry(1.85,1.85,5,10).rotateX(Math.PI/2),new T.MeshStandardMaterial({color:ink}),links);
    chain.position.set(0,y,z);chain.rotation.z=angle;chain.userData.step=step;chain.frustumCulled=false;root.add(chain);chains.push(chain);
    chain.plates=new T.InstancedMesh(new T.BoxGeometry(1,3.5,.8),new T.MeshStandardMaterial({color:steel}),2*links);
    chain.plates.frustumCulled=false;chain.add(chain.plates);
  }
  if(stage)for(const [i,g] of shafts.entries()){
    for(const z of [i>0?(i%2?-plane:plane):null,i<count-1?(i%2?plane:-plane):null]){
      if(z===null)continue;
      sprocket(g,z);
    }
  }
  function sprocket(g,z){
    disc(g,R-1,4,steel,0,0,z).name='11T';
    for(let j=0;j<11;j++){
      const a=j*2*Math.PI/11;
      box(g,3,3,4,steel,R*Math.cos(a),R*Math.sin(a),z).rotation.z=a;
    }
  }
  let rotor;
  if(stage>=2&&upper){
    const {x,y,side,links,holes}=upperDrive(cfg,pitch,double),z=side*plane;
    if(double)for(const s of [-1,1])for(const [index,bolt] of layerBolts(cfg).entries()){
      if(assembly?.occupied?.includes(s*(index+1)))continue;
      disc(root,1.5,6,steel,bolt.x,bolt.y,s*90.5);
      disc(root,2.75,2,steel,bolt.x,bolt.y,s*94.5);
      disc(root,3.2,2.4,ink,bolt.x,bolt.y,s*86.3);
    }
    if(!double)mesh(root,fixture('motor',pitch,bore,pilot),teal,x,y,side>0?84.5:-87.5);
    for(const hole of holes.filter(h=>h.diameter===3.4)){
      disc(root,1.5,6,steel,hole.x,hole.y,side*(87.5+shift));
      disc(root,2.75,2,steel,hole.x,hole.y,side*(91.5+shift));
    }
    disc(root,12.5,motorBody.length,steel,x,y,side*(motorBody.face+shift-motorBody.length/2)).name='JGA25-370';
    disc(root,motorBody.radius,18,ink,x,y,side*(motorBody.face+shift-9));
    rotor=new T.Group();rotor.position.set(x,y,0);root.add(rotor);
    disc(rotor,2,15,steel,0,0,side*(92+shift));
    sprocket(rotor,z);
    sprocket(shafts[count-1],z);
    addChain(y,z,x,links,-Math.PI/2);
  }else if(stage>=2){
    mesh(root,fixture('motor',pitch,bore,pilot),teal,0,first,128);
    for(const dy of [-16,16])disc(root,3,37.5,steel,0,first+dy,109.25);
    disc(root,8,22,ink,0,first,110);
    disc(root,2,15,steel,0,first,124);
    disc(root,12.5,53,steel,0,first,157.5);
    disc(root,12.7,18,ink,0,first,140);
  }
  ball=mesh(root,new T.SphereGeometry(d/2,48,32),0xff9d22,cfg.x);
  ball.visible=stage===3;
  mesh(ball,new T.TorusGeometry(d/2,.7,8,64),0xfff3da).rotation.y=Math.PI/2;
  disc(ball,d*.07,1,ink,d*.22,0,d*.445);
  const matrix=new T.Matrix4();
  return function advance(elapsed){
    const {time,h,omega,r,pitchRadius:R}=cfg;
    const t=Math.min(exit?cfg.cycle:time,elapsed),height=Math.min(t/time,1)*h;
    const rear=exit?Math.max(0,t-time)*cfg.speed:0;
    ball.position.x=cfg.x+rear;
    ball.position.y=height;ball.rotation.z=-(height+rear)/r;
    for(const g of shafts)g.rotation.z=t*omega;
    if(rotor)rotor.rotation.z=t*omega;
    // Illustrate the local indentation around the sphere, without estimating forces.
    let hits=0;
    for(const {band,a,i,j,rest} of bands){
      const distance=contact(cfg,height,i,j,rear),pos=band.geometry.attributes.position;
      const hit=ball.visible&&distance<=r+1;
      if(hit)hits++;
      band.material.color.setHex(hit?0x00d8ac:j%3?ink:gold);
      for(let k=0;k<pos.count;k++){
        const z=rest[3*k+2],bend=Math.max(0,Math.sqrt(Math.max(0,(r+1)**2-z*z))-distance);
        pos.setXY(k,rest[3*k]-bend*Math.cos(a),rest[3*k+1]-bend*Math.sin(a));
      }
      pos.needsUpdate=true;
    }
    for(const chain of chains){
      const step=chain.userData.step,links=chain.count;
      const path=rollerChainPath(step,R,links,t*omega);
      for(let i=0;i<links;i++){
        const [x,y]=path[i];
        matrix.makeTranslation(x,y,0);
        chain.setMatrixAt(i,matrix);
      }
      for(let i=0;i<links;i++){
        const [x,y]=path[i],[u,v]=path[(i+1)%links];
        matrix.makeRotationZ(Math.atan2(v-y,u-x));
        matrix.elements[0]=u-x;matrix.elements[1]=v-y;
        for(let side=0;side<2;side++){
          matrix.setPosition((x+u)/2,(y+v)/2,(side?1:-1)*(2.4+.85*(i%2)));
          chain.plates.setMatrixAt(2*i+side,matrix);
        }
      }
      chain.instanceMatrix.needsUpdate=chain.plates.instanceMatrix.needsUpdate=true;
    }
    ball.material.color.setHex(hits||rear?0xff9d22:0xe23d33);
    return {height,hits,t,rear};
  };
}

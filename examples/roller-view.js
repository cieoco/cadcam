import * as T from 'three';
import {fixture,stl,drumDxf} from './roller-fixtures.js';
import {OrbitControls} from '../js/vendor/OrbitControls.js';
import {layout,contact,scan} from './roller-layout.js';
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const camera=new T.OrthographicCamera(-1,1,1,-1,1,3000),controls=new OrbitControls(camera,canvas);
const scene=new T.Scene(),light=new T.DirectionalLight(0xffffff,2);
light.position.set(3,6,5);
scene.add(light,new T.HemisphereLight(0xffffff,0xb1c2d6,1.9));
const root=new T.Group();
scene.add(root);
function mesh(parent,geometry,color,x=0,y=0,z=0,opacity=1){
  const m=new T.Mesh(geometry,new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));
  parent.add(m);m.position.set(x,y,z);return m;
}
const box=(p,w,h,d,...args)=>mesh(p,new T.BoxGeometry(w,h,d),...args);
function disc(p,r,d,...args){
  return mesh(p,new T.CylinderGeometry(r,r,d,48).rotateX(Math.PI/2),...args);
}
let valid=false,cfg,ball,shafts,bands,chains,elapsed=0,playing=true,profile=false;
const steel=0x698195,ink=0x203c51,teal=0x057e87,gold=0xf29934;
function view(){
  const {clientWidth:w,clientHeight:h}=canvas;
  renderer.setSize(w,h,false);
  const half=Math.max((cfg.h+165)/2,(profile?cfg.guide/2+cfg.radius+12:185)*h/w);
  Object.assign(camera,{top:half,bottom:-half,left:-half*w/h,right:half*w/h,zoom:1});
  camera.position.set(profile?0:470,profile?0:160,750);
  camera.updateProjectionMatrix();controls.target.set(0,0,0);controls.update();
}
function build(){
  valid=false;
  const [pitch,bore,pilot]=['pitch','bore','pilot'].map(id=>$(id).valueAsNumber);
  const fields=['diam','rise','rpm','rows','drum','bands','gap'].map($);
  const feedback=$('feedback');
  try{
  if(!fields.every(f=>f.checkValidity()))throw Error('請輸入範圍內的數值');
  const candidate=layout(...fields.map(f=>f.valueAsNumber));
  if(candidate.step<32)throw Error('軸承座相撞，請增加軸距');
  fixture('motor',pitch,bore,pilot).dispose();
  cfg=candidate;valid=true;
  $('err').textContent='';
  }catch(e){
    play(false);feedback.style.color='#ac3223';feedback.textContent=e.message+'。畫面保留上次有效設定。';return;
  }
  const gaps=scan(cfg);
  feedback.style.color=gaps.length?'#ac3223':'#087781';
  feedback.textContent=gaps.length?gaps.length+' 段失接　':'全程取樣都有接觸';
  if(gaps.length){
    const seek=document.createElement('button');
    seek.textContent='查看首段 '+gaps[0].map(v=>v.toFixed(1)).join('–')+' mm';
    seek.onclick=()=>{play(false);elapsed=(gaps[0][0]+gaps[0][1])/2/cfg.speed;profile=true;view();draw()};
    feedback.append(seek);
  }
  const {radius,strands,h,d,guide,count,first,step,squeeze,time,speed,pitchRadius:R,links}=cfg;
  root.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.dispose()});
  root.clear();root.position.set(-guide/2,-h/2,0);
  shafts=[];bands=[];chains=[];elapsed=0;
  for(const s of [-1,1])box(root,guide+30,h+52,3,steel,guide/2-9,h/2,s*89,.14);
  box(root,3,h+d,130,teal,guide+1.5,h/2,0,.35);
  for(const y of [0,h])box(root,12,1,130,teal,guide+6,y);
  for(let i=0;i<count;i++){
    const y=first+i*step,g=new T.Group();
    g.position.y=y;root.add(g);shafts.push(g);
    disc(g,4,205,steel);
    for(const s of [-1,1]){
      mesh(root,fixture('seat',pitch,bore,pilot),steel,0,y,s>0?80.5:-87.5);
      disc(g,11,7,ink,0,0,s*84);
      disc(g,7,7.2,steel,0,0,s*84);
      disc(g,radius,3,teal,0,0,s*46);
      disc(g,2,5,gold,radius-5,0,s*46);
    }
    for(let j=0;j<strands;j++){
      const a=j*2*Math.PI/strands;
      const band=mesh(g,new T.CylinderGeometry(1,1,92,6,32).rotateX(Math.PI/2),j%3?ink:gold,(radius-1)*Math.cos(a),(radius-1)*Math.sin(a));
      bands.push({band,a,i,j,rest:band.geometry.attributes.position.array.slice()});
    }
    if(i===count-1)continue;
    const z=i%2?97:-97;

    const chain=new T.InstancedMesh(new T.CylinderGeometry(1.85,1.85,5,10).rotateX(Math.PI/2),new T.MeshStandardMaterial({color:ink}),links);
    chain.position.set(0,y,z);chain.frustumCulled=false;root.add(chain);chains.push(chain);
    chain.plates=new T.InstancedMesh(new T.BoxGeometry(1,3.5,.8),new T.MeshStandardMaterial({color:steel}),2*links);
    chain.plates.frustumCulled=false;chain.add(chain.plates);
  }
  for(const [i,g] of shafts.entries()){
    for(const z of [i>0?(i%2?-97:97):null,i<count-1?(i%2?97:-97):null]){
      if(z===null)continue;
      disc(g,R-1,4,steel,0,0,z);
      for(let j=0;j<11;j++){
        const a=j*2*Math.PI/11;
        box(g,3,3,4,steel,R*Math.cos(a),R*Math.sin(a),z).rotation.z=a;
      }
    }
  }
  mesh(root,fixture('motor',pitch,bore,pilot),teal,0,first,128);
  for(const dy of [-16,16])disc(root,3,37.5,steel,0,first+dy,109.25);
  disc(root,8,22,ink,0,first,110);
  disc(root,2,15,steel,0,first,124);
  disc(root,12.5,53,steel,0,first,157.5);
  disc(root,12.7,18,ink,0,first,140);
  ball=mesh(root,new T.SphereGeometry(d/2,48,32),0xff9d22,cfg.x);
  mesh(ball,new T.TorusGeometry(d/2,.7,8,64),0xfff3da).rotation.y=Math.PI/2;
  disc(ball,d*.07,1,ink,d*.22,0,d*.445);
  document.querySelector('output').innerHTML='<b>'+count+' 組滾筒　理想 '+time.toFixed(2)+' 秒</b><br>球速約 '+speed.toFixed(1)+' mm/s<br>軸距 '+step+' mm · 每段 '+links+' 節<br>通道淨寬 '+(d-squeeze).toFixed(1)+' mm<br>幾何預壓 '+squeeze+' mm';
  view();
}
const matrix=new T.Matrix4();
function draw(){
  const {time,h,omega,r,step,pitchRadius:R,links}=cfg;
  const t=Math.min(time,elapsed),height=t/time*h;
  ball.position.y=height;ball.rotation.z=-height/r;
  for(const g of shafts)g.rotation.z=t*omega;
  // Illustrate the local indentation around the sphere, without estimating forces.
  let hits=0;
  for(const {band,a,i,j,rest} of bands){
    const distance=contact(cfg,height,i,j),pos=band.geometry.attributes.position;
    const hit=distance<=r+1;
    if(hit)hits++;
    band.material.color.setHex(hit?0x00d8ac:j%3?ink:gold);
    for(let k=0;k<pos.count;k++){
      const z=rest[3*k+2],bend=Math.max(0,Math.sqrt(Math.max(0,(r+1)**2-z*z))-distance);
      pos.setXY(k,rest[3*k]-bend*Math.cos(a),rest[3*k+1]-bend*Math.sin(a));
    }
    pos.needsUpdate=true;
  }
  const arc=Math.PI*R,length=2*(step+arc);
  const path=[];
  for(let i=0;i<links;i++){
    const u=((i+t*omega*11/(2*Math.PI))%links)*length/links;
    const a=(u-step)/R,b=(u-2*step-arc)/R;
    const [x,y]=u<step?[R,u]:u<step+arc?[R*Math.cos(a),step+R*Math.sin(a)]:u<2*step+arc?[-R,2*step+arc-u]:[-R*Math.cos(b),-R*Math.sin(b)];
    path.push([x,y]);
    matrix.makeTranslation(x,y,0);
    for(const chain of chains)chain.setMatrixAt(i,matrix);
  }
  for(let i=0;i<links;i++){
    const [x,y]=path[i],[u,v]=path[(i+1)%links];
    matrix.makeRotationZ(Math.atan2(v-y,u-x));
    matrix.elements[0]=u-x;matrix.elements[1]=v-y;
    for(let side=0;side<2;side++){
      matrix.setPosition((x+u)/2,(y+v)/2,(side?1:-1)*(2.4+.85*(i%2)));
      for(const chain of chains)chain.plates.setMatrixAt(2*i+side,matrix);
    }
  }
  for(const chain of chains)chain.instanceMatrix.needsUpdate=chain.plates.instanceMatrix.needsUpdate=true;
  $('scrub').value=height/h*1000;
  ball.material.color.setHex(hits?0xff9d22:0xe23d33);
  $('status').style.color=hits?'#075e59':'#ac3223';
  $('status').textContent=(hits?hits+' 條接觸':'失接')+'　'+height.toFixed(1)+' mm　'+t.toFixed(2)+' s';
  renderer.render(scene,camera);
}
function play(on){playing=on;$('play').textContent=on?'暫停':'播放'}
$('play').onclick=()=>play(!playing);
$('scrub').oninput=e=>{play(false);elapsed=cfg.time*e.target.value/1000;draw()};
$('side').onclick=()=>{profile=true;view()};
$('iso').onclick=()=>{profile=false;view()};
for(const id of ['pitch','bore','pilot','diam','rise','rpm','rows','drum','bands','gap'])$(id).onchange=e=>{build()};
build();
new ResizeObserver(view).observe(canvas);
let last=performance.now();
renderer.setAnimationLoop(now=>{
  if(playing)elapsed=(elapsed+(now-last)/1000*($('slow').checked?.25:1))%(cfg.time+.18);
  last=now;draw();
});
for(const id of ['blocks','plates','discs','seat','motor'])$(id).onclick=async()=>{
  if(!valid)return;
  const current=cfg;
  try{
    let text,ext;
    if(id==='blocks'||id==='plates'){
      const api=await import('./roller-frame.js');
      const file=api.frame(current);
      text=id==='blocks'?JSON.stringify(file):api.plates(file);
      ext=id==='blocks'?'json':'dxf';
    }else if(id==='discs'){text=drumDxf(current);ext='dxf'}
    else{text=stl(id,...['pitch','bore','pilot'].map(k=>$(k).valueAsNumber));ext='stl'}
    if(current!==cfg||!valid)return;
    const a=document.createElement('a');
    a.download='roller-'+id+'.'+ext;
    a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    $('err').textContent='';
  }catch(e){$('err').textContent=e.message}
};

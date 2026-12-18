import * as T from 'three';
import {fixture,drumDxf} from './roller-fixtures.js';
import {OrbitControls} from '../js/vendor/OrbitControls.js';
import {layout,scan,rearOverlap,upperDrive,motorClearance,layerBolts} from './roller-layout.js';
const $=id=>document.getElementById(id),canvas=document.querySelector('canvas');
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
const camera=new T.OrthographicCamera(-1,1,1,-1,1,3000),controls=new OrbitControls(camera,canvas);
const scene=new T.Scene(),light=new T.DirectionalLight(0xffffff,2);
light.position.set(3,6,5);
scene.add(light,new T.HemisphereLight(0xffffff,0xb1c2d6,1.9));
const root=new T.Group();
scene.add(root);
import {rollerMotion} from './roller-motion.js';
let valid=false,cfg,advance,elapsed=0,playing=true,profile=false;
const steel=0x698195,ink=0x203c51,teal=0x057e87,gold=0xf29934;
function guideBox(parent,w,h,d,color,x,y,z=0,opacity=1){
  const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,transparent:opacity<1,opacity,depthWrite:opacity===1}));
  parent.add(m);m.position.set(x,y,z);
}
function view(){
  const {clientWidth:w,clientHeight:h}=canvas;
  renderer.setSize(w,h,false);
  const half=Math.max((cfg.h+165)/2,(profile?cfg.guide/2+rearOverlap+cfg.d+12:Math.max(185,cfg.guide/2+rearOverlap+cfg.d+16))*h/w);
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
  if(motorClearance(candidate)<=0)throw Error("後送路徑會碰到馬達，請縮小球徑或調整軸距");
  if(candidate.step<32)throw Error('軸承座相撞，請增加軸距');
  fixture('motor',pitch,bore,pilot).dispose();
  cfg=candidate;valid=true;
  $('err').textContent='';
  }catch(e){
    play(false);feedback.style.color='#ac3223';feedback.textContent=e.message+'。畫面保留上次有效設定。';return;
  }
  const gaps=scan(cfg);
  feedback.style.color=gaps.length?'#ac3223':'#087781';
  feedback.textContent=gaps.length?gaps.length+' 段失接　':'上升段取樣都有接觸';
  if(gaps.length){
    const seek=document.createElement('button');
    seek.textContent='查看首段 '+gaps[0].map(v=>v.toFixed(1)).join('–')+' mm';
    seek.onclick=()=>{play(false);elapsed=(gaps[0][0]+gaps[0][1])/2/cfg.speed;profile=true;view();draw()};
    feedback.append(seek);
  }
  const {radius,strands,h,d,guide,count,first,step,squeeze,time,speed,pitchRadius:R,links}=cfg;
  root.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.dispose()});
  root.clear();root.position.set(-guide/2,-h/2,0);
  elapsed=0;
  const drive=upperDrive(cfg,pitch);
  for(const s of [-1,1])for(const z of [89,92]){
    const edge=guide+3+rearOverlap,shape=new T.Shape();
    shape.moveTo(-28,-27);shape.lineTo(edge,-27);shape.lineTo(edge,h+27);shape.lineTo(-28,h+27);shape.closePath();
    function hole(x,y,r){
      const path=new T.Path();path.absarc(x,y,r,0,2*Math.PI,true);shape.holes.push(path);
    }
    for(let j=0;j<count;j++)hole(0,first+j*step,bore/2);
    for(const bolt of layerBolts(cfg))hole(bolt.x,bolt.y,1.7);
    if(s===drive.side)for(const m of drive.holes)hole(m.x,m.y,z===89&&m.diameter===8?pilot/2:m.diameter/2);
    for(const y of [0,cfg.guideLength-54])hole(guide+1.5,y,z===89?1.7:4.5);
    const panel=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:3,bevelEnabled:false}),new T.MeshStandardMaterial({color:steel,transparent:true,opacity:.09,depthWrite:false}));
    panel.position.z=s*z-1.5;root.add(panel);
  }
  guideBox(root,3,cfg.guideLength,175,teal,guide+1.5,cfg.guideLength/2-27,0,.35);
  guideBox(root,12,1,130,teal,guide+6,0);
  advance=rollerMotion(root,cfg,pitch,bore,pilot);
  document.querySelector('output').innerHTML='<b>'+count+' 組滾筒　上升 '+time.toFixed(2)+' 秒</b><br>背板高 '+cfg.guideLength+' mm · 後送 '+cfg.travel+' mm<br>馬達預估最小淨距 '+motorClearance(cfg).toFixed(1)+' mm<br>球速約 '+speed.toFixed(1)+' mm/s<br>軸距 '+step+' mm · 軸間各 '+links+' 節<br>上置馬達中心距 '+upperDrive(cfg).x.toFixed(3)+' mm · '+upperDrive(cfg).links+' 節<br>通道淨寬 '+(d-squeeze).toFixed(1)+' mm<br>幾何預壓 '+squeeze+' mm';
  view();
}

function draw(){
  const {height,hits,t,rear}=advance(elapsed);
  $('scrub').value=t/cfg.cycle*1000;

  $('status').style.color=hits||rear?'#075e59':'#ac3223';
  $('status').textContent=rear?'後送示意 '+rear.toFixed(1)+' mm · 高 '+height.toFixed(1)+' mm':(hits?hits+' 條接觸':'失接')+'　'+height.toFixed(1)+' mm　'+t.toFixed(2)+' s';
  renderer.render(scene,camera);
}
function play(on){playing=on;$('play').textContent=on?'暫停':'播放'}
$('play').onclick=()=>play(!playing);
$('scrub').oninput=e=>{play(false);elapsed=cfg.cycle*e.target.value/1000;draw()};
$('side').onclick=()=>{profile=true;view()};
$('iso').onclick=()=>{profile=false;view()};
for(const id of ['pitch','bore','pilot','diam','rise','rpm','rows','drum','bands','gap'])$(id).onchange=e=>{build()};
build();
new ResizeObserver(view).observe(canvas);
let last=performance.now();
renderer.setAnimationLoop(now=>{
  if(playing)elapsed=(elapsed+(now-last)/1000*($('slow').checked?.25:1))%(cfg.cycle+.18);
  last=now;draw();
});
for(const id of ['blocks','plates','discs'])$(id).onclick=async()=>{
  if(!valid)return;
  const current=cfg;
  try{
    let text,ext;
    if(id==='blocks'||id==='plates'){
      const api=await import('./roller-frame.js');
      const file=api.frame(current,...['pitch','bore','pilot'].map(k=>$(k).valueAsNumber));
      text=id==='blocks'?JSON.stringify(file):api.plates(file);
      ext=id==='blocks'?'json':'dxf';
    }else{text=drumDxf(current);ext='dxf'}
    if(current!==cfg||!valid)return;
    const a=document.createElement('a');
    a.download='roller-'+id+'.'+ext;
    a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    $('err').textContent='';
  }catch(e){$('err').textContent=e.message}
};

import * as T from 'three';
import {fixture,stl,drumDxf} from './roller-fixtures.js';
import {OrbitControls} from '../js/vendor/OrbitControls.js';
import {layout,scan,rearOverlap,upperDrive} from './roller-layout.js';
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
  const half=Math.max((cfg.h+165)/2,(profile?cfg.guide/2+rearOverlap+14:185)*h/w);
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
  elapsed=0;
  for(const s of [-1,1])guideBox(root,guide+31+rearOverlap,h+54,3,steel,(guide+3+rearOverlap-28)/2,h/2,s*89,.14);
  guideBox(root,3,h+54,175,teal,guide+1.5,h/2,0,.35);
  for(const y of [0,h])guideBox(root,12,1,130,teal,guide+6,y);
  advance=rollerMotion(root,cfg,pitch,bore,pilot);
  document.querySelector('output').innerHTML='<b>'+count+' 組滾筒　理想 '+time.toFixed(2)+' 秒</b><br>球速約 '+speed.toFixed(1)+' mm/s<br>軸距 '+step+' mm · 軸間各 '+links+' 節<br>上置馬達中心距 '+upperDrive(cfg).x.toFixed(3)+' mm · '+upperDrive(cfg).links+' 節<br>通道淨寬 '+(d-squeeze).toFixed(1)+' mm<br>幾何預壓 '+squeeze+' mm';
  view();
}

function draw(){
  const {height,hits,t}=advance(elapsed),h=cfg.h;
  $('scrub').value=height/h*1000;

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
      const file=api.frame(current,...['pitch','bore','pilot'].map(k=>$(k).valueAsNumber));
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

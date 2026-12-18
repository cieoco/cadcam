import * as T from '../vendor/three.module.js';
import {layout,upperDrive,motorClearance} from '../../examples/roller-layout.js';
import {rollerMotion} from '../../examples/roller-motion.js';

// The backplate's local X runs up the conveyor. Its top face guides the ball.
export function rollerPlacement(model){
  const p=model?.holeDisplaySource?.params;
  if(!p || !Object.hasOwn(p,'roller_count'))return null;
  const g=layout(...['d','h','rpm','count','diameter','strands','gap'].map(k=>p['roller_'+k]));
  const [back,left,right]=[1,2,3].map(i=>model.materialParts?.find(a=>a.partId==='Blank'+i));
  const fail=()=>{throw Error('輸送預覽暫停，請核對背板、左右軸孔與固定孔')};
  if(!back||!left||!right||g.step<32)fail();
  const base=new T.Matrix4().fromArray(back.pose.matrix);
  const inv=base.clone().invert();
  // Earlier files used a 229 mm guide spanning both cheeks.
  const center=p.roller_rear===undefined?108:81;
  for(const [part,y] of [[left,center-87.5],[right,center+90.5]]){
    const local=new T.Matrix4().multiplyMatrices(inv,new T.Matrix4().fromArray(part.pose.matrix));
    const holes=part.geometry.holes;
    if(holes.filter(h=>h.r===6).length!==g.count||part.geometry.thicknessMm!==3)fail();
    for(let i=0;i<g.count;i++){
      for(const dy of [-16,0,16]){
        const target=new T.Vector3(20.5+g.first+i*g.step,y,back.geometry.thicknessMm+g.guide+dy);
        if(!holes.some(h=>h.r===(dy?1.7:6)&&new T.Vector3(h.x,h.y,0).applyMatrix4(local).distanceTo(target)<.01))fail();
      }
    }
  }
  if(p.roller_upper===1){
    const drive=upperDrive(g,p.roller_pitch),part=drive.side>0?left:right;
    const local=new T.Matrix4().multiplyMatrices(inv,new T.Matrix4().fromArray(part.pose.matrix));
    for(const {x,y,diameter} of drive.holes){
      const target=new T.Vector3(20.5+y,drive.side>0?center-87.5:center+90.5,back.geometry.thicknessMm+g.guide-x);
      if(!part.geometry.holes.some(h=>h.r===diameter/2&&new T.Vector3(h.x,h.y,0).applyMatrix4(local).distanceTo(target)<.01))fail();
    }
  }
  const exit=p.roller_exit===1;
  if(exit){
    const top=Math.max(...back.geometry.outlines.flat().map(q=>q.x))-20.5;
    if(top+g.r>g.h||motorClearance(g)<=0)throw Error('後送空間不足，請核對背板高度與馬達位置');
  }else g.cycle=g.time;
  const matrix=base.multiply(new T.Matrix4().set(
    0,1,0,20.5, 0,0,-1,center, -1,0,0,back.geometry.thicknessMm+g.guide, 0,0,0,1));
  return {g,matrix,fixture:[p.roller_pitch,p.roller_bore,p.roller_pilot,p.roller_upper===1,exit]};
}

export function rollerPreview(scene,container){
  let group,bar,advance,key,last,elapsed=0,playing=false;
  function clear(){
    group?.removeFromParent();
    group?.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.dispose()});
    bar?.remove();
    group=bar=advance=key=null;
    playing=false;elapsed=0;advanceFrame=null;
  }
  function update(model){
    if(!model?.holeDisplaySource?.params?.roller_count){if(bar)clear();return;}
    let placement,error;
    try{placement=rollerPlacement(model)}catch(e){error=e.message}
    const next=JSON.stringify(placement||error);
    if(key===next)return;
    clear();key=next;
    bar=document.createElement('div');
    bar.style.cssText='position:absolute;left:8px;bottom:76px;max-width:94%;display:flex;align-items:center;gap:6px;background:#fffffff2;border-radius:10px;padding:5px;color:#174964;font-size:13px;z-index:3';
    container.append(bar);
    if(error){bar.textContent=error;return;}
    const {g,matrix,fixture}=placement;
    group=new T.Group();group.applyMatrix4(matrix);
    try{advance=rollerMotion(group,g,...fixture)}catch(e){bar.textContent=e.message;return;}
    group.add(new T.AmbientLight(0xffffff,1.15));
    scene.add(group);
    const btn=document.createElement('button'),slider=document.createElement('input'),label=document.createElement('span');
    slider.type='range';slider.min=0;slider.max=1000;slider.style.width='min(24vw,150px)';
    slider.setAttribute('aria-label','送球高度');
    btn.type='button';btn.style.cssText='min-height:44px;color:white;background:#087785;border:0;border-radius:7px;padding:6px';
    bar.append(btn,slider,label);
    function play(on){playing=on;last=performance.now();btn.textContent=on?'暫停':'送球'}
    function draw(){
      const {height,hits,t,rear}=advance(elapsed);
      slider.value=t/g.cycle*1000;
      label.textContent=rear?'後送示意 '+rear.toFixed(1)+' mm':height.toFixed(1)+' mm · '+(hits?'¼ 速示意':'失接');
      label.style.color=hits||rear?'#174964':'#ac3223';
    }
    btn.onclick=()=>play(!playing);
    slider.oninput=()=>{play(false);elapsed=g.cycle*slider.value/1000;draw()};
    play(false);draw();
    advanceFrame=()=>{
      const now=performance.now();
      elapsed=(elapsed+Math.min(100,now-last)/4000)%(g.cycle+.16);
      last=now;draw();
    };
    btn.title='以 ¼ 速播放理想送球，未計摩擦與負載';
  }
  let advanceFrame;
  function explode(amount){
    if(group)group.visible=!amount;
    if(bar)bar.hidden=!!amount;
    if(bar)bar.style.display=amount?'none':'flex';
  }
  return {update,clear,explode,get active(){return !!advance},bounds:()=>new T.Box3().setFromObject(group),tick(){if(playing&&group.visible)advanceFrame()}};
}

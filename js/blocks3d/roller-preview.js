import {stackPlacement} from './shaft-stack.js';
import * as T from '../vendor/three.module.js';
import {layout,upperDrive,motorClearance,layerBolts} from '../../examples/roller-layout.js';
import {rollerMotion} from '../../examples/roller-motion.js';
import {liftState,liftGuides} from '../blocks/lift-state.js';
import {moduleLabels} from '../blocks/bench.js';

// Files made by the example generator keep fixed part ids; a copy is found through its own joints.
function rollerPlates(source,guide){
  const at=id=>source?.comps?.find(c=>c.id===id);
  const module=at(guide)?.moduleId,mods=source?.modules||[];
  if(!module)return i=>'Blank'+i;
  const on=(host,faces)=>mods.find(m=>m.mount?.to.module===host&&faces.includes(m.mount.face?.selection.hostFace))?.id;
  const left=on(module,['back']),right=on(module,['front']);
  const ids=[module,left,right,on(left,['top','bottom']),on(right,['top','bottom'])];
  return i=>source.comps.find(c=>ids[i-1]&&c.moduleId===ids[i-1]&&c.standardBlank?.kind==='plate')?.id;
}

// The backplate's local X runs up the conveyor. Its top face guides the ball.
export function rollerPlacement(model,guide=liftGuides(model?.holeDisplaySource?.comps,model?.holeDisplaySource?.params)[0]){
  const source=model?.holeDisplaySource,p=guide&&liftState(source.comps,source.params,guide);
  if(p?.liftAxes)return stackPlacement(model,guide);
  if(!p || !Object.hasOwn(p,'roller_count'))return null;
  const plate=rollerPlates(source,guide);
  const g=layout(...['d','h','rpm','count','diameter','strands','gap'].map(k=>p['roller_'+k]));
  const [back,left,right]=[1,2,3].map(i=>model.materialParts?.find(a=>a.partId===plate(i)));
  const fail=()=>{throw Error('輸送預覽暫停，請核對背板、左右軸孔與固定孔')};
  if(!back||!left||!right||g.step<32)fail();
  const base=new T.Matrix4().fromArray(back.pose.matrix);
  const inv=base.clone().invert();
  // Earlier files used a 229 mm guide spanning both cheeks.
  const center=p.roller_rear===undefined?108:81;
  const double=p.roller_layers===2;
  const drive=upperDrive(g,p.roller_pitch,double);
  for(const side of [1,-1])for(let layer=0;layer<(double?2:1);layer++){
    const id=plate((side>0?2:3)+layer*2);
    const part=model.materialParts.find(a=>a.partId===id);
    if(!part||part.geometry.thicknessMm!==3)fail();
    const local=new T.Matrix4().multiplyMatrices(inv,new T.Matrix4().fromArray(part.pose.matrix));
    const plane=center+(side>0?-87.5:90.5)-side*3*layer;
    function check(x,y,diameter){
      const target=new T.Vector3(20.5+y,plane,back.geometry.thicknessMm+g.guide-x);
      if(!part.geometry.holes.some(h=>Math.abs(h.r-diameter/2)<.0001&&new T.Vector3(h.x,h.y,0).applyMatrix4(local).distanceTo(target)<.01))fail();
    }
    for(let i=0;i<g.count;i++){
      const y=g.first+i*g.step;
      check(0,y,double?p.roller_bore:12);
      if(!double)for(const dx of [-16,16])check(dx,y,3.4);
    }
    if(double)for(const bolt of layerBolts(g))check(bolt.x,bolt.y,3.4);
    if(p.roller_upper===1&&drive.side===side)for(const {x,y,diameter} of drive.holes){
      check(x,y,double&&!layer&&diameter===8?p.roller_pilot:diameter);
    }
  }
  const exit=p.roller_exit===1;
  if(exit){
    const top=Math.max(...back.geometry.outlines.flat().map(q=>q.x))-20.5;
    if(top+g.r>g.h||motorClearance(g,double)<=0)throw Error('後送空間不足，請核對背板高度與馬達位置');
  }else g.cycle=g.time;
  const matrix=base.multiply(new T.Matrix4().set(
    0,1,0,20.5, 0,0,-1,center, -1,0,0,back.geometry.thicknessMm+g.guide, 0,0,0,1));
  return {g,matrix,ids:(double?[2,3,4,5]:[2,3]).map(plate),fixture:[p.roller_pitch,p.roller_bore,p.roller_pilot,p.roller_upper===1,exit,double]};
}

// Every conveyor in the work has its own hardware group, playback bar and clock.
export function rollerPreview(scene,container){
  const views=new Map();let dock=null,up=false;
  function update(model){
    const source=model?.holeDisplaySource,guides=source?liftGuides(source.comps,source.params):[];
    const shown=guides.filter(id=>model.materialParts?.some(p=>p.partId===id));
    for(const [id,view] of views)if(!shown.includes(id)){view.clear();views.delete(id);}
    if(!shown.length){dock?.remove();dock=null;up=false;return;}
    if(!dock){
      dock=document.createElement('div');dock.dataset.conveyors='';
      dock.style.cssText='position:absolute;left:8px;bottom:76px;max-width:94%;display:flex;flex-direction:column;align-items:flex-start;gap:6px;z-index:3;pointer-events:none';
      container.append(dock);
    }
    const labels=moduleLabels(source.modules),moduleOf=id=>source.comps.find(c=>c.id===id)?.moduleId;
    for(const id of shown){
      if(!views.has(id))views.set(id,conveyorView(scene,dock));
      views.get(id).update(model,id,shown.length>1?labels.get(moduleOf(id))||id:'');
    }
    // A conveyor standing on something else follows that assembly's floor, not its own.
    const root=source.modules?.find(m=>!m.mount);
    up=shown.some(id=>views.get(id).active&&(!root||moduleOf(id)===root.id));
  }
  const each=fn=>{for(const v of views.values())fn(v);};
  return {update,clear(){each(v=>v.clear());views.clear();dock?.remove();dock=null;up=false;},explode:n=>each(v=>v.explode(n)),
    isSide:id=>[...views.values()].some(v=>v.isSide(id)),get active(){return [...views.values()].some(v=>v.active)},get upright(){return up},
    bounds(){const box=new T.Box3();each(v=>{if(v.active)box.union(v.bounds());});return box;},tick:()=>each(v=>v.tick())};
}

function conveyorView(scene,container){
  let sides,group,bar,advance,key,last,elapsed=0,playing=false;
  function clear(){
    group?.removeFromParent();
    group?.traverse(o=>{if(o.isInstancedMesh)o.dispose();o.geometry?.dispose();o.material?.dispose()});
    bar?.remove();
    sides=null;group=bar=advance=key=null;
    playing=false;elapsed=0;advanceFrame=null;
  }
  function update(model,guide,title){
    let placement,error;
    try{placement=rollerPlacement(model,guide)}catch(e){error=e.message}
    const next=JSON.stringify([placement||error,title]);
    if(key===next)return;
    clear();key=next;
    bar=document.createElement('div');
    bar.dataset.conveyor=guide;bar.style.cssText='pointer-events:auto;max-width:100%;box-sizing:border-box;display:flex;align-items:center;gap:6px;background:#fffffff2;border-radius:10px;padding:5px;color:#174964;font-size:13px';
    container.append(bar);
    if(title){const name=document.createElement('strong');name.textContent=title;bar.append(name);}
    if(error){bar.append(error);return;}
    const {g,matrix,fixture}=placement;
    sides=placement.ids;
    group=new T.Group();group.applyMatrix4(matrix);
    try{advance=rollerMotion(group,g,...fixture)}catch(e){bar.append(e.message);return;}
    group.add(new T.AmbientLight(0xffffff,1.15));
    scene.add(group);
    const stage=fixture[6]?.stage??3;
    advance(0);
    if(stage<2){bar.style.display='none';bar.hidden=true;return;}
    const action=stage===2?'試轉':'送球';
    const btn=document.createElement('button'),slider=document.createElement('input'),label=document.createElement('span');
    slider.type='range';slider.min=0;slider.max=1000;slider.style.width='min(24vw,150px)';
    slider.setAttribute('aria-label','送球高度');
    btn.type='button';btn.style.cssText='min-height:44px;color:white;background:#087785;border:0;border-radius:7px;padding:6px';
    bar.append(btn,slider,label);if(stage===2)slider.hidden=true;
    function play(on){playing=on;last=performance.now();btn.textContent=on?'暫停':action}
    function draw(){
      const {height,hits,t,rear}=advance(elapsed);
      slider.value=t/g.cycle*1000;
      label.textContent=stage===2?'300 RPM · ¼ 速':rear?'後送示意 '+rear.toFixed(1)+' mm':height.toFixed(1)+' mm · '+(hits?'¼ 速示意':'失接');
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
    if(bar)bar.style.display=amount||!advanceFrame?'none':'flex';
  }
  return {update,clear,explode,isSide:id=>sides?.includes(id),get active(){return !!advance},bounds:()=>new T.Box3().setFromObject(group),tick(){if(playing&&advanceFrame&&group.visible)advanceFrame()}};
}

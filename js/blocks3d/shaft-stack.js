import {Matrix4,Vector3} from '../vendor/three.module.js';
import {layout,upperDrive,motorClearance,layerBolts,scan} from '../../examples/roller-layout.js';
import {liftState,liftGuides} from '../blocks/lift-state.js';

// Locate one stack per guide in that guide's own coordinate frame, independent of design order,
// of other conveyors and of unrelated plates that happen to carry Ø22 holes.
export function shaftStacks(model){
  const source=model?.holeDisplaySource;
  if(!source?.comps||!model.materialParts)return [];
  const plates=model.materialParts.filter(p=>p.geometry.thicknessMm===3&&p.geometry.holes.some(h=>Math.abs(h.r-11)<.001));
  if(plates.length<4)return [];
  const g=layout(),drive=upperDrive(g,17,true),stacks=[];
  for(const back of model.materialParts){
    if(back.geometry.thicknessMm!==3||plates.includes(back)||!source.comps.some(c=>c.id===back.partId&&c.standardBlank?.kind==='plate'))continue;
    if(liftState(source.comps,source.params,back.partId)?.roller_count)continue;
    const stack=stackOn(back);
    if(stack)stacks.push(stack);
  }
  return stacks;
  function stackOn(back){
    const base=new Matrix4().fromArray(back.pose.matrix),inv=base.clone().invert();
    const bounds=back.geometry.outlines.flat();
    if(Math.abs(Math.max(...bounds.map(q=>q.x))-245.5)>.01||Math.abs(Math.max(...bounds.map(q=>q.y))-171.5)>.01)return null;
    const layers=new Map();
    for(const part of plates){
      const m=inv.clone().multiply(new Matrix4().fromArray(part.pose.matrix));
      const plane=[-6.5,171.5,-9.5,174.5].find(y=>Math.abs(m.elements[13]-y)<.01);
      if(plane===undefined||Math.abs(m.elements[9]+1)>.001)continue;
      const holes=part.geometry.holes.map(h=>({...h,pos:new Vector3(h.x,h.y,0).applyMatrix4(m)}));
      const has=(x,y,d)=>holes.some(h=>Math.abs(h.r*2-d)<.001&&h.pos.distanceTo(new Vector3(20.5+y,plane,64-x))<.01);
      if([0,1,2,3].every(i=>has(0,g.first+i*g.step,22))&&layerBolts(g).every(b=>has(b.x,b.y,3.4))){
        if(layers.has(plane))return null;
        layers.set(plane,{part,has});
      }
    }
    if(layers.size!==4)return null;
    const occupied=[];
    for(const [outer,inner,side] of [[-9.5,-6.5,1],[174.5,171.5,-1]]){
      const layer=layers.get(outer).part,host=layers.get(inner).part;
      const mount=source.modules.find(m=>m.id===layer.moduleId)?.mount;
      const pin=mount?.face?.selection?.pin;
      if(!pin?.locked||mount.to.module!==host.moduleId)return null;
      const hole=host.geometry.holes.find(h=>h.id===pin.hostHole);
      if(!hole)return null;
      const point=new Vector3(hole.x,hole.y,0).applyMatrix4(new Matrix4().fromArray(host.pose.matrix)).applyMatrix4(inv);
      const index=layerBolts(g).findIndex(b=>Math.hypot(point.x-20.5-b.y,point.z-64+b.x)<.01);
      if(index<0)return null;
      occupied.push(side*(index+1));
    }
    const motor=[-6.5,-9.5].every(z=>drive.holes.every(h=>layers.get(z).has(h.x,h.y,z===-6.5&&h.diameter===8?11.5:h.diameter)))&&motorClearance(g,true)>0;
    const ids=[...layers.values()].map(l=>l.part.partId);
    const matrix=base.multiply(new Matrix4().set(0,1,0,20.5, 0,0,-1,81, -1,0,0,64, 0,0,0,1));
    return {ids,g,matrix,motor,occupied,guide:back.partId,modules:[back,...[...layers.values()].map(l=>l.part)].map(p=>p.moduleId)};
  }
}

export function stackPlacement(model,guide){
  const source=model.holeDisplaySource,state=liftState(source.comps,source.params,guide)||{};
  const mask=state.liftAxes,stage=state.liftDrive||0;
  const found=shaftStacks(model).find(s=>s.guide===guide);
  if(!found||!Number.isInteger(mask)||mask<1||mask>15||!Number.isInteger(stage)||stage<0||stage>3||
    (stage&&mask!==15)||(stage>=2&&!found.motor)||(stage===3&&scan(found.g).length))
    throw Error('輸送試動暫停，請核對雙層板、四軸孔距及馬達孔。');
  return {...found,fixture:[17,22,11.5,true,true,true,{mask,stage,occupied:found.occupied}]};
}

// One block per conveyor. With several, the block of the selected design is shown alone.
export function stackControls(root,model,{selected,nameOf=id=>id}={},commit=()=>{}){
  const source=model?.holeDisplaySource;
  const stacks=model?shaftStacks(model):[];
  const moduleOf=id=>source.comps.find(c=>c.id===id)?.moduleId;
  let rows=stacks.map(s=>({guide:s.guide,stack:s,modules:s.modules}));
  if(model)for(const guide of liftGuides(source.comps,source.params)){
    if(rows.some(r=>r.guide===guide)||liftState(source.comps,source.params,guide).roller_count)continue;
    rows.push({guide,stack:null,modules:[moduleOf(guide)]});
  }
  const many=rows.length>1;
  if(many&&rows.some(r=>r.modules.includes(selected)))rows=rows.filter(r=>r.modules.includes(selected));
  rows=rows.map(r=>{const state=liftState(source.comps,source.params,r.guide)||{};return {...r,mask:state.liftAxes||0,stage:state.liftDrive||0};});
  const key=JSON.stringify(rows.map(r=>[r.guide,!!r.stack,r.mask,r.stage])),old=root.querySelector('[data-stack]');
  if(old&&old.model===model&&old.dataset.stack===key)return;
  old?.remove();
  if(!rows.length)return;
  const all=document.createElement('div');
  all.model=model;all.dataset.stack=key;root.append(all);
  for(const row of rows)stackBlock(all,row,many?nameOf(moduleOf(row.guide)):'',(mask,stage)=>commit(row.guide,mask,stage));
}

function stackBlock(root,{guide,stack,mask,stage},title,commit){
  const box=document.createElement('div');
  box.dataset.stackGuide=guide;
  root.append(box);
  function button(name,fn){
    const b=document.createElement('button');b.type='button';b.className='bench-btn';b.textContent=name;
    b.style.minHeight='44px';b.onclick=fn;box.append(b);return b;
  }
  if(title){const h=document.createElement('strong');h.textContent=title+' 的輸送軸組';h.style.display='block';box.append(h);}
  if(!stack){
    box.append('請核對 Ø22 軸孔及兩側鎖固插銷，傳動已暫停。');
    button('拆下傳動與軸組',()=>commit(0,0));return;
  }
  box.append('每軸 Ø8 × 205 mm，兩端各嵌一顆 608ZZ。由下往上排列。');
  const row=document.createElement('div');if(!stage)box.append(row);else box.append(' 已裝四軸。');
  for(let i=0;i<4;i++){
    const bit=1<<i;
    const b=button((mask&bit?'拆':'裝')+(i+1)+' 軸',()=>commit(mask^bit,0));
    b.disabled=stage>0;b.title='孔心距底 '+(27+stack.g.first+i*stack.g.step).toFixed(4)+' mm';row.append(b);
  }
  if(!stage&&mask!==15)button('裝齊四軸',()=>commit(15,0));
  if(mask===15){
    const items=['滾筒與 11T 鏈輪組','JGA25-370 · 300 RPM','Ø42 球'];
    if(stage<3){
      if(stage===1&&!stack.motor)box.append('馬達止口或固定孔不符。');
      else button('裝上'+items[stage],()=>commit(mask,stage+1));
    }
    if(stage)button('拆下'+items[stage-1],()=>commit(mask,stage-1));
    if(stage)box.append(document.createElement('br'),'軸間 32 節 × 3'+(stage>=2?'，馬達鏈 42 節':'')+'。傳動示意，未核對負載。');
  }
}

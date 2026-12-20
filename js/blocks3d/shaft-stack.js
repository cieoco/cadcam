import {Matrix4,Vector3} from '../vendor/three.module.js';
import {layout,upperDrive,motorClearance,layerBolts,scan} from '../../examples/roller-layout.js';

// Locate the stack in the guide's coordinate frame, independent of design order.
export function shaftStack(model){
  const source=model?.holeDisplaySource;
  if(!source?.comps||!model.materialParts||source.params?.roller_count)return null;
  const plates=model.materialParts.filter(p=>p.geometry.thicknessMm===3&&p.geometry.holes.some(h=>Math.abs(h.r-11)<.001));
  if(plates.length!==4)return null;
  const g=layout(),drive=upperDrive(g,17,true);
  for(const back of model.materialParts){
    if(back.geometry.thicknessMm!==3||plates.includes(back)||!source.comps.some(c=>c.id===back.partId&&c.standardBlank?.kind==='plate'))continue;
    const base=new Matrix4().fromArray(back.pose.matrix),inv=base.clone().invert();
    const bounds=back.geometry.outlines.flat();
    if(Math.abs(Math.max(...bounds.map(q=>q.x))-245.5)>.01||Math.abs(Math.max(...bounds.map(q=>q.y))-171.5)>.01)continue;
    const layers=new Map();
    for(const part of plates){
      const m=inv.clone().multiply(new Matrix4().fromArray(part.pose.matrix));
      const holes=part.geometry.holes.map(h=>({...h,pos:new Vector3(h.x,h.y,0).applyMatrix4(m)}));
      for(const plane of [-6.5,171.5,-9.5,174.5]){
        const has=(x,y,d)=>holes.some(h=>Math.abs(h.r*2-d)<.001&&h.pos.distanceTo(new Vector3(20.5+y,plane,64-x))<.01);
        if(Math.abs(m.elements[9]+1)<.001&&[0,1,2,3].every(i=>has(0,g.first+i*g.step,22))&&
          layerBolts(g).every(b=>has(b.x,b.y,3.4)))layers.set(plane,{part,has});
      }
    }
    if(layers.size!==4)continue;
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
    return {ids,g,matrix,motor,occupied,guide:back.partId};
  }
  return null;
}

export function stackPlacement(model){
  const p=model.holeDisplaySource.params,mask=p.liftAxes,stage=p.liftDrive||0;
  const found=shaftStack(model);
  if(!found||!Number.isInteger(mask)||mask<1||mask>15||!Number.isInteger(stage)||stage<0||stage>3||
    (stage&&mask!==15)||(stage>=2&&!found.motor)||(stage===3&&scan(found.g).length))
    throw Error('輸送試動暫停，請核對雙層板、四軸孔距及馬達孔。');
  return {...found,fixture:[17,22,11.5,true,true,true,{mask,stage,occupied:found.occupied}]};
}

export function stackControls(root,model,params,commit){
  const old=root.querySelector('[data-stack]');
  if(old&&old.model===model&&old.dataset.stack===String(params.liftAxes)+'/'+params.liftDrive)return;
  old?.remove();
  if(!model||params.roller_count)return;
  const stack=shaftStack(model),mask=params.liftAxes||0,stage=params.liftDrive||0;
  if(!stack&&!mask)return;
  const box=document.createElement('div');
  box.model=model;box.dataset.stack=String(mask)+'/'+stage;
  root.append(box);
  function button(name,fn){
    const b=document.createElement('button');b.type='button';b.className='bench-btn';b.textContent=name;
    b.style.minHeight='44px';b.onclick=fn;box.append(b);return b;
  }
  if(!stack){
    box.textContent='請核對 Ø22 軸孔及兩側鎖固插銷，傳動已暫停。';
    button('拆下傳動與軸組',()=>commit(0,0));return;
  }
  box.textContent='每軸 Ø8 × 205 mm，兩端各嵌一顆 608ZZ。由下往上排列。';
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

/** Conveyor hardware is authored per guide, outside the generic motor/belt catalogue. */
import {rollerPlacement} from '../blocks3d/roller-preview.js';
import {multiply4} from '../blocks3d/orthogonal-3d.js';
import {upperDrive,motorBody,layerBolts} from '../../examples/roller-layout.js';
import {bearing608ZZ} from '../../examples/roller-fixtures.js';
import {rollerChainPath} from '../../examples/roller-motion.js';
import {sprocketOutline} from './transmission-geometry.js';

const circle=(r,n=24,x=0,y=0)=>Array.from({length:n},(_,i)=>{
  const a=2*Math.PI*i/n;
  return {x:x+r*Math.cos(a),y:y+r*Math.sin(a)};
});
export function conveyorParts(model,guide,include){
  const placement=rollerPlacement(model,guide);
  if(!placement)throw Error('找不到軸組定位資料。');
  const {g,matrix,fixture}=placement;
  const [pitch,,,upper,,double,assembly]=fixture;
  const stage=assembly?.stage??3,plane=double?100:97,parts=[];
  const prefix='conveyor/'+guide+'/';
  function add(category,id,label,x,y,z,t,outlines,bore=0){
    const pose=multiply4(matrix.elements,[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z-t/2,1]);
    parts.push({category,partId:prefix+id,name:label+' '+guide+' '+id+'（參考）',matrix:pose,
      thicknessMm:t,outlines,holes:bore?[{x:0,y:0,r:bore/2}]:[]});
  }
  const disk=(category,id,label,x,y,z,t,r,bore)=>add(category,id,label,x,y,z,t,[circle(r,32)],bore);
  function transmission(id,y,z,length,links,horizontal){
    const local=([x,v])=>horizontal?{x:v,y:-x}:{x,y:v};
    for(const [i,offset] of [0,length].entries()){
      const p=local([0,offset]);
      add('drive',id+'/wheel'+i,'11T 鏈輪',p.x,p.y+y,z,4,[sprocketOutline(11)],horizontal&&i?4:8);
    }
    const pts=rollerChainPath(length,g.pitchRadius,links).map(local);
    add('drive',id+'/rollers',links+' 節鏈條滾子',0,y,z,5,pts.map(p=>circle(1.85,10,p.x,p.y)));
    for(const parity of [0,1]){
      const plates=[];
      for(let i=parity;i<links;i+=2){
        const a=pts[i],b=pts[(i+1)%links],angle=Math.atan2(b.y-a.y,b.x-a.x);
        const dx=1.75*Math.sin(angle),dy=1.75*Math.cos(angle);
        plates.push([{x:a.x+dx,y:a.y-dy},{x:b.x+dx,y:b.y-dy},{x:b.x-dx,y:b.y+dy},{x:a.x-dx,y:a.y+dy}]);
      }
      for(const side of [-1,1])add('drive',id+'/plate'+parity+'/'+side,'鏈板',0,y,z+side*(2.4+.85*parity),.8,plates);
    }
  }
  for(let i=0;i<g.count;i++){
    if(assembly&&!(assembly.mask&(1<<i)))continue;
    const y=g.first+i*g.step,id='row'+(i+1);
    if(include.hardware){
      disk('hardware',id+'/shaft','Ø8 軸',0,y,0,205,4);
      const {width,diameter,bore}=bearing608ZZ;
      for(const side of [-1,1])disk('hardware',id+'/bearing'+side,'608ZZ 軸承',0,y,side*(double?90:84),width,diameter/2,bore);
    }
    if(!stage||!include.drive)continue;
    for(const side of [-1,1])disk('drive',id+'/disc'+side,'滾筒端板',0,y,side*46,3,g.radius,8);
    const bands=circle(g.radius-1,g.strands).map(p=>circle(1,6,p.x,p.y));
    add('drive',id+'/bands','滾筒彈性條',0,y,0,92,bands);
    if(i<g.count-1)transmission(id,y,i%2?plane:-plane,g.step,g.links,false);
  }
  if(stage<2)return parts;
  const drive=upperDrive(g,pitch,double);
  const {x,y,side}=upper?drive:{x:0,y:g.first,side:1};
  const direction=upper?side:-1,face=upper?side*(motorBody.face+(double?3:0)):131;
  if(include.motors){
    disk('motors','motor','JGA25-370 馬達',x,y,face-direction*(motorBody.length+18)/2,motorBody.length-18,12.5);
    disk('motors','gearbox','JGA25-370 減速箱',x,y,face-direction*9,18,motorBody.radius);
    disk('motors','output','JGA25-370 輸出軸',x,y,face+direction*7.5,15,2);
  }
  if(upper&&include.drive)transmission('motor-chain',y,side*plane,x,drive.links,true);
  if(upper&&include.hardware){
    if(double)for(const s of [-1,1])for(const [i,b] of layerBolts(g).entries()){
      if(assembly?.occupied?.includes(s*(i+1)))continue;
      const id='layer'+s+'/'+i;
      disk('hardware',id,'M3 螺絲',b.x,b.y,s*90.5,6,1.5);
      disk('hardware',id+'/head','螺絲頭',b.x,b.y,s*94.5,2,2.75);
      disk('hardware',id+'/nut','螺母',b.x,b.y,s*86.3,2.4,3.2,3);
    }
    for(const [i,h] of drive.holes.filter(h=>h.diameter===3.4).entries()){
      disk('hardware','motor-bolt'+i,'馬達固定螺絲',h.x,h.y,face+side*3,6,1.5);
      disk('hardware','motor-head'+i,'螺絲頭',h.x,h.y,face+side*7,2,2.75);
    }
  }
  return parts;
}

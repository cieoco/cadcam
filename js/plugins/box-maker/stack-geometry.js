import {fingerOutline} from './finger-geometry.js';
import {boundaryDistance,ringDistance} from '../../blocks/tab-nut-geometry.js';

export const WALL_ROLES=['front','back','left','right'];
export const GUIDE_SIZE={lengthMm:48,widthMm:36,thicknessMm:6};
export const HANG_ROLES=['hangerA','hangerC'];
export const HANG_THICKNESS=6;
const HANG_CLEARANCE=.2, HANG_HEIGHT=12, CUTTER_ALLOWANCE=1.25;
const SLOT_LAYER='WALL_HANG_SLOT';
const side=role=>role==='left'||role==='right';
const rect=(x,y,w,h)=>[
 {x:x-w/2,y:y-h/2},{x:x+w/2,y:y-h/2},{x:x+w/2,y:y+h/2},{x:x-w/2,y:y+h/2}
];
const inside=(p,ring)=>ring.reduce((inRing,b,i)=>{
 const a=ring.at(i-1);
 return (a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x?!inRing:inRing;
},false);

export function stackSlots(panel){
 const {role,settings:s}=panel;
 if(!s.stackSide||!side(role))return [];
 const y=(s.heightMm+s.thicknessMm)/2-10;
 return [-12,12].map(dx=>{
  const x=s.widthMm/2+s.thicknessMm+dx,points=[];
  for(const sign of [1,-1])for(let i=0;i<=18;i++){
   const a=Math.PI*(i/18-.5);
   points.push({x:x+sign*(2+3*Math.cos(a)),y:y+sign*3*Math.sin(a)});
  }
  return {layer:'STACK_ADJUST_SLOT',points};
 });
}

export function hangSlots(panel){
 const {role,settings:s}=panel;
 if(!s.hangFaces?.includes(role))return [];
 const long=role==='front'||role==='back',length=(long?s.lengthMm:s.widthMm)+2*s.thicknessMm,height=s.heightMm+s.thicknessMm;
 const outline=fingerOutline(s,role).map(p=>({x:p.x+length/2,y:p.y}));
 const left=Math.min(...outline.map(p=>p.x)),right=Math.max(...outline.map(p=>p.x));
 const width=HANG_THICKNESS+HANG_CLEARANCE,slotHeight=HANG_HEIGHT+HANG_CLEARANCE,blocked=stackSlots(panel);
 const guideFootprint=blocked.length?rect(length/2,height/2-GUIDE_SIZE.widthMm/4,GUIDE_SIZE.lengthMm,GUIDE_SIZE.widthMm/2):null;
 const boundary=outline.map((p,i)=>[p,outline[(i+1)%outline.length]]);
 const slots=[];
 for(let row=1,y=16-height/2;y<height/2;y+=24,row++){
  for(let col=1,x=right-16;x>left;x-=16,col++){
   const points=rect(x,y,width,slotHeight);
   if(s.divider){
    const cross=long?s.divider.x:s.widthMm-s.divider.y,center=s.thicknessMm+(role==='back'||role==='right'?(long?s.lengthMm:s.widthMm)-cross:cross);
    if(Math.abs(x-center)<(width+s.divider.thicknessMm)/2+4&&y-slotHeight/2<height/2-s.divider.topGapMm)continue;
   }
   if(guideFootprint&&ringDistance(points,guideFootprint)<=CUTTER_ALLOWANCE)continue;
   if(points.every(p=>inside(p,outline))&&boundaryDistance(points,boundary)>=4+2*CUTTER_ALLOWANCE&&
      blocked.every(o=>ringDistance(points,o.points)>=4+CUTTER_ALLOWANCE)){
    slots.push({col,row,x,y,width,height:slotHeight,layer:SLOT_LAYER,points});
   }
  }
 }
 return slots;
}

export function hangerSquare(panel){
 const {role,settings:s}=panel;
 const shoulder=4+s.wallThicknessMm+HANG_CLEARANCE;
 const arm=shoulder+(role==='hangerC'?48:24);
 return [[0,-6],[4,-6],[4,-2],[shoulder,-2],[shoulder,-14],[arm+10,-14],
  [arm+10,6],[arm,6],[arm,-4],[shoulder+8,-4],[shoulder+8,6],[0,6]]
  .map(([x,y])=>({x,y}));
}

/** Convex quarter circles use the same 2 mm design radius for every output. */
export function roundHangerTip(outline,square,offset=0,exact=false){
 const radius=2;
 const right=square[6],left=square[7];
 return outline.flatMap(p=>{
  const on=(q,dx)=>Math.abs(p.x-q.x-dx)<1e-7&&Math.abs(p.y-q.y-offset)<1e-7;
  const isRight=on(right,offset);
  if(!isRight&&!on(left,-offset))return [p];
  const x=p.x+(isRight?-1:1)*(radius+offset),y=p.y-radius-offset;
  const start=isRight?0:Math.PI/2;
  const point=a=>({x:x+(radius+offset)*Math.cos(a),y:y+(radius+offset)*Math.sin(a)});
  return exact?[{...point(start),b:Math.tan(Math.PI/8)},point(start+Math.PI/2)]:
   Array.from({length:19},(_,i)=>point(start+i*Math.PI/36));
 });
}

export function hangerOutline(panel){
 const square=hangerSquare(panel);
 return roundHangerTip(square,square);
}
export function binOutline(panel,outline,length){
 const {role,settings:s}=panel;
 if(!s.hangBin)return outline;
 if(role==='back'){
  const top=(s.heightMm+s.thicknessMm)/2,notch=s.thicknessMm+.2;
  return outline.flatMap(p=>{
   if(Math.abs(p.y-top)>1e-7)return [p];
   return p.x<length/2?
    [{x:notch,y:top},{x:notch,y:top-8.2},{x:0,y:top-8.2}]:
    [{x:length,y:top-8.2},{x:length-notch,y:top-8.2},{x:length-notch,y:top}];
  });
 }
 if(!side(role))return outline;
 const y=(s.heightMm+s.thicknessMm)/2,sign=role==='left'?-1:1;
 const x=role==='left'?s.thicknessMm:length-s.thicknessMm;
 const reach=s.thicknessMm+4+s.wallThicknessMm+HANG_CLEARANCE;
 const profile=[[0,0],[reach,0],[reach,-12],[reach-4,-12],[reach-4,-8],[0,-8]]
  .map(([u,v])=>({x:x+u*sign,y:y+v}));
 // The rear end of the top edge is immediately followed by its vertical side.
 const next=(i)=>outline[(i+1)%outline.length];
 const i=outline.findIndex((p,i)=>Math.abs(p.x-x)<1e-7&&Math.abs(p.y-y)<1e-7&&Math.abs(next(i).x-x)<1e-7);
 if(i>=0)return [...outline.slice(0,i),...profile,...outline.slice(i+1)];
 const at=outline.findIndex((p,i)=>Math.abs(next(i).x-x)<1e-7&&Math.abs(next(i).y-y)<1e-7&&Math.abs(p.x-x)<1e-7);
 if(at<0)return outline;
 return [...outline.slice(0,at+1),...profile.slice().reverse(),...outline.slice(at+2)];
}

export function stackGeometry(comp,g){
 const panel=comp.boxPanel;
 if(panel.role==='guide'){
  return {...g,holes:[...g.holes,...[12,36].map(x=>({x,y:-10,r:3,layer:'STACK_GUIDE_HOLE'}))]};
 }
 return {...g,cutouts:[...g.cutouts,...stackSlots(panel),...hangSlots(panel)]};
}

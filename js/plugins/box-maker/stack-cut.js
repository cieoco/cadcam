const RADIUS=3;
const near=(a,b)=>Math.abs(a-b)<0.0011;
const path=points=>({type:'LWPOLYLINE',closed:true,layer:'CNC_INNER_ONLINE',points});

/** Cutter-centre paths for the guide, the adjustment slots and rectangular hanger seats. */
export function stackCut(entity,diameter){
 const {layer}=entity;
 if(!['STACK_ADJUST_SLOT','STACK_GUIDE_HOLE','WALL_HANG_SLOT'].includes(layer))return null;
 const error=()=>{throw Error('堆疊定位孔槽或盒壁掛槽的輪廓與刀徑無法驗證，請核對逐件檔與加工設定。');};
 const toolR=diameter/2,r=RADIUS-toolR;
 if(!(toolR>0&&r>0.0001))error();
 if(layer==='STACK_GUIDE_HOLE'){
  if(entity.type!=='CIRCLE'||!near(entity.r,RADIUS))error();
  return {...entity,r,layer:'CNC_INNER_ONLINE'};
 }
 if(entity.type!=='LWPOLYLINE'||!entity.closed)error();
 const {points}=entity;
 if(layer==='WALL_HANG_SLOT'){
  const x=Math.min(...points.map(p=>p.x)),y=Math.min(...points.map(p=>p.y));
  const w=Math.max(...points.map(p=>p.x))-x,h=Math.max(...points.map(p=>p.y))-y;
  const corners=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const matches=(p,[u,v])=>near(p.x,u)&&near(p.y,v);
  const first=points.length===4?corners.findIndex(q=>matches(points[0],q)):-1;
  if(points.length!==4||first<0||!near(w,6.2)||!near(h,12.2)||
     ![1,-1].some(dir=>points.every((p,i)=>matches(p,corners[(first+dir*i+4)%4]))))error();
  // Diagonal dogbones clear the square rear tab on insertion. The maximum
  // overshoot beyond a nominal straight side is half the tool radius.
  return path(corners.flatMap(([u,v],i)=>{
   const dx=(i===0||i===3?1:-1)*toolR,dy=(i<2?1:-1)*toolR;
   const corner={x:u+dx,y:v+dy};
   return [corner,{x:u+dx/2,y:v+dy/2},corner];
  }));
 }
 if(points.length!==38)error();
 const x=(points[0].x+points[19].x)/2,y=(points[0].y+points[19].y)/2;
 for(let j=0;j<38;j++){
  const sign=j<19?1:-1,a=Math.PI*(j%19/18-.5);
  if(!near(points[j].x,x+sign*(2+RADIUS*Math.cos(a)))||!near(points[j].y,y+sign*RADIUS*Math.sin(a)))error();
 }
 return path([{x:x+2,y:y-r,b:1},{x:x+2,y:y+r},{x:x-2,y:y+r,b:1},{x:x-2,y:y-r}]);
}

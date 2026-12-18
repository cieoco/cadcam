export const rearOverlap=8*8;
export function layout(d=42,h=250,rpm=300,count=4,diameter=64,strands=16,gap=29){
  const values=[d,h,rpm,count,diameter,strands,gap];
  const limits=[[36,70],[50,600],[10,600],[2,16],[28,100],[3,24],[10,80]];
  if(values.some((v,i)=>!Number.isFinite(v)||v<limits[i][0]||v>limits[i][1])||
     !Number.isInteger(count)||!Number.isInteger(strands))throw RangeError('請檢查尺寸或轉速範圍');
  const pitch=6.35,radius=diameter/2,r=d/2;
  // Two equal 11T sprockets, whole pairs of links, at least 1 mm between rims.
  const links=2*Math.ceil(5.5+Math.max(diameter+1,h/count)/pitch-1e-9);
  const step=(links-11)*pitch/2,first=(h-(count-1)*step)/2;
  const x=radius+gap-r,omega=rpm*Math.PI/30,speed=omega*radius/2;
  if(x<=r+4)throw RangeError('球會碰到 Ø8 軸，請增加通道淨寬或滾筒直徑');
  if(first<0)throw RangeError('軸列超出升程，請減少組數或縮小滾筒');
  const guideLength=h+54-Math.ceil(27+Math.max(first,r+3));
  const travel=gap-r+3+rearOverlap+2*r+2;
  return {guideLength,travel,cycle:(h+travel)/speed,d,h,rpm,count,diameter,strands,gap,r,radius,step,first,x,omega,speed,
    time:h/speed,guide:radius+gap,squeeze:Math.max(0,d-gap),links,pitchRadius:pitch/(2*Math.sin(Math.PI/11))};
}
// A strand runs across one shaft, through the ball's median plane.
export function contact(g,height,row,j,rear=0){
  const phase=j*2*Math.PI/g.strands+(height+rear)*g.omega/g.speed;
  const dx=g.x+rear-(g.radius-1)*Math.cos(phase);
  const dy=height-g.first-row*g.step-(g.radius-1)*Math.sin(phase);
  return Math.hypot(dx,dy);
}
export function scan(g){
  const gaps=[];
  let start=null;
  const n=Math.ceil(g.h*10);
  for(let k=0;k<=n;k++){
    const y=k*g.h/n;
    let hit=false;
    for(let i=0;i<g.count&&!hit;i++){
      if(Math.abs(y-g.first-i*g.step)>g.r+g.radius)continue;
      for(let j=0;j<g.strands;j++)if(contact(g,y,i,j)<=g.r+1){hit=true;break}
    }
    if(!hit&&start===null)start=y;
    if(start!==null&&(hit||k===n)){gaps.push([start,y]);start=null}
  }
  return gaps;
}

// Free end of the upper shaft, opposite the final vertical chain.
// Use the closest even link count to centre the motor in the rear bay.
export function upperDrive(g,motorPitch=17,double=true){
  const pitch=6.35,links=2*Math.round(5.5+(g.guide+3+rearOverlap/2)/pitch);
  const x=(links-11)*pitch/2,y=g.first+(g.count-1)*g.step;
  const side=g.count%2?-1:1;
  const holes=(double?[0]:[-16,0,16]).map(dy=>({x,y:y+dy,diameter:dy?3.4:8}));
  for(const sign of [-1,1])holes.push({x:x+sign*motorPitch/2,y,diameter:3.4});
  return {x,y,side,links,holes};
}

// Conservative cylinder enclosing the housing and gearbox. The shaft, mount
// and chain are farther outboard. Both straight segments include the elbow.
export const motorBody={radius:12.7,length:53,face:84.5};
export function motorClearance(g,double=true){
  const {x,y}=upperDrive(g);
  const radial=Math.min(x-g.x,Math.hypot(Math.max(0,x-g.x-g.travel),g.h-y));
  return Math.hypot(Math.max(0,radial-motorBody.radius),motorBody.face+(double?3:0)-motorBody.length)-g.r;
}

export function layerBolts(g){
  return [-14.5,g.h+14.5].flatMap(y=>[-20,g.guide+rearOverlap+3-8.5].map(x=>({x,y})));
}

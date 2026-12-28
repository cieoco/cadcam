/** Nominal finger joints in panel-centred coordinates, with +y toward the opening on walls. */
export function fingerSegmentCount(length){
 const n=Math.max(3,Math.floor(length/20)*2+1);
 const lower=Math.max(3,n-2);
 return Math.abs(length/10-lower)<=Math.abs(length/10-n)?lower:n;
}
export function defaultFingerSegments(s){
 return {length:fingerSegmentCount(s.lengthMm),width:fingerSegmentCount(s.widthMm),height:fingerSegmentCount(s.heightMm)};
}

// Odd-indexed intervals are away from both endpoints. The complementary
// material and recess boundaries retreat by clearance/2 on each side.
export const HANG_BIN_REAR_SEAT=20;
function profile(length,count,depth,clearance,recess,seat){
 const segment=seat===undefined?length/count:(length-seat)/(count-1);
 const points=[{along:0,offset:0}];
 for(let i=1;i<count;i+=2){
  const retreat=(recess?-1:1)*clearance/2;
  const a=segment*i+retreat,b=segment*(i+1)-retreat;
  points.push({along:a,offset:0},{along:a,offset:depth},{along:b,offset:depth},{along:b,offset:0});
 }
 points.push({along:length,offset:0});
 return points;
}

function simplify(points){
 const equal=(a,b)=>Math.abs(a.x-b.x)<1e-8&&Math.abs(a.y-b.y)<1e-8;
 const out=points.filter((p,i)=>!i||!equal(p,points[i-1]));
 if(equal(out[0],out.at(-1)))out.pop();
 return out.filter((b,i)=>{
  const a=out[(i+out.length-1)%out.length],c=out[(i+1)%out.length];
  return Math.abs((b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x))>1e-8;
 });
}

export function fingerOutline(s,role){
 const {lengthMm:L,widthMm:W,heightMm:H,thicknessMm:t,clearanceMm:c=0}=s;
 const counts=s.fingerSegments || defaultFingerSegments(s);
 const {length:nL,width:nW,height:nH}=counts;
 const edge=(length,n,depth,recess,map,reverse=false,seat)=>{
  const points=profile(length,n,depth,c,recess,seat).map(({along,offset})=>map(along,offset));
  return reverse?points.reverse():points;
 };
 if(role==='base'){
  const x=L/2+t,y=W/2+t;
  return simplify([
   {x:-x,y:-y},...edge(L,nL,t,true,(a,d)=>({x:a-L/2,y:-y+d})),{x,y:-y},
   ...edge(W,nW,t,true,(a,d)=>({x:x-d,y:a-W/2})),{x,y},
   ...edge(L,nL,t,true,(a,d)=>({x:a-L/2,y:y-d}),true),{x:-x,y},
   ...edge(W,nW,t,true,(a,d)=>({x:-x+d,y:a-W/2}),true)
  ]);
 }
 const long=role==='front'||role==='back',span=long?L:W,n=long?nL:nW;
 const x=span/2+t,y=(H+t)/2,join=-y+t;
 const end=long?x:x-t,depth=long?-t:t;
 const seat=s.hangBin?HANG_BIN_REAR_SEAT:undefined;
 return simplify([
  {x:-end,y:join},...edge(span,n,t,false,(a,d)=>({x:a-span/2,y:join-d})),{x:end,y:join},
  ...edge(H,nH,depth,long,(a,d)=>({x:end+d,y:join+a}),false,role==='back'||role==='right'?seat:undefined),{x:-end,y},
  ...edge(H,nH,depth,long,(a,d)=>({x:-end-d,y:join+a}),true,role==='back'||role==='left'?seat:undefined)
 ]);
}

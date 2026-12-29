import * as T from '../vendor/three.module.js';

// STEP coordinates in mm. Reference hardware only, not additional cutting stock.
export function addMecanumBase(deck,xray=false){
 const root=new T.Group();
 root.position.set(-53,.4,-26);
 deck.add(root);
 const steel=0x718599,dark=0x243447,gold=0xd89436;
 function put(parent,geometry,color,x,y,z){
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.58,metalness:.18,...(xray?{transparent:true,opacity:.22,depthWrite:false}:{})}));
  mesh.position.set(x,y,z);parent.add(mesh);return mesh;
 }
 const box=(x,y,z,l,w,h,color)=>put(root,new T.BoxGeometry(l,w,h),color,x,y,z);
 const axle=(x,y,z,r,w,color)=>put(root,new T.CylinderGeometry(r,r,w,32),color,x,y,z);
 function wheel(x,y,hand){
  axle(x,y,10,23,33,dark);
  for(const side of [-1,1]){
   axle(x,y+side*17,10,26,3,gold);
   axle(x,y+side*19,10,11,3,steel);
   axle(x,y+side*21,10,5,1,dark);
   for(let j=0;j<6;j++){
    const a=j*Math.PI/3;
    axle(x+17*Math.cos(a),y+side*18.6,10+17*Math.sin(a),3,.6,dark);
   }
  }
  for(let j=0;j<10;j++){
   const a=j*Math.PI/5;
   const roller=put(root,new T.SphereGeometry(1,16,12),0x20282e,x+33*Math.cos(a),y,10+33*Math.sin(a));
   roller.scale.set(7,18,7);
   roller.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(-hand*Math.sin(a),1,hand*Math.cos(a)).normalize());
  }
 }
 const wall=new T.Shape();
 wall.moveTo(-80,-11);wall.lineTo(-56,-11);wall.lineTo(-56,16);wall.absarc(-51,16,5,Math.PI,Math.PI/2,true);
 wall.lineTo(51,21);wall.absarc(51,16,5,Math.PI/2,0,true);wall.lineTo(56,-11);wall.lineTo(80,-11);
 wall.lineTo(80,106);wall.absarc(75,106,5,0,Math.PI/2);wall.lineTo(56,111);wall.lineTo(56,130);
 wall.absarc(51,130,5,0,Math.PI/2);wall.lineTo(-51,135);wall.absarc(-51,130,5,Math.PI/2,Math.PI);
 wall.lineTo(-56,111);wall.lineTo(-75,111);wall.absarc(-75,106,5,Math.PI/2,Math.PI);wall.closePath();
 const grip=new T.Path();
 grip.moveTo(-30,100);grip.absarc(-30,105,5,-Math.PI/2,-Math.PI,true);grip.lineTo(-35,115);
 grip.absarc(-30,115,5,Math.PI,Math.PI/2,true);grip.lineTo(30,120);grip.absarc(30,115,5,Math.PI/2,0,true);
 grip.lineTo(35,105);grip.absarc(30,105,5,0,-Math.PI/2,true);grip.closePath();wall.holes.push(grip);
 for(const z of [1,19,39,55,71,87,103]){
  for(const x of z<39?[-75,75]:z===103?[-72,-56,56,72]:Array.from({length:10},(_,i)=>16*i-72)){
   const h=new T.Path();h.absarc(x,z,2.5,0,Math.PI*2,true);wall.holes.push(h);
  }
 }
 const floor=box(0,0,-1.5,116,132,3,xray?0x3f7fd0:steel);
 // 透明顯示時把中間這片底板畫清楚，才看得出控制板離它多高；原圖附的那塊 D1 R32 不畫，改看實際選用的板子。
 if(xray){floor.material.opacity=.38;const ink=new T.LineSegments(new T.EdgesGeometry(floor.geometry),new T.LineBasicMaterial({color:0x5b9be6}));ink.raycast=()=>{};floor.add(ink);}
 if(!xray)box(3,-28.71,5.82,53.34,68.58,1.65,0x127568);
 for(const s of [-1,1]){
  put(root,new T.ExtrudeGeometry(wall,{depth:3,bevelEnabled:false,curveSegments:8}),0x35677b,0,106*s+1.5,0).rotation.x=Math.PI/2;
  box(48*s,0,10,20,135,20,steel);
  box(0,88.5*s,25,278,32,2,steel);
  for(const edge of [-1,1])box(0,88.5*s+15*edge,10,278,2,28,dark);
  for(const end of [-1,1]){
   axle(end*128,s*114,10,2.5,32,steel);
   axle(end*96,s*69,10,12.5,30,steel);
   axle(end*96,s*40,10,12.9,28,dark);
   axle(end*96,s*23,10,12,6,0x167869);
   wheel(end*128,s*(end===1?131.08:133.92),-s*end);
  }
 }
}

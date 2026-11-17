// Local 2D x/y and thickness z mapped to a right-handed world plane.
export const PLACEMENT_PLANES=['xy','xz','yz'];
export function normalizePlacementPose(pose){
 if(!pose||typeof pose!=='object')return null;
 const out={};
 for(const [key,limit]of [['translation',1e6],['rotationDeg',360000]]){
  if(!pose[key]||!['x','y','z'].every(k=>typeof pose[key][k]==='number'&&Number.isFinite(pose[key][k])&&Math.abs(pose[key][k])<=limit))return null;
  out[key]=Object.fromEntries(['x','y','z'].map(k=>[k,pose[key][k]]));
 }
 if(pose.pivot!==undefined){
  if(!pose.pivot||!['x','y','z'].every(k=>typeof pose.pivot[k]==='number'&&Number.isFinite(pose.pivot[k])&&Math.abs(pose.pivot[k])<=1e6))return null;
  out.pivot=Object.fromEntries(['x','y','z'].map(k=>[k,pose.pivot[k]]));
 }
 return out;
}
// Local Euler angles apply X, then Y, then Z; translation is in world mm.
export function placementFrame(plane='xy',pose){
 const axes={xy:[[1,0,0],[0,1,0],[0,0,1]],xz:[[1,0,0],[0,0,1],[0,-1,0]],yz:[[0,1,0],[0,0,1],[1,0,0]]}[plane];
 if(!axes)return null;
 const p=pose===undefined?null:normalizePlacementPose(pose);if(pose!==undefined&&!p)return null;
 const v=a=>({x:a[0],y:a[1],z:a[2]});
 let basis=axes;
 if(p){
  const [x,y,z]=['x','y','z'].map(k=>p.rotationDeg[k]*Math.PI/180),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
  const r=[[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],[sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],[-sy,cy*sx,cy*cx]];
  basis=[0,1,2].map(col=>[0,1,2].map(row=>axes.reduce((sum,a,k)=>sum+a[row]*r[k][col],0)));
 }
 const origin=p?{...p.translation}:{x:0,y:0,z:0};
 // The pivot is in the unchanged design coordinates; translation remains an
 // independent world displacement as the local axes rotate around that point.
 if(p?.pivot)for(const [row,key]of ['x','y','z'].entries())origin[key]+=axes.reduce((sum,a,k)=>sum+(a[row]-basis[k][row])*p.pivot[['x','y','z'][k]],0);
 return {origin,d:v(basis[0]),n:v(basis[1]),m:v(basis[2]),base:{x:0,y:0},e:{x:1,y:0},f:{x:0,y:1}};
}

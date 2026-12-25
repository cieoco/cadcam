/** 立體預覽的畫圖順序。視線固定由 +x、−y、+z 看向原點，板件都與座標軸平行。
 *  只比面中心的遠近時，大片側板會被畫到別的板後面；改為先決定板件之間誰遮誰，再由遠到近畫每片板。 */
const near=q=>q.x-q.y+q.z,mean=pts=>pts.reduce((n,q)=>n+near(q),0)/pts.length;
export function orderIsoFaces(faces){
 const parts=new Map();
 for(const f of faces){
  const pts=f.rings.flat(),key=f.pickKey||f.partId;let p=parts.get(key);
  if(!p)parts.set(key,p={broad:[],edges:[],lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]});
  for(const q of pts)[q.x,-q.y,q.z].forEach((v,k)=>{p.lo[k]=Math.min(p.lo[k],v);p.hi[k]=Math.max(p.hi[k],v);});
  // 同一平面的是板面；其餘是一圈板邊，拆成一段一段才能分前後。
  if(['x','y','z'].some(k=>pts.every(q=>Math.abs(q[k]-pts[0][k])<1e-6)))p.broad.push(f);
  else p.edges.push(...f.rings.map(r=>({...f,rings:[r]})));
 }
 const list=[...parts.values()],n=list.length,after=list.map(()=>[]),need=Array(n).fill(0);
 // 三軸都換成「越大越靠近視線」；取分得最開的一軸判斷前後，榫接只重疊一個板厚。
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  const a=list[i],b=list[j];let best=-Infinity,first=true;
  for(let k=0;k<3;k++){const ab=b.lo[k]-a.hi[k],ba=a.lo[k]-b.hi[k];if(ab>best){best=ab;first=true;}if(ba>best){best=ba;first=false;}}
  const [from,to]=first?[i,j]:[j,i];after[from].push(to);need[to]++;
 }
 const out=[],done=Array(n).fill(false),far=p=>p.lo.reduce((s,v,k)=>s+v+p.hi[k],0);
 for(let step=0;step<n;step++){
  // 沒有板擋在後面的先畫；萬一互相遮擋成圈，取最遠的一片。
  const open=list.map((_,i)=>i).filter(i=>!done[i]),ready=open.filter(i=>!need[i]),pick=(ready.length?ready:open).reduce((a,b)=>far(list[b])<far(list[a])?b:a);
  done[pick]=true;for(const t of after[pick])need[t]--;
  const {edges,broad}=list[pick];
  // 背向視線的板面一定被自己遮住，不畫。
  out.push(...edges.sort((a,b)=>mean(a.rings[0])-mean(b.rings[0])),...broad.sort((a,b)=>mean(b.rings.flat())-mean(a.rings.flat())).slice(0,1));
 }
 return out;
}

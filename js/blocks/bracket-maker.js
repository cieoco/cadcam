export const BRACKET_SHAPES = [
  {id:'l', label:'L 形'}, {id:'l-rib', label:'L 形加肋'},
  {id:'corner', label:'三面角'}, {id:'u', label:'U 形'}
];
const add = (a,b,k=1) => a.map((v,i)=>v+k*b[i]);
const sub = (a,b) => add(a,b,-1);
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a];
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const unit = a => a.map(v=>v/Math.hypot(...a));
const mean = points => points.reduce((s,p)=>add(s,p,1/points.length),[0,0,0]);
const grid = n => Array.from({length:n+1},(_,i)=>8*i);

// 相接的凸柱共用整面；取消內面後才三角化，圓孔不切分格子的外邊。
function builder(diameter) {
  const vertices=[], triangles=[], holes=[], ids=new Map(), faces=new Map();
  function index(p) {
    const key=p.map(x=>Math.round(x*1e8)).join(',');
    if(!ids.has(key)) ids.set(key,vertices.push(p)-1);
    return ids.get(key);
  }
  function prism(a,b,wing,holeX) {
    const middle=mean([...a,...b]);
    function face(points) {
      const [p,q,r]=points;
      const f=points.map(index);
      if(dot(cross(sub(q,p),sub(r,p)),sub(p,middle))<0) f.reverse();
      const key=[...f].sort((i,j)=>i-j).join(',');
      if(!faces.delete(key)) faces.set(key,f);
    }
    a.forEach((p,i)=>{
      const j=(i+1)%a.length;
      face([p,a[j],b[j],b[i]]);
    });
    if(!wing) { face(a); face(b); return; }
    const axis=unit(sub(b[0],a[0]));
    if(holeX!==undefined) middle[0]=holeX;
    holes.push({wing,center:middle,axis,diameter});
    // 兩端同序建環，底面反向；孔壁法線指向孔心。
    const u=unit(sub(a[1],a[0])), v=unit(sub(a[3],a[0]));
    const reverse=dot(cross(u,v),axis)<0;
    function cap(corners,bottom) {
      const center=mean(corners), square=corners.map(index);
      if(holeX!==undefined) center[0]=holeX;
      const ring=Array.from({length:32},(_,i)=>{
        const t=(i-16)*Math.PI/16;
        return index(add(add(center,u,Math.cos(t)*diameter/2),v,Math.sin(t)*diameter/2));
      });
      const tri=(x,y,z)=>triangles.push(reverse!==bottom?[x,z,y]:[x,y,z]);
      for(let i=0;i<32;i++){
        const k=i>>3, j=(i+1)%32;
        tri(square[k],ring[j],ring[i]);
        if(i%8===7) tri(square[k],square[(k+1)%4],ring[j]);
      }
      return ring;
    }
    const lo=cap(a,true), hi=cap(b,false);
    for(let i=0;i<32;i++){
      const j=(i+1)%32;
      const f=[lo[i],hi[i],hi[j],lo[j]];
      if(reverse) f.reverse();
      triangles.push([f[0],f[1],f[2]],[f[0],f[2],f[3]]);
    }
  }
  function mesh() {
    for(const f of faces.values()) for(let i=2;i<f.length;i++) triangles.push([f[0],f[i-1],f[i]]);
    return {vertices,triangles};
  }
  return {prism,holes,mesh};
}

const fail=reason=>({ok:false,reason});
export function makeBracket({shape='l',angle=90,along=2,out=1,gap=20,wallMm=3,holeMm=3.2,seatMm}={}, layout=null) {
  if(!BRACKET_SHAPES.some(s=>s.id===shape)) return fail('請選擇角碼形狀');
  if(![along,out].every(n=>Number.isInteger(n)&&n>=1&&n<=16)) return fail('孔數須為 1～16 的整數');
  if(!(Number.isFinite(wallMm)&&wallMm>=1&&wallMm<=10)) return fail('壁厚須為 1～10 mm');
  if(!(Number.isFinite(holeMm)&&holeMm>=1&&holeMm<=6)) return fail('孔徑須為 1～6 mm');
  const w=wallMm, {prism,holes,mesh}=builder(holeMm);
  let section;
  let tag=shape, extensionMm=0;
  if(shape==='l'||shape==='l-rib'){
    if(!Number.isInteger(angle)||angle<30||angle>150) return fail('夾角須為 30～150 度整數');
    tag+='-'+angle;
    const t=angle*Math.PI/180, rib=shape==='l-rib';
    // 從內角沿翼量起，M3 五金保留半寬 3.5、高 4 mm，避開角平分面。
    const inset=w/Math.tan(t/2), clearance=Math.ceil(4/Math.tan(t/2)-1e-9);
    if(seatMm!==undefined && (!Number.isFinite(seatMm)||seatMm<0)) return fail('角碼孔列退距無效');
    const extra=Math.max(clearance,Math.ceil((seatMm??0)-inset));
    if(extra>clearance) tag+='-seat'+extra;
    extensionMm=extra;
    // 直翼從斜接末端起算，中間的折角沿接合線擠出。
    if (seatMm!==undefined && !layout && !rib) section={inset,length:inset+extra+8*out,width:8*along,
      bend:[[0,0],[inset,0],[inset,w],[inset*Math.cos(t),inset*Math.sin(t)]]};
    const xs=grid(along);
    // 舊桿邊安裝以內角為旋轉軸，保留板上已鑽的孔距與兩端邊距。
    if(layout){
      const margin=(layout.lengthMm-8*(along-1))/2;
      if(![margin,layout.flangeMm,layout.flangeBMm].every(Number.isFinite)) return fail('缺少轉接座尺寸');
      if(margin<=holeMm/2) return fail('接合線端部沒有足夠孔邊材料');
      xs[0]=4-margin;
      xs[along]+=margin-4;
      tag+='-len'+layout.lengthMm+'-a'+layout.flangeMm+'-b'+layout.flangeBMm;
    }
    if(rib) xs.unshift(-w);
    let left;
    for(const side of [0,1]){
      const c=side?Math.cos(t):1, s=side?Math.sin(t):0;
      const point=(x,y,z)=>[x,c*y+s*z,s*y+(side?-c:c)*z];
      const ys=[0,...grid(out).map(y=>y+inset+extra)];
      let lastBore=ys.length-1;
      if(layout){
        const flange=side?layout.flangeBMm:layout.flangeMm;
        const offset=flange/2-w, half=Math.min(4,offset-.25);
        if(half<=holeMm/2) return fail('翼長不足，請至少加長 '+Math.ceil(2*(holeMm/2+.5-offset))+' mm');
        ys.splice(1,ys.length-1,inset+offset-half,inset+offset+half,inset+flange-w);
        lastBore=2;
        extensionMm=Math.max(0,side?extensionMm:0,Math.ceil(3.5+extra-offset));
      }
      const at=(x,i,z)=>point(x,i===0&&z?inset:ys[i],z);
      for(let i=1;i<xs.length;i++) for(let j=1;j<ys.length;j++){
        const cap=z=>[at(xs[i-1],j-1,z),at(xs[i],j-1,z),at(xs[i],j,z),at(xs[i-1],j,z)];
        prism(cap(0),cap(w),j>1&&j<=lastBore&&(!rib||xs[i-1]>=0)?(side?'B':'A'):null,layout?8*i-4:undefined);
      }
      if(rib) {
        // 肋沿兩翼的格線分段，共用接觸面。
        if(side===0) left=ys.map((_,i)=>x=>at(x,i,w));
        else {
          const right=ys.map((_,i)=>x=>at(x,i,w));
          const wedge=(a,b,c)=>prism([a(-w),b(-w),c(-w)],[a(0),b(0),c(0)]);
          for(let j=1;j<ys.length;j++){
            wedge(left[j-1],left[j],right[j]);
            if(j>1) wedge(left[j-1],right[j],right[j-1]);
          }
        }
      }
    }
  } else {
    const u=shape==='u';
    if(u&&(!Number.isFinite(gap)||gap<8*out||gap>500)) return fail('內距須為 '+8*out+'～500 mm，才能容納底翼孔列');
    if(u) tag+='-'+gap;
    const pad=u?(gap-8*out)/2:0;
    const xs=u?grid(along):[-w,...grid(along)], zs=[-w,...grid(out)];
    const ys=[-w,...grid(out).map(y=>y+pad)];
    if(u) {
      if(pad>0) { ys.splice(1,0,0); ys.push(gap); }
      ys.push(gap+w);
    }
    const axes=[xs,ys,zs];
    for(let i=1;i<xs.length;i++) for(let j=1;j<ys.length;j++) for(let k=1;k<zs.length;k++){
      const walls=[!u&&i===1,j===1||(u&&j===ys.length-1),k===1];
      const d=walls.indexOf(true);
      if(d<0) continue;
      const bore=walls.filter(Boolean).length===1 && !(u&&d===2&&(ys[j-1]<pad||ys[j]>gap-pad));
      const cap=h=>[[0,0],[1,0],[1,1],[0,1]].map(([a,b])=>
        axes.map((axis,n)=>axis[[i,j,k][n]-1+[h,a,b][(n-d+3)%3]]));
      prism(cap(0),cap(1),bore?(u&&d===1&&j>1?'C':'CBA'[d]):null);
    }
  }
  return {ok:true,...(section?{section}:{}),mesh:mesh(),holes,wallMm,extensionMm,name:'bracket-'+tag+'-'+along+'x'+out+'-w'+w+'-d'+holeMm+'.stl'};
}

export function mountedBracket(a) {
  if(a.facePrint) return makeBracket(a.facePrint);
  return makeBracket({angle:90+Number(a.tiltDeg),along:a.holesPerFlange,
    wallMm:a.wallMm,holeMm:a.holeDiameterMm},a);
}

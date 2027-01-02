/** 長軸五金。端點 u,v 在各自板件座標，軸向距離由組立姿態取得。 */
export const axleMotors = {
  jga25:{name:'JGA25', shaft:4, flat:3.5, dLength:9.8, reach:9.8, boss:2.5, bolts:[[-8.5,0],[8.5,0]]},
  jgy370:{name:'蝸輪', shaft:6, flat:5.4, dLength:12, reach:18.5, boss:2, bolts:[[-9,9],[9,9],[-9,-24],[9,-24]]}
};

export function normalizeAxle(a,validId) {
  const end=p=>{
    if(!validId(p?.part)||![p.u,p.v].every(Number.isFinite)) throw Error('長軸孔位無效');
    return {part:p.part,u:p.u,v:p.v};
  };
  const {diameter=19,length=25,pitch=24}=a;
  if(![diameter,length,pitch].every(Number.isFinite)||diameter<=8||length<=0||pitch<21||pitch>27)
    throw Error('聯軸器或法蘭座尺寸無效');
  const out={near:end(a.near),far:end(a.far),diameter,length,pitch,hub:!!a.hub};
  if(a.shared){
    if(!validId(a.shared)||a.motor)throw Error('共用長軸參照無效');
    out.shared=a.shared;
  }
  if(a.motor){
    if(!Object.hasOwn(axleMotors,a.motor.type)||!/^M\d+$/.test(a.motor.id))throw Error('長軸馬達無效');
    out.motor={...end(a.motor),type:a.motor.type,id:a.motor.id};
    if(a.motor.farSeat!==undefined)out.motor.farSeat=end(a.motor.farSeat);
    // 只轉一段的機構（投球臂）：模擬與互撞只看這一段，實機要有擋塊並由程式斷電。
    const {start,end:stop}=a.motor;
    if([start,stop].every(v=>Number.isFinite(v)&&Math.abs(v)<=360)&&start!==stop)Object.assign(out.motor,{start,end:stop});
  }
  if(Number.isFinite(a.cut)&&a.cut>0)out.cut=a.cut;
  return out;
}

export const flangeBolts=pitch=>[-1,1].flatMap(i=>[-1,1].map(j=>[i,j].map(v=>v*pitch/Math.sqrt(8))));
const circle=r=>Array.from({length:64},(_,i)=>({x:r*Math.cos(i*Math.PI/32),y:r*Math.sin(i*Math.PI/32)}));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const diff=(a,b)=>a.map((v,i)=>v-b[i]);
const point=(m,x,y,z)=>[0,1,2].map(i=>m[12+i]+m[i]*x+m[4+i]*y+m[8+i]*z);
const bore=r=>({x:0,y:0,r});
const labels={
  shaft:'長軸','608-near':'608ZZ 軸承','608-far':'608ZZ 軸承',coupler:'聯軸器',
  flange:'法蘭座','flange-sleeve':'法蘭座套筒','motor-body':'馬達','motor-can':'馬達筒',
  drive:'馬達輸出軸','drive-round':'馬達輸出軸',boss:'馬達定位凸台'
};

// 只取長軸支撐板與馬達座板之間實際指定的固定孔對。
export const axleSpacer = {outer:5,inner:3.2};
export const axleSpacerName = gap => `隔柱 Ø${axleSpacer.outer}／內孔 Ø${axleSpacer.inner} × ${gap} mm`;
export function axleSpacers(comps,modules=[]){
  const groups=[];
  for(const {axleSet:a} of comps)if(a){
    groups.push(new Set([a.near.part,a.far.part,a.motor?.part,a.motor?.farSeat?.part].filter(Boolean)));
  }
  return groups.length?modules.flatMap(m=>m.mount?.face?.selection?.axles||[])
    .filter(r=>r.locked&&r.gap>0&&groups.some(ids=>ids.has(r.a[0])&&ids.has(r.b[0]))):[];
}

// 同一座板孔兩面各接一段隔柱時，兩段共用一支貫穿螺絲。
export function axleSpacerPlan(comps,modules){
  const plan=new Map(axleSpacers(comps,modules).map(r=>[r,{}]));
  const holes=new Map();
  for(const m of modules){
    const s=m.mount?.face?.selection;
    for(const r of s?.axles||[])if(plan.has(r)){
      const key=JSON.stringify(r.a);
      if(!holes.has(key))holes.set(key,[]);
      holes.get(key).push({r,face:s.hostFace});
    }
  }
  for(const ends of holes.values()){
    if(ends.length!==2)continue;
    const top=ends.find(e=>e.face==='top')?.r,bottom=ends.find(e=>e.face==='bottom')?.r;
    if(top&&bottom&&top.b[0]!==bottom.b[0]){
      plan.set(top,{through:bottom});
      plan.set(bottom,{shared:true});
    }
  }
  return plan;
}

export function axleGeometry(c,parts) {
  const a=c.axleSet, solids=[];
  function seat(p){
    const part=parts.find(q=>q.partId===p.part);
    if(!part)throw Error('找不到長軸承載件 '+p.part);
    const m=part.pose.matrix;
    return {m,origin:point(m,p.u,p.v,0),t:part.geometry.thicknessMm};
  }
  const near=seat(a.near),axis=near.m.slice(8,11);
  function height(s){
    const d=diff(s.origin,near.origin),z=dot(d,axis);
    const error=Math.hypot(...diff(d,axis.map(v=>v*z)));
    if(error>.100001)throw Error('長軸孔不同心，相差 '+error.toFixed(3)+' mm');
    if(dot(s.m.slice(8,11),axis)<.999999)throw Error('長軸座板須平行同向');
    return z;
  }
  const farPlate=seat(a.far),far=height(farPlate), rider=seat({part:c.id,u:0,v:0}),z=height(rider);
  if(far<=near.t)throw Error('長軸第二片側板須在第一片上方');
  function add(key,start,t,shape,holes=[],basis=near.m,suffix=''){
    const partId='axle-'+c.id+'/'+key+suffix,matrix=basis.slice();
    matrix.splice(12,3,...point(near.m,a.near.u,a.near.v,start));
    solids.push({partId,pickKey:partId,moduleId:c.moduleId,pose:{partId,matrix},cuttable:false,color:'#8997a4',
      axleRole:key,displayName:labels[key],
      geometry:{partId,kind:'axle',cuttable:false,thicknessMm:t,outlines:[typeof shape==='number'?circle(shape):shape],holes,cutouts:[]}});
  }
  if(!a.shared){
    add('608-near',near.t-7,7,11,[bore(4)]);
    add('608-far',far,7,11,[bore(4)]);
  }
  // 兩端都從座板外表面朝軸內量，遠端繞局部 Y 軸翻轉半圈。
  function drive(p,reverse){
    const m=seat(p),spec=axleMotors[a.motor.type],dir=reverse?-1:1;
    const base=height(m)+(reverse?m.t:0),support=reverse?farPlate:near;
    const gap=(reverse?base-far-farPlate.t:-base)-m.t;
    const orient=b=>reverse?b.map((v,i)=>i<3||i>=8&&i<11?-v:v):b;
    function piece(key,d,t,shape,holes=[],basis=near.m){
      add(key,base+dir*d,t,shape,holes,orient(basis),reverse?'-far':'');
    }
    const offset=Math.max(m.t,spec.boss,spec.reach-a.length/2);
    const required=offset-m.t+a.length+Math.max(0,7-support.t);
    if(gap<required-.0001)throw Error('聯軸器需要板間距至少 '+required+' mm');
    if(offset>=spec.reach)throw Error('馬達軸長不足以接入聯軸器');
    piece('coupler',offset,a.length,a.diameter/2,[bore(4)]);
    const round=spec.reach-spec.dLength,r=spec.shaft/2,flat=spec.flat-r;
    if(round>0)piece('drive-round',0,round,r);
    const angle=Math.acos(flat/r);
    const profile=Array.from({length:65},(_,i)=>{
      const t=angle+(2*Math.PI-2*angle)*i/64;
      return {x:r*Math.cos(t),y:r*Math.sin(t)};
    });
    piece('drive',round,spec.dLength,profile,[],rider.m);
    piece('boss',0,spec.boss,3.5,[bore(spec.shaft/2)]);
    // 軸向包絡長度沿用 examples/roller-layout.js 的同系列估值。
    if(a.motor.type==='jga25')piece('motor-body',-53,53,12.5);
    else {
      const rect=(l,r,b,t)=>[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}];
      piece('motor-body',-25.2,25.2,rect(-16,16,-31,15),[],m.m);
      // 馬達筒的軸向沿減速箱局部 -Y，與輸出軸正交。
      piece('motor-can',0,30.8,12.2);
      const b=orient(m.m);
      solids.at(-1).pose.matrix=[...b.slice(0,4),...b.slice(8,12),...b.slice(4,8).map(v=>-v),
        ...point(m.m,p.u-dir*3.8,p.v-31,(reverse?m.t:0)-dir*12.6),1];
    }
    return base+dir*(offset+a.length/2);
  }
  const start=a.motor?drive(a.motor,false):near.t-9;
  const stop=a.motor?.farSeat?drive(a.motor.farSeat,true):far+9;
  if(!a.shared)add('shaft',start,stop-start,4);
  if(a.hub){
    const top=z+rider.t;
    add('flange',top,3,16,[bore(4),...flangeBolts(a.pitch).map(([x,y])=>({x,y,r:2.15}))],rider.m);
    add('flange-sleeve',top+3,10,8,[bore(4)]);
  }
  return {solids,cut:stop-start};
}

export function axlePurchases({comps=[],modules=[]}) {
  const rows=[],buy=(name,qty,note)=>rows.push({name,qty,note});
  for(const {axleSet:a} of comps)if(a){
    if(!a.shared)buy('8 mm 軸',1,a.cut?'切長 '+Number(a.cut.toFixed(3))+' mm':'請先核對板距');
    if(!a.shared)buy('608ZZ',2,'Ø22 × Ø8 × 7 mm');
    if(a.motor){
      const s=axleMotors[a.motor.type];
      const qty=a.motor.farSeat?2:1;
      const note=a.motor.type==='jga25'?'12 V，M3 沉頭，孔深 4.5 mm，未實測':'12 V，M3 有效深 12 mm，未實測';
      buy(s.name+' 馬達',qty,note+(qty===2?'，面對面安裝，遠端馬達須反接':''));
      buy('彈性聯軸器 '+s.shaft+' 對 8 mm',qty,'Ø'+a.diameter+' × '+a.length+' mm');
    }
    if(a.hub)buy('法蘭座',1,'對角 '+a.pitch+' mm，照片推算，未量實物，加工前請量孔距');
  }
  const counts=new Map();
  for(const {gap} of axleSpacers(comps,modules))counts.set(gap,(counts.get(gap)||0)+1);
  for(const [gap,qty] of counts)buy(axleSpacerName(gap),qty,'穿孔鎖固，請核對外徑與裝配餘量');
  return rows;
}

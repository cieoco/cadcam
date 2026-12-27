/** External reference models. Local +X follows the case, +Z points out of the shaft. */
import {FABRICATION_DEFAULTS as defaults} from './fabrication-profile.js';
import {motorMountFeatures} from './exporters.js';
import {multiply4,IDENTITY_4} from '../blocks3d/orthogonal-3d.js';

function roundRect(x0,x1,width,r){
  const h=width/2;
  r=Math.min(r,h*.99,(x1-x0)*.49);
  return [[x1-r,h-r],[x0+r,h-r],[x0+r,-h+r],[x1-r,-h+r]].flatMap(([x,y],j)=>
    Array.from({length:5},(_,i)=>{
      const a=(j+i/4)*Math.PI/2;
      return {x:x+r*Math.cos(a),y:y+r*Math.sin(a)};
    }));
}
function disk(r,flat=r,double=false){
  return Array.from({length:48},(_,i)=>{
    const a=i*Math.PI/24;
    return {x:r*Math.cos(a),y:Math.max(double?-flat:-r,Math.min(flat,r*Math.sin(a)))};
  });
}
const bore=r=>({x:0,y:0,r});
export function motorStepParts(m,plane=IDENTITY_4,fabrication={},phase=0,pattern=null){
  const type=m.type||'tt',label={tt:'TT',mg995:'MG995',n20:'N20'}[type];
  if(!label)return [];
  const key=type+'Mount',settings={...defaults[key],...fabrication?.[key],enabled:true};
  const drive={...defaults.drive,...fabrication?.drive};
  // Local mounting pattern uses -X along the case (see motor-mounts.js).
  const features=motorMountFeatures({kind:type,center:{x:0,y:0},rotDeg:180,settings});
  const screws=features.holes.filter(h=>h.layer.endsWith('_SCREW'));
  const dir=m.face?m.shaftDirection:1;
  const base=Number.isFinite(m.mountZ)?m.mountZ:type==='tt'?(m.baseZ??8)-8:0;
  const angle=Math.atan2(m.dir?.y??-1,m.dir?.x??0);
  const parts=[];
  function part(key,name,outline,z,t,holes=[],rotation=angle,x=0,y=0){
    const c=Math.cos(rotation),s=Math.sin(rotation);
    const matrix=multiply4(plane,[c,s,0,0,-s,c,0,0,0,0,1,0,m.x+c*x-s*y,m.y+s*x+c*y,base+(dir===1?z:-z-t),1]);
    parts.push({name:label+' '+name+' '+m.id+'（參考）',partId:'motor:'+m.id+'/'+key,category:'motors',matrix,outline,holes,thicknessMm:t});
  }
  const reach=dir*((m.face?m.shaftEndZ:m.shaftTopZ)-base);
  if(type==='mg995'){
    const {shaftOffsetMm:o,bodyLengthMm:l,bodyWidthMm:w}=settings;
    for(const [key,name,z,t] of [['base','底蓋',-38,3],['case','機身',-35,25],['cap','減速箱蓋',-10,10]])
      part(key,name,roundRect(-o,l-o,w,1.4),z,t);
    for(const side of [-1,1]){
      const edge=side<0?-o:l-o,outer=l/2-o+side*(settings.screwSpanMm/2+3.2);
      if(side*(outer-edge)<=0)throw Error('MG995 耳孔跨距與機身不符');
      const holes=screws.filter(h=>side*(h.x-(l/2-o))>0);
      part('ear'+side,'安裝耳 '+(side<0?'A':'B'),roundRect(Math.min(edge,outer),Math.max(edge,outer),w,.8),-3,3,holes);
    }
    const z=Number.isFinite(m.hornBaseZ)?(m.hornBaseZ-base)*dir:1;
    const t=m.hornThickness??3;
    const holes=[bore(drive.hornCenterMm/2)];
    for(let i=0;i<drive.hornScrewCount;i++){
      const a=2*Math.PI*i/drive.hornScrewCount;
      holes.push({x:drive.hornScrewCircleMm/2*Math.cos(a),y:drive.hornScrewCircleMm/2*Math.sin(a),r:drive.hornScrewMm/2});
    }
    part('boss','輸出座',disk(6),0,Math.min(1,z),[bore(3)]);
    part('shaft','輸出軸',disk(2.7),0,Math.max(z+t+.5,reach||0),[bore(1.2)]);
    part('horn','圓舵盤',disk(10),z,t,pattern?.holes||holes,pattern?0:phase);
  }else if(type==='tt'){
    part('gearbox','減速箱',roundRect(-11,26,22.5,2),-16,16,screws);
    part('can','馬達罐',roundRect(26,45,20.2,2.5),-15.7,15.4);
    part('cap','尾蓋',roundRect(45,46,20.2,.4),-15.7,15.4);
    const pin=features.holes.find(h=>h.layer==='TT_LOCATOR');
    part('locator','定位柱',disk(pin.r),0,2.5,[],angle,pin.x,pin.y);
    part('shaft','雙扁輸出軸',disk(2.7,1.85,true),0,Math.max(8,reach||0),[bore(.95)],phase);
    part('back','背面扁軸',disk(2.7,1.85,true),-24,8,[bore(.95)],phase);
  }else{
    part('gearbox','減速箱',roundRect(-6,6,10,.45),-10,10,screws);
    part('can','馬達罐',roundRect(-6,6,10,3.8),-24,14);
    part('cap','尾蓋',roundRect(-6,6,10,3.8),-26,2);
    part('boss','定位凸台',disk(settings.bossDiameterMm/2),0,1.5,[bore(1.55)]);
    part('shaft','D 型軸',disk(1.5,1.05),0,Math.max(8,reach||0),[],phase);
  }
  if(pattern&&type!=='mg995'&&pattern.gap>.1){
    const t=Math.min(3,pattern.gap);
    const radius=Math.max(...pattern.holes.map(h=>Math.hypot(h.x,h.y)+h.r))+1.5;
    part('hub','輪轂',disk(radius),pattern.gap-t,t,pattern.holes,0);
  }
  return parts;
}

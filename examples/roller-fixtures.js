import * as T from '../js/vendor/three.module.js';
import {meshToStl} from '../js/blocks/adapter-stl.js';
export const bearing608ZZ=Object.freeze({bore:8,diameter:22,width:7});
export function fixture(kind,pitch=17,bore=22.1,pilot=11.5){
  if(!(pitch>=15&&pitch<=20&&bore>=22&&bore<=22.5&&pilot>=6&&pilot<=14&&pitch-pilot>=5.4))throw Error('請核對馬達止口與螺絲孔，孔邊至少留 1 mm');
  const seat=kind==='seat',plate=new T.Shape();
  plate.moveTo(-15,-21);plate.lineTo(15,-21);plate.lineTo(15,21);plate.lineTo(-15,21);plate.closePath();
  function hole(x,y,r){
    const path=new T.Path();for(let i=0;i<96;i++){const a=-i*Math.PI/48;path[i?"lineTo":"moveTo"](x+r*Math.cos(a),y+r*Math.sin(a))}path.closePath();plate.holes.push(path);
  }
  hole(0,0,seat?bore/2:pilot/2);
  for(const sign of [-1,1]){
    hole(0,sign*16,1.7);
    if(!seat)hole(sign*pitch/2,0,1.7);
  }
  return new T.ExtrudeGeometry(plate,{depth:seat?bearing608ZZ.width:3,bevelEnabled:false,curveSegments:48});
}
export function stl(kind,...args){
  const geo=fixture(kind,...args),v=geo.attributes.position;
  const vertices=[],triangles=[];
  for(let i=0;i<v.count;i++){
    vertices.push([v.getX(i),v.getY(i),v.getZ(i)]);
    if(i%3===2)triangles.push([i-2,i-1,i]);
  }
  geo.dispose();
  return meshToStl({vertices,triangles},kind);
}
// Two discs per shaft. Open radial grooves retain the lengthwise strands.
export function drumDxf(g){
  const n=g.strands,R=g.radius;
  if(2*(R-2)*Math.sin(Math.PI/n)<4.4)throw Error('橡皮筋缺口過密，請減少條數');
  const rows=[0,'SECTION',2,'ENTITIES'];
  for(let k=0;k<2*g.count;k++){
    const x=R+5+(k%4)*(2*R+6),y=R+5+Math.floor(k/4)*(2*R+6);
    rows.push(0,'CIRCLE',8,'HOLE',10,x,20,y,40,4.05);
    const a=Math.asin(1.2/R),b=Math.asin(1.2/(R-2.2));
    const points=[];
    for(let j=0;j<n;j++){
      const start=2*Math.PI*j/n;
      for(const sign of [-1,1])points.push([R-2.2,start+sign*b]);
      for(let t=0;t<=12;t++)points.push([R,start+a+(2*Math.PI/n-2*a)*t/12]);
    }
    rows.push(0,'LWPOLYLINE',8,'CUT',90,points.length,70,1);
    for(const [r,p] of points)rows.push(10,(x+r*Math.cos(p)).toFixed(4),20,(y+r*Math.sin(p)).toFixed(4));
  }
  return [...rows,0,'ENDSEC',0,'EOF',''].join('\n');
}

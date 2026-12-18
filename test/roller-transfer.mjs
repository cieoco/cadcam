import {rollerPlacement} from '../js/blocks3d/roller-preview.js';
import {rollerMotion} from '../examples/roller-motion.js';
import {Group,Vector3} from '../js/vendor/three.module.js';
import {registerJsonEntry} from '../js/blocks/json-examples.js';
import {frame,plates} from '../examples/roller-frame.js';
import {layout,scan,upperDrive,motorClearance} from '../examples/roller-layout.js';
import {drumDxf,stl} from '../examples/roller-fixtures.js';
import {readDxf} from '../js/blocks/dxf-nest.js';
import {normalizeSnapshot} from '../js/blocks/schema.js';
import {faceCandidateModel} from '../js/blocks/face-candidate.js';
import {checkWork} from '../js/blocks/integrity.js';
import {checkMaterialInterference} from '../js/blocks/material-interference.js';
import assert from 'node:assert/strict';
assert.equal(scan(layout()).length,0);
assert.equal(layout().guideLength,252);
assert.throws(()=>frame(layout(),17,20),/608ZZ/);
const custom=frame(layout(),17,22.1);
assert.equal(readDxf(plates(custom)).entities.filter(e=>e.r===11.05).length,16);
assert.ok(motorClearance(layout())>12);
const collision=layout(70,206,300,4,64,16,50);
assert.ok(motorClearance(collision)<0);
assert.throws(()=>frame(collision),/馬達/);
assert.equal(scan(layout(42,250,300,4,64,12)).length,4);
for(const g of [layout(),layout(42,250,300,5,50,12,32),layout(42,250,300,7,36,12,35)]){
 const file=frame(g),w=normalizeSnapshot(JSON.parse(JSON.stringify(file)));
 assert.deepEqual(checkWork(w),[]);
 const examples=[];
 assert.ok(registerJsonEntry({id:'lift'},file,examples,{}));
 const reopened=normalizeSnapshot(examples[0].snapshot);
 assert.equal(reopened.params.roller_strands,g.strands);
 assert.equal(reopened.modules.length,5);
 const scene=faceCandidateModel({ok:true,work:w,validation:{checks:[]}},{theta:0});
 assert.ok(scene.solveValidity.valid);
 assert.deepEqual(checkMaterialInterference(scene.model).findings,[]);
 const sides=['Blank2','Blank3'].map(id=>scene.model.materialParts.find(p=>p.partId===id));
 assert.equal(reopened.params.roller_rear,64);
 assert.equal(sides[1].pose.matrix[13]-sides[0].pose.matrix[13],178);
 for(const p of sides){
   const slots=p.geometry.cutouts.filter(c=>c.layer==='TAB_NUT_SLOT');
   assert.equal(slots.length,4);
   for(const slot of slots)assert.ok(Math.abs(slot.points.reduce((s,q)=>s+q.y,0)/4+p.pose.matrix[14]-7.5)<.001);
   assert.ok(Math.abs(Math.min(...p.geometry.outlines[0].map(q=>q.y))+p.pose.matrix[14]-6+64)<.001);
   const centers=p.geometry.holes.filter(h=>h.r===11).sort((a,b)=>a.x-b.x);
   assert.equal(centers.length,g.count);
   centers.forEach((c,i)=>{
     assert.ok(Math.abs(c.x-20.5-g.first-i*g.step)<.001);
     assert.ok(Math.abs(c.y+p.pose.matrix[14]-9-g.guide)<.001);
   });
   const outer=scene.model.materialParts.find(q=>q.partId==='Blank'+(4+sides.indexOf(p)));
   assert.equal(Math.abs(outer.pose.matrix[13]-p.pose.matrix[13]),3);
   assert.equal(outer.geometry.holes.filter(h=>h.r===11).length,g.count);
   for(const hole of p.geometry.holes.filter(h=>h.r===11||h.id.includes('_layer')||h.purpose==='TAB_NUT_BOLT')){
     assert.ok(outer.geometry.holes.some(q=>q.r===(hole.purpose==='TAB_NUT_BOLT'?4.5:hole.r)&&Math.hypot(q.x-hole.x,q.y-hole.y)<.001));
   }
 }
 const placement=rollerPlacement(scene.model);
 assert.deepEqual(placement.g,g);
 const root=new Group(),advance=rollerMotion(root,g);
 const bearings=root.children.filter(c=>c.name==='608ZZ');
 assert.equal(bearings.length,2*g.count);
 bearings[0].geometry.computeBoundingBox();
 const bounds=bearings[0].geometry.boundingBox;
 assert.equal(bounds.max.x-bounds.min.x,22);
 assert.equal(bounds.max.z-bounds.min.z,7);
 assert.equal(advance(0).height,0);
 assert.equal(advance(g.time).height,g.h);
 assert.equal(advance(g.time).rear,0);
 const ball=root.children.find(c=>c.geometry?.type==='SphereGeometry');
 for(let k=0;k<=20;k++){
   const state=advance(g.time+(g.cycle-g.time)*k/20);
   assert.equal(state.height,g.h);
   assert.ok(Math.abs(ball.position.x-g.x-k*g.travel/20)<1e-6);
 }
 assert.ok(ball.position.x-g.r>g.guide+3+64);
 assert.equal(advance(0).rear,0);
 assert.equal(ball.position.x,g.x);
 assert.ok(motorClearance(g)>0);
 const drive=upperDrive(g);
 assert.equal(root.children.filter(c=>c.isGroup).length,g.count+1);
 assert.equal(root.children.filter(c=>c.isInstancedMesh).length,g.count);
 assert.equal(drive.links%2,0);
 assert.ok(Math.abs((drive.links-11)*6.35/2-drive.x)<1e-6);
 assert.ok(drive.x-15>g.guide+3&&drive.x+15<g.guide+67);
 assert.equal(drive.y,g.first+(g.count-1)*g.step);
 assert.equal(root.children.filter(c=>c.isInstancedMesh).at(-1).position.z,100*drive.side);
 const driven=sides[drive.side>0?0:1];
 const motorHoles=driven.geometry.holes.filter(h=>h.id?.includes('_drive'));
 assert.equal(motorHoles.length,3);
 motorHoles[0].x++;
 assert.throws(()=>rollerPlacement(scene.model),/軸孔/);
 motorHoles[0].x--;
 const old=new Group();
 rollerMotion(old,g,17,22.1,11.5,false,false,false)(0);
 assert.equal(old.children.filter(c=>c.isInstancedMesh).length,g.count-1);
 const pos=new Vector3(0,g.first,0).applyMatrix4(placement.matrix);
 assert.ok(Math.abs(pos.x-20.5-g.first)<.01&&Math.abs(pos.z-g.guide-9)<.01);
 sides[0].pose.matrix[13]+=1;
 assert.throws(()=>rollerPlacement(scene.model),/軸孔/);
 sides[0].pose.matrix[13]-=1;
 const guide=scene.model.materialParts.find(p=>p.partId==='Blank1');
 const edge=guide.geometry.outlines[0];
 assert.equal(Math.max(...edge.map(q=>q.x))+6.5,g.guideLength);
 assert.ok(g.h-g.r-(g.guideLength-27)>=3);
 const legacy=structuredClone(scene.model.holeDisplaySource.params);
 delete legacy.roller_exit;
 assert.equal(rollerPlacement({...scene.model,holeDisplaySource:{params:legacy}}).g.cycle,g.time);
 for(const tip of [-9.5,171.5])assert.equal(edge.filter(q=>Math.abs(q.y-tip)<.001).length,8);
 const cut=readDxf(plates(file)).entities;
 assert.ok(!cut.some(e=>e.layer==='undefined'));
 assert.equal(cut.filter(e=>e.layer==='TAB_NUT_SLOT').length,8);
 assert.equal(cut.filter(e=>e.layer==='TAB_NUT_BOLT').length,4);
 assert.equal(cut.filter(e=>e.layer==='HOLE').length,4*g.count+26);
 assert.equal(cut.filter(e=>e.r===11).length,4*g.count);
 const centers=cut.filter(e=>e.r===4);
 assert.equal(centers.length,1);
 for(const distance of [8.5])assert.equal(cut.filter(e=>e.r===1.7&&Math.abs(Math.hypot(e.x-centers[0].x,e.y-centers[0].y)-distance)<.01).length,2);
 assert.equal(cut.filter(e=>e.r===6).length,0);
 assert.equal(readDxf(drumDxf(g)).entities.filter(e=>e.r===4.05).length,g.count*2);
 console.log(g.count,'rows verified');
}
for(const kind of ['seat','motor']){
 const edges=new Map(),points=[...stl(kind,17,22.1,11.5).matchAll(/vertex (.*)/g)].map(m=>m[1]);
 assert.ok(points.length>100);
 for(let i=0;i<points.length;i++){
  const key=[points[i],points[i%3===2?i-2:i+1]].sort().join('|');
  edges.set(key,(edges.get(key)||0)+1);
 }
 assert.ok([...edges.values()].every(n=>n===2));
}

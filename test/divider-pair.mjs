import assert from 'node:assert/strict';
import {defaultDivider,dividerCells,dividerError,dividerOutline,dividerSize} from '../js/plugins/box-maker/divider-geometry.js';
import {dividerCut} from '../js/plugins/box-maker/divider-cut.js';
const s={lengthMm:120,widthMm:80,heightMm:50};
s.divider={...defaultDivider(s),thicknessMm:3};
assert.deepEqual(dividerCells(s),{left:58.5,right:58.5,front:38.5,back:38.5});
s.divider.x=70;s.divider.y=32;
for(const role of ['dividerLong','dividerShort']){
 const long=role==='dividerLong';
 assert.deepEqual(dividerSize(s,role),{length:long?119.5:79.5,width:45});
 const p=dividerOutline(s,role);
 assert.equal(p.filter(q=>q.y===(long?22.5:-22.5)).length,4);
 assert.equal(p.filter(q=>q.y===0).reduce((v,q)=>v+q.x/2,0),long?10:-8);
 assert.match(dividerCut(p,3.175).error,/3.15.*0.025/);
 const thicker={...s,divider:{...s.divider,thicknessMm:3.2}};
 const q=dividerOutline(thicker,role);
 for(const [ring,d] of [[q,3.175],[p,2],[q,2]]){
  const cut=dividerCut(ring,d);assert(cut.ok,cut.error);
  const floor=cut.path.filter(pt=>Math.abs(pt.y)<1e-6);
  assert.equal(floor.length,2);
  assert(Math.abs(Math.abs(floor[0].x-floor[1].x)+d-(ring===q?3.35:3.15))<1e-6);
  assert(cut.minWeb>0);
 }
}
assert.equal(dividerError(s),'');
for(const patch of [{x:1},{y:81},{clearanceMm:1},{topGapMm:49},{endGapMm:-1}])assert(dividerError({...s,divider:{...s.divider,...patch}}));
console.log('PASS opposing half-depth slots, eccentric placement, fit, 3.175 and 2 mm');

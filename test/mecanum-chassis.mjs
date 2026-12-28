import './_harness.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeSnapshot,fixedDecksValid} from '../js/blocks/schema.js';
import {boxPanelGeometry} from '../js/plugins/box-maker/box-contract.js';
import {planDeleteParts} from '../js/blocks/delete-part.js';
import {planMemberDimension} from '../js/blocks/member-dimensions.js';
import {addMecanumBase} from '../js/blocks3d/mecanum-base.js';
import {Group} from '../js/vendor/three.module.js';
const raw=JSON.parse(readFileSync(new URL('../examples/mecanum-chassis.json',import.meta.url)));
const work=normalizeSnapshot(raw.project);
assert.ok(work);
for(const part of work.comps.filter(c=>c.boxPanel)){
 const g=boxPanelGeometry(part);
 assert.equal(g.holes.length,36);
 assert.equal(g.holes.filter(h=>h.r===1.7).length,5);
 assert.equal(planDeleteParts(work,{part}).ok,false);
 for(const k of ['g','widthMm','thicknessMm'])assert.equal(planMemberDimension(part,work.params,k,99).ok,false);
}
for(const mutate of [c=>c.holes[0].u++,c=>c.holes.pop(),c=>c.p1.x++,c=>c.p2.y--,c=>c.holes[0].diameter++]){
 const comps=structuredClone(work.comps);
 mutate(comps[0]);
 assert.equal(fixedDecksValid(comps,work.params),false);
}
const deck=new Group();
addMecanumBase(deck);
const pieces=deck.children[0].children;
assert.equal(pieces.filter(p=>p.geometry.type==='SphereGeometry').length,40);
const hubs=pieces.filter(p=>p.geometry.parameters.radiusTop===23);
assert.equal(hubs.length,4);
for(const {position:p} of hubs){
 assert.equal(Math.abs(p.x),128);
 assert.equal(Math.abs(p.y),p.x>0?131.08:133.92);
 assert.equal(p.z,10);
}
console.log('PASS fixed chassis decks, 72 holes, four wheels and 40 rollers');

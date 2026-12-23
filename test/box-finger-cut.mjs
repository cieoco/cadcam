import assert from 'node:assert/strict';
import { fingerCut } from '../js/plugins/box-maker/finger-cut.js';
import { segmentDistance } from '../js/blocks/tab-nut-geometry.js';

const ring = coordinates => coordinates.map(([x,y]) => ({x,y}));
const notch = (width = 10, depth = 3, end = 10) => ring([
    [0,0],[30,0],[30,30],[end+width,30],[end+width,30-depth],
    [end,30-depth],[end,30],[0,30],
]);
const sweptDistance = (p,path) => Math.min(...path.map((a,i) =>
    segmentDistance(p,a,path[(i+1)%path.length])));

// Test the actual 1/8-inch tool first, with a recess less deep than its diameter.
for (const diameter of [3.175,2]) {
    const nominal = notch();
    const cut = fingerCut(nominal, diameter);
    assert.equal(cut.ok, true, cut.error);
    assert.ok(cut.minWeb > 0);
    const radius = diameter / 2;
    // The entire mating boundary lies in the swept area. A detached scrap can remain inside the recess.
    for (let x=10; x<=20; x+=0.1) {
        assert.ok(sweptDistance({x,y:27},cut.path) <= radius+1e-7);
    }
    for (let y=27; y<=30; y+=0.1) {
        for (const x of [10,20]) assert.ok(sweptDistance({x,y},cut.path)<=radius+1e-7);
    }
    for (const p of [{x:10,y:27},{x:20,y:27}]) {
        assert.ok(sweptDistance(p,cut.path) < radius);
    }
    // The relief polygon follows the boundary of the actual swept cutter.
    for (const p of cut.outline) assert.ok(Math.abs(sweptDistance(p,cut.path)-radius)<1e-6);
    assert.ok(sweptDistance({x:15,y:25},cut.path)>radius);
    assert.deepEqual(fingerCut([...nominal].reverse(), diameter), cut);
    assert.deepEqual(nominal, notch());
}
assert.equal(fingerCut(notch(3),3.175).ok,false);
assert.equal(fingerCut(notch(3),2).ok,true);
assert.equal(fingerCut(notch(10,1),3.175).ok,false);
assert.equal(fingerCut(notch(10,3,0.4),3.175).ok,false);
assert.equal(fingerCut(notch(),NaN).ok,false);
assert.equal(fingerCut(notch(),0).ok,false);
assert.equal(fingerCut(ring([[0,0],[5,1],[5,5],[0,5]]),2).ok,false);
assert.equal(fingerCut(ring([[0,0],[5,0],[5,5],[0,5],[0,0]]),2).ok,true);
console.log('finger-cut: 3.175 mm and 2 mm recess sweeps, outlines, winding and blockers passed');

import assert from 'node:assert/strict';
import { buildDesignContext, renderDesignContext } from '../js/blocks/design-context-overlay.js';
import { IDENTITY_4, applyMatrix4 } from '../js/blocks3d/orthogonal-3d.js';

const outline = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 4 }, { x: 0, y: 4 }];
const material = (moduleId, partId, matrix, kind = 'bar') => ({
  moduleId, partId, pickKey: `${moduleId}/${partId}`, pose: { matrix },
  geometry: { kind, outlines: [outline], thicknessMm: 3 }
});
// The instance is rotated 90° and translated in its authored plane. The
// already-composed world pose of that plane stands it vertically.
const upright = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 20, 50, 7, 1];
const faceMount = id => ({ to: { module: id }, face: {} });
const modules = [
  { id: 'deck' }, { id: 'source' },
  { id: 'side-1', mount: faceMount('deck') },
  { id: 'side-2', mount: faceMount('deck'), designInstance: { sourceId: 'source', tokens: { A: 'a', B: 'b' }, reference: { a: 'A', b: 'B' } } },
  { id: 'grip', mount: { to: { module: 'side-2' }, face: { selection: { pin: {} } } } },
  { id: 'tip', mount: faceMount('grip') }
];
const bar = (moduleId, [a, b], [x1, y1], [x2, y2]) => ({
  type: 'bar', moduleId, p1: { id: a, x: x1, y: y1 }, p2: { id: b, x: x2, y: y2 }
});
const comps = [bar('source', ['A', 'B'], [1, 2], [11, 2]), bar('side-2', ['a', 'b'], [5, 10], [5, 20])];
const model = {
  orthogonal: [{ id: 'side-1', matrix: upright }, { id: 'side-2', matrix: upright }],
  materialParts: [material('deck', 'deck-panel', IDENTITY_4), material('side-1', 'side-1-panel', upright),
    material('side-2', 'side-2-panel', upright), material('grip', 'grip-panel', upright),
    material('grip', 'connection:grip/pin', upright, 'pin'), material('tip', 'tip-panel', upright)]
};
const referenceWorld = applyMatrix4(upright, { x: 0, y: 0, z: 1.5 });
const findings = [
  { partIds: ['side-2-panel'] },
  { partIds: ['side-1-panel'], position: { x: 0, y: 0, z: 0 } },
  { partIds: ['side-2-panel', 'connection:deck/joint/head'], position: referenceWorld },
  { partIds: ['side-2-panel', 'connection:deck/joint/screw'], position: referenceWorld },
  { pickKeys: ['side-2/side-2-panel'], position: referenceWorld }
];
const args = { model, memberId: 'side-2', comps, modules, findings };
const before = structuredClone(args);
const context = buildDesignContext(args);
assert.deepEqual(context.neighbors.map(n => n.memberId), ['deck', 'grip'], 'direct host and child only');
const rings = context.neighbors[0].rings;
assert.equal(new Set(rings[0].map(p => Math.round(p.x))).size, 2, 'edge-on board retains its stock thickness');
assert.equal(new Set(rings[0].map(p => Math.round(p.y))).size, 2, 'edge-on board retains the full projected edge');
const approx = (p, x, y) => assert.ok(Math.hypot(p.x - x, p.y - y) < 1e-7, JSON.stringify(p));
assert.equal(context.references.length, 1, 'only actual locating references are shown');
approx(context.references[0], -9, 7);
assert.deepEqual(context.collisions.map(c => c.number), [2, 3], 'instance filtering occurs after shared grouping and numbering');
context.collisions.forEach(c => approx(c.point, -9, 7));
assert.deepEqual(args, before, 'overlay geometry does not write to assembly state');
// A loose board can collide before it has any mounting neighbors. Both
// participants offered by the collision list must carry the same callout.
const loose = { id:'loose', mount:null, outputs:[] };
const loosePart = material('loose', 'loose-panel', IDENTITY_4);
const looseArgs = {...args, memberId:loose.id, modules:[...modules,loose],
  model:{...model,materialParts:[...model.materialParts,loosePart]},
  findings:[...findings,{partIds:['loose-panel','side-2-panel'],position:referenceWorld}]};
const looseContext = buildDesignContext(looseArgs);
assert.deepEqual(looseContext.neighbors, []);
assert.equal(looseContext.collisions[0].number, 4);
approx(looseContext.collisions[0].point, referenceWorld.x, referenceWorld.y);
assert.equal(buildDesignContext({...looseArgs,findings:[]}),null);
assert.equal(buildDesignContext({ ...args, memberId: 'source' }), null, 'unplaced source shows no invented neighbors');
assert.equal(buildDesignContext({ ...args, model: { ...model, orthogonal: [] } }), null, 'missing 3D transform suppresses overlay');
assert.equal(buildDesignContext({ ...args, model: { ...model, solveValidity: { valid: false } } }), null, 'invalid pose suppresses overlay');

const flatMount = { to: { module: 'host', output: 'end' }, ref: { x: 6, y: 9, a: 0 } };
const host = { id: 'host', outputs: [{ id: 'end', at: 'H0', body: { kind: 'points', a: 'H0', b: 'H1' } }] };
const flatModel = { materialParts: [material('host', 'host-panel', IDENTITY_4), material('flat', 'flat-panel', IDENTITY_4)] };
const flatArgs = { model: flatModel, memberId: 'flat', modules: [host, { id: 'flat', mount: flatMount }],
  points: { H0: { x: 100, y: 200 }, H1: { x: 100, y: 210 } } };
approx(buildDesignContext(flatArgs).references[0], 6, 9);
assert.equal(buildDesignContext({ ...flatArgs, points: {} }), null, 'missing planar mount pose has no fallback transform');

const root = { ownerDocument: { createElementNS: (_, tag) => ({ tag, attrs: {}, children: [],
  setAttribute(k, v) { this.attrs[k] = String(v); }, append(n) { this.children.push(n); } }) },
  children: [], append(n) { this.children.push(n); }, getScreenCTM() { return { a: 0.5, b: 0 }; } };
const layer = renderDesignContext(root, context, { project: p => ({ x: p.x * 2, y: -p.y * 2 }), labelFor: id => id === 'deck' ? '底板' : '夾爪' });
assert.equal(layer.attrs.id, 'designContextOverlay');
assert.equal(layer.attrs['pointer-events'], 'none');
assert.ok(layer.children.some(node => node.textContent === '底板（相接）'));
const firstCollision = layer.children.find(node => node.attrs['data-design-context-collision'] === '2');
assert.equal(firstCollision.attrs.fill, 'none');
assert.equal(Number(firstCollision.attrs.r), 24, 'red circle remains legible when SVG is scaled down');
approx({ x: Number(firstCollision.attrs.cx), y: Number(firstCollision.attrs.cy) }, -18, -14);
assert.equal(renderDesignContext(root, null, {}), null);
assert.equal(root.children.length, 1);
console.log('Design context projection, isolation, finding labels, and SVG rendering passed.');

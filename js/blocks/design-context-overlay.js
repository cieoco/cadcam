import { planeOf } from './assembly.js';
import { pointKeysFor } from './part-types.js';
import { moduleFramePose, poseMatrix } from './part-geometry.js';
import { groupMaterialFindings } from './face-material-coverage.js';
import { applyMatrix4, IDENTITY_4, multiply4 } from '../blocks3d/orthogonal-3d.js';

const STOCK_KINDS = new Set(['bar', 'triangle', 'fusion', 'gear', 'rack', 'frame', 'mounted-frame']);
const EPS = 1e-7;
const finiteXY = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
const finiteXYZ = p => finiteXY(p) && Number.isFinite(p.z);
const validMatrix = m => m?.length === 16 && m.every(Number.isFinite);

// An instance's placement in its authoring plane is independent of the 3D mount.
// Resolve the saved identity pair against both designs before applying the scene pose.
function instancePlacement(member, comps) {
  const instance = member.designInstance;
  if (!instance) return IDENTITY_4;
  const coords = id => new Map(comps.filter(c => c.moduleId === id)
    .flatMap(c => pointKeysFor(c).map(key => c[key]))
    .filter(finiteXY).map(p => [p.id, p]));
  const source = coords(instance.sourceId), occurrence = coords(member.id);
  const pair = id => [source.get(id), occurrence.get(instance.tokens[id])];
  const refs = instance.reference;
  const pairs = [...source.keys()].map(pair).filter(([a, b]) => a && b);
  const [a, b] = refs ? pair(refs.a) : pairs[0] || [];
  if (!a || !b) return null;
  const [c, d] = refs?.b ? pair(refs.b) : pairs.find(([p]) =>
    Math.hypot(p.x - a.x, p.y - a.y) > EPS) || [];
  if ((refs?.b && !c) || (c && (!d || Math.hypot(d.x - b.x, d.y - b.y) < EPS))) return null;
  const angle = c ? Math.atan2(d.y - b.y, d.x - b.x) - Math.atan2(c.y - a.y, c.x - a.x) : 0;
  const matrix = poseMatrix(undefined, angle);
  const offset = applyMatrix4(matrix, { ...a, z: 0 });
  matrix[12] = b.x - offset.x;
  matrix[13] = b.y - offset.y;
  return matrix;
}

function projectIntoPlane(matrix, p) {
  // A transpose applies the inverse rotation of the scene's orthonormal basis.
  const x = p.x - matrix[12], y = p.y - matrix[13], z = p.z - matrix[14];
  return { x: x * matrix[0] + y * matrix[1] + z * matrix[2], y: x * matrix[4] + y * matrix[5] + z * matrix[6] };
}

function projectStock(part, matrix) {
  const { geometry: { outlines, thicknessMm }, pose } = part;
  const project = (p, z) => projectIntoPlane(matrix, applyMatrix4(pose.matrix, { ...p, z }));
  const normal = { x: pose.matrix[8], y: pose.matrix[9], z: pose.matrix[10] };
  const viewedEdgeOn = Math.abs(normal.x * matrix[8] + normal.y * matrix[9] + normal.z * matrix[10]) < EPS;
  return outlines.filter(ring => ring.length >= 3 && ring.every(finiteXY)).map(ring => {
    if (!viewedEdgeOn) return ring.map(p => project(p, thicknessMm / 2));
    // The wide face collapses to a line. Show the thickness between its end faces.
    const flat = ring.map(p => project(p, 0));
    const span = key => Math.max(...flat.map(p => p[key])) - Math.min(...flat.map(p => p[key]));
    const key = span('x') >= span('y') ? 'x' : 'y';
    const lo = flat.reduce((i, p, j) => p[key] < flat[i][key] ? j : i, 0);
    const hi = flat.reduce((i, p, j) => p[key] > flat[i][key] ? j : i, 0);
    return [flat[lo], flat[hi], project(ring[hi], thicknessMm), project(ring[lo], thicknessMm)];
  });
}

/** A snapshot of display geometry from the same assembly pose as the 3D viewer. */
export function buildDesignContext({ model, memberId, comps = [], modules = [], points = {}, findings = model?.collisionFindings || [] }) {
  if (!model || model.solveValidity?.valid === false) return null;
  const member = modules.find(m => m.id === memberId);
  if (!member) return null;
  const parts = model.materialParts || [];
  const stock = id => parts.filter(p => p.moduleId === id && STOCK_KINDS.has(p.geometry.kind) &&
    validMatrix(p.pose?.matrix) && p.geometry.outlines?.length && p.geometry.thicknessMm > 0);
  const planeMatrix = id => {
    const planeId = planeOf(comps, modules, id);
    if (!planeId) return IDENTITY_4;
    return model.orthogonal?.find(p => p.id === planeId)?.matrix;
  };
  const self = planeMatrix(memberId), instance = instancePlacement(member, comps);
  const dynamic = member.mount && !member.mount.face && !member.mount.orient
    ? moduleFramePose({ moduleId: memberId }, modules, comps, points, 0) : IDENTITY_4;
  if (![self, dynamic, instance].every(validMatrix) || !stock(memberId).length) return null;
  const matrix = multiply4(self, multiply4(dynamic, instance));
  const neighbors = [], references = [];
  for (const child of modules) {
    const mount = child.mount, hostId = mount?.to?.module;
    if (!hostId || hostId === child.id || (child.id !== memberId && hostId !== memberId)) continue;
    const id = child.id === memberId ? hostId : child.id;
    const rings = stock(id).flatMap(part => projectStock(part, matrix));
    if (!rings.length) continue;
    neighbors.push({ memberId: id, rings });
    let world;
    if (mount.face?.selection?.pin) {
      const pin = parts.find(p => p.partId === `connection:${child.id}/pin`);
      if (validMatrix(pin?.pose?.matrix)) world = applyMatrix4(pin.pose.matrix, { x: 0, y: 0, z: pin.geometry.thicknessMm / 2 });
    } else {
      const host = modules.find(m => m.id === hostId);
      const output = host?.outputs?.find(o => o.id === mount.to.output);
      const plane = output ? planeMatrix(hostId) : planeMatrix(child.id);
      const point = points[output ? output.at : child.base];
      if (validMatrix(plane) && finiteXY(point)) world = applyMatrix4(plane, { ...point, z: 0 });
    }
    if (finiteXYZ(world)) references.push(projectIntoPlane(matrix, world));
  }
  const own = parts.filter(p => p.moduleId === memberId);
  const ownIds = new Set(own.map(p => p.partId)), ownKeys = new Set(own.map(p => p.pickKey).filter(Boolean));
  const collisions = groupMaterialFindings(findings).filter(f => finiteXYZ(f.position))
    .map((f, i) => ({ finding: f, number: f.label || i + 1 }))
    .filter(({ finding: f }) => f.partIds?.some(id => ownIds.has(id)) || f.pickKeys?.some(key => ownKeys.has(key)))
    .map(({ finding, number }) => ({ number, point: projectIntoPlane(matrix, finding.position) }));
  if (!neighbors.length && !collisions.length) return null;
  return { neighbors, references, collisions };
}

export function renderDesignContext(root, context, { project, labelFor }) {
  if (!context) return null;
  const screen = root.getScreenCTM?.();
  const unitsPerPixel = screen ? 1 / (Math.hypot(screen.a, screen.b) || 1) : 1;
  const size = px => px * unitsPerPixel;
  const element = (tag, attrs, parent) => {
    const node = root.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    parent.append(node);
    return node;
  };
  const layer = element('g', { id: 'designContextOverlay', 'pointer-events': 'none', 'aria-hidden': 'true' }, root);
  for (const neighbor of context.neighbors) {
    const rings = neighbor.rings.map(ring => ring.map(project));
    const d = rings.map(ring => `M ${ring.map(p => `${p.x},${p.y}`).join(' L ')} Z`).join(' ');
    element('path', { d, fill: 'none', stroke: '#61758b', 'stroke-opacity': '.6', 'stroke-width': size(1.4), 'stroke-dasharray': `${size(5)} ${size(4)}` }, layer);
    const points = rings.flat(), x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y));
    const label = element('text', { x, y: y - size(5), fill: '#596b7e', 'font-size': size(13), stroke: 'white', 'stroke-width': size(2), 'paint-order': 'stroke' }, layer);
    label.textContent = `${labelFor(neighbor.memberId)}（相接）`;
  }
  for (const point of context.references) {
    const { x, y } = project(point);
    element('circle', { cx: x, cy: y, r: size(7), fill: 'none', stroke: '#61758b', 'stroke-opacity': '.6', 'stroke-width': size(1.5), 'data-design-context-reference': '' }, layer);
  }
  for (const { point, number } of context.collisions) {
    const { x, y } = project(point);
    element('circle', { cx: x, cy: y, r: size(12), fill: 'none', stroke: 'white', 'stroke-width': size(4) }, layer);
    element('circle', { cx: x, cy: y, r: size(12), fill: 'none', stroke: '#e33939', 'stroke-width': size(2), 'data-design-context-collision': number }, layer);
    const label = element('text', { x: x + size(15), y: y - size(10), fill: '#b92020', 'font-size': size(14), 'font-weight': 700, stroke: 'white', 'stroke-width': size(3), 'paint-order': 'stroke' }, layer);
    label.textContent = String(number);
  }
  return layer;
}

import { segmentDistance } from '../../blocks/tab-nut-geometry.js';

const EPS = 1e-7;
const add = (a, b, scale = 1) => ({ x: a.x + scale * b.x, y: a.y + scale * b.y });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const cross = (a, b) => a.x * b.y - a.y * b.x;
const vector = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
const length = (v) => Math.hypot(v.x, v.y);
const unit = (a, b) => {
    const v = vector(a, b);
    const d = length(v);
    return { x: v.x / d, y: v.y / d };
};
const fail = error => ({ ok: false, error });
const fmt = n => Number(n.toFixed(3));
const segments = poly => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);

function intersects(a, b, c, d) {
    const v = vector(a, b);
    const w = vector(c, d);
    const z = vector(a, c);
    const den = cross(v, w);
    if (Math.abs(den) <= EPS) {
        if (Math.abs(cross(v, z)) > EPS) return false;
        const k = dot(v, v);
        const t = dot(z, v) / k;
        const u = dot(vector(a, d), v) / k;
        return Math.max(0, Math.min(t, u)) <= Math.min(1, Math.max(t, u)) + EPS;
    }
    const t = cross(z, w) / den;
    const u = cross(z, v) / den;
    return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS;
}

function separation(a, b, c, d) {
    if (intersects(a, b, c, d)) return 0;
    return Math.min(segmentDistance(a, c, d), segmentDistance(b, c, d),
        segmentDistance(c, a, b), segmentDistance(d, a, b));
}

function simple(poly) {
    const edges = segments(poly);
    return edges.every(([a, b], i) => edges.every(([c, d], j) =>
        j <= i + 1 || (i === 0 && j === edges.length - 1) || !intersects(a, b, c, d)));
}

function normalOutline(outline) {
    if (!Array.isArray(outline) || outline.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
    let poly = outline.map(({ x, y }) => ({ x, y }));
    poly = poly.filter((p, i) => length(vector(poly[(i + poly.length - 1) % poly.length], p)) > EPS);
    if (poly.length < 4) return null;
    const edges = segments(poly);
    if (edges.some(([a, b]) => Math.abs(a.x - b.x) > EPS && Math.abs(a.y - b.y) > EPS)) return null;
    poly = poly.filter((p, i) => {
        const u = unit(poly[(i + poly.length - 1) % poly.length], p);
        const v = unit(p, poly[(i + 1) % poly.length]);
        return dot(u, v) < 1 - EPS;
    });
    if (poly.length < 4 || !simple(poly)) return null;
    const area = segments(poly).reduce((sum, [a, b]) => sum + cross(a, b), 0);
    if (Math.abs(area) <= EPS) return null;
    return area > 0 ? poly : poly.reverse();
}

// Corner relief joins the original sides through the straight capsule sides and semicircle.
// CNC_ONLINE uses the actual cutter centre excursion, not an offset of this sampled arc.
function reliefArc(center, start, end, radius) {
    const from = Math.atan2(start.y - center.y, start.x - center.x);
    const to = Math.atan2(end.y - center.y, end.x - center.x);
    const sweep = ((from - to) + 2 * Math.PI) % (2 * Math.PI);
    const steps = Math.ceil(sweep / (Math.PI / 36));
    const points = [start];
    for (let i = 1; i < steps; i++) {
        const angle = from - sweep * i / steps;
        points.push(add(center, { x: Math.cos(angle), y: Math.sin(angle) }, radius));
    }
    points.push(end);
    return points;
}

// Determine where the swept capsule leaves and rejoins the nominal corner.
// The sampled curve is a reference outline. The cutter follows a straight excursion.
function cornerRelief(p, corner, before, after, radius) {
    const along = unit(corner.offset, corner.relief);
    const tangent = { x: -along.y, y: along.x };
    const begin = add(corner.relief, tangent, radius);
    const finish = add(corner.relief, tangent, -radius);
    const capsule = [add(corner.offset, tangent, radius),
        ...reliefArc(corner.relief, begin, finish, radius),
        add(corner.offset, tangent, -radius)];
    const depth = (q, normal) => dot(vector(p, q), normal);
    const inStock = q => Math.min(depth(q, before), depth(q, after)) < -EPS;
    const first = capsule.findIndex(inStock);
    const last = capsule.findLastIndex(inStock);
    const edgeHit = (a, b, normal) => {
        const da = depth(a, normal);
        return add(a, vector(a, b), da / (da - depth(b, normal)));
    };
    const start = edgeHit(capsule[first - 1], capsule[first], before);
    const end = edgeHit(capsule[last], capsule[last + 1], after);
    return {start, end, points: [start, ...capsule.slice(first, last + 1), end]};
}

export function fingerCut(outline, diameter, {narrowSeatMm=0}={}) {
    if (!Number.isFinite(diameter) || diameter <= EPS) return fail('刀徑必須為正數');
    const poly = normalOutline(outline);
    if (!poly) return fail('指接輪廓必須為單一正交閉合輪廓');
    const radius = diameter / 2;
    const n = poly.length;
    const edges = segments(poly);
    const dirs = edges.map(([a, b]) => unit(a, b));
    const normals = dirs.map(u => ({ x: u.y, y: -u.x }));
    const trim = radius * Math.SQRT2;
    const corners = poly.map((p, i) => {
        const prev = (i + n - 1) % n;
        const concave = cross(dirs[prev], dirs[i]) < 0;
        const diagonal = add(normals[prev], normals[i]);
        return {
            offset: add(p, diagonal, radius),
            relief: concave ? add(p, diagonal, radius / 2) : null,
            start: concave ? add(p, dirs[prev], -trim) : p,
            end: concave ? add(p, dirs[i], trim) : p,
        };
    });

    if (narrowSeatMm > 0) {
        for (let i=0; i<n; i++) {
            const j=(i+1)%n;
            const size=length(vector(poly[i],poly[j]));
            if (!corners[i].relief || !corners[j].relief || Math.abs(size-narrowSeatMm)>0.001 ||
                size>=2*trim || size<=diameter) continue;
            const before=(i+n-1)%n;
            for (const k of [i,j]) {
                const c=corners[k];
                const other=k===i?before:j;
                const neighbor=length(vector(...edges[other]));
                // Angle the short lip's excursion away from its bottom edge.
                const shortLip=neighbor<2.1*radius;
                c.relief=add(add(poly[k], normals[i], (shortLip ? 0.7 : 0.96)*radius),
                    normals[other], (shortLip ? 0.6 : 0.2)*radius);
                const ref=cornerRelief(poly[k],c,normals[(k+n-1)%n],normals[k],radius);
                c.start=ref.start;
                c.end=ref.end;
                c.reference=ref.points;
            }
        }
    }

    let minWeb = Infinity;
    const cutOutline = [];
    const path = [];
    for (let i = 0; i < n; i++) {
        const prev = (i + n - 1) % n;
        const next = (i + 1) % n;
        const corner = corners[i];
        const following = corners[next];
        const edgeLeft = dot(vector(corner.end, following.start), dirs[i]);
        if (edgeLeft <= EPS) return fail(`邊 ${i + 1} 的避空切穿留料（剩餘 ${fmt(edgeLeft)} mm；刀徑 ${diameter} mm）`);
        minWeb = Math.min(minWeb, edgeLeft);

        const delta = dot(vector(corner.offset, following.offset), dirs[i]);
        if (delta <= EPS) return fail(`邊 ${i + 1} 刀心不可達（刀徑 ${diameter} mm）`);
        for (const [a, b] of edges) {
            if (separation(corner.offset, following.offset, a, b) < radius - EPS) {
                return fail(`邊 ${i + 1} 刀徑 ${diameter} mm 掃掠侵入板件`);
            }
        }
        path.push(corner.offset);
        if (!corner.relief) {
            cutOutline.push(poly[i]);
            continue;
        }
        // All nonincident sides must remain untouched during the continuous excursion.
        // Test the complete centre segment, which represents the capsule swept by the cutter.
        for (let j = 0; j < n; j++) {
            if (j === i || j === prev) continue;
            const clearance = separation(corner.offset, corner.relief, ...edges[j]) - radius;
            if (clearance <= EPS) return fail(`角 ${i + 1} 避空切穿邊 ${j + 1}（剩餘 ${fmt(clearance)} mm；刀徑 ${diameter} mm）`);
            minWeb = Math.min(minWeb, clearance);
        }
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1 || !corners[j].relief) continue;
            const clearance = length(vector(corner.relief, corners[j].relief)) - diameter;
            if (clearance <= EPS) return fail(`角 ${i + 1} 與 ${j + 1} 的避空重疊（刀徑 ${diameter} mm）`);
            minWeb = Math.min(minWeb, clearance);
        }
        const tangent = add(normals[i], normals[prev], -1);
        const tangentStart = add(corner.relief, tangent, radius / Math.SQRT2);
        const tangentEnd = add(corner.relief, tangent, -radius / Math.SQRT2);
        if (corner.reference) cutOutline.push(...corner.reference);
        else cutOutline.push(corner.start,
            ...reliefArc(corner.relief, tangentStart, tangentEnd, radius), corner.end);
        path.push(corner.relief, corner.offset);
    }
    if (!simple(cutOutline)) return fail(`避空輪廓交叉（刀徑 ${diameter} mm）`);
    return { ok: true, outline: cutOutline, path, minWeb };
}

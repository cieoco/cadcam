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
    // A slot exactly one tool wide leaves a zero-length pass: treat it as a point.
    if (length(vector(a, b)) <= EPS) return length(vector(c, d)) <= EPS ? length(vector(a, c)) : segmentDistance(a, c, d);
    if (length(vector(c, d)) <= EPS) return segmentDistance(c, a, b);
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

// slots (panel-cut.js): a slot bottom too short for two corner reliefs is cut by driving
// the tool centre onto the bottom line, deepening that bottom by one radius.
export function fingerCut(outline, diameter, slots = false) {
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

    // slot[i]: the bottom edge index shared by the two concave corners.
    const slot = [];
    if (slots) for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const width = length(vector(poly[i], poly[next]));
        if (!corners[i].relief || !corners[next].relief || width > diameter * Math.SQRT2 + EPS) continue;
        if (width < diameter - EPS) return fail(`槽寬 ${fmt(width)} mm 小於刀徑 ${diameter} mm，差 ${fmt(diameter - width)} mm。可選較小刀具或雷射切割。`);
        if (slot[i] !== undefined || slot[next] !== undefined) return fail(`邊 ${i + 1} 的槽形相連，刀徑 ${diameter} mm 無法加工`);
        slot[i] = slot[next] = i;
        for (const [j, along] of [[i, radius], [next, -radius]]) {
            corners[j] = { offset: add(poly[j], dirs[i], along), relief: null, start: poly[j], end: poly[j] };
        }
        // Exactly one tool wide: share the point so no rounding-sized segment is left.
        if (width <= diameter + EPS) corners[next].offset = corners[i].offset;
    }

    // Tool excursions beyond the nominal outline, checked against each other across thin webs.
    const digs = [];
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

        const bottom = slot[i] === i;
        const delta = dot(vector(corner.offset, following.offset), dirs[i]);
        if (delta <= EPS && !bottom) return fail(`邊 ${i + 1} 刀心不可達（刀徑 ${diameter} mm）`);
        if (bottom) {
            for (let j = 0; j < n; j++) {
                if (j === i || j === prev || j === next) continue;
                const clearance = separation(corner.offset, following.offset, ...edges[j]) - radius;
                if (clearance <= EPS) return fail(`邊 ${i + 1} 槽底加深後切穿邊 ${j + 1}（剩餘 ${fmt(clearance)} mm；刀徑 ${diameter} mm）`);
                minWeb = Math.min(minWeb, clearance);
            }
            digs.push({ a: corner.offset, b: following.offset, at: [i, next], slot: true });
        } else for (const [j, [a, b]] of edges.entries()) {
            // Side passes of a slot end on its bottom line by design.
            if (j === slot[i] || j === slot[next]) continue;
            if (separation(corner.offset, following.offset, a, b) < radius - EPS) {
                return fail(`邊 ${i + 1} 刀徑 ${diameter} mm 掃掠侵入板件`);
            }
        }
        path.push(corner.offset);
        if (slot[i] !== undefined) {
            const deep = add(corner.offset, normals[slot[i]], -radius);
            cutOutline.push(...(bottom
                ? reliefArc(corner.offset, poly[i], deep, radius)
                : reliefArc(corner.offset, deep, poly[i], radius)));
            continue;
        }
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
        digs.push({ a: corner.offset, b: corner.relief, at: [i] });
        const tangent = add(normals[i], normals[prev], -1);
        const tangentStart = add(corner.relief, tangent, radius / Math.SQRT2);
        const tangentEnd = add(corner.relief, tangent, -radius / Math.SQRT2);
        cutOutline.push(corner.start,
            ...reliefArc(corner.relief, tangentStart, tangentEnd, radius), corner.end);
        path.push(corner.relief, corner.offset);
    }
    for (const s of digs.filter(d => d.slot)) for (const d of digs) {
        if (d === s || d.at.some(i => s.at.some(j => [0, 1, n - 1].includes(Math.abs(i - j))))) continue;
        const clearance = separation(s.a, s.b, d.a, d.b) - diameter;
        if (clearance <= EPS) return fail(`角 ${s.at[0] + 1} 與 ${d.at[0] + 1} 的加工重疊（刀徑 ${diameter} mm）`);
        minWeb = Math.min(minWeb, clearance);
    }
    // A slot exactly one tool wide repeats its centre and bottom points.
    const distinct = ring => ring.filter((p, i) => !i || length(vector(ring[i - 1], p)) > EPS);
    if (slots) { cutOutline.splice(0, cutOutline.length, ...distinct(cutOutline)); path.splice(0, path.length, ...distinct(path)); }
    if (!simple(cutOutline)) return fail(`避空輪廓交叉（刀徑 ${diameter} mm）`);
    return { ok: true, outline: cutOutline, path, minWeb };
}

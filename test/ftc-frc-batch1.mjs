// FTC／FRC 第 1 批範例驗收（docs/SDD-FTC-FRC-COVERAGE.md 第 3 節）。
// 驗收量一律由求解出的 3D 零件幾何量出；不以配方常數自證。下一包的範例在 CASES 追加一筆即可。
// 跑法：node test/ftc-frc-batch1.mjs
import { readFileSync } from 'node:fs';
import { check, report } from './_harness.mjs';
import { buildRecipe, loadWork, checkWork, saveWork } from '../tools/blocks-agent-api.mjs';
import { faceCandidateModel } from '../js/blocks/face-candidate.js';
import { motorCollisionParts } from '../js/blocks3d/motor-collision.js';
import { normalizeSnapshot, toSnapshot } from '../js/blocks/schema.js';
import { prepareMotorParts, readStoredProject } from '../js/blocks/project-envelope.js';
import { resizeStandardBlank } from '../js/blocks/standard-blank.js';
import '../js/blocks/arm-blank.js';
import { encodeSnapshot, decodeShareString } from '../js/share-codec.js';
import { Matrix4, Vector3 } from '../js/vendor/three.module.js';
import { exampleTask } from '../js/blocks/example-catalog.js';

const BALL = 76;
const clone = v => structuredClone(v);
const fmt = n => Number(n).toFixed(1);
const span = (lo, hi, n = 13) => Array.from({ length: n }, (_, i) => lo + (hi - lo) * i / (n - 1));

/** 在指定舵機角度求解，回傳以名稱取零件世界座標頂點的查詢器。 */
function scene(work, angles) {
  const motorAngles = angles;
  const s = faceCandidateModel({ work: {
    comps: work.comps, modules: work.modules, topo: { params: work.params, assemblyMembers: work.assemblyMembers }, params: work.params,
    fabrication: work.fabrication, exportSettings: work.fabrication.export, stockMm: 3, joint: work.fabrication.joint
  } }, { theta: 0, motorAngles });
  if (!s.solveValidity.valid) return null;
  const parts = [...s.model.materialParts, ...(s.model.collisionParts || []), ...motorCollisionParts(s.model, work.fabrication)];
  const vertices = p => {
    const m = new Matrix4().fromArray(p.pose.matrix);
    return (p.geometry.outlines || []).flatMap(o => o.flatMap(q => [0, p.geometry.thicknessMm]
      .map(z => new Vector3(q.x ?? q[0], q.y ?? q[1], z).applyMatrix4(m))));
  };
  const named = name => {
    const ids = new Set(work.comps.filter(c => c.name === name).map(c => c.id));
    return parts.filter(p => ids.has(String(p.partId).split('/')[0])).flatMap(vertices);
  };
  return { named, all: () => parts.flatMap(vertices), connections: () => parts.filter(p => String(p.partId).startsWith('connection:')).flatMap(vertices) };
}
const lo = (pts, k) => Math.min(...pts.map(p => p[k]));
const hi = (pts, k) => Math.max(...pts.map(p => p[k]));
const mid = (pts, k) => (lo(pts, k) + hi(pts, k)) / 2;
const part = (work, name) => work.comps.find(c => c.name === name);

/** 用編輯器同一個函式改孔數，回傳新作品。 */
function resized(work, name, axis, value) {
  const next = clone(work), i = next.comps.findIndex(c => c.name === name);
  const plan = resizeStandardBlank(next.comps[i], next.params, axis, value, { comps: next.comps, modules: next.modules });
  if (!plan.ok || plan.follow?.length) throw Error(plan.message || '改尺寸會牽動其他零件');
  next.comps[i] = plan.comp;
  Object.assign(next.params, plan.params);
  return next;
}

async function built(id, mutate) {
  const recipe = clone((await import(`../recipes/${id}.mjs`)).default);
  mutate(recipe);
  const r = await buildRecipe({ recipe, check: false });
  if (!r.ok) throw Error(r.message);
  return openPayload(saveWork({ workId: r.workId }).payload);
}
async function openPayload(raw) {
  const data = clone(raw);
  await prepareMotorParts(data);
  return normalizeSnapshot(readStoredProject(data));
}

/** 俯視轉盤：以轉軸為中心，把超過臂端圓心半徑的外形點分成各臂端，回傳方向與相鄰臂端淨距。 */
function armTips(pts, center) {
  const far = Math.max(...pts.map(p => Math.hypot(p.x - center.x, p.y - center.y)));
  const caps = pts.map(p => ({ x: p.x, y: p.y, r: Math.hypot(p.x - center.x, p.y - center.y), a: Math.atan2(p.y - center.y, p.x - center.x) * 180 / Math.PI }))
    .filter(p => p.r > far - 6.5).sort((a, b) => a.a - b.a);
  const groups = [[caps[0]]];
  for (const p of caps.slice(1)) (p.a - groups.at(-1).at(-1).a > 20 ? groups.push([p]) : groups.at(-1).push(p));
  if (groups.length > 1 && caps[0].a + 360 - caps.at(-1).a <= 20) groups[0].push(...groups.pop());
  const angles = groups.map(g => Math.atan2(g.reduce((s, p) => s + Math.sin(p.a * Math.PI / 180), 0), g.reduce((s, p) => s + Math.cos(p.a * Math.PI / 180), 0)) * 180 / Math.PI);
  // 臂端半寬＝端部外形離臂軸最遠的距離；端圓心半徑＝最遠點扣掉半寬；淨距＝兩端圓心距扣掉兩個半寬。
  const half = Math.max(...groups.flatMap((g, i) => g.map(p => Math.abs(p.r * Math.sin((p.a - angles[i]) * Math.PI / 180)))));
  const tips = angles.map(a => ({ x: (far - half) * Math.cos(a * Math.PI / 180), y: (far - half) * Math.sin(a * Math.PI / 180) }));
  const clear = Math.min(...tips.map((p, i) => Math.hypot(p.x - tips[(i + 1) % tips.length].x, p.y - tips[(i + 1) % tips.length].y))) - 2 * half;
  return { count: groups.length, clear, angles };
}

const CASES = [
  {
    id: 'linkage-roller-intake', task: 'collect', servo: [-45, 45], extraMotors: ['2'], pieces: 6, motors: 2,
    async run({ work, poses }) {
      const WHEEL = '進料滾輪（TT 輪子代替滾筒）';
      const rows = poses.map(({ angle, at }) => {
        const wheel = at.named(WHEEL);
        const table = Math.min(lo(at.named('固定式桌面底座'), 'z'), lo(at.connections(), 'z'));
        return { angle, x: mid(wheel, 'x'), axis: mid(wheel, 'z') - table, bottom: lo(wheel, 'z') - table, edge: hi(at.named('固定式桌面底座'), 'x') };
      });
      const stow = rows.reduce((a, b) => b.x < a.x ? b : a), out = rows.reduce((a, b) => b.x > a.x ? b : a);
      check('收放滾輪：水平伸出量至少 64 mm', out.x - stow.x >= 64, `${fmt(out.x - stow.x)} mm`);
      check('收放滾輪：收起時軸在車內、放下時軸在車外', stow.x < stow.edge && out.x > out.edge, `收 ${fmt(stow.x)}／放 ${fmt(out.x)}／邊緣 ${fmt(out.edge)}`);
      check('收放滾輪：放下時軸心離桌面低於球徑', out.axis < BALL, `${fmt(out.axis)} mm`);
      check('收放滾輪：全行程輪子不碰桌面', rows.every(r => r.bottom > 0), `最低 ${fmt(Math.min(...rows.map(r => r.bottom)))} mm`);
      const broken = clone(work), rod = part(broken, '收放連桿（32 mm）');
      broken.params[rod.lenParam] = 88;
      const r = await checkWork({ workId: (await loadWork({ json: toSnapshot(broken.comps, broken, broken.counter, broken) })).workId, checkExport: false, checkMaterial: false });
      check('反例：連桿改 88 mm 後無法閉合，行程檢查失敗', !r.ok && r.issues.some(i => i.area === 'motion'), r.issues.find(i => i.area === 'motion')?.message || '');
      const small = clone(work);
      part(small, WHEEL).diameterMm = 48;
      const at = scene(small, { 1: out.angle, 2: 0 });
      const table = Math.min(lo(at.named('固定式桌面底座'), 'z'), lo(at.connections(), 'z'));
      check('試改：輪徑 48 mm，放下時輪底升高約 8.5 mm、軸心不動', Math.abs(lo(at.named(WHEEL), 'z') - table - out.bottom - 8.5) < 0.2 && Math.abs(mid(at.named(WHEEL), 'z') - table - out.axis) < 0.2, `${fmt(out.bottom)} → ${fmt(lo(at.named(WHEEL), 'z') - table)} mm`);
    }
  },
  {
    id: 'ball-indexer', task: 'store', servo: [-60, 60], pieces: 5, motors: 1,
    async run({ work, at }) {
      const measure = (w, angle) => {
        const s = scene(w, { 1: angle }), hub = s.named('分球盤轂板');
        return armTips(s.named('三臂分球轉盤'), { x: mid(hub, 'x'), y: mid(hub, 'y') });
      };
      const stops = [-60, 0, 60].map(a => measure(work, a));
      const turn = (a, b) => { const d = b.angles.map(x => ((x - a.angles[0]) % 120 + 120) % 120); return Math.min(...d, ...d.map(v => 120 - v)); };
      // 三臂每 120° 重複一次；用每 15° 取樣展開累計全程轉角。
      let total = 0, prev = measure(work, -60).angles[0];
      for (const a of span(-60, 60, 9).slice(1)) {
        const now = measure(work, a).angles[0];
        total += ((now - prev) % 120 + 180) % 120 - 60;
        prev = now;
      }
      check('分球盤：三支臂', stops.every(s => s.count === 3));
      check('分球盤：停位間隔 60°、全程 120°', Math.abs(turn(stops[0], stops[1]) - 60) < 0.5 && Math.abs(turn(stops[1], stops[2]) - 60) < 0.5 && Math.abs(Math.abs(total) - 120) < 0.5,
        `${fmt(turn(stops[0], stops[1]))}° + ${fmt(turn(stops[1], stops[2]))}°，累計 ${fmt(Math.abs(total))}°`);
      const clear = Math.min(...span(-60, 60, 9).map(a => measure(work, a).clear));
      check('分球盤：相鄰臂端淨距容得下 76 mm', clear >= BALL, `${fmt(clear)} mm`);
      const trySmall = resized(resized(resized(work, '三臂分球轉盤', 'arm0', 6), '三臂分球轉盤', 'arm1', 6), '三臂分球轉盤', 'arm2', 6);
      check('試改／反例：三臂改 6 孔後淨距約 70 mm，容不下球', Math.abs(measure(trySmall, 0).clear - 70) < 1.5, `${fmt(measure(trySmall, 0).clear)} mm`);
      const four = await built('ball-indexer', r => r.designs.分球盤.parts.find(p => p.id === '三臂').arms.forEach((arm, i) => { arm.angleDeg = i * 90; }));
      check('反例：臂距縮到 90°（四臂間距）淨距小於 76 mm', measure(four, 0).clear < BALL, `${fmt(measure(four, 0).clear)} mm`);
    }
  },
  {
    id: 'escapement-gate', task: 'release', servo: [-36, 36], pieces: 5, motors: 1,
    async run({ work }) {
      const BLOCK = 40.5; // 指底低於球心高度附近才算擋在球道；抬到 76 mm 以上才算放行。
      const read = (w, angle) => {
        const s = scene(w, { 1: angle }), floor = hi(s.named('球道底板'), 'z');
        const L = s.named('左側擋球指'), R = s.named('右側擋球指');
        let gap = Infinity;
        for (const p of L) for (const q of R) gap = Math.min(gap, Math.hypot(p.x - q.x, p.z - q.z));
        return { left: lo(L, 'z') - floor, right: lo(R, 'z') - floor, gap, lane: lo(s.named('放行閘側板'), 'y') - lo(s.named('球道底板'), 'y') };
      };
      const rows = span(-36, 36, 25).map(a => read(work, a));
      const worst = Math.max(...rows.map(r => Math.min(r.left, r.right)));
      check('放行閘：任一角度至少一指擋在球道', worst <= BLOCK, `兩指指底較低者最高 ${fmt(worst)} mm`);
      check('放行閘：兩端各有一指抬到 76 mm 以上', Math.max(rows[0].left, rows[0].right) >= BALL && Math.max(rows.at(-1).left, rows.at(-1).right) >= BALL && (rows[0].left > rows[0].right) !== (rows.at(-1).left > rows.at(-1).right),
        `${fmt(rows[0].left)}/${fmt(rows[0].right)}，${fmt(rows.at(-1).left)}/${fmt(rows.at(-1).right)} mm`);
      check('放行閘：兩指淨距容得下 76 mm 球', Math.min(...rows.map(r => r.gap)) >= BALL, `${fmt(Math.min(...rows.map(r => r.gap)))} mm`);
      check('放行閘：側板前方球道深度至少 76 mm、指尖不穿底板', rows[0].lane >= BALL && rows.every(r => r.left > 0 && r.right > 0), `${fmt(rows[0].lane)} mm`);
      const narrow = await built('escapement-gate', r => {
        const d = r.designs.閘門側板;
        Object.assign(d.parts.find(p => p.id === '搖臂'), { cols: 9, origin: { x: 40, y: 88 } });
        d.parts.find(p => p.id === '左指').origin.x = 40;
        d.parts.find(p => p.id === '右指').origin.x = 104;
        d.motors[0].driveEnd = [5, 2];
        for (const pin of d.pins) if (pin[1][0] === 13) pin[1] = [9, pin[1][1]];
      });
      check('反例：指距縮短後兩指淨距小於球徑', read(narrow, 0).gap < BALL, `${fmt(read(narrow, 0).gap)} mm`);
      const short = resized(resized(work, '左側擋球指', 'g', 24), '右側擋球指', 'g', 24);
      const both = read(short, 0);
      check('反例：指長縮到 4 孔，中間位置兩指同時離開球道', both.left >= BALL && both.right >= BALL, `${fmt(both.left)}/${fmt(both.right)} mm`);
      const seven = read(resized(resized(work, '左側擋球指', 'g', 48), '右側擋球指', 'g', 48), 0), now = read(work, 0);
      check('試改：兩指改 7 孔，中間指底由約 40 升到約 56 mm', Math.abs(now.left - 40) < 1 && Math.abs(seven.left - 56) < 1 && Math.abs(seven.right - 56) < 1, `${fmt(now.left)} → ${fmt(seven.left)} mm`);
    }
  },
  {
    id: 'flip-transfer', task: 'transfer', servo: [-80, 80], pieces: 7, motors: 1,
    async run({ work, poses }) {
      const read = at => {
        const tray = at.named('托座底板'), tower = at.named('翻轉塔後側板'), base = at.named('固定式桌面底座');
        return { x: mid(tray, 'x') - mid(tower, 'x'), z: mid(tray, 'z') - hi(base, 'z') };
      };
      const first = read(poses[0].at), last = read(poses.at(-1).at);
      // 轉角由托座底板同一頂點對樞軸（左右兩端與最高點求出的圓心）的方向量出。
      const top = read(scene(work, { 1: 0 })), r = ((first.x ** 2) + (top.z - first.z) ** 2) / (2 * (top.z - first.z));
      const dir = q => Math.atan2(q.x, q.z - (top.z - r)) * 180 / Math.PI;
      const turn = Math.abs(dir(first) - dir(last));
      check('交接臂：轉角至少 150°', turn >= 150, `${fmt(turn)}°`);
      check('交接臂：兩端左右對稱、離底板同高（誤差小於 2 mm）', first.x * last.x < 0 && Math.abs(first.x + last.x) < 2 && Math.abs(first.z - last.z) < 2, `x ${fmt(first.x)}/${fmt(last.x)}，高 ${fmt(first.z)}/${fmt(last.z)} mm`);
      const stops = work.comps.filter(c => c.name === '托座擋片'), up = scene(work, { 1: 0 });
      const xs = up.named('托座擋片').map(p => p.x).sort((m, n) => m - n), center = mid(up.named('托座底板'), 'x');
      const gap = Math.min(...xs.filter(x => x > center)) - Math.max(...xs.filter(x => x < center));
      check('交接臂：兩片擋片間淨距容得下 76 mm', stops.length === 2 && gap >= BALL, `${fmt(gap)} mm`);
      const sixty = read(scene(work, { 1: 60 }));
      check('試改：終角 60° 時左側停得較高、兩邊不對稱', sixty.z - first.z > 10 && Math.abs(Math.abs(sixty.x) - Math.abs(first.x)) > 2, `高 ${fmt(first.z)} → ${fmt(sixty.z)} mm`);
      let blocked = '';
      try {
        const low = await built('flip-transfer', x => {
          const d = x.designs.翻轉塔, tower = d.parts.find(q => q.id === '塔板'), arm = d.parts.find(q => q.id === '臂');
          x.designs.固定底座.parts[0].cols = 27; tower.manufacturedHoles = []; x.axles = {}; tower.rows = 6; arm.origin.y -= 40; d.motors[0].hole = [7, 5];
          delete x.designs.前側板;
          x.assembly = x.assembly.filter(q => q.place !== '前側板' && q.mate !== '前側座');
        });
        const r2 = await checkWork({ workId: (await loadWork({ json: toSnapshot(low.comps, low, low.counter, low) })).workId, checkExport: false, sampleAngles: span(-80, 80) });
        blocked = r2.material.status;
      } catch (e) { blocked = e.message; }
      check('反例：塔高降 40 mm 且底座延伸到托座下方時互撞', blocked === 'fail', blocked);
    }
  },
  {
    id: 'gear-turret', task: 'aim', servo: [-80, 80], pieces: 6, motors: 1,
    async run({ work, poses }) {
      const turnOf = name => {
        const c0 = poses[0].at.named(name), n = c0.length, center = at => { const v = at.named(name); return { x: v.reduce((q, p) => q + p.x, 0) / n, y: v.reduce((q, p) => q + p.y, 0) / n }; };
        const far = c0.reduce((best, p, i) => { const c = center(poses[0].at), d = Math.hypot(p.x - c.x, p.y - c.y); return d > best.d ? { d, i } : best; }, { d: 0, i: 0 }).i;
        let total = 0, prev = null;
        for (const { at } of poses) {
          const c = center(at), p = at.named(name)[far], a = Math.atan2(p.y - c.y, p.x - c.x) * 180 / Math.PI;
          if (prev !== null) total += ((a - prev) % 360 + 540) % 360 - 180;
          prev = a;
        }
        return { total, center: center(poses[0].at) };
      };
      const small = turnOf('12 齒主動小齒輪'), big = turnOf('24 齒轉台大齒輪'), deck = turnOf('上層轉台板');
      check('轉台：減速比至少 2:1，方向相反', Math.abs(small.total / big.total) >= 1.999 && small.total * big.total < 0, `小輪 ${fmt(small.total)}°／大輪 ${fmt(big.total)}°`);
      check('轉台：上層板跟大齒輪同轉，全程 80°', Math.abs(deck.total - big.total) < 0.1 && Math.abs(Math.abs(deck.total) - 80) < 0.5, `${fmt(deck.total)}°`);
      const distance = Math.hypot(small.center.x - big.center.x, small.center.y - big.center.y);
      check('轉台：中心距等於兩節圓半徑和 72 mm', Math.abs(distance - 72) < 0.3, `${fmt(distance)} mm`);
      check('轉台：上層板至少 4 個安裝孔', (c => [c.p1, c.p2, c.p3, ...c.holes].filter(h => h.manufactured).length >= 4)(part(work, '上層轉台板')));
      let bad = '';
      try { await built('gear-turret', x => { x.designs.轉台座.parts.find(q => q.id === '大輪').teeth = 30; }); bad = '竟然建立成功'; } catch (e) { bad = e.message; }
      check('反例：中心距不變、大輪改 30 齒，不能嚙合', bad !== '竟然建立成功', bad);
    }
  },
  {
    id: 'flywheel-hood', task: 'launch', servo: [0, 28], extraMotors: ['2'], pieces: 6, motors: 2,
    async run({ work }) {
      // 導板下表面由四個下緣頂點定出平面，再量到輪心的垂直距離。
      const read = (w, angle) => {
        const s = scene(w, { 1: 0, 2: angle }), wheel = s.named('發射飛輪'), hood = s.named('仰角導板');
        const c = { x: mid(wheel, 'x'), z: mid(wheel, 'z') }, R = (hi(wheel, 'z') - lo(wheel, 'z')) / 2;
        let u = null, best = 0;
        for (const p of hood) for (const q of hood) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (Math.abs(p.y - q.y) < 1 && d > best) { best = d; u = { p, q }; } }
        // 取板長方向：所有頂點沿此方向法線的展開應等於板厚 3 mm。
        let dir = null;
        for (let t = -1; t <= 45; t += 0.05) { const n = { x: -Math.sin(t * Math.PI / 180), z: Math.cos(t * Math.PI / 180) }, v = hood.map(p => p.x * n.x + p.z * n.z), w2 = Math.max(...v) - Math.min(...v); if (!dir || w2 < dir.w) dir = { t, w: w2, low: Math.min(...v), n }; }
        const distance = dir.low - (c.x * dir.n.x + c.z * dir.n.z);
        return { tilt: dir.t, gap: distance - R, thick: dir.w, s, wheel, hood };
      };
      const rows = span(0, 28, 9).map(a => read(work, a));
      check('發射座：導板仰角變化至少 25°', rows.at(-1).tilt - rows[0].tilt >= 25 && rows.every(q => Math.abs(q.thick - 3) < 0.1), `${fmt(rows[0].tilt)}° → ${fmt(rows.at(-1).tilt)}°`);
      const squeeze = rows.map(q => BALL - q.gap);
      check('發射座：全程壓縮量 4 到 12 mm', Math.min(...squeeze) >= 4 && Math.max(...squeeze) <= 12, `${fmt(Math.min(...squeeze))}～${fmt(Math.max(...squeeze))} mm`);
      const s0 = rows[0], ballY = mid(s0.wheel, 'y'), top = hi(s0.wheel, 'z'), low = s0.s.named('飛輪座板'), servo = [...s0.s.named('導板舵機座板'), ...s0.s.named('導板舵臂')];
      check('發射座：球道側面容得下 76 mm 球', hi(low, 'z') < top && lo(servo, 'y') - ballY >= BALL / 2 && lo(s0.hood, 'y') <= ballY && hi(s0.hood, 'y') >= ballY, `側向 ${fmt(lo(servo, 'y') - ballY)} mm，需 38`);
      const spin = [0, 90].map(a => scene(work, { 1: a, 2: 0 }).named('發射飛輪'));
      check('發射座：TT 帶飛輪轉動', Math.abs(mid(spin[0], 'x') - mid(spin[1], 'x')) < 0.5 && spin[0].some((p, i) => Math.hypot(p.x - spin[1][i].x, p.z - spin[1][i].z) > 20));
      const big = clone(work); part(big, '發射飛輪').diameterMm = 80;
      check('試改：輪徑 80 mm，間隙小約 7.5 mm', Math.abs(s0.gap - read(big, 0).gap - 7.5) < 0.3, `${fmt(s0.gap)} → ${fmt(read(big, 0).gap)} mm`);
      const tiny = clone(work); part(tiny, '發射飛輪').diameterMm = 48;
      check('反例：輪徑 48 mm 時間隙大於球徑，壓不到球', read(tiny, 0).gap > BALL, `${fmt(read(tiny, 0).gap)} mm`);
    }
  }
];

const index = JSON.parse(readFileSync('examples/index.json', 'utf8'));
for (const item of CASES) {
  const entry = index.examples.find(e => e.id === item.id);
  check(`${item.id}：目錄條目分在「${item.task}」且說明不超過 120 字`, !!entry && exampleTask(entry) === item.task && [...entry.note].length <= 120, entry ? `${[...entry.note].length} 字` : '缺條目');
  if (!entry) continue;
  const raw = JSON.parse(readFileSync(entry.file, 'utf8'));
  const work = await openPayload(raw);
  const angles = span(...item.servo);
  const poses = angles.map(angle => ({ angle, at: scene(work, Object.fromEntries(['1', ...(item.extraMotors || [])].map(m => [m, angle]))) }));
  check(`${item.id}：${angles.length} 個舵機角度皆可求解`, poses.every(p => p.at));
  const loaded = await loadWork({ json: clone(raw) });
  const r = await checkWork({ workId: loaded.workId, sampleAngles: angles, checkPivotHardware: true });
  check(`${item.id}：健檢通過`, r.ok, r.issues.slice(0, 3).map(i => i.message).join('；'));
  check(`${item.id}：各取樣姿態含軸端五金已檢查且無互撞`, r.material.checked && r.material.status === 'pass' && !r.material.notChecked.length && !r.material.findings.length);
  check(`${item.id}：SVG／DXF 各 ${item.pieces} 片、${item.motors} 顆馬達`, r.export.svg?.fileCount === item.pieces && r.export.dxf?.fileCount === item.pieces && r.motion.motors.length === item.motors,
    `${r.export.svg?.fileCount}/${r.export.dxf?.fileCount} 片，${r.motion.motors.length} 顆`);
  const shared = normalizeSnapshot(decodeShareString(encodeSnapshot(toSnapshot(work.comps, work, work.counter, work))));
  check(`${item.id}：分享往返不遺失零件與組立`, !!shared && shared.comps.length === work.comps.length && shared.modules.length === work.modules.length && shared.assemblyMembers.length === work.assemblyMembers.length);
  const again = normalizeSnapshot(toSnapshot(work.comps, work, work.counter, work));
  check(`${item.id}：再次正規化不變`, JSON.stringify(normalizeSnapshot(toSnapshot(again.comps, again, again.counter, again))) === JSON.stringify(again));
  await item.run({ work, poses });
}

report('ftc-frc-batch1');

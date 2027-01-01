// 直接在車上設計（docs/SDD-OWN-IN-CAR.md）：立板、拉桿、裝舵機、加末端板、改尺寸、拿掉；都要裝在車上、動作不互撞、存檔讀得回。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { motionIssue, solidsAt } from '../js/blocks/seat-rule.js';
import { addBar, addMotor, addPlate, addReduction, dropMotor, dropPart, dropReduction, isOwn, joinEnd, resizePart, safeSwing, settle, standOwn, startOwn, stepsOf, turnBar } from '../js/blocks/own-ops.js';
import { loadCheck } from '../js/blocks/load-check.js';
import { addMirror, mirrorsOf, dropMirror, pointsOf, reductionsOf } from '../js/blocks/own-ops.js';
import { addSlide, addSyringe, dropSlide, dropSyringe, resizeSyringe } from '../js/blocks/own-ops.js';
import { scanSyringe } from '../js/blocks/syringe-operations.js';

async function begin(fn, opts, chassis = 'four-wheel-box-chassis') {
  const rig = await startRobot({ chassis }); rig.robot = { ...rig.robot, slots: { ...rig.robot.slots, [fn]: [] } };
  const s = startOwn(rig.work, rig.robot, fn, opts); rig.work = s.work; rig.robot = s.robot; const built = await rig.build(), id = rig.work.modules.find(isOwn).id, plate = rig.work.comps.find(c => c.moduleId === id);
  return { rig, id, plate, built, hole: (u, v, c = plate) => actuatorHostPoints(c).find(p => p.u === u && p.v === v)?.id, mounted: r => !!r.work.modules.find(m => m.id === r.robot.slots[fn][0]).mount };
}
const text = (w, id) => stepsOf(w, id).map(q => q.name + q.size).join('→');

for (const chassis of ['four-wheel-box-chassis', 'mecanum-chassis']) {
  const { rig, id, plate, built, hole, mounted } = await begin('arm', { up: true }, chassis), before = JSON.stringify(rig.work);
  check(`${chassis}：立一片板就裝在車上`, mounted(rig) && /直立|小底座/.test(built.said.join('')), built.said.join(''));
  const bar = addBar(rig.work, id, { hostId: plate.id, holeId: hole(56, 40), holes: 14, deg: 0 }), rest = await settle(bar.work, rig.robot, 'arm', id);
  check(`${chassis}：從孔拉桿，連接的孔自動有插銷，不動原作品`, bar.ok && !rest.hit && JSON.stringify(rig.work) === before && text(bar.work, id) === '底板11 × 7 孔→桿子14 孔→插銷', text(bar.work, id));
  const end = bar.work.comps.find(c => c.id === bar.id).p2.id, tip = addPlate(bar.work, id, { hostId: bar.id, holeId: end });
  check(`${chassis}：末端加一片板，兩個插銷固定`, tip.ok && stepsOf(tip.work, id).filter(q => q.kind === 'pin').length === 3, tip.reason);
  const servo = await safeSwing(tip.work, rig.robot, 'arm', id, { nodeId: bar.pin });
  check(`${chassis}：裝舵機，外殼在板子背面，0～90 度不互撞`, servo.ok && servo.face === 'back' && servo.start === 0 && servo.end === 90 && servo.hostId === plate.id, servo.reason);
  rig.work = servo.work; rig.robot = { ...servo.robot, slots: { ...servo.robot.slots, gripper: [] } }; await rig.put('gripper', 'fused-gear-gripper'); const r = await rig.build();
  check(`${chassis}：現成夾爪裝得上自己做的手臂，存檔重開不互撞`, /夾爪已裝在手臂末端/.test(r.said.join('')) && await rig.clash(rig.reopen()) === '', r.said.join(''));
}

const a = await begin('arm', { up: true }), bar = addBar(a.rig.work, a.id, { hostId: a.plate.id, holeId: a.hole(40, 32), holes: 12, deg: 20 }), servo = await safeSwing(bar.work, a.rig.robot, 'arm', a.id, { nodeId: bar.pin }), plateOf = w => JSON.stringify(w.comps.find(c => c.id === a.plate.id));
const longer = resizePart(servo.work, a.id, bar.id, { cols: 15 }), after = await settle(longer.work, servo.robot, 'arm', a.id); check('桿子改長：插銷和舵機都還在', longer.ok && !after.hit && text(longer.work, a.id) === '底板11 × 7 孔→桿子15 孔→舵機0–90°', text(longer.work, a.id));
const wide = resizePart(servo.work, a.id, a.plate.id, { cols: 13, rows: 8 }), again = await settle(wide.work, servo.robot, 'arm', a.id, { redo: true }); check('板子改大：重新裝好，不互撞', wide.ok && !again.hit && again.moved && a.mounted(again), again.hit);
const off = dropMotor(servo.work, a.id, servo.motor); check('拿掉舵機：板子上的孔還原，桿子和插銷留著', off.ok && plateOf(off.work) === plateOf(bar.work) && text(off.work, a.id) === text(bar.work, a.id));
const gone = dropPart(servo.work, a.id, bar.id); check('拿掉桿子：舵機一起拿掉，底板留著', gone.ok && gone.gone === 1 && text(gone.work, a.id) === '底板11 × 7 孔', text(gone.work, a.id)); check('反例：底板不能單獨拿掉', !dropPart(servo.work, a.id, a.plate.id).ok);
const turned = turnBar(bar.work, a.id, bar.id, 60), tp = turned.work.comps.find(c => c.id === bar.id); check('桿子換方向；裝了舵機就不能直接轉', turned.ok && Math.abs(Math.atan2(tp.p2.y - tp.p1.y, tp.p2.x - tp.p1.x) * 180 / Math.PI - 60) < 1e-6 && !turnBar(servo.work, a.id, bar.id, 60).ok);
check('反例：沒有桿子的孔不能裝馬達；孔數超出範圍不收', !addMotor(a.rig.work, a.id, { nodeId: a.hole(40, 32) }).ok && !addBar(a.rig.work, a.id, { hostId: a.plate.id, holeId: a.hole(40, 32), holes: 1 }).ok && !startOwn(a.rig.work, a.rig.robot, 'arm', { cols: 2 }).ok && !addPlate(bar.work, a.id, { hostId: a.plate.id, holeId: a.hole(16, 16) }).ok);
const down = addBar(a.rig.work, a.id, { hostId: a.plate.id, holeId: a.hole(40, 32), holes: 12, deg: -90 }); check('反例：桿子往下插進頂板，擋下並說明', !!(await settle(down.work, a.rig.robot, 'arm', a.id)).hit);
const m = await begin('arm', { up: true }, 'mecanum-chassis'), spin = addBar(m.rig.work, m.id, { hostId: m.plate.id, holeId: m.hole(40, 32), holes: 12, deg: 20 }), tt = await safeSwing(spin.work, m.rig.robot, 'arm', m.id, { nodeId: spin.pin, type: 'tt' });
check('反例：馬達轉整圈，桿子會掃到底座，擋下', !tt.ok && /互撞/.test(tt.hit), tt.reason); const wide2 = resizePart(m.rig.work, m.id, m.plate.id, { cols: 13, rows: 8 }), seat = await settle(wide2.work, m.rig.robot, 'arm', m.id, { redo: true }); check('麥輪底盤：板子改大，小底座跟著換', !seat.hit && m.mounted(seat), seat.hit);

const l = await begin('lift', { up: true, cols: 11, rows: 9 }), up = addBar(l.rig.work, l.id, { hostId: l.plate.id, holeId: l.hole(24, 56), holes: 12, deg: 30 }), low = addBar(up.work, l.id, { hostId: l.plate.id, holeId: l.hole(24, 24), holes: 12, deg: 30 }), at = id => low.work.comps.find(c => c.id === id).p2.id;
const link = addBar(low.work, l.id, { hostId: up.id, holeId: at(up.id), holes: 5, deg: -90 }), both = joinEnd(link.work, l.id, link.id, low.id, at(low.id)), lift = await safeSwing(both.work, l.rig.robot, 'lift', l.id, { nodeId: up.pin, end: 45 });
check('平行連桿：第三根桿子兩端都接上，舵機帶得動，不互撞', both.ok && lift.ok && await motionIssue(lift.work, new Set(l.rig.robot.slots.lift)) === '', both.reason || lift.reason);
const f = await begin('arm', { up: false }), fb = addBar(f.rig.work, f.id, { hostId: f.plate.id, holeId: f.hole(40, 32), holes: 12, deg: 20 }), fs = await settle(fb.work, f.rig.robot, 'arm', f.id); check('平放的板：插銷露出來就自動墊高', !fs.hit && fs.moved && /隔柱/.test(fs.said.join('')), fs.said?.join('') || fs.hit);
check('立起來和平放只換一個標記', isOwn(standOwn(f.rig.work, f.id, true).modules.find(q => q.id === f.id)) && standOwn(f.rig.work, f.id, true).modules.find(q => q.id === f.id).source === 'own-upright');

// 齒輪減速：舵機改接 12 齒小齒輪，大齒輪和桿子一起轉。
const g = await begin('arm', { up: true, cols: 15, rows: 9 }), gb = addBar(g.rig.work, g.id, { hostId: g.plate.id, holeId: g.hole(96, 48), holes: 14, deg: 0 }), gs = await safeSwing(gb.work, g.rig.robot, 'arm', g.id, { nodeId: gb.pin }), pull = (w, r) => loadCheck(w, r, { loadG: 200 }).rows[0].need, beforeGear = JSON.stringify(gs.work);
const red = await addReduction(gs.work, g.id, { motor: gs.motor, teeth: 24 }), fit = red.ok ? await settle(red.work, gs.robot, 'arm', g.id, { redo: red.redo }) : {}; check('24 齒減速：裝得下、全行程不互撞，不動原作品', red.ok && !fit.hit && JSON.stringify(gs.work) === beforeGear, red.reason || fit.hit);
if (red.ok && !fit.hit) {
  const ratio = pull(fit.work, fit.robot) / pull(gs.work, gs.robot), swing = [-180, 0].map(a => { const m = solidsAt(fit.work, { [gs.motor]: a }).model.materialParts.find(q => q.partId === gb.id).pose.matrix; return Math.atan2(m[2], Math.hypot(m[0], m[1])) * 180 / Math.PI; });
  check('舵機要出的力剩一半左右', Math.abs(ratio - .5) < .06, ratio); check('桿子轉的範圍不變（0～90 度）', Math.abs(Math.abs(swing[0] - swing[1]) - 90) < .5, swing.join());
  const names = text(fit.work, g.id); check('步驟列出兩個齒輪，舵機還在', /主動齒輪12 齒/.test(names) && /減速齒輪24 齒/.test(names) && /舵機0–90°/.test(names), names);
  g.rig.work = fit.work; g.rig.robot = fit.robot; check('存檔重開不互撞', await g.rig.clash(g.rig.reopen()) === '');
  const plateAt = (w, x = w.comps.find(c => c.id === g.plate.id)) => [x.holes.length, (x.standardBlank.mountHoles || []).length], direct = plateAt(gs.work), now = plateAt(fit.work); check('舵機換到小齒輪的軸：舊位置的孔還回去，只佔新位置', now[0] + now[1] === direct[0] + direct[1] && now[1] === direct[1], [direct, now].join('｜'));
  const longer2 = resizePart(fit.work, g.id, gb.id, { cols: 18 }), still = longer2.ok && await settle(longer2.work, fit.robot, 'arm', g.id); check('有減速時改桿長：齒輪插銷不動', longer2.ok && !still.hit && /減速齒輪24 齒/.test(text(longer2.work, g.id)), longer2.reason || still.hit);
  const undo = dropReduction(fit.work, g.id, gs.motor); check('拿掉減速：回到舵機直接帶動，角度一樣', undo.ok && !/齒輪/.test(text(undo.work, g.id)) && /舵機0–90°/.test(text(undo.work, g.id)), undo.reason || text(undo.work, g.id));
}
for (const teeth of [16, 20, 24, 28, 32, 36]) {
  const gear = await addReduction(servo.work, a.id, { motor: servo.motor, teeth });
  const seated = gear.ok && await settle(gear.work, servo.robot, 'arm', a.id, { redo: gear.redo });
  check(`預設底板加 ${teeth} 齒減速並裝車`, gear.ok && !seated.hit && a.mounted(seated), gear.reason || seated.hit);
  if (teeth !== 28 || !gear.ok || seated.hit) continue;
  a.rig.work = seated.work; a.rig.robot = seated.robot;
  const reopened = a.rig.reopen();
  const baseOf = w => w.comps.find(c => c.id === a.plate.id);
  // 底板往下加高後保留新尺寸，以原桿軸為基準核對舵機佔用的格孔。
  const mountPattern = w => {
    const base = baseOf(w), axle = actuatorHostPoints(base).find(p => p.id === bar.pin);
    return JSON.stringify(base.standardBlank.mountHoles.map(h => [h.u - axle.u, h.v - axle.v, h.diameter, h.physicalMotor]).sort());
  };
  const hit = await motionIssue(reopened, new Set([a.id]), () => {}, 20);
  check('28 齒全行程不互撞，重開後步驟與孔位一致', !hit && text(reopened, a.id) === text(seated.work, a.id) && mountPattern(reopened) === mountPattern(seated.work), hit);
  const direct = dropReduction(reopened, a.id, servo.motor);
  check('拿掉 28 齒減速，舵機回到原軸', direct.ok && direct.work.comps.find(c => c.id === bar.id).motorMount.center === bar.pin, direct.reason);
  check('舵機佔孔恢復，小齒輪軸孔還給底板', direct.ok && mountPattern(direct.work) === mountPattern(servo.work)
    && baseOf(direct.work).holes.some(h => h.id === baseOf(reopened).motorMountPoint && !h.physicalMotor && h.type === 'floating'));
}
const tight = await addReduction(servo.work, a.id, { motor: servo.motor, teeth: 24, grow: false }), grown = await addReduction(servo.work, a.id, { motor: servo.motor, teeth: 24 }), back2 = grown.ok ? await settle(grown.work, servo.robot, 'arm', a.id, { redo: true }) : {};
check('底板太小：不加大就說明原因；加大後裝得下', !tight.ok && tight.reason.length > 6 && grown.ok && !!grown.size && !back2.hit, [tight.reason, JSON.stringify(grown.size), grown.reason, back2.hit].join('｜')); check('反例：沒有舵機的桿子、不能用的齒數', !(await addReduction(bar.work, a.id, { motor: '9', teeth: 24 })).ok && !(await addReduction(servo.work, a.id, { motor: servo.motor, teeth: 18 })).ok);
// E3：原桿朝右，對開桿在左。從求解後的端點量角，避免只核對齒數或初始相位。
const mirror = await addMirror(gs.work, g.id, { bar: gb.id });
check('對開選第一組可用齒輪，不改原作品', mirror.ok && mirror.teeth === 16 && JSON.stringify(gs.work) === beforeGear, mirror.reason);
if (mirror.ok) {
  const { work, other, motor } = mirror, part = (w, key) => w.comps.find(c => c.id === key);
  const symmetric = (w, angle, initial, length) => {
    const points = pointsOf(w, g.id, { [motor]: angle });
    const [a, b] = [gb.id, other].map(key => {
      const arm = part(w, key), p = points[arm.p1.id], q = points[arm.p2.id];
      return { x: p.x, y: p.y, dx: q.x - p.x, dy: q.y - p.y };
    });
    const t = (initial + angle) * Math.PI / 180;
    return Math.abs(a.x - b.x - 64) < 1e-5 && Math.abs(a.y - b.y) < 1e-5 &&
      Math.hypot(a.dx + b.dx, a.dy - b.dy) < 1e-5 &&
      Math.hypot(a.dx - length * Math.cos(t), a.dy - length * Math.sin(t)) < 1e-5;
  };
  check('對開兩桿等角反轉，步驟只有一次對開', [0, 30, 60, 90].every(v => symmetric(work, v, 0, 104))
    && stepsOf(work, g.id).filter(s => s.kind === 'mirror').length === 1 && !reductionsOf(work, g.id).length);
  const hit = await motionIssue(work, new Set([g.id]), () => {}, 5);
  check('對開全行程每 5 度檢查材料干涉', !hit, hit);
  const longer = resizePart(work, g.id, other, { cols: 16 });
  const rotated = longer.ok && turnBar(longer.work, g.id, gb.id, 5);
  check('改從動桿長度及主動桿方向，兩側同步', rotated.ok && symmetric(rotated.work, 30, 5, 120), longer.reason || rotated.reason);
  g.rig.work = work; g.rig.robot = gs.robot;
  const saved = g.rig.reopen();
  check('重開仍能辨識並求解對開', mirrorsOf(saved, g.id)[0]?.other === other && symmetric(saved, 45, 0, 104));
  const off = dropMirror(saved, g.id, gb.id), removed = dropPart(work, g.id, other), stopped = dropMotor(work, g.id, motor);
  check('拆對開或從動桿恢復直驅', [off, removed].every(r => r.ok && text(r.work, g.id) === text(gs.work, g.id) && part(r.work, gb.id).motorMount?.center === gb.pin));
  check('拆舵機不留對開齒輪', stopped.ok && !/舵機|齒輪|對開/.test(text(stopped.work, g.id)));
}
const blocked = await addMirror(servo.work, a.id, { bar: bar.id, grow: false });
check('底板同高空間不足時說明原因', !blocked.ok && !!blocked.reason);
const expanded = await addMirror(servo.work, a.id, { bar: bar.id });
check('預設底板自動加大並要求重新裝車', expanded.ok && expanded.redo && expanded.size.cols > 11, expanded.reason);
if (red.ok) {
  const combined = await addMirror(red.work, g.id, { bar: gb.id });
  if (combined.ok) {
    const single = dropMirror(combined.work, g.id, gb.id);
    check('對開共用減速大輪，拆除保留減速', combined.driver === reductionsOf(red.work, g.id)[0].big &&
      single.ok && reductionsOf(single.work, g.id).length === 1 && !mirrorsOf(single.work, g.id).length);
  } else check('減速佔位時提示先拆減速', /先拿掉.*減速/.test(combined.reason), combined.reason);
}
{
  const { rig, id, plate, hole, mounted } = await begin('lift', { cols: 13, rows: 20 });
  const before = JSON.stringify(rig.work), opts = { hostId: plate.id, holeId: hole(32, 112), stroke: 64, deg: 90 };
  for (const bad of [{ stroke: 63 }, { stroke: 72 }, { holeId: hole(80, 112) }, { deg: 45 }]) {
    const r = await addSlide(rig.work, id, { ...opts, ...bad });
    check('行程或導銷不合時說明原因', !r.ok && !!r.reason && JSON.stringify(rig.work) === before, r.reason);
  }
  const s = await addSlide(rig.work, id, opts);
  check('立板加滑軌，保留原作品', s.ok && mounted(rig) && before === JSON.stringify(rig.work), s.reason);
  if (s.ok) {
    rig.work = s.work;
    const reopened = rig.reopen(), tip = s.work.comps.find(c => c.id === s.plate).p1.id;
    const path = w => Array.from({ length: 17 }, (_, i) => pointsOf(w, id, { [s.motor]: (i - 8) * 4 * 180 / (32 * Math.PI) })[tip]);
    const p = path(s.work), q = path(reopened);
    check('滑板沿直線走 64 mm，存檔重開每點相同', p.every((v, i) =>
      Math.hypot(v.x - p[0].x, v.y - p[0].y - 4 * i) < 1e-4 && Math.hypot(v.x - q[i].x, v.y - q[i].y) < 1e-4));
    check('滑軌角度與行程相符，裝車取樣無互撞', Math.abs((s.end - s.start) * 32 * Math.PI / 180 - 64) < 1e-6 &&
      stepsOf(reopened, id).some(c => c.kind === 'slide' && c.size === '64 mm') && !await motionIssue(reopened, new Set([id]), undefined, 5));
    const off = dropSlide(reopened, id, s.id), part = dropPart(reopened, id, s.gear);
    check('縮板不拆導銷，拆滑軌或齒輪恢復底板', !resizePart(reopened, id, plate.id, { cols: 5 }).ok &&
      [off, part].every(r => r.ok && text(r.work, id) === '底板13 × 20 孔' && hole(32, 112, r.work.comps.find(c => c.id === plate.id))));
  }
}
{
  const { rig, id, plate, hole, mounted } = await begin('arm', { cols: 19, rows: 13 });
  const bar = addBar(rig.work, id, { hostId: plate.id, holeId: hole(128, 64), holes: 9, deg: 90 });
  const before = JSON.stringify(bar.work), opts = { hostId: plate.id, holeId: hole(32, 64), barId: bar.id, barHoleId: bar.work.comps.find(c => c.id === bar.id).p2.id };
  const bad = await addSyringe(bar.work, id, { ...opts, barHoleId: bar.pin });
  check('推桿接固定軸會拒絕', !bad.ok && !!bad.reason);
  const s = await addSyringe(bar.work, id, opts);
  check('立板加針筒，原桿與底板不變', s.ok && mounted(rig) && before === JSON.stringify(bar.work), s.reason);
  if (s.ok) {
    rig.work = s.work;
    const reopened = rig.reopen(), scan = w => scanSyringe(w.comps.filter(c => c.moduleId === id), w.params, s.id);
    const a = scan(s.work), b = scan(reopened);
    check('針筒推動桿子，重開後全程角度一致', a.ok && b.ok && a.samples.length === 41 &&
      Math.abs(a.samples[0].angle - a.samples.at(-1).angle) > 1 && a.samples.every((v, i) => Math.abs(v.angle - b.samples[i].angle) < 1e-5));
    check('針筒裝車全行程取樣無互撞', stepsOf(reopened, id).some(c => c.kind === 'syringe') && !await motionIssue(reopened, new Set([id]), undefined, 5));
    const shorter = await resizeSyringe(reopened, id, s.id, 16);
    check('縮短針筒行程只改候選，超出教學區間拒絕', shorter.ok && scan(shorter.work).samples.length === 33 &&
      scan(reopened).samples.length === 41 && !(await resizeSyringe(reopened, id, s.id, 21)).ok, shorter.reason);
    const off = dropSyringe(reopened, id, s.id), part = dropPart(reopened, id, bar.id);
    check('拒絕縮掉接孔，拆針筒恢復桿子，拆桿不留針筒', !resizePart(reopened, id, bar.id, { cols: 3 }).ok &&
      off.ok && text(off.work, id) === text(bar.work, id) && part.ok && text(part.work, id) === '底板19 × 13 孔');
  }
}
report('own-in-car');

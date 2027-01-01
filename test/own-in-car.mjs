// 直接在車上設計（docs/SDD-OWN-IN-CAR.md）：立板、拉桿、裝舵機、加末端板、改尺寸、拿掉；都要裝在車上、動作不互撞、存檔讀得回。
import { check, report } from './_harness.mjs';
import { startRobot } from './_robot-rig.mjs';
import { actuatorHostPoints } from '../js/blocks/actuator-installation.js';
import { motionIssue } from '../js/blocks/seat-rule.js';
import { addBar, addMotor, addPlate, addReduction, dropMotor, dropPart, isOwn, joinEnd, pointsOf, resizePart, safeSwing, settle, standOwn, startOwn, stepsOf, turnBar } from '../js/blocks/own-ops.js';
import { loadCheck } from '../js/blocks/load-check.js';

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

// 齒輪減速：舵機改 12 齒小齒輪接 teeth 齒大齒輪帶動桿子；大齒輪的軸 = 桿原來的孔，小齒輪放在底板另一個距離 (12+teeth)×2 mm 的孔。
// loadCheck 也計入插銷自重，用同一片末端板和長臂比較，讓末端負載主導扭矩。
const q = await begin('arm', { up: true, cols: 15, rows: 13 });
const barQ = addBar(q.rig.work, q.id, { hostId: q.plate.id, holeId: q.hole(96, 64), holes: 21, deg: 0 });
const endQ = barQ.work.comps.find(c => c.id === barQ.id).p2.id;
const tipQ = addPlate(barQ.work, q.id, { hostId: barQ.id, holeId: endQ });
const servoQ = await safeSwing(tipQ.work, q.rig.robot, 'arm', q.id, { nodeId: barQ.pin });
const armNeed = w => loadCheck(w, servoQ.robot)?.rows.find(r => r.fn === 'arm' && r.motor === String(servoQ.motor))?.need;
const needBefore = armNeed(servoQ.work);
const originalQ = JSON.stringify(servoQ.work);
const red = await addReduction(servoQ.work, q.id, { motor: servoQ.motor, teeth: 24 });
check('齒輪減速：成功也不改原作品', red.ok && JSON.stringify(servoQ.work) === originalQ, red.reason);
const needAfter = red.ok ? armNeed(red.work) : undefined;
check('24 齒：需要力約為原來一半', red.ok && needBefore > 0 && Math.abs(needAfter / needBefore - 0.5) < 0.1, red.reason || `before=${needBefore?.toFixed(5)}, after=${needAfter?.toFixed(5)}`);
if (red.ok) {
  const gearFit = w => {
    const part = id => w.comps.find(c => c.id === id);
    const small = part(red.pinionId), large = part(red.largeId);
    const pins = new Set(actuatorHostPoints(part(barQ.id)).map(p => p.id));
    return small?.standardBlank?.kind === 'gear' && large?.standardBlank?.kind === 'gear' &&
      large.mesh === small.id && large.p1.id === barQ.pin && large.p1.id !== large.p2.id &&
      pins.has(large.p1.id) && pins.has(large.p2.id) &&
      Math.abs(Math.hypot(small.p1.x - large.p1.x, small.p1.y - large.p1.y) - 72) < 1e-6;
  };
  check('齒輪減速：中心距 72 mm，桿子共用軸心與定位銷', gearFit(red.work));
  const sameTravel = w => [servoQ.start, (servoQ.start + servoQ.end) / 2, servoQ.end].every(angle => {
    const direct = pointsOf(servoQ.work, q.id, { [servoQ.motor]: angle })[endQ];
    const reduced = pointsOf(w, q.id, { [servoQ.motor]: -2 * angle })[endQ];
    return Math.hypot(direct.x - reduced.x, direct.y - reduced.y) < 0.01;
  });
  check('齒輪減速：反向兩倍舵角保持桿端位置', sameTravel(red.work));
  q.rig.work = red.work;
  const reopened = q.rig.reopen();
  const reopenedNeed = armNeed(reopened);
  check('齒輪減速：存檔重開不變', text(reopened, q.id) === text(red.work, q.id) && gearFit(reopened) && sameTravel(reopened) && Math.abs(reopenedNeed - needAfter) < 1e-5 && await motionIssue(reopened, new Set([q.id])) === '', `before=${needAfter}, reopened=${reopenedNeed}`);
  check('齒輪減速：全行程不互撞', await motionIssue(red.work, new Set([q.id]), () => {}, 20) === '');
  const redText = stepsOf(red.work, q.id).map(s => s.name + s.size).join('→');
  check('齒輪減速的機構多列出齒輪與齒數', /12 齒/.test(redText) && /24 齒/.test(redText), redText);
  const removed = dropPart(red.work, q.id, barQ.id), stopped = dropMotor(red.work, q.id, servoQ.motor);
  check('拆桿連同減速組與舵機一起拿掉', removed.ok && stepsOf(removed.work, q.id).length === 1);
  check('單拆舵機保留齒輪組', stopped.ok && !/舵機/.test(text(stopped.work, q.id)) && stepsOf(stopped.work, q.id).filter(s => s.kind === 'gear').length === 2);
  check('縮短不能刪掉齒輪定位孔', !resizePart(red.work, q.id, barQ.id, { cols: 2 }).ok);
}

// 放不下：板子上沒有距離桿軸 72 mm 的空孔，說明原因且不改作品。
const w = await begin('arm', { up: true });
const barW = addBar(w.rig.work, w.id, { hostId: w.plate.id, holeId: w.hole(40, 32), holes: 6, deg: 0 });
const servoW = await safeSwing(barW.work, w.rig.robot, 'arm', w.id, { nodeId: barW.pin });
const beforeW = JSON.stringify(servoW.work);
const failR = await addReduction(servoW.work, w.id, { motor: servoW.motor, teeth: 24 });
check('齒輪減速：放不下時說明原因且不改作品', !failR.ok && JSON.stringify(servoW.work) === beforeW && /空孔|距離|格孔/.test(failR.reason || ''), failR.reason);

report('own-in-car');

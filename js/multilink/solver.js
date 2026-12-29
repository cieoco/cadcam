import {gearTrain} from '../core/gear-train.js';
import {restorePassiveHoles} from '../core/local-holes.js';
import {expandBarFusions,validateBarFusionPose,barFusionSide} from '../core/bar-fusion.js';
import {validateSyringePose} from '../core/syringe.js';
import {solveConstraintClosure} from './constraint-closure.js';
/**
 * Generic Multilink Solver Engine
 * 通用多連桿求解核心
 * 
 * 核心概念：
 * 使用 "Constructive Geometry" (建構幾何) 方法。
 * 按照定義順序，逐步計算節點座標。這適用於單自由度且無冗餘約束的機構。
 */

import { deg2rad } from '../utils.js';
import { camFollowerState } from '../utils/cam-profile.js';

/**
 * 兩圓交點 (Dyad Solver)
 */
function solveIntersectionOptions(p1, r1, p2, r2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const d = Math.hypot(dx, dy);
    const eps = 1e-6;

    // 檢查是否有解
    if (d > r1 + r2 + eps || d < Math.abs(r1 - r2) - eps || d === 0) return [];

    const a_dist = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, r1 * r1 - a_dist * a_dist));

    const x2 = p1.x + a_dist * (dx / d);
    const y2 = p1.y + a_dist * (dy / d);

    const rx = -dy * (h / d);
    const ry = dx * (h / d);

    const pPlus = { x: x2 + rx, y: y2 + ry };
    const pMinus = { x: x2 - rx, y: y2 - ry };
    return [pPlus, pMinus];
}

function solveLineCircleIntersection(a, b, center, r, allowExtension = false) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return [];

    const ux = dx / len;
    const uy = dy / len;
    const acx = center.x - a.x;
    const acy = center.y - a.y;
    const proj = acx * ux + acy * uy;
    const dist2 = acx * acx + acy * acy - proj * proj;

    const r2 = r * r;
    if (dist2 > r2) return [];

    const offset = Math.sqrt(Math.max(0, r2 - dist2));
    const t1 = proj - offset;
    const t2 = proj + offset;

    const pts = [];
    if (allowExtension || (t1 >= 0 && t1 <= len)) {
        pts.push({ x: a.x + ux * t1, y: a.y + uy * t1 });
    }
    if (allowExtension || (t2 >= 0 && t2 <= len)) {
        pts.push({ x: a.x + ux * t2, y: a.y + uy * t2 });
    }

    return pts;
}


function solveBodyJointTopology(topology, params) {
    const components = topology && topology._wizard_data ? topology._wizard_data : [];
    if (!components.length) {
        return { isValid: false, points: {}, B: null };
    }

    const actualParams = params || {};
    const points = {};
    const triangles = new Map();
    const constraints = [];
    const lineConstraints = [];
    const autoParams = {};
    const dyadQualities = {};
    const pointIds = new Set();
    const holeIds = new Set();
    let infeasibleReason = '';

    const tol = 1e-3;
    const getParamVal = (name, fallback = 0) => {
        if (!name) return fallback;
        if (actualParams[name] !== undefined) return Number(actualParams[name]);
        if (topology && topology.params && topology.params[name] !== undefined) {
            return Number(topology.params[name]);
        }
        const parsed = Number(name);
        return Number.isFinite(parsed) ? parsed : fallback;
    };
    const getEffectiveParamVal = (name, fallback = 0) => {
        if (!name) return fallback;
        if (autoParams[name] !== undefined) return Number(autoParams[name]);
        return getParamVal(name, fallback);
    };

    const addPointId = (pt) => {
        if (pt && pt.id) pointIds.add(pt.id);
    };

    const getInitialPoint = (id) => {
        if (!id) return null;
        for (const c of components) {
            if (c.type === 'polygon' && c.points) {
                const hit = c.points.find(p => p.id === id && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)));
                if (hit) return { x: Number(hit.x), y: Number(hit.y) };
                continue;
            }
            for (const key of ['p1', 'p2', 'p3']) {
                const pt = c[key];
                if (pt && pt.id === id && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y))) {
                    return { x: Number(pt.x), y: Number(pt.y) };
                }
            }
        }
        return null;
    };

    if (topology && Array.isArray(topology.steps)) {
        topology.steps.forEach(step => {
            if (step.type !== 'ground') return;
            if (step.x !== undefined && step.y !== undefined) {
                points[step.id] = { x: Number(step.x), y: Number(step.y) };
            }
        });

        topology.steps.forEach(step => {
            if (step.type !== 'ground' || !step.dist_param || !step.ref_id) return;
            const ref = points[step.ref_id];
            if (!ref) return;
            const dist = getParamVal(step.dist_param, 0);
            points[step.id] = {
                x: ref.x + (step.ux || 0) * dist,
                y: ref.y + (step.uy || 0) * dist
            };
        });

    }

    const fixedIds = new Set();
    if (topology && Array.isArray(topology.steps)) {
        topology.steps.forEach(step => {
            if (step.type === 'ground' && step.id) fixedIds.add(step.id);
        });
    }

    components.forEach((c) => {
        if (c.type === 'polygon' && c.points) {
            c.points.forEach(p => {
                addPointId(p);
                if (p.type === 'fixed') {
                    points[p.id] = { x: Number(p.x || 0), y: Number(p.y || 0) };
                    fixedIds.add(p.id);
                }
            });
            return;
        }

        // Workpieces are environmental targets, not unconstrained mechanism joints.
        // A shared ID used by a real member is still collected from that member.
        if (c.type !== 'workpiece') ['p1', 'p2', 'p3'].forEach(k => addPointId(c[k]));
        if (c.holes) {
            c.holes.forEach(h => {
                if (h && h.id) holeIds.add(h.id);
            });
        }

        if (c.p1 && c.p1.type === 'fixed' && !points[c.p1.id]) {
            points[c.p1.id] = { x: Number(c.p1.x || 0), y: Number(c.p1.y || 0) };
            fixedIds.add(c.p1.id);
        }
        if (c.p2 && c.p2.type === 'fixed' && !points[c.p2.id]) {
            points[c.p2.id] = { x: Number(c.p2.x || 0), y: Number(c.p2.y || 0) };
            fixedIds.add(c.p2.id);
        }
        if (c.p3 && c.p3.type === 'fixed' && !points[c.p3.id]) {
            points[c.p3.id] = { x: Number(c.p3.x || 0), y: Number(c.p3.y || 0) };
            fixedIds.add(c.p3.id);
        }
    });

    const theta = actualParams.thetaDeg !== undefined
        ? deg2rad(actualParams.thetaDeg)
        : deg2rad(actualParams.theta || 0);
    const motorAngles = actualParams && typeof actualParams.motorAngles === 'object'
        ? actualParams.motorAngles
        : null;
    const resolveMotorTheta = (motorId, fallbackTheta) => {
        if (!motorId) return fallbackTheta;
        const key = String(motorId);
        if (motorAngles && motorAngles[key] !== undefined) {
            return deg2rad(Number(motorAngles[key]) || 0);
        }
        const direct = actualParams[`theta_M${key}`] ?? actualParams[`motor_${key}`] ?? actualParams[`motor${key}`];
        if (direct !== undefined) {
            return deg2rad(Number(direct) || 0);
        }
        return fallbackTheta;
    };
    const getLinearShift = (motorId) => {
        if (!motorId) return 0;
        const key = String(motorId);

        // Priority A: UI standard motorAngles
        if (motorAngles && motorAngles[key] !== undefined) {
            return Number(motorAngles[key]) || 0;
        }

        // Priority B: Ext params (Ext1/ext1) from actualParams or topology.params
        const extKey = `Ext${key}`;
        const extKeyLower = `ext${key}`;
        if (actualParams[extKey] !== undefined) return Number(actualParams[extKey]) || 0;
        if (actualParams[extKeyLower] !== undefined) return Number(actualParams[extKeyLower]) || 0;
        if (topology && topology.params) {
            if (topology.params[extKey] !== undefined) return Number(topology.params[extKey]) || 0;
            if (topology.params[extKeyLower] !== undefined) return Number(topology.params[extKeyLower]) || 0;
        }

        // Priority C: motor1 / motor_1
        if (actualParams[`motor${key}`] !== undefined) return Number(actualParams[`motor${key}`]) || 0;
        if (actualParams[`motor_${key}`] !== undefined) return Number(actualParams[`motor_${key}`]) || 0;

        // Priority D: fallback theta for id=1
        if (key === '1') return Number(actualParams.theta || actualParams.thetaDeg || 0);
        return 0;
    };

    // Resolve linear input tips early so downstream constraints can use them.
    if (topology && Array.isArray(topology.steps)) {
        topology.steps.forEach(step => {
            if (step.type !== 'input_linear') return;
            if (!step.id || !step.p1) return;
            if (points[step.id]) return;
            const p1 = points[step.p1];
            if (!p1) return;
            const ux = Number.isFinite(step.ux) ? Number(step.ux) : 1;
            const uy = Number.isFinite(step.uy) ? Number(step.uy) : 0;
            let baseLen = Number(step.baseLen || step.baseDist || 0);
            const lp = step.len_param;
            if (lp) {
                const v = getParamVal(lp, baseLen);
                if (Number.isFinite(v)) baseLen = v;
            }
            const motorId = String(step.valve_id || step.physical_motor || '1');
            const shift = getLinearShift(motorId);
            const currentLen = baseLen + shift;
            points[step.id] = {
                x: p1.x + ux * currentLen,
                y: p1.y + uy * currentLen
            };
        });
    }

    // 齒輪輸出銷：和旋轉曲柄同理，提前 force-set，下游連桿約束才有已知點可用。
    // 銷 = center + r·dir(角度)。沿 mesh 鏈向上找根驅動輪，外嚙合每一級乘上 -R_driver/R_driven。
    components.forEach((c) => {
        if (c.type !== 'gear' || !c.p1?.id || !c.p2?.id) return;
        addPointId(c.p1); addPointId(c.p2);
        const center = points[c.p1.id];
        if (!center) return;
        const pitchR = getParamVal(c.radiusParam, 40);
        const r = c.pinRadiusParam
            ? getParamVal(c.pinRadiusParam, Math.round(pitchR * 0.6))
            : (Number.isFinite(Number(c.pinRadius)) ? Number(c.pinRadius) : pitchR * 0.6);
        const resolved = gearTrain(components,{...topology.params,...actualParams}).state(c);
        const state = resolved && {driverPt:resolved.root.p1,factor:resolved.factor};
        if (!state) return;
        // 只有「驅動輪中心帶實體馬達」才依 theta 旋轉；沒馬達＝靜止的接地輪（銷停在放置角度，theta 不影響）。
        // 與桿件一致：沒放馬達就不動，不再自動退回預設馬達 '1' 而平白轉起來。
        const motorId = state.driverPt.physicalMotor || state.driverPt.physical_motor || '';
        const ang = motorId
            ? resolveMotorTheta(String(motorId), theta) * state.factor + deg2rad(c.phase || 0)
            : Math.atan2((c.p2.y || 0) - (c.p1.y || 0), (c.p2.x || 0) - (c.p1.x || 0));
        points[c.p2.id] = { x: center.x + r * Math.cos(ang), y: center.y + r * Math.sin(ang) };
    });

    // 齒條（rack-and-pinion）：與小齒輪嚙合的直線齒桿。小齒輪轉 θ → 齒桿沿 axisDeg 方向平移 s = R·θ（純滾動）。
    // 和齒輪銷同理提前 force-set：齒桿輸出點 p1 解出後可當下游連桿的驅動點。pinion 指向嚙合的小齒輪 id。
    const rackGearById = new Map(components.filter(g => g.type === 'gear' && g.id).map(g => [g.id, g]));
    components.forEach((c) => {
        if (c.type !== 'rack' || !c.p1?.id) return;
        addPointId(c.p1);
        const pinion = c.pinion ? rackGearById.get(c.pinion) : null;
        if (!pinion || !pinion.p1?.id) return;
        const center = points[pinion.p1.id];
        if (!center) return;
        const R = getParamVal(pinion.radiusParam, 40);
        // 只有小齒輪中心帶實體馬達才會帶動齒桿；沒馬達＝靜止齒桿（停在放置位置）。和齒輪/桿件一致。
        const motorId = pinion.p1.physicalMotor || pinion.p1.physical_motor || '';
        const motorTheta = motorId ? resolveMotorTheta(String(motorId), theta) : 0;
        const axisRad = deg2rad(Number(c.axisDeg) || 0);
        const ux = Math.cos(axisRad);
        const uy = Math.sin(axisRad);
        const baseX = Number(c.p1.x) || 0;   // θ=0 放置位置＝平移基準
        const baseY = Number(c.p1.y) || 0;
        const s = (c.sign === -1 ? -1 : 1) * R * motorTheta;
        points[c.p1.id] = { x: baseX + ux * s, y: baseY + uy * s };
        const nx=-uy, ny=ux;
        const holeSpan=getParamVal(c.lenParam,160);
        (Array.isArray(c.holes)?c.holes:[]).forEach(h=>{ if(h?.id){ const u=h.role==='endA'?-holeSpan/2:h.role==='endB'?holeSpan/2:(Number(h.u)||0); points[h.id]={x:points[c.p1.id].x+ux*u+nx*(Number(h.v)||0),y:points[c.p1.id].y+uy*u+ny*(Number(h.v)||0)}; } });
    });

    // 凸輪從動件：凸輪軸轉角 theta 依輪廓/滾子相切幾何轉成直動從動點位移。
    // p2 是輸出點，可直接接連桿；沒馬達時停在 theta=0 放置姿態，與齒輪/齒條一致。
    components.forEach((c) => {
        if (c.type !== 'cam' || !c.p1?.id || !c.p2?.id) return;
        addPointId(c.p1); addPointId(c.p2);
        const center = points[c.p1.id];
        if (!center) return;
        const motorId = c.p1.physicalMotor || c.p1.physical_motor || '';
        const motorTheta = motorId ? resolveMotorTheta(String(motorId), theta) : 0;
        const phase = deg2rad(Number(c.phase) || 0);
        const baseRadius = getParamVal(c.baseRadiusParam, 24);
        const lift = getParamVal(c.liftParam, 24);
        const axisRad = deg2rad(Number(c.axisDeg) || 90);
        const state = camFollowerState({
            profile: c.profile,
            baseRadius,
            lift,
            thetaRad: motorTheta + phase,
            axisRad,
            rollerRadius: c.rollerRadius
        });
        const ux = Math.cos(axisRad);
        const uy = Math.sin(axisRad);
        points[c.p2.id] = { x: center.x + ux * state.offset, y: center.y + uy * state.offset };
    });

    // 皮帶輪：開口皮帶傳動同向，角速度比 = R_driver / R_driven。
    // pulley 的 p2 是輪緣輸出銷，可接下游連桿；belt 只描述兩輪間的傳動關係。
    const pulleyById = new Map(components.filter(p => p.type === 'pulley' && p.id).map(p => [p.id, p]));
    const beltByDriven = new Map(components
        .filter(b => b.type === 'belt' && b.driver && b.driven)
        .map(b => [b.driven, b]));
    components.forEach((c) => {
        if (c.type !== 'pulley' || !c.p1?.id || !c.p2?.id) return;
        addPointId(c.p1); addPointId(c.p2);
        if(c.floatingPivot){
            const fp=c.floatingPivot,pivot=points[fp.pivotCenter];
            const target=components.find(x=>x.type==='workpiece'&&x.id===fp.targetWorkpiece);
            const obj=target&&(points[target.p1?.id]||target.p1);
            if(pivot){
                const arm=getParamVal(fp.armLengthParam,Math.hypot((c.p1.x||0)-pivot.x,(c.p1.y||0)-pivot.y));
                let best={angle:Number(fp.restAngle)||0,error:Infinity};
                for(let i=0;i<=160;i++){
                    const angle=(Number(fp.minAngle)||-30)+((Number(fp.maxAngle)||15)-(Number(fp.minAngle)||-30))*i/160;
                    let error=Math.abs(angle-(Number(fp.restAngle)||0))*.001;
                    if(obj){ const rad=angle*Math.PI/180,x=pivot.x+arm*Math.cos(rad),y=pivot.y+arm*Math.sin(rad),hw=(Number(target.width)||48)/2,hh=(Number(target.height)||48)/2,dx=x-obj.x,dy=y-obj.y,qx=Math.max(-hw,Math.min(hw,dx)),qy=Math.max(-hh,Math.min(hh,dy)),dist=Math.hypot(dx-qx,dy-qy),compression=Math.max(0,getParamVal(c.radiusParam,32)-dist); error=Math.abs(compression-(Number(fp.targetCompression)||0))+Math.abs(angle-(Number(fp.restAngle)||0))*.001; }
                    if(error<best.error)best={angle,error};
                }
                const a=best.angle*Math.PI/180; points[c.p1.id]={x:pivot.x+arm*Math.cos(a),y:pivot.y+arm*Math.sin(a)};
            }
        }
        const center = points[c.p1.id];
        if (!center) return;
        const pitchR = getParamVal(c.radiusParam, 32);
        const pinR = c.pinRadiusParam
            ? getParamVal(c.pinRadiusParam, Math.round(pitchR * 0.65))
            : (Number.isFinite(Number(c.pinRadius)) ? Number(c.pinRadius) : pitchR * 0.65);
        const driveState = (pulley, seen = new Set()) => {
            if (!pulley || seen.has(pulley.id)) return null;
            const belt = beltByDriven.get(pulley.id);
            if (!belt) return { driverPt: pulley.p1, factor: 1 };
            seen.add(pulley.id);
            const driver = pulleyById.get(belt.driver);
            if (!driver || !driver.p1) return null;
            const parent = driveState(driver, seen);
            if (!parent) return null;
            // 鏈輪：鏈條每走一節就轉過一齒，所以速比恰為齒數比 N1/N2（不是節圓半徑比；兩者差約 0.4%）。
            const bySprocket = driver.kind === 'sprocket' && pulley.kind === 'sprocket' && driver.teeth >= 3 && pulley.teeth >= 3;
            const rDriver = bySprocket ? driver.teeth : getParamVal(driver.radiusParam, pitchR);
            const rDriven = bySprocket ? pulley.teeth : getParamVal(pulley.radiusParam, pitchR);
            const sign = belt.crossed ? -1 : 1;
            return {
                driverPt: parent.driverPt,
                factor: parent.factor * sign * (rDriver / (rDriven || 1))
            };
        };
        const state = driveState(c);
        if (!state) return;
        const motorId = state.driverPt.physicalMotor || state.driverPt.physical_motor || '';
        const ang = motorId
            ? resolveMotorTheta(String(motorId), theta) * state.factor + deg2rad(c.phase || 0)
            : Math.atan2((c.p2.y || 0) - (c.p1.y || 0), (c.p2.x || 0) - (c.p1.x || 0));
        points[c.p2.id] = { x: center.x + pinR * Math.cos(ang), y: center.y + pinR * Math.sin(ang) };
    });

    components.forEach((c) => {
        if (c.type === 'bar' && c.p1?.id && c.p2?.id) {
            const len = getParamVal(c.lenParam, 0);
            constraints.push({ a: c.p1.id, b: c.p2.id, len, type: 'bar' });

            if (c.isInput) {
                const p1 = points[c.p1.id];
                const p2 = points[c.p2.id];
                const motorId = c.physicalMotor || c.physical_motor;

                if (c.style === 'piston') {
                    // Linear Input Logic:
                    // 1. Calculate the dynamic length (Base + Extension)
                    const val = getLinearShift(motorId);

                    // Priority: Dynamic Param Value > Static Tube Len > Default 100
                    const baseLen = getParamVal(c.lenParam, c.tubeLen || 100);
                    const currentLen = baseLen + val;

                    // 2. Update the constraint length to this dynamic length
                    // The constraint was pushed just above with 'len'. We need to fix it.
                    // Or better, we modify the constraints array's last element? 
                    // Or we just push a new one? No, duplicate constraints are bad.
                    // Let's modify the last constraint if it matches.
                    if (constraints.length > 0) {
                        const last = constraints[constraints.length - 1];
                        if (last.a === c.p1.id && last.b === c.p2.id && last.type === 'bar') {
                            last.len = currentLen;
                        }
                    }

                    // 3. DO NOT force-set the point here (Allow Pivoting).
                    // We will handle dangling pistons (dangling tip) in a post-process step.
                } else if (c.motorCarrier || c.motor_carrier) {
                    // 機架桿馬達：曲柄角要加上機架桿方位角，交給後面的騎乘驅動迴圈
                    // （它會等機架桿兩端都解出才 force-set），這裡不能先用絕對角搶著定位。
                } else {
                    // Rotary Input Logic - Force set the point (Fixed Angle)
                    const baseTheta = resolveMotorTheta(motorId, theta);
                    const ang = baseTheta + deg2rad(c.phaseOffset || 0);

                    if (p1 && !p2) {
                        points[c.p2.id] = {
                            x: p1.x + len * Math.cos(ang),
                            y: p1.y + len * Math.sin(ang)
                        };
                    } else if (p2 && !p1) {
                        points[c.p1.id] = {
                            x: p2.x - len * Math.cos(ang),
                            y: p2.y - len * Math.sin(ang)
                        };
                    }
                }
            }
            if (c.holes && c.holes.length) {
                c.holes.forEach(h => {
                    if (!h || !h.id || !h.distParam) return;
                    addPointId({ id: h.id });
                    const dist = getParamVal(h.distParam, 0);
                    if (dist > 0) {
                        constraints.push({ a: c.p1.id, b: h.id, len: dist, type: 'hole' });
                        lineConstraints.push({
                            id: h.id,
                            line_p1: c.p1.id,
                            line_p2: c.p2.id,
                            sign: 1,
                            maxLen: len,
                            hard: true
                        });
                    }
                });
            }
        } else if (c.type === 'triangle' && c.p1?.id && c.p2?.id && c.p3?.id) {
            const g = getParamVal(c.gParam, 0);
            const r1 = getParamVal(c.r1Param, 0);
            const r2 = getParamVal(c.r2Param, 0);
            const triId = c.id || c.p3.id, body = `${c.p1.id}|${c.p2.id}`;
            triangles.set(triId, { p1: c.p1.id, p2: c.p2.id, p3: c.p3.id, sign: c.sign || 1 });
            constraints.push({ a: c.p1.id, b: c.p2.id, len: g, type: 'tri', role: 'g', triId, body });
            constraints.push({ a: c.p1.id, b: c.p3.id, len: r1, type: 'tri', role: 'r1', triId, body });
            constraints.push({ a: c.p2.id, b: c.p3.id, len: r2, type: 'tri', role: 'r2', triId, body });
        } else if (c.type === 'slider' && c.p1?.id && c.p2?.id) {
            const len = getParamVal(c.lenParam, 0);
            if (len > 0) {
                constraints.push({ a: c.p1.id, b: c.p2.id, len, type: 'slider' });
            }
            const isHoleP3 = c.p3?.id && holeIds.has(c.p3.id);
            if (c.p3?.id && !isHoleP3) {
                lineConstraints.push({
                    id: c.p3.id,
                    line_p1: c.p1.id,
                    line_p2: c.p2.id,
                    sign: c.sign || 1,
                    trackLenParam: c.trackLenParam,
                    trackOffsetParam: c.trackOffsetParam
                });
            }
            if (c.p2?.id && isHoleP3 && c.p1?.id) {
                lineConstraints.push({
                    id: c.p2.id,
                    line_p1: c.p1.id,
                    line_p2: c.p3.id,
                    sign: c.sign || 1,
                    maxLen: len,
                    trackLenParam: c.trackLenParam,
                    trackOffsetParam: c.trackOffsetParam,
                    extendLine: true,
                    autoExpand: true
                });
            }
        }
    });

    // Allow ground bars (fixed-fixed) to follow their length parameter.
    components.forEach((c) => {
        if (c.type !== 'bar' || c.isInput) return;
        if (!c.p1?.id || !c.p2?.id || !c.lenParam) return;
        if (!fixedIds.has(c.p1.id) || !fixedIds.has(c.p2.id)) return;
        const p1 = points[c.p1.id];
        const p2 = points[c.p2.id];
        if (!p1 || !p2) return;
        const targetLen = getParamVal(c.lenParam, 0);
        if (!Number.isFinite(targetLen) || targetLen <= 0) return;

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const d = Math.hypot(dx, dy) || 1;
        const ux = dx / d;
        const uy = dy / d;

        // Anchor the endpoint that has a ground step if available.
        const p1Ground = topology?.steps?.some(s => s.type === 'ground' && s.id === c.p1.id);
        const p2Ground = topology?.steps?.some(s => s.type === 'ground' && s.id === c.p2.id);
        if (p1Ground && !p2Ground) {
            points[c.p2.id] = { x: p1.x + ux * targetLen, y: p1.y + uy * targetLen };
        } else if (p2Ground && !p1Ground) {
            points[c.p1.id] = { x: p2.x - ux * targetLen, y: p2.y - uy * targetLen };
        } else {
            points[c.p2.id] = { x: p1.x + ux * targetLen, y: p1.y + uy * targetLen };
        }
    });

    const prevPoints = actualParams && actualParams._prevPoints;
    let infeasible = false;
    const solveDistanceConstraints = (only) => {
        let changed = true;
        let guard = 0;
        while (changed && guard < 50) {
            changed = false;
            guard += 1;

            for (const pid of pointIds) {
                if (points[pid] || only && !only(pid)) continue;

                const related = constraints
                    .filter(c => c.a === pid || c.b === pid)
                    .map(c => {
                        const otherId = c.a === pid ? c.b : c.a;
                        return { ...c, otherId };
                    })
                    .filter(c => points[c.otherId])
                    // Rigid unions repeat member edges as triangle constraints.
                    // Circle intersection needs two distinct centres.
                    .filter((c,i,list) => list.findIndex(q => q.otherId === c.otherId) === i);

                if (related.length < 2) continue;

                const c1 = related[0];
                const c2 = related[1];
                const p1 = points[c1.otherId];
                const p2 = points[c2.otherId];
                const options = solveIntersectionOptions(p1, c1.len, p2, c2.len);
                if (!options.length) {
                    infeasible = true;
                    continue;
                }

                let chosen = null;
                const turn = (a, b, p) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
                const sameSide = was => was * turn(p1, p2, options[0]) >= 0 ? options[0] : options[1];
                const asDesigned = () => {   // 原設計那一側
                    const [a, b, p] = [c1.otherId, c2.otherId, pid].map(getInitialPoint), was = a && b && p ? turn(a, b, p) : 0;
                    return options[1] && Math.abs(was) > 1e-6 ? sameSide(was) : null;
                };
                const fusedSide=barFusionSide(components,pid,c1.otherId,c2.otherId);
                if (Math.abs(fusedSide)>1e-6 && options[1]) chosen=sameSide(fusedSide);
                const triKey = c1.triId && c1.triId === c2.triId ? c1.triId : null;
                if (!chosen && triKey && triangles.has(triKey)) {
                    const tri = triangles.get(triKey);
                    if (pid === tri.p3 && ((c1.role === 'r1' && c2.role === 'r2') || (c1.role === 'r2' && c2.role === 'r1'))) {
                        chosen = tri.sign === -1 && options[1] ? options[1] : options[0];
                    }
                }

                // 同一片板不會鏡射；跳大角度時最近前幀會選錯。
                if (!chosen && prevPoints && c1.body && c1.body === c2.body) chosen = asDesigned();

                // 平行升降臂經過共線點後，最近前幀或固定側向都可能選成交叉解。
                // 僅對明確標記的升降臂，以原設計的平行四邊形和實際桿長確認分支。
                if (!chosen) {
                    const lift = components.find(c => c.assemblyType === 'parallel-fourbar-lift' &&
                        c.p1?.type === 'fixed' && [c1.otherId, c2.otherId].includes(c.p2?.id));
                    if (lift && points[lift.p1.id]) {
                        const a = getInitialPoint(c1.otherId), b = getInitialPoint(c2.otherId);
                        const origin = getInitialPoint(lift.p1.id), seed = getInitialPoint(pid);
                        const base = points[lift.p1.id];
                        const candidate = { x: p1.x + p2.x - base.x, y: p1.y + p2.y - base.y };
                        if (a && b && origin && seed &&
                            Math.hypot(a.x + b.x - origin.x - seed.x, a.y + b.y - origin.y - seed.y) < 1e-6 &&
                            Math.abs(Math.hypot(candidate.x - p1.x, candidate.y - p1.y) - c1.len) < 1e-6 &&
                            Math.abs(Math.hypot(candidate.x - p2.x, candidate.y - p2.y) - c2.len) < 1e-6) {
                            chosen = candidate;
                        }
                    }
                }

                if (!chosen) {
                    const prev = prevPoints ? prevPoints[pid] : null;
                    if (prev) {
                        // 離共線點遠就不換側
                        const a = prevPoints[c1.otherId], b = prevPoints[c2.otherId], was = a && b ? turn(a, b, prev) / (c1.len * c2.len) : 0;
                        const d0 = Math.hypot(options[0].x - prev.x, options[0].y - prev.y);
                        const d1 = options[1] ? Math.hypot(options[1].x - prev.x, options[1].y - prev.y) : Infinity;
                        chosen = options[1] && Math.abs(was) > 0.2 ? sameSide(was) : d0 <= d1 ? options[0] : options[1];
                    } else {
                        const seed = getInitialPoint(pid);
                        if (seed) {
                            // 重建／拆裝後沒有前幀：保持原組裝分支，不能以距離選解。
                            chosen = asDesigned();
                            if (!chosen) {
                                const d0 = Math.hypot(options[0].x - seed.x, options[0].y - seed.y);
                                const d1 = options[1] ? Math.hypot(options[1].x - seed.x, options[1].y - seed.y) : Infinity;
                                chosen = d0 <= d1 ? options[0] : options[1];
                            }
                        } else {
                            chosen = options[0];
                        }
                    }
                }

                if (chosen) {
                    points[pid] = chosen;
                    // 「機敏預警」：計算傳動品質 (sin of the angle between incoming links)
                    const v1 = { x: p1.x - chosen.x, y: p1.y - chosen.y };
                    const v2 = { x: p2.x - chosen.x, y: p2.y - chosen.y };
                    const mag1 = Math.hypot(v1.x, v1.y);
                    const mag2 = Math.hypot(v2.x, v2.y);
                    if (mag1 > 0 && mag2 > 0) {
                        const dot = v1.x * v2.x + v1.y * v2.y;
                        const cosTheta = dot / (mag1 * mag2);
                        const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
                        dyadQualities[pid] = sinTheta; // 1.0 = Perfect 90deg, 0.0 = Dead Lock
                    }
                    changed = true;
                }
            }
        }
    };
    solveDistanceConstraints();

    // 騎乘馬達（軸心在「動桿」上的旋轉輸入）：軸心點不是世界機架，收約束時兩端都未知、
    // 上面的 force-set 不會發生。等距離傳播把軸心解出後，再用馬達角度定出曲柄端，
    // 並重跑傳播讓下游連桿（dyad）跟著解出。多顆馬達串接時可能要好幾輪，故迴圈。
    // 機架語意：每顆馬達固定在某根桿上，那根桿就是它的機架。motorCarrier 指向機架桿時，
    // 曲柄角＝機架桿方位角 + θ + phaseOffset（相位是「相對機架桿」的夾角，跟著機架桿轉）；
    // 沒有 motorCarrier 則退回「不轉的機架」＝世界座標絕對角（θ+phaseOffset＝p1→p2 方位角）。
    {
        const carrierBarById = new Map(components.filter(k => k.type === 'bar' && k.id).map(k => [k.id, k]));
        let droveGuard = 0;
        let drove = true;
        while (drove && droveGuard < 8) {
            drove = false;
            droveGuard += 1;
            components.forEach((c) => {
                if (c.type !== 'bar' || !c.isInput || c.style === 'piston' || !c.p1?.id || !c.p2?.id) return;
                const p1 = points[c.p1.id];
                const p2 = points[c.p2.id];
                if ((p1 && p2) || (!p1 && !p2)) return;
                const len = getParamVal(c.lenParam, 0);
                if (!Number.isFinite(len) || len <= 0) return;
                // 機架桿方位角：機架桿兩端都解出後才能定曲柄；還沒解出就等下一輪傳播。
                let base = 0;
                const carrier = (c.motorCarrier || c.motor_carrier) ? carrierBarById.get(c.motorCarrier || c.motor_carrier) : null;
                if (carrier && carrier.p1?.id && carrier.p2?.id) {
                    const q1 = points[carrier.p1.id];
                    const q2 = points[carrier.p2.id];
                    if (!q1 || !q2) return;
                    base = Math.atan2(q2.y - q1.y, q2.x - q1.x);
                }
                const motorId = c.physicalMotor || c.physical_motor;
                const ang = base + resolveMotorTheta(motorId, theta) + deg2rad(c.phaseOffset || 0);
                if (p1 && !p2) {
                    points[c.p2.id] = { x: p1.x + len * Math.cos(ang), y: p1.y + len * Math.sin(ang) };
                } else {
                    points[c.p1.id] = { x: p2.x - len * Math.cos(ang), y: p2.y - len * Math.sin(ang) };
                }
                drove = true;
            });
            components.forEach((c) => {
                if (c.type !== 'triangle' || !c.isInput || !c.p1?.id || !c.p2?.id || !c.p3?.id) return;
                if (points[c.p1.id] && points[c.p2.id] && points[c.p3.id]) return;
                const centerId = c.motorMount?.center || ['p1', 'p2', 'p3'].map(k => c[k]).find(p => p?.physicalMotor)?.id;
                const center = centerId && points[centerId];
                if (!center) return;
                const storedKey = ['p1', 'p2', 'p3'].find(k => c[k]?.id === centerId);
                let storedCenter = storedKey ? c[storedKey] : null;
                if (!storedCenter) {
                    const aux = components.find(t => t.id === `localHole.${c.id}.${centerId}`);
                    if (aux?.p3 && Number.isFinite(aux.p3.x) && Number.isFinite(aux.p3.y)) storedCenter = aux.p3;
                }
                if (!storedCenter) return;
                let base = 0;
                const carrier = (c.motorCarrier || c.motor_carrier) ? carrierBarById.get(c.motorCarrier || c.motor_carrier) : null;
                if (carrier && carrier.p1?.id && carrier.p2?.id) {
                    const q1 = points[carrier.p1.id];
                    const q2 = points[carrier.p2.id];
                    if (!q1 || !q2) return;
                    base = Math.atan2(q2.y - q1.y, q2.x - q1.x);
                }
                const motorId = c.physicalMotor || c.physical_motor;
                const ang = base + resolveMotorTheta(motorId, theta) + deg2rad(c.phaseOffset || 0);
                const ang0 = Math.atan2(c.p2.y - c.p1.y, c.p2.x - c.p1.x);
                const dAng = ang - ang0;
                const cos = Math.cos(dAng), sin = Math.sin(dAng);
                for (const k of ['p1', 'p2', 'p3']) {
                    if (points[c[k].id]) continue;
                    const rx = c[k].x - storedCenter.x, ry = c[k].y - storedCenter.y;
                    points[c[k].id] = { x: center.x + rx * cos - ry * sin, y: center.y + rx * sin + ry * cos };
                }
                drove = true;
            });
            if (drove) solveDistanceConstraints();
        }
    }

    // If a bar has a known endpoint and a known hole point on the bar,
    // use that direction to resolve the other endpoint (e.g. drive Link2 by P2).
    components.forEach((c) => {
        if (c.type !== 'bar' || !c.p1?.id || !c.p2?.id || !c.holes || !c.holes.length) return;
        const p1 = points[c.p1.id];
        const p2 = points[c.p2.id];
        if (!p1 || p2) return;

        const len = getParamVal(c.lenParam, 0);
        if (!Number.isFinite(len) || len <= 0) return;

        for (const h of c.holes) {
            if (!h || !h.id || !h.distParam) continue;
            const hp = points[h.id];
            if (!hp) continue;
            const dx = hp.x - p1.x;
            const dy = hp.y - p1.y;
            const d = Math.hypot(dx, dy);
            if (d <= 1e-6) continue;
            const ux = dx / d;
            const uy = dy / d;
            points[c.p2.id] = { x: p1.x + ux * len, y: p1.y + uy * len };
            break;
        }
    });

    // Fallback: If any Piston Input Tip is still unresolved (e.g. Dangling Piston), 
    // solve it using the default phaseOffset (Angle) + Current Length.
    components.forEach((c) => {
        if (c.isInput && c.style === 'piston' && points[c.p1.id] && !points[c.p2.id]) {
            // Re-calculate the length used in constraint (we updated it in the constraints array)
            // But simpler to re-calc here or fetch from constraint logic.
            // Let's re-calc to be safe.
            const motorId = c.physicalMotor || c.physical_motor;
            const val = getLinearShift(motorId);
            const baseLen = getParamVal(c.lenParam, c.tubeLen || 100);
            const currentLen = baseLen + val;

            // Use a stable piston direction (ignore motorAngles to avoid coupling ext -> angle)
            let ang = deg2rad(c.phaseOffset || 0);
            const p2Seed = getInitialPoint(c.p2.id);
            if (p2Seed) {
                const dx = p2Seed.x - points[c.p1.id].x;
                const dy = p2Seed.y - points[c.p1.id].y;
                if (dx !== 0 || dy !== 0) {
                    ang = Math.atan2(dy, dx);
                }
            }

            points[c.p2.id] = {
                x: points[c.p1.id].x + currentLen * Math.cos(ang),
                y: points[c.p1.id].y + currentLen * Math.sin(ang)
            };
            // Also mark as changed? No, loop is done.
        }
    });

    if (lineConstraints.length) {
        let lineChanged = true;
        let lineGuard = 0;
        while (lineChanged && lineGuard < 20) {
            lineChanged = false;
            lineGuard += 1;

            for (const lc of lineConstraints) {
                const a = points[lc.line_p1] || getInitialPoint(lc.line_p1);
                const b = points[lc.line_p2] || getInitialPoint(lc.line_p2);
                if (!a || !b) continue;

                const distConstraint = constraints.find(c => {
                    if (c.a === lc.id) return points[c.b] || getInitialPoint(c.b);
                    if (c.b === lc.id) return points[c.a] || getInitialPoint(c.a);
                    return false;
                });
                if (!distConstraint) {
                    const pa = points[lc.line_p1];
                    const pb = points[lc.line_p2];
                    const pp = points[lc.id];
                    // Only hard-fail when the point and line endpoints are already resolved but inconsistent.
                    if (lc.hard && pa && pb && pp) {
                        infeasible = true;
                        if (!infeasibleReason) {
                            infeasibleReason = `共點 ${lc.id} 無法同時落在線上`;
                        }
                        continue;
                    }
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    const len = Math.hypot(dx, dy);
                    if (len <= 0) {
                        infeasible = true;
                        continue;
                    }
                    const dirX = dx / len;
                    const dirY = dy / len;
                    const trackOffset = Number.isFinite(lc.maxLen)
                        ? 0
                        : getParamVal(lc.trackOffsetParam, 0);
                    const rawTrackLen = Number.isFinite(lc.maxLen)
                        ? lc.maxLen
                        : getParamVal(lc.trackLenParam, len);
                    const startDist = Math.max(0, Math.min(trackOffset, len));
                    const endDist = Math.max(startDist, Math.min(startDist + Math.max(0, rawTrackLen), len));
                    const seed = (prevPoints && prevPoints[lc.id]) || points[lc.id] || getInitialPoint(lc.id);
                    const seedX = seed ? seed.x : (a.x + dirX * startDist);
                    const seedY = seed ? seed.y : (a.y + dirY * startDist);
                    const proj = (seedX - a.x) * dirX + (seedY - a.y) * dirY;
                    const t = lc.forceThrough ? endDist : Math.max(startDist, Math.min(endDist, proj));
                    points[lc.id] = { x: a.x + dirX * t, y: a.y + dirY * t };
                    lineChanged = true;
                    continue;
                }

                const otherId = distConstraint.a === lc.id ? distConstraint.b : distConstraint.a;
                const center = points[otherId] || getInitialPoint(otherId);
                const r = distConstraint.len || 0;
                if (!center || r <= 0) continue;

                let options = solveLineCircleIntersection(a, b, center, r, Boolean(lc.extendLine));
                if (!options.length) {
                    infeasible = true;
                    if (!infeasibleReason) {
                        infeasibleReason = `共點 ${lc.id} 無法落在軌道或長度條件`;
                    }
                    continue;
                }

                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy);
                if (len > 0 && (lc.trackLenParam || lc.trackOffsetParam || Number.isFinite(lc.maxLen))) {
                    const dirX = dx / len;
                    const dirY = dy / len;
                    let trackOffset = Number.isFinite(lc.maxLen)
                        ? 0
                        : getEffectiveParamVal(lc.trackOffsetParam, 0);
                    let rawTrackLen = Number.isFinite(lc.maxLen)
                        ? lc.maxLen
                        : getEffectiveParamVal(lc.trackLenParam, len);

                    let startDist = Math.max(0, trackOffset);
                    let endDist = Math.max(startDist, startDist + Math.max(0, rawTrackLen));
                    if (!lc.extendLine) {
                        startDist = Math.min(startDist, len);
                        endDist = Math.min(endDist, len);
                    }

                    const filtered = options.filter(opt => {
                        const tx = (opt.x - a.x) * dirX + (opt.y - a.y) * dirY;
                        return tx >= startDist - 1e-6 && tx <= endDist + 1e-6;
                    });
                    if (!filtered.length && lc.autoExpand && lc.trackLenParam) {
                        const pick = options[0];
                        if (pick) {
                            const proj = (pick.x - a.x) * dirX + (pick.y - a.y) * dirY;
                            const newStart = Math.max(0, Math.min(startDist, proj));
                            const newEnd = Math.max(newStart, Math.max(endDist, proj));
                            autoParams[lc.trackOffsetParam] = newStart;
                            autoParams[lc.trackLenParam] = newEnd - newStart;
                            trackOffset = newStart;
                            rawTrackLen = newEnd - newStart;
                            startDist = newStart;
                            endDist = newEnd;
                        }
                    } else if (!filtered.length) {
                        infeasible = true;
                        if (!infeasibleReason) {
                            infeasibleReason = `共點 ${lc.id} 超出滑軌範圍`;
                        }
                        continue;
                    }
                    options = options.filter(opt => {
                        const tx = (opt.x - a.x) * dirX + (opt.y - a.y) * dirY;
                        return tx >= startDist - 1e-6 && tx <= endDist + 1e-6;
                    });
                }

                let chosen = null;
                const prev = (prevPoints && prevPoints[lc.id]) || points[lc.id] || null;
                if (prev) {
                    const d0 = Math.hypot(options[0].x - prev.x, options[0].y - prev.y);
                    const d1 = options[1] ? Math.hypot(options[1].x - prev.x, options[1].y - prev.y) : Infinity;
                    chosen = d0 <= d1 ? options[0] : options[1];
                } else {
                    chosen = lc.sign === -1 && options[1] ? options[1] : options[0];
                }

                if (chosen) {
                    points[lc.id] = chosen;
                    lineChanged = true;
                }
            }
        }
    }
    // 桿上孔位/滑軌點可能在線約束階段才解出；再跑一次距離約束，讓接在孔位上的後續連桿能被推出。
    solveDistanceConstraints();

    if (!infeasible) {
        lineConstraints.forEach(lc => {
            if (!lc.hard) return;
            const pt = points[lc.id];
            const a = points[lc.line_p1] || getInitialPoint(lc.line_p1);
            const b = points[lc.line_p2] || getInitialPoint(lc.line_p2);
            if (!pt || !a || !b) {
                infeasible = true;
                if (!infeasibleReason) {
                    const missing = [];
                    if (!pt) missing.push(lc.id);
                    if (!a) missing.push(lc.line_p1);
                    if (!b) missing.push(lc.line_p2);
                    infeasibleReason = `共點 ${lc.id} 無法求出座標（缺: ${missing.join(', ')}）`;
                }
                return;
            }
            const vx = b.x - a.x;
            const vy = b.y - a.y;
            const denom = Math.hypot(vx, vy);
            if (denom <= 0) {
                infeasible = true;
                if (!infeasibleReason) {
                    infeasibleReason = `共點 ${lc.id} 無法求出座標（線段長度為 0）`;
                }
                return;
            }
            const dist = Math.abs((pt.x - a.x) * vy - (pt.y - a.y) * vx) / denom;
            if (dist > tol) {
                infeasible = true;
                if (!infeasibleReason) {
                    infeasibleReason = `共點 ${lc.id} 無法落在線上`;
                }
            }
        });
    }

    if (!infeasible) {
        components.forEach(c => {
            if (c.type !== 'slider' || !c.p3?.id || !holeIds.has(c.p3.id)) return;
            const p1 = points[c.p1?.id];
            const p2 = points[c.p2?.id];
            const p3 = points[c.p3.id];
            if (!p1 || !p2 || !p3) {
                infeasible = true;
                return;
            }
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            if (len <= 0) {
                infeasible = true;
                return;
            }
            const dirX = dx / len;
            const dirY = dy / len;
            const trackOffset = getEffectiveParamVal(c.trackOffsetParam, 0);
            const rawTrackLen = getEffectiveParamVal(c.trackLenParam, len);
            const startDist = Math.max(0, Math.min(trackOffset, len));
            const endDist = Math.max(startDist, Math.min(startDist + Math.max(0, rawTrackLen), len));
            const proj = (p3.x - p1.x) * dirX + (p3.y - p1.y) * dirY;
            if (proj < startDist - tol || proj > endDist + tol) {
                infeasible = true;
                if (!infeasibleReason) {
                    infeasibleReason = `共點 ${c.p3.id} 超出滑軌範圍`;
                }
            }
        });
    }

    if (!infeasibleReason) {
        for (const c of components) {
            if (c.type !== 'slider' || !c.p3?.id || !holeIds.has(c.p3.id)) continue;
            const p1 = points[c.p1?.id];
            const p2 = points[c.p2?.id];
            const p3 = points[c.p3.id];
            if (!p1 || !p2 || !p3) {
                const missing = [];
                if (!p1) missing.push(c.p1?.id || 'P1');
                if (!p2) missing.push(c.p2?.id || 'P2');
                if (!p3) missing.push(c.p3.id);
                infeasibleReason = `共點 ${c.p3.id} 無法求出座標（缺: ${missing.join(', ')}）`;
                break;
            }
            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            const trackOffset = getParamVal(c.trackOffsetParam, 0);
            const rawTrackLen = getParamVal(c.trackLenParam, len);
            const startDist = Math.max(0, Math.min(trackOffset, len));
            const endDist = Math.max(startDist, Math.min(startDist + Math.max(0, rawTrackLen), len));
            const proj = len > 0 ? ((p3.x - p1.x) * (dx / len) + (p3.y - p1.y) * (dy / len)) : 0;
            infeasibleReason = `共點 ${c.p3.id}：|P2-H1|≈${proj.toFixed(2)}，軌道範圍=[${startDist.toFixed(2)}, ${endDist.toFixed(2)}]`;
            break;
        }
    }

    const unresolvedPointIds = [...pointIds].filter(id => !points[id]);

    if (!infeasible) {
        // Rigid bodies: plate vertices and lattice holes (local-hole triangles).
        const rigid = new Set([...triangles.values()].flatMap(t => [t.p1, t.p2, t.p3]));
        const prev = id => prevPoints?.[id] || getInitialPoint(id);
        for (const pid of pointIds) {
            if (points[pid]) continue;
            const related = constraints
                .filter(c => c.a === pid || c.b === pid)
                .map(c => {
                    const otherId = c.a === pid ? c.b : c.a;
                    return { ...c, otherId };
                })
                .filter(c => points[c.otherId]);

            if (!related.length) continue;
            const pick = related[0];
            const other = points[pick.otherId];
            const len = pick.len || 0;
            // A free end keeps its previous angle from the end already placed, so nothing stretches.
            const seed = prev(pid) || { x: other.x + len, y: other.y };
            const from = prev(pick.otherId) || other;
            let dx = seed.x - from.x;
            let dy = seed.y - from.y;
            const d = Math.hypot(dx, dy);
            if (d === 0) {
                dx = len;
                dy = 0;
            } else {
                dx = (dx / d) * len;
                dy = (dy / d) * len;
            }
            const at = { x: other.x + dx, y: other.y + dy };
            // A seed that breaks another rigid distance is re-solved from the body's placed points.
            if (rigid.has(pid) && related.some(c => Math.abs(Math.hypot(at.x - points[c.otherId].x, at.y - points[c.otherId].y) - c.len) > tol)) solveDistanceConstraints(id => rigid.has(id));
            points[pid] ||= at;
        }
    }

    const seedPoint = (pt) => {
        if (!pt || !pt.id || points[pt.id]) return;
        const x = Number(pt.x);
        const y = Number(pt.y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
            points[pt.id] = { x, y };
        }
    };

    components.forEach((c) => {
        if (c.type !== 'slider') return;
        seedPoint(c.p1);
        seedPoint(c.p2);
        seedPoint(c.p3);
    });

    // 多餘的閉環約束可能沒有參與兩圓求交；完成後仍須核對每支桿，
    // 避免把不符合設定長度的組裝回報為有效解。
    components.forEach(c => {
        if (c.type !== 'bar' || !c.lenParam) return;
        const a = points[c.p1?.id], b = points[c.p2?.id];
        const baseLength = getParamVal(c.lenParam, 0);
        // 伸縮輸入的約束長度包含行程，不能以收回時的桿長驗證。
        const length = c.isInput && c.style === 'piston'
            ? baseLength + getLinearShift(c.physicalMotor || c.physical_motor) : baseLength;
        if (!Number.isFinite(length) || length <= 0) {
            infeasible = true;
            if (!infeasibleReason) infeasibleReason = `桿件 ${c.id} 的有效長度必須是有限正數`;
            return;
        }
        if (!a || !b) return;
        const actual = Math.hypot(b.x - a.x, b.y - a.y);
        if (!Number.isFinite(actual) || Math.abs(actual - length) > tol) {
            infeasible = true;
            if (!infeasibleReason) infeasibleReason = `桿件 ${c.id} 無法保持設定長度 ${length} mm`;
        }
    });

    // A driven vertex can already be solved before triangle constraints run.
    // Validate all three edges, including the edge not used for intersection.
    constraints.filter(c => c.type === 'tri' || c.type === 'hole').forEach(c => {
        // Ground-to-ground geometry is prescribed by anchors (legacy dimensions may be rounded).
        if (fixedIds.has(c.a) && fixedIds.has(c.b)) return;
        const a = points[c.a], b = points[c.b];
        if (!a || !b) return;
        const actual = Math.hypot(b.x - a.x, b.y - a.y);
        if (!Number.isFinite(actual) || Math.abs(actual - c.len) > tol) {
            infeasible = true;
            if (!infeasibleReason) infeasibleReason = `${c.triId ? '三角板 ' + c.triId : '孔 ' + c.b} 無法保持設定孔距 ${c.len} mm`;
        }
    });

    // A lattice hole keeps its side of the body's base line; distances alone also admit the mirrored position.
    triangles.forEach((t, id) => {
        const a = points[t.p1], b = points[t.p2], h = points[t.p3];
        if (!id.startsWith('localHole.') || !a || !b || !h) return;
        const side = ((b.x - a.x) * (h.y - a.y) - (b.y - a.y) * (h.x - a.x)) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
        if (Math.abs(side) > 0.5 && side * t.sign < 0) {
            infeasible = true;
            if (!infeasibleReason) infeasibleReason = `孔 ${t.p3} 翻到了板件的另一側`;
        }
    });

    for (const [id, point] of Object.entries(points)) {
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
            infeasible = true;
            if (!infeasibleReason) infeasibleReason = `接點 ${id} 的座標不是有限數值`;
        }
    }

    return {
        isValid: !infeasible,
        isUnderconstrained: !infeasible && unresolvedPointIds.length > 0,
        unresolvedPointIds,
        points,
        dyadQualities: dyadQualities || {},
        B: points[topology.tracePoint],
        errorReason: infeasibleReason || null,
        autoParams: Object.keys(autoParams).length ? autoParams : null
    };
}

/**
 * 自動從連桿關係推導 Dyad 步驟
 * 當使用者只定義了連桿 (Link) 而沒定義 Dyad 步驟時，此函數會自動補足。
 */
function autoDyadFromLinks(topo, params) {
    if (!topo || !topo.steps) return topo;

    const steps = [...topo.steps];
    const solved = new Set();
    const stepMap = new Map();

    // 初始化已解點 (Ground & Input Crank)
    steps.forEach(s => {
        solved.add(s.id);
        stepMap.set(s.id, s);
    });

    // 收集連桿資訊 (優先從 visualization.links 獲取，因為 Wizard 會把 bar 放到這裡)
    const barLinks = [];
    if (topo.visualization && Array.isArray(topo.visualization.links)) {
        topo.visualization.links.forEach(l => {
            if (l.p1 && l.p2) {
                // 嘗試尋找長度參數
                // 優先序：l.len_param -> l.lenParam -> topo.params[l.id]? -> l.id
                let lenParam = l.len_param || l.lenParam;
                if (!lenParam && topo.params && topo.params[l.id] !== undefined) lenParam = l.id;
                if (!lenParam) return;

                barLinks.push({ p1: l.p1, p2: l.p2, len_param: lenParam });
            }
        });
    }

    // 迭代求解所有點位
    let changed = true;
    while (changed) {
        changed = false;

        // 找出所有「未解」但連接到「兩個已解點」的點
        const candidateConnections = new Map(); // pointId -> Array of { neighborId, lenParam }

        barLinks.forEach(l => {
            const id1 = l.p1;
            const id2 = l.p2;

            // 如果 id1 已解且 id2 未解
            if (solved.has(id1) && !solved.has(id2)) {
                if (!candidateConnections.has(id2)) candidateConnections.set(id2, []);
                candidateConnections.get(id2).push({ neighborId: id1, lenParam: l.len_param });
            }
            // 如果 id2 已解且 id1 未解
            if (solved.has(id2) && !solved.has(id1)) {
                if (!candidateConnections.has(id1)) candidateConnections.set(id1, []);
                candidateConnections.get(id1).push({ neighborId: id2, lenParam: l.len_param });
            }
        });

        candidateConnections.forEach((conns, pointId) => {
            if (conns.length >= 2) {
                // 自動生成一個 dyad 步驟
                const step = {
                    id: pointId,
                    type: 'dyad',
                    p1: conns[0].neighborId,
                    r1_param: conns[0].lenParam,
                    p2: conns[1].neighborId,
                    r2_param: conns[1].lenParam,
                    sign: 1, // 預設正向
                    isAutoGenerated: true
                };
                steps.push(step);
                solved.add(pointId);
                changed = true;
            }
        });
    }

    return { ...topo, steps };
}

/**
 * Infer ground distance parameters from links between ground points.
 * This allows fixed ground bars to be driven by len_param (e.g., L4).
 */
function autoGroundDistFromLinks(topo) {
    if (!topo || !topo.steps || !topo.visualization || !Array.isArray(topo.visualization.links)) {
        return topo;
    }

    const steps = topo.steps.map(s => ({ ...s }));
    const stepMap = new Map(steps.map(s => [s.id, s]));

    topo.visualization.links.forEach((link) => {
        if (!link || !link.p1 || !link.p2) return;
        const lenParam = link.len_param || link.lenParam;
        if (!lenParam) return;

        const s1 = stepMap.get(link.p1);
        const s2 = stepMap.get(link.p2);
        if (!s1 || !s2) return;
        if (s1.type !== 'ground' || s2.type !== 'ground') return;
        if (s1.dist_param || s2.dist_param) return;
        if (s1.x === undefined || s1.y === undefined || s2.x === undefined || s2.y === undefined) return;

        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0) return;

        s2.dist_param = lenParam;
        s2.ref_id = s1.id;
        s2.ux = dx / dist;
        s2.uy = dy / dist;
    });

    return { ...topo, steps };
}

/**
 * 通用求解函數
 * @param {Object|string} topologyOrParams - 機構定義或參數物件
 * @param {Object} [params] - 當前參數 (如果第一個參數是拓撲)
 */
export function solveTopology(topologyOrParams, params) {
    let topology, actualParams;

    if (params) {
        topology = topologyOrParams;
        actualParams = params;
    } else {
        actualParams = topologyOrParams || {};
        topology = actualParams.topology;
        if (typeof topology === 'string') {
            try {
                topology = JSON.parse(topology);
            } catch (e) {
                console.error("Solver: Invalid Topology JSON", e);
                return { isValid: false, errorType: 'invalid_topology' };
            }
        }
    }
    if (topology && topology._wizard_data && topology.bodyJoint !== false) {
        const gearError=gearTrain(topology._wizard_data,{...topology.params,...actualParams}).reason;
        if(gearError)return {isValid:false,isUnderconstrained:false,points:{},errorReason:gearError};
        const expanded=expandBarFusions(topology._wizard_data,{...topology.params,...actualParams});
        if(!expanded.ok)return {isValid:false,isUnderconstrained:false,points:{},errorReason:expanded.reason};
        const result=topology._wizard_data.some(c=>c.type==='slider'&&c.movingRail)
            ?solveConstraintClosure(topology,actualParams)
            :solveBodyJointTopology({...topology,_wizard_data:expanded.comps}, actualParams);
        restorePassiveHoles(topology._passiveLocalHoles,result.points);
        const fusionError=validateBarFusionPose(topology._wizard_data,result.points);
        if(fusionError){result.isValid=false;result.errorReason=fusionError;}
        if(topology._syringes){
            const source=topology._syringes;
            const check=validateSyringePose(source.comps,source.params,result.points);
            result.syringeValidation=check;
            if(result.isUnderconstrained){result.isValid=false;result.reason='仍有未受約束的活動接點，請檢查機架與連接。';}
            if(!check.ok||source.issues.length){result.isValid=false;result.reason=[...source.issues,...check.issues].join(' ');}
        }
        return result;
    }



    if (!topology || !topology.steps) {
        return { isValid: true, points: {}, B: undefined };
    }

    // Auto-infer ground distance parameters from links (for fixed ground bars).
    topology = autoGroundDistFromLinks(topology);

    // 自動補足缺失的 Dyad 步驟
    topology = autoDyadFromLinks(topology, actualParams);

    const points = {};
    const theta = deg2rad(actualParams.thetaDeg || actualParams.theta || 0);
    const motorAngles = actualParams && typeof actualParams.motorAngles === 'object'
        ? actualParams.motorAngles
        : null;
    const resolveMotorTheta = (motorId, fallbackTheta) => {
        if (!motorId) return fallbackTheta;
        const key = String(motorId);
        if (motorAngles && motorAngles[key] !== undefined) {
            return deg2rad(Number(motorAngles[key]) || 0);
        }
        const direct = actualParams[`theta_M${key}`] ?? actualParams[`motor_${key}`] ?? actualParams[`motor${key}`];
        if (direct !== undefined) {
            return deg2rad(Number(direct) || 0);
        }
        return fallbackTheta;
    };
    const getLinearShift = (motorId) => {
        if (!motorId) return 0;
        const key = String(motorId);

        // Priority A: UI standard motorAngles
        if (motorAngles && motorAngles[key] !== undefined) {
            return Number(motorAngles[key]) || 0;
        }

        // Priority B: Ext params (Ext1/ext1) from actualParams or topology.params
        const extKey = `Ext${key}`;
        const extKeyLower = `ext${key}`;
        if (actualParams[extKey] !== undefined) return Number(actualParams[extKey]) || 0;
        if (actualParams[extKeyLower] !== undefined) return Number(actualParams[extKeyLower]) || 0;
        if (topology && topology.params) {
            if (topology.params[extKey] !== undefined) return Number(topology.params[extKey]) || 0;
            if (topology.params[extKeyLower] !== undefined) return Number(topology.params[extKeyLower]) || 0;
        }

        // Priority C: motor1 / motor_1
        if (actualParams[`motor${key}`] !== undefined) return Number(actualParams[`motor${key}`]) || 0;
        if (actualParams[`motor_${key}`] !== undefined) return Number(actualParams[`motor_${key}`]) || 0;

        // Priority D: fallback theta for id=1
        if (key === '1') return Number(actualParams.theta || actualParams.thetaDeg || 0);
        return 0;
    };

    // Helper to get value: either direct number or from params
    const getVal = (step, key) => {
        // 1. 直接數值 (r1_val, len_val)
        const valDirect = step[key + '_val'];
        if (valDirect !== undefined) return Number(valDirect);

        // 2. 參數名稱 (r1_param, len_param)
        const paramName = step[key + '_param'];

        // 優先從 actualParams 找 (即 Slider 傳入的值)
        if (paramName && actualParams[paramName] !== undefined) return Number(actualParams[paramName]);

        // 次之從 topology.params 找 (即預設參數值)
        if (paramName && topology.params && topology.params[paramName] !== undefined) return Number(topology.params[paramName]);

        // 3. 回退方案：如果參數名剛好是數字字串
        if (paramName && !isNaN(parseFloat(paramName))) return Number(paramName);

        return 100; // 預設 100
    };

    // --- 自動任務排序 (確保 Ground > Crank > Others) ---
    // 這樣使用者在 JSON 中不論順序如何，計算都不會因為依賴點未解而掛掉
    const sortedSteps = [...topology.steps].sort((a, b) => {
        const order = { 'ground': 0, 'input_crank': 1, 'gear': 1, 'dyad': 2, 'rigid_triangle': 2, 'slider': 2, 'joint': 3 };
        const oa = order[a.type] ?? 99;
        const ob = order[b.type] ?? 99;
        if (oa !== ob) return oa - ob;

        // For ground points, resolve absolute points before dependent (ref_id) points.
        if (a.type === 'ground' && b.type === 'ground') {
            const aDep = Boolean(a.dist_param && a.ref_id);
            const bDep = Boolean(b.dist_param && b.ref_id);
            if (aDep !== bDep) return aDep ? 1 : -1;
        }

        return 0;
    });

    // 處理所有步驟
    for (const step of sortedSteps) {
        try {
            if (step.type === 'ground') {
                let x, y;

                if (step.dist_param) {
                    const dist = getVal(step, 'dist');
                    const ref = points[step.ref_id];
                    if (ref) {
                        x = ref.x + (step.ux || 0) * dist;
                        y = ref.y + (step.uy || 0) * dist;
                    } else {
                        x = step.x || 0;
                        y = step.y || 0;
                    }
                } else {
                    if (step.x_param) {
                        x = (step.x_offset || 0) + getVal(step, 'x');
                    } else {
                        x = step.x || 0;
                    }

                    if (step.y_param) {
                        y = (step.y_offset || 0) + getVal(step, 'y');
                    } else {
                        y = step.y || 0;
                    }
                }

                points[step.id] = { x: Number(x), y: Number(y) };
            }
            else if (step.type === 'input_crank') {
                const center = points[step.center];
                if (!center) throw new Error(`Missing center point ${step.center}`);

                const r = getVal(step, 'len');
                const motorId = step.physical_motor || step.physicalMotor;
                const baseTheta = resolveMotorTheta(motorId, theta);
                const ang = baseTheta + (deg2rad(step.phase_offset || 0));

                points[step.id] = {
                    x: center.x + r * Math.cos(ang),
                    y: center.y + r * Math.sin(ang)
                };
            }
            else if (step.type === 'gear') {
                // 齒輪輪緣輸出銷：和 input_crank 同形，只是角度被齒輪比耦合。
                // angle = sign·motorTheta·ratio + phase（從動輪 sign=-1、ratio=R_driver/R_driven）。
                const center = points[step.center];
                if (!center) throw new Error(`Missing center point ${step.center} for gear`);
                const r = getVal(step, 'len');
                const baseTheta = resolveMotorTheta(step.motor, theta);
                const sign = (step.sign === -1) ? -1 : 1;
                const ratio = Number(step.ratio) || 1;
                const ang = sign * baseTheta * ratio + deg2rad(step.phase_offset || 0);
                points[step.id] = {
                    x: center.x + r * Math.cos(ang),
                    y: center.y + r * Math.sin(ang)
                };
            }
            else if (step.type === 'input_linear') {
                const p1 = points[step.p1];
                if (p1) {
                    // 方向＝軌道單位向量。注意 ux 可能為 0（垂直軌道），不能用 || 預設成 1，
                    // 否則垂直/斜向的線性致動件方向會被硬掰成水平（早期 bug）。
                    const ux = Number.isFinite(step.ux) ? Number(step.ux) : 1;
                    const uy = Number.isFinite(step.uy) ? Number(step.uy) : 0;

                    // 1. 讀取基礎長度（桿活塞寫 baseLen、滑塊輸入寫 baseDist，兩者都收）
                    let baseLen = Number(step.baseLen ?? step.baseDist ?? 0);
                    const lp = step.len_param;
                    if (lp) {
                        if (actualParams[lp] !== undefined) baseLen = Number(actualParams[lp]);
                        else if (topology.params && topology.params[lp] !== undefined) baseLen = Number(topology.params[lp]);
                    }

                    // 2. 讀取位移量 (Ext1, Ext2...)
                    const motorId = String(step.valve_id || '1');
                    const shift = getLinearShift(motorId);

                    const currentLen = baseLen + shift;

                    points[step.id] = {
                        x: p1.x + ux * currentLen,
                        y: p1.y + uy * currentLen
                    };
                }
            }
            else if (step.type === 'rigid_triangle') {
                const p1 = points[step.p1];
                const p2 = points[step.p2];
                if (!p1 || !p2) {
                    continue;
                }

                const baseLen = getVal(step, 'g') || Math.hypot(p2.x - p1.x, p2.y - p1.y);
                const r1 = getVal(step, 'r1');
                const r2 = getVal(step, 'r2');

                const localOptions = solveIntersectionOptions({ x: 0, y: 0 }, r1, { x: baseLen, y: 0 }, r2);
                if (!localOptions.length) {
                    continue;
                }

                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const actualBase = Math.hypot(dx, dy);
                if (actualBase <= 0) {
                    continue;
                }

                if (Math.abs(actualBase - baseLen) > 1e-3) {
                    continue;
                }

                const ux = dx / actualBase;
                const uy = dy / actualBase;
                const local = step.sign === -1 ? localOptions[1] : localOptions[0];

                points[step.id] = {
                    x: p1.x + (ux * local.x - uy * local.y),
                    y: p1.y + (uy * local.x + ux * local.y)
                };
            }
            else if (step.type === 'slider') {
                const p1 = points[step.p1];
                const a = points[step.line_p1];
                const b = points[step.line_p2];
                if (!p1 || !a || !b) {
                    continue;
                }

                const r = getVal(step, 'r');
                const options = solveLineCircleIntersection(a, b, p1, r);
                if (!options.length) {
                    continue;
                }

                let chosen = null;
                const prevPoints = actualParams && actualParams._prevPoints;
                const prev = prevPoints ? prevPoints[step.id] : null;
                if (prev) {
                    const d0 = Math.hypot(options[0].x - prev.x, options[0].y - prev.y);
                    const d1 = options[1] ? Math.hypot(options[1].x - prev.x, options[1].y - prev.y) : Infinity;
                    chosen = d0 <= d1 ? options[0] : options[1];
                } else {
                    chosen = step.sign === -1 && options[1] ? options[1] : options[0];
                }
                if (chosen) points[step.id] = chosen;
            }
            else if (step.type === 'dyad') {
                const p1 = points[step.p1];
                const p2 = points[step.p2];
                if (!p1 || !p2) {
                    // console.warn(`Solver: Missing points for dyad ${step.id}`);
                    continue; // Best effort
                }
                const r1 = getVal(step, 'r1');
                const r2 = getVal(step, 'r2');
                const options = solveIntersectionOptions(p1, r1, p2, r2);

                if (!options.length) {
                    // console.warn(`Solver: No intersection for dyad ${step.id}`);
                    continue; // Best effort
                }

                let chosen = null;
                const prevPoints = actualParams && actualParams._prevPoints;
                const prev = prevPoints ? prevPoints[step.id] : null;

                if (prev) {
                    const d0 = Math.hypot(options[0].x - prev.x, options[0].y - prev.y);
                    const d1 = Math.hypot(options[1].x - prev.x, options[1].y - prev.y);
                    chosen = d0 <= d1 ? options[0] : options[1];
                } else {
                    chosen = step.sign === -1 ? options[1] : options[0];
                }
                points[step.id] = chosen;
            }
            else if (step.type === 'point_on_link') {
                const p1 = points[step.p1];
                const p2 = points[step.p2];
                if (!p1 || !p2) continue;

                const dist = getVal(step, 'dist');
                const dx = p2.x - p1.x;
                const dy = p2.y - p1.y;
                const L = Math.hypot(dx, dy);

                if (L > 0) {
                    points[step.id] = {
                        x: p1.x + (dx / L) * dist,
                        y: p1.y + (dy / L) * dist
                    };
                } else {
                    points[step.id] = { ...p1 };
                }
            }
            else if (step.type === 'joint') {
                // Static point (typically for visualization of unsolved parts)
                if (points[step.id] === undefined) {
                    points[step.id] = { x: Number(step.x || 0), y: Number(step.y || 0) };
                }
            }
        } catch (e) {
            console.error("Solver Error at step", step.id, e);
        }
    }

    // 獲取追蹤點
    const B = points[topology.tracePoint];

    // 嚴格驗證機制：檢查所有關鍵步驟是否都有解
    // 如果有 Dyad 或 Crank 解不出來 (undefined/NaN)，則視為機構卡死
    let allResolved = true;
    for (const s of topology.steps) {
        if ((s.type === 'dyad' || s.type === 'rigid_triangle' || s.type === 'slider' || s.type === 'input_crank') && !points[s.id]) {
            allResolved = false;
            break;
        }
    }

    return {
        isValid: allResolved && Object.values(points).every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)),
        points,
        B
    };
}

/**
 * 掃描 Helper
 */
/** 掃描共用防護：避免零步距、浮點不前進或過密取樣鎖住 UI。 */
export function validateSweepRange(startDeg, endDeg, stepDeg) {
    if (![startDeg, endDeg, stepDeg].every(Number.isFinite) || stepDeg <= 0 ||
        (startDeg <= endDeg && (startDeg + stepDeg <= startDeg || endDeg + stepDeg <= endDeg ||
            (endDeg - startDeg) / stepDeg > 100000))) {
        throw new RangeError('掃描起訖必須是有限數值，步距須為正數且可前進，取樣間隔不得超過 100000 個');
    }
}

export function sweepTopology(topology, params, startDeg, endDeg, stepDeg) {
    validateSweepRange(startDeg, endDeg, stepDeg);
    const results = [];
    const validRanges = [];
    const invalidRanges = [];
    let currentValid = null;
    let currentInvalid = null;
    let prevPoints = null;

    // sweepMotor：多馬達機構掃「指定那顆」——掃描角同步寫進 motorAngles[sweepMotor]，
    // 其餘馬達保持 params.motorAngles 的凍結角。未指定時沿用單馬達行為（th 只走 thetaDeg fallback）。
    const sweepMotor = params && params.sweepMotor ? String(params.sweepMotor) : null;

    for (let th = startDeg; th <= endDeg; th += stepDeg) {
        const stepParams = { ...params, thetaDeg: th, _prevPoints: prevPoints };
        if (sweepMotor) stepParams.motorAngles = { ...(params.motorAngles || {}), [sweepMotor]: th };
        const sol = solveTopology(topology, stepParams);
        const isValid = sol.isValid;

        results.push({
            theta: th,
            isValid,
            B: isValid ? sol.B : null,
            points: isValid ? sol.points : null
        });

        if (isValid) {
            prevPoints = sol.points;
            if (currentInvalid) { invalidRanges.push(currentInvalid); currentInvalid = null; }
            if (!currentValid) currentValid = { start: th, end: th };
            else currentValid.end = th;
        } else {
            if (currentValid) { validRanges.push(currentValid); currentValid = null; }
            if (!currentInvalid) currentInvalid = { start: th, end: th };
            else currentInvalid.end = th;
        }
    }
    if (currentValid) validRanges.push(currentValid);
    if (currentInvalid) invalidRanges.push(currentInvalid);

    return { results, validRanges, invalidRanges };
}

/**
 * 計算軌跡統計資料
 */
export function calculateTrajectoryStats(results) {
    const validPoints = results.filter(r => r.isValid && r.B).map(r => r.B);
    if (validPoints.length === 0) return null;

    const xs = validPoints.map(p => p.x);
    const ys = validPoints.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);

    return {
        rangeX: maxX - minX,
        rangeY: maxY - minY,
        totalRange: Math.hypot(maxX - minX, maxY - minY)
    };
}

/**
 * blocks / transmission-render
 *
 * 傳動零件的 SVG 畫法。呼叫端注入座標投影與參數讀取，
 * 本模組因此不持有 Blocks 狀態，也不依賴 app.js。
 */

import { buildOpenBeltPath, gearMeshPhaseDeg, sprocketOutline } from './transmission-geometry.js';
import { CHAIN_25, checkChainDrive } from '../core/chain-drive.js';
import { createGearPath, createRackPath } from '../utils/gear-geometry.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = tag => document.createElementNS(SVG_NS, tag);

export function drawGear({ component, points, svg, scale, project, params, gearById, selected, meshOff, interactionBlocked, onSelect, onRotate }) {
  if (!component.p1 || !component.p2) return null;
  const teeth = Math.max(6, Math.round(Number(component.teeth) || 12));
  const radius = Number(params[component.radiusParam]) || 40;
  const polygonPoints = createGearPath({ teeth, module: 2 * radius / teeth })
    .map(point => `${(point.x * scale).toFixed(2)},${(-point.y * scale).toFixed(2)}`).join(' ');
  const meshPhase = gearMeshPhaseDeg(component, points, gearById);
  const color = component.color || '#b0772e';
  const group = svgEl('g'), polygon = svgEl('polygon');
  polygon.setAttribute('data-pick-component', component.id);
  polygon.setAttribute('points', polygonPoints);
  polygon.setAttribute('fill', color + (selected ? '55' : '33'));
  polygon.setAttribute('stroke', meshOff ? '#e74c3c' : (selected ? '#e67e22' : color));
  polygon.setAttribute('stroke-width', Math.max(1, (selected ? 2.4 : 1.4) * scale));
  polygon.setAttribute('stroke-linejoin', 'round');
  if (meshOff) {
    polygon.setAttribute('stroke-dasharray', `${(4 * scale).toFixed(1)},${(3 * scale).toFixed(1)}`);
    const title = svgEl('title');
    title.textContent = '這對齒輪的兩個軸心都已固定，但中心距不等於 Ra+Rb，沒對好咬合——把其中一個中心拖到嚙合圓上再固定';
    polygon.appendChild(title);
  }
  polygon.style.cursor = 'pointer';
  polygon.addEventListener('pointerdown', event => {
    if (interactionBlocked()) return;
    event.stopPropagation();
    onSelect(component.id);
  });
  group.appendChild(polygon);
  svg.appendChild(group);

  const bolt = svgEl('circle');
  const pinHoleRadius = Math.max(1, Number(component.pinHoleDiameter) || 5) / 2;
  bolt.setAttribute('r', Math.max(2.5, pinHoleRadius * scale));
  bolt.setAttribute('fill', '#ffffff');
  bolt.setAttribute('stroke', color);
  bolt.setAttribute('stroke-width', Math.max(1.5, 2 * scale));
  bolt.style.cursor = 'grab';
  bolt.addEventListener('pointerdown', event => onRotate(event, component.id));
  const title = svgEl('title'); title.textContent = '拖曳旋轉齒輪輸出孔'; bolt.appendChild(title);
  svg.appendChild(bolt);

  const hideBolt = component.standardBlank?.kind === 'gear';
  const update = current => {
    const center = current[component.p1.id], pin = current[component.p2.id];
    const valid = center && pin && Number.isFinite(center.x) && Number.isFinite(pin.x);
    group.style.display = valid ? '' : 'none'; bolt.style.display = valid && !hideBolt ? '' : 'none';
    if (!valid) return;
    const angle = Math.atan2(pin.y - center.y, pin.x - center.x) * 180 / Math.PI;
    const centerPx = project(center), pinPx = project(pin);
    group.setAttribute('transform', `translate(${centerPx.x} ${centerPx.y}) rotate(${-(angle + meshPhase)})`);
    bolt.setAttribute('cx', pinPx.x); bolt.setAttribute('cy', pinPx.y);
  };
  update(points);
  return update;
}

export function drawPulley({ component, points, svg, scale, project, radius, pinRadius, selected = false, interactionBlocked = () => false, onSelect = null }) {
  if (!component.p1 || !component.p2) return null;
  const R = radius(component);
  const pinR = pinRadius(component, R);
  const color = component.color || '#d35400';
  const group = svgEl('g');
  const add = (tag, attrs) => {
    const el = svgEl(tag);
    Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value));
    group.appendChild(el);
  };
  if (component.kind === 'sprocket') {
    // 鏈輪：外形是一圈滾子槽與齒尖；節圓畫成細虛線（鏈條中心走的位置）。
    const outline = sprocketOutline(component.teeth).map(q => `${(q.x * scale).toFixed(2)},${(-q.y * scale).toFixed(2)}`).join(' ');
    add('polygon', { points: outline, fill: color + (selected ? '55' : '26'), stroke: selected ? '#e67e22' : color, 'stroke-width': Math.max(1, (selected ? 2 : 1.2) * scale), 'stroke-linejoin': 'round' });
    if (onSelect) {
      // 點鏈輪本體＝選取（開鏈輪面板）；其他皮帶輪沒有這個互動。
      const body = group.lastChild;
      body.setAttribute('data-pick-component', component.id);
      body.style.cursor = 'pointer';
      body.addEventListener('pointerdown', event => {
        if (interactionBlocked()) return;
        event.stopPropagation();
        onSelect(component.id);
      });
    }
    add('circle', { r: Math.max(1, R * scale), fill: 'none', stroke: '#475569', 'stroke-width': Math.max(0.7, 0.9 * scale), 'stroke-dasharray': `${(2 * scale).toFixed(1)},${(2 * scale).toFixed(1)}`, opacity: '0.6' });
  } else {
    add('circle', { r: Math.max(1, R * scale), fill: color + '26', stroke: color, 'stroke-width': Math.max(1.8, 2.4 * scale) });
    add('circle', { r: Math.max(1, (R - 3) * scale), fill: 'none', stroke: '#7f4a17', 'stroke-width': Math.max(0.9, 1.2 * scale), opacity: '0.55' });
  }
  add('line', { x1: '0', y1: '0', x2: (pinR * scale).toFixed(2), y2: '0', stroke: color, 'stroke-width': Math.max(1.2, 1.8 * scale), 'stroke-linecap': 'round' });
  add('circle', { r: Math.max(3, 4 * scale), fill: '#ffffff', stroke: color, 'stroke-width': Math.max(1.4, 1.8 * scale) });
  svg.appendChild(group);
  const bolt = svgEl('circle');
  bolt.setAttribute('r', Math.max(2.5, 3.6 * scale));
  bolt.setAttribute('fill', '#ffffff');
  bolt.setAttribute('stroke', color);
  bolt.setAttribute('stroke-width', Math.max(1.3, 1.8 * scale));
  bolt.style.pointerEvents = 'none';
  svg.appendChild(bolt);

  const update = current => {
    const center = current[component.p1.id], pin = current[component.p2.id];
    const valid = center && pin && Number.isFinite(center.x) && Number.isFinite(pin.x);
    group.style.display = valid ? '' : 'none';
    bolt.style.display = valid ? '' : 'none';
    if (!valid) return;
    const deg = Math.atan2(pin.y - center.y, pin.x - center.x) * 180 / Math.PI;
    const c = project(center), p = project(pin);
    group.setAttribute('transform', `translate(${c.x} ${c.y}) rotate(${-deg})`);
    bolt.setAttribute('cx', p.x);
    bolt.setAttribute('cy', p.y);
  };
  update(points);
  return update;
}

export function drawBelt({ component, points, comps, theta, svg, scale, project, radius }) {
  const driver = component.driver ? comps.find(part => part.type === 'pulley' && part.id === component.driver) : null;
  const driven = component.driven ? comps.find(part => part.type === 'pulley' && part.id === component.driven) : null;
  if (!driver?.p1 || !driven?.p1) return null;
  const color = component.color || '#2c3e50';
  const isChain = component.kind === 'chain';
  const style = (el, attrs) => { Object.entries(attrs).forEach(([name, value]) => el.setAttribute(name, value)); el.style.pointerEvents = 'none'; svg.appendChild(el); };
  const path = svgEl('path');
  const motion = svgEl('path');
  // 鏈條：深色鏈板當底、淺色細線形成雙線、每一節一個滾子圓點（點距＝路徑長 ÷ 鏈節數，所以接縫處不會擠在一起）。
  const plateW = Math.max(3.4, CHAIN_25.plateHeight * scale);
  if (isChain) {
    style(path, { fill: 'none', stroke: color, 'stroke-width': plateW, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: '0.95' });
    style(motion, { fill: 'none', stroke: '#e2e8f0', 'stroke-width': plateW * 0.42, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: '0.9' });
  } else {
    style(path, { fill: 'none', stroke: color, 'stroke-width': Math.max(2.8, 4.4 * scale), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: '0.82' });
    style(motion, { fill: 'none', stroke: '#f8fafc', 'stroke-width': Math.max(0.8, 1.2 * scale), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': `${(5 * scale).toFixed(1)},${(13 * scale).toFixed(1)}`, opacity: '0.62' });
  }
  const rollers = isChain ? svgEl('path') : null;
  if (rollers) style(rollers, { fill: 'none', stroke: '#0f172a', 'stroke-width': Math.max(2.2, CHAIN_25.rollerDiameter * scale), 'stroke-linecap': 'round' });
  const links = Math.max(2, Math.round(Number(component.links) || 0));
  const update = current => {
    const a = current[driver.p1.id], b = current[driven.p1.id];
    const valid = a && b && Number.isFinite(a.x) && Number.isFinite(b.x);
    const nodes = rollers ? [path, motion, rollers] : [path, motion];
    nodes.forEach(el => { el.style.display = valid ? '' : 'none'; });
    if (!valid) return;
    const d = buildOpenBeltPath(a, radius(driver), b, radius(driven), project);
    nodes.forEach(el => { el.style.display = d ? '' : 'none'; });
    if (!d) return;
    path.setAttribute('d', d); motion.setAttribute('d', d);
    if (rollers) {
      // 兩輪中心距不是整數偶數鏈節（或包角、外徑不合）時，鏈板改成警告色；不會自動搬動鏈輪。
      const bad = !checkChainDrive({ center: Math.hypot(b.x - a.x, b.y - a.y), teeth1: driver.teeth, teeth2: driven.teeth }).ok;
      path.setAttribute('stroke', bad ? '#d97706' : color);
      rollers.setAttribute('d', d);
      const total = typeof path.getTotalLength === 'function' ? path.getTotalLength() : 0;
      if (total > 0 && links) {
        const gap = total / links;
        // 鏈條走的距離＝馬達鏈輪轉過的齒數 × 節距，換成「第幾節」再乘點距。
        const turned = (Number(driver.teeth) || 12) * Number(theta()) / 360;
        rollers.setAttribute('stroke-dasharray', `0 ${gap.toFixed(3)}`);
        rollers.setAttribute('stroke-dashoffset', (-turned * gap).toFixed(2));
      }
      return;
    }
    const beltTravel = radius(driver) * Number(theta()) * Math.PI / 180 * scale;
    motion.setAttribute('stroke-dashoffset', (-beltTravel).toFixed(2));
  };
  update(points);
  return update;
}

function drawRackSlot(parent, component, { length, module, bodyHeight, phaseShift, scale }) {
  if (!component.slot) return;
  const slot = typeof component.slot === 'object' ? component.slot : {};
  const bodyH = Math.max(4, Number(bodyHeight) || module * 2.5);
  const slotLen = Math.max(8, Math.min(length - module * 3, Number(slot.length) || Math.max(24, length - 32)));
  const slotW = Math.max(2, Math.min(bodyH * 0.7, Number(slot.width) || Math.max(4, module * 1.25)));
  const slotY = -module * 1.25 - bodyH / 2 + (Number(slot.offset) || 0);
  // 限位：trimStart 縮短 -u 端、trimEnd 縮短 +u 端
  const trimS = Math.max(0, Number(slot.trimStart) || 0), trimE = Math.max(0, Number(slot.trimEnd) || 0);
  const x1 = (-slotLen / 2 + trimS + phaseShift) * scale, x2 = (slotLen / 2 - trimE + phaseShift) * scale;
  const y = -slotY * scale, r = slotW * scale / 2;
  const hole = svgEl('path');
  hole.setAttribute('d', [`M ${x1.toFixed(2)} ${(y-r).toFixed(2)}`, `L ${x2.toFixed(2)} ${(y-r).toFixed(2)}`, `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x2.toFixed(2)} ${(y+r).toFixed(2)}`, `L ${x1.toFixed(2)} ${(y+r).toFixed(2)}`, `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${x1.toFixed(2)} ${(y-r).toFixed(2)}`, 'Z'].join(' '));
  hole.setAttribute('fill', '#f7fafc'); hole.setAttribute('stroke', '#5d6d7e'); hole.setAttribute('stroke-width', Math.max(1, 1.1 * scale)); hole.setAttribute('stroke-linejoin', 'round'); hole.style.pointerEvents = 'none'; parent.appendChild(hole);
  const guide = svgEl('line');
  [['x1', x1], ['y1', y], ['x2', x2], ['y2', y]].forEach(([name, value]) => guide.setAttribute(name, value.toFixed(2)));
  guide.setAttribute('stroke', '#95a5a6'); guide.setAttribute('stroke-width', Math.max(1, .7 * scale)); guide.setAttribute('stroke-dasharray', `${(3 * scale).toFixed(1)},${(3 * scale).toFixed(1)}`); guide.style.pointerEvents = 'none'; parent.appendChild(guide);
}

export function drawRack({ component, points, comps, svg, scale, project, params, bodyHeightFor, phaseShiftFor, onSelectGear }) {
  if (!component.p1) return null;
  const pinion = component.pinion ? comps.find(part => part.type === 'gear' && part.id === component.pinion) : null;
  const teeth = pinion ? Math.max(6, Math.round(Number(pinion.teeth) || 12)) : 12;
  const radius = pinion ? (Number(params[pinion.radiusParam]) || 40) : 40;
  const module = 2 * radius / teeth;
  const length = (Number(params[component.lenParam]) || 160) + 2 * (Number(component.endMargin) || 12);
  const bodyHeight = bodyHeightFor(component, module);
  const axisDeg = Number(component.axisDeg) || 0;
  const phaseShift = phaseShiftFor(component, pinion, { length, module, teeth, axisDeg });
  const group = svgEl('g'), polygon = svgEl('polygon');
  polygon.setAttribute('points', createRackPath({ length, height: bodyHeight, module }).map(p => `${((p.x + phaseShift) * scale).toFixed(2)},${(-p.y * scale).toFixed(2)}`).join(' '));
  polygon.setAttribute('fill', (component.color || '#16a085') + '33');
  const selected = pinion && pinion.id === params.selectedGearId;
  polygon.setAttribute('stroke-width', Math.max(1, (selected ? 2.4 : 1.4) * scale)); polygon.setAttribute('stroke-linejoin', 'round'); polygon.style.cursor = 'pointer';
  polygon.addEventListener('pointerdown', event => { if (!pinion) return; event.stopPropagation(); onSelectGear(pinion.id); });
  group.appendChild(polygon); drawRackSlot(group, component, { length, module, bodyHeight, phaseShift, scale }); svg.appendChild(group);
  const update = current => {
    const ref = current[component.p1.id];
    const valid = ref && Number.isFinite(ref.x) && Number.isFinite(ref.y); group.style.display = valid ? '' : 'none'; if (!valid) return;
    let meshOff = false;
    if (pinion?.p1) { const center = current[pinion.p1.id] || pinion.p1; if (center && Number.isFinite(center.x)) { const a = axisDeg * Math.PI / 180, d = Math.abs((center.x-ref.x)*-Math.sin(a) + (center.y-ref.y)*Math.cos(a)); meshOff = Math.abs(d-radius) > Math.max(1, radius*.08); } }
    polygon.setAttribute('stroke', meshOff ? '#e74c3c' : (selected ? '#e67e22' : (component.color || '#16a085'))); polygon.setAttribute('stroke-dasharray', meshOff ? `${(4*scale).toFixed(1)},${(3*scale).toFixed(1)}` : '');
    const p = project(ref); group.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${-axisDeg})`);
  };
  update(points); return update;
}

// 齒輪輸出孔的較大拖曳命中區。繪製與互動外觀屬於傳動 UI，實際拖曳行為由 app 注入。
export function drawGearManualHandles({ gears, points, svg, scale, project, selectedGearId, onRotate, registerUpdate }) {
  gears.filter(gear => gear.p1 && gear.p2).forEach(gear => {
    const pinHoleRadius = Math.max(1, Number(gear.pinHoleDiameter) || 5) / 2;
    const group = svgEl('g'); group.style.cursor = 'grab';
    const hit = svgEl('circle'); hit.setAttribute('r', Math.max(13, pinHoleRadius * scale + 7)); hit.setAttribute('fill', 'transparent'); hit.setAttribute('stroke', 'none'); hit.addEventListener('pointerdown', event => onRotate(event, gear.id));
    const ring = svgEl('circle'); ring.setAttribute('r', Math.max(3.2, pinHoleRadius * scale)); ring.setAttribute('fill', '#ffffff'); ring.setAttribute('stroke', gear.id === selectedGearId ? '#e67e22' : (gear.color || '#b0772e')); ring.setAttribute('stroke-width', Math.max(1.8, 2.2 * scale)); ring.style.pointerEvents = 'none';
    const title = svgEl('title'); title.textContent = '拖曳旋轉齒輪輸出孔'; group.append(title, hit, ring); svg.appendChild(group);
    const update = current => { const pin = current[gear.p2.id]; const valid = pin && Number.isFinite(pin.x) && Number.isFinite(pin.y); group.style.display = valid ? '' : 'none'; if (valid) { const p = project(pin); group.setAttribute('transform', `translate(${p.x} ${p.y})`); } };
    update(points); registerUpdate(update);
  });
}

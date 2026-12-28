import { S } from './state.js';
// 標籤在選單打開時才由 overlap-labels.js 算（按需載入；點下時先預載，放開時通常已就緒）。
let labels;const loadLabels=()=>labels?Promise.resolve(labels):import('./overlap-labels.js').then(m=>labels=m);
function componentItem(c) {
  return c.fusedWith || c.type === 'pulley' && c.kind === 'sprocket' || ['gear','triangle','bar','slider'].includes(c.type) ? {kind:'component', id:c.id} : null;
}

/** Desktop: parts drawn exactly under the pointer, topmost first (no touch tolerance, no nearby holes). */
export function collectBodyCandidates(svg, x, y, comps) {
  const result = [], seen = new Set(); loadLabels();
  for (const el of svg.ownerDocument.elementsFromPoint(x, y)) {
    if (!svg.contains(el)) continue;
    const id = el.getAttribute('data-pick-component');
    const c = id && !seen.has(id) && comps.find(c => c.id === id);
    if (!c) continue;
    seen.add(id);
    const item = componentItem(c);
    if (item) result.push(item);
  }
  return result;
}

/** Mobile ambiguity picker: use rendered geometry, never change the work until chosen. */
export function collectPickCandidates(svg, x, y, comps) {
  const result = [], seen = new Set(); loadLabels();
  const add = item => { const key = `${item.kind}:${item.id}`; if (!seen.has(key)) { seen.add(key); result.push(item); } };
  const bounds = svg.getBoundingClientRect();
  if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return result;
  // Screen-space tolerance stays usable when the whole gripper is fitted on a phone.
  for (const el of svg.querySelectorAll('[data-id], [data-motor-hit]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const motor = el.getAttribute('data-motor-hit');
    if (Math.hypot(x - cx, y - cy) > (motor ? 28 : 24)) continue;
    add({ kind:'node', id:motor || el.getAttribute('data-id'), motor:!!motor });
  }
  // 只留最近的孔：格孔板縮小時 24 px 內會有一排孔，直接選最近的；同位置的孔仍交由選單辨識，不替使用者猜。
  const near=r=>{const e=svg.querySelector?.(`[data-id="${r.id}"]`)?.getBoundingClientRect();return e?Math.hypot(x-e.left-e.width/2,y-e.top-e.height/2):1e9;};
  const closest=Math.min(...result.map(near));
  for(let i=result.length;i--;)if(near(result[i])>closest+2)result.splice(i,1);
  for (const el of svg.ownerDocument.elementsFromPoint(x, y)) {
    if (!svg.contains(el)) continue;
    const id = el.getAttribute('data-pick-component');
    const c = id && comps.find(c => c.id === id);
    if (!c) continue;
    if (result.length===1 && !result[0].motor && result[0].kind==='node' && c.type==='bar' && [c.p1,c.p2].some(p=>p?.id===result[0].id)) continue;
    const item = componentItem(c);
    if (item) add(item);
  }
  return result.sort((a,b) => Number(b.motor || false) - Number(a.motor || false));
}

export function openOverlapPicker(items, choose) {
  if (items.some(i => !i.label)) { if (!labels) return loadLabels().then(() => openOverlapPicker(items, choose)); items = items.map(i => i.label ? i : {...i, label:labels.itemLabel(i, S.comps)}); }
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', '選取重疊物件');
  dialog.style.cssText = 'width:min(360px,calc(100vw - 32px));max-height:70vh;overflow:auto;border:1px solid var(--l2);border-radius:var(--r);padding:18px;color:var(--t1);background:var(--s1);box-shadow:0 12px 40px #0004';
  const heading = document.createElement('h3'); heading.textContent = '這裡有多個物件，要選哪一個？'; heading.style.margin = '0 0 12px'; dialog.appendChild(heading);
  const button = (label, action) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    b.style.cssText = 'display:block;width:100%;min-height:48px;margin:8px 0;padding:10px;text-align:left;white-space:normal;font:inherit;color:var(--t1);background:var(--s2);border:1px solid var(--l2);border-radius:var(--r)';
    // 手機放開畫布才開選單；同一手勢的合成 click 不可誤選剛出現的按鈕。
    let pressed=false;
    b.addEventListener('pointerdown',()=>{pressed=true;});
    b.addEventListener('pointercancel',()=>{pressed=false;});
    b.addEventListener('click',e=>{if(e.detail&&!pressed)return;pressed=false;action();});dialog.appendChild(b);return b;
  };
  for (const item of items) button(item.label, () => { dialog.close(); choose(item); }).setAttribute?.('data-pick',item.id);
  button('取消選取', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  // 點畫布放開後的合成 click 會落在剛打開的背景上：要先在選單上按下過，點背景才關閉。
  let armed=false; dialog.addEventListener('pointerdown', () => { armed=true; });
  dialog.addEventListener('click', e => { if (armed && e.target === dialog) { const r=dialog.getBoundingClientRect(); if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close(); } });
  document.body.appendChild(dialog); dialog.showModal();
}

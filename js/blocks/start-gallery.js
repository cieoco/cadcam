/** 「你的機構，從這裡開始。」功能範例卡（參考電路板外殼生成器的開始畫面）。
 *  從「說明 → 功能範例」開啟，不自動跳出（2026-12-28 使用者要求從空白開始）。用到才載入，不佔啟動大小。
 *  縮圖由 tools/capture-start-cards.mjs 用真實範例重錄（media/start/）。 */
import { COMMANDS } from './ui-commands.js';

export const START_SEEN_KEY = 'blocks.startGallerySeen';
// example＝走一般的範例載入流程（有「替換／保留」確認）；command＝執行指令清單裡的同一顆按鈕。
// 依機器人的功能分卡（2026-12-28 使用者確認，參考 Robomotus 的功能分類）；view3d＝縮圖取組立的 3D 畫面。電控托板尚無範例。
export const START_CARDS = [
  { n: 1, example: 'ball-intake-car', view3d: true, title: '整車：撿球車', text: '四輪底盤前面裝上滾輪進料。先看完成品，再拆開每個部分。', image: 'media/start/car.webp' },
  { n: 2, example: 'four-wheel-box-chassis', view3d: true, title: '底盤', text: '四顆 TT 馬達各帶一輪，側板與上下板用榫槽接合。', image: 'media/start/chassis.webp' },
  { n: 3, example: 'dual-roller-intake', view3d: true, title: '進料', text: '兩個滾輪反向轉，把地上的球夾進來；改滾輪外徑看間隙。', image: 'media/start/intake.webp' },
  { n: 4, example: 'scissor-lift', view3d: true, title: '升降', text: '舵機推動雙層剪刀架，平台一路往上。', image: 'media/start/lift.webp' },
  { n: 5, example: 'geared-reduction-lift', view3d: true, title: '手臂', text: '小齒輪帶大齒輪，轉得慢但力氣大，把手臂舉起來。', image: 'media/start/arm.webp' },
  { n: 6, example: 'rack-parallel-gripper', view3d: true, title: '夾爪', text: '一顆舵機帶兩支齒條，夾指保持平行開合。', image: 'media/start/gripper.webp' },
  { n: 7, example: 'flywheel-hood', view3d: true, title: '發射', text: '單飛輪加可調導板，改導板角度看出口方向。', image: 'media/start/launcher.webp' },
  { n: 8, example: 'empty-challenge', blank: true, title: '從空白放第一根桿', text: '選桿件的孔數，再點畫布放下第一根桿。', image: 'media/start/blank-bar.webp' }
];

/** 第一次開啟的判斷：沒看過、不是範例連結、沒有已存作品。app.js 用同樣條件開空白的機器人。 */
export const shouldShowStartGallery = ({ seen, urlExample, hasWork }) => !seen && !urlExample && !hasWork;

/** 點卡片：空白卡在畫布真的是空的時候直接開始畫桿；其他走範例流程或指令。 */
export function pickStartCard(card, { requestExample, runCommand, hasWork, startBar, showAssembly }) {
  if (card.example) return card.blank && !hasWork() ? startBar() : requestExample(card.example, card.view3d ? showAssembly : undefined);   // 由多片設計組成的，載入後先看整台
  return runCommand(card.command);
}
export const runCommand = id => {
  const c = COMMANDS.find(x => x.id === id);
  if (c) c.run[0] === '#' ? document.querySelector(c.run)?.click() : window.blocks[c.run.slice(14)]?.(...c.args || []);
};

const CSS = `.start-gallery{box-sizing:border-box;width:min(800px,calc(100vw - 16px));max-height:calc(100dvh - 16px);padding:0;border:1px solid var(--l1);border-radius:var(--r);color:var(--t1);background:var(--s1)}
.start-gallery::backdrop{background:#000a}.start-gallery[open]{display:flex;flex-direction:column}.start-gallery *{box-sizing:border-box}
.start-gallery header{display:flex;align-items:flex-start;gap:8px;padding:16px 18px 4px;flex:none}.start-gallery h2{flex:1;margin:0;font-size:22px;line-height:1.3}
.start-gallery .sg-sub{margin:0;padding:0 18px 10px;font-size:14px;color:var(--t2);flex:none}
.start-gallery .sg-x{flex:none;width:44px;height:44px;margin:-6px -8px 0 0;border:0;background:none;font-size:22px;color:var(--t2);cursor:pointer;border-radius:var(--r)}
.start-gallery ul{list-style:none;margin:0;padding:4px 18px 12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;overflow:auto;min-height:0}
.start-gallery .sg-card{display:grid;grid-template-columns:minmax(0,1fr);grid-template-areas:'img' 'n' 'title' 'text';align-content:start;width:100%;height:100%;padding:0 0 12px;text-align:left;font:inherit;color:inherit;background:var(--s1);border:1px solid var(--l1);border-radius:var(--r);overflow:hidden;cursor:pointer;gap:2px}
.start-gallery .sg-card:hover,.start-gallery .sg-card:focus-visible{border-color:var(--ac);box-shadow:0 0 0 2px #2c6fbb33;outline:none}
.start-gallery img{grid-area:img;align-self:start;display:block;width:100%;height:auto;aspect-ratio:8/5;object-fit:cover;background:var(--s2);border-bottom:1px solid var(--l1)}
.start-gallery .sg-n{grid-area:n;padding:8px 14px 0;font-size:12px;font-weight:700;color:var(--a2);letter-spacing:.08em}
.start-gallery .sg-title{grid-area:title;padding:0 14px;font-size:16px}.start-gallery .sg-text{grid-area:text;padding:0 14px;font-size:13px;line-height:1.5;color:var(--t2)}
.start-gallery footer{display:flex;align-items:center;gap:12px;padding:10px 18px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--l1);flex:none}
.start-gallery .sg-note{flex:1;margin:0;font-size:13px;color:var(--t2)}
.start-gallery .sg-robot{margin:0 18px 12px;flex:none}.start-gallery .sg-go{min-height:44px;padding:8px 22px;border:0;border-radius:var(--r);background:var(--ac);color:var(--on);font:inherit;font-weight:700;cursor:pointer}
@media(max-width:700px){.start-gallery h2{font-size:19px}.start-gallery ul{grid-template-columns:minmax(0,1fr);gap:10px;padding:4px 12px 10px}.start-gallery header{padding:12px 12px 2px 14px}.start-gallery .sg-sub{padding:0 14px 8px}
.start-gallery .sg-card{grid-template-columns:128px minmax(0,1fr);grid-template-areas:'img n' 'img title' 'img text';align-content:center;padding:0 8px 0 0;column-gap:0}.start-gallery img{align-self:stretch;height:100%;min-height:92px;aspect-ratio:auto;border-bottom:0;border-right:1px solid var(--l1)}.start-gallery .sg-n{padding:8px 0 0 12px}.start-gallery .sg-title{padding:0 0 0 12px}.start-gallery .sg-text{padding:0 0 8px 12px}
.start-gallery footer p.sg-note{flex-basis:100%;order:1}.start-gallery footer{flex-wrap:wrap;gap:8px 12px;padding:8px 12px calc(8px + env(safe-area-inset-bottom))}.start-gallery .sg-go{flex:none}}`;

/** 開啟功能範例卡。auto＝第一次自動顯示（記下「看過了」，之後不再自動跳出）。 */
export function openStartGallery({ requestExample, hasWork, startBar, showAssembly, auto = false, document: doc = window.document } = {}) {
  try { localStorage.setItem(START_SEEN_KEY, '1'); } catch (_) { /* 沒有儲存空間：下次不自動顯示，但仍可從說明開啟 */ }
  doc.querySelector('dialog.start-gallery')?.remove();
  const dialog = doc.createElement('dialog');
  dialog.className = 'start-gallery'; dialog.setAttribute('aria-label', '功能範例');
  const el = (tag, cls, text) => Object.assign(doc.createElement(tag), { className: cls || '', textContent: text || '' });
  const style = el('style', '', CSS), close = () => { dialog.close(); dialog.remove(); };
  const head = el('header'), x = Object.assign(el('button', 'sg-x', '✕'), { type: 'button' }), list = el('ul');
  x.setAttribute('aria-label', '關閉功能範例'); x.onclick = close;
  head.append(el('h2', '', '你的機構，從這裡開始。'), x);
  for (const card of START_CARDS) {
    const item = el('li'), button = Object.assign(el('button', 'sg-card'), { type: 'button' }), img = Object.assign(doc.createElement('img'), { src: card.image, alt: '', loading: 'lazy', width: 480, height: 300 });
    button.append(img, el('span', 'sg-n', String(card.n).padStart(2, '0')), el('strong', 'sg-title', card.title), el('span', 'sg-text', card.text));
    button.dataset.card = card.example || card.command;
    button.onclick = () => { close(); pickStartCard(card, { requestExample, runCommand, hasWork, startBar, showAssembly }); };
    item.append(button); list.append(item);
  }
  const go = Object.assign(el('button', 'sg-go', '開始設計'), { type: 'button' }); go.onclick = close;
  const robot = Object.assign(el('button', 'sg-go sg-robot', '做我的機器人：從空白開始，一個一個加'), { type: 'button', onclick: () => { close(); window.blocks.openRobot(); } });
  const frame = el('button','sg-go','四軸輸送架');
  frame.type='button';
  frame.onclick=()=>{close();requestExample('roller-frame')};
  const lift = el('a', 'sg-note', '滾筒尺寸試算 ↗');
  lift.href = 'examples/roller-lift.html'; lift.target = '_blank'; lift.rel = 'noopener';
  const foot = el('footer'); foot.append(frame, lift, el('p', 'sg-note', '之後也能從「說明 → 功能範例」再打開。'), go);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.append(style, head, robot, el('p', 'sg-sub', '也可以先挑一個功能，看會動的範例；或從空白自己做。'), list, foot);
  doc.body.append(dialog); dialog.showModal(); go.focus();
  return dialog;
}

/** 我的機器人的工作台（docs/SDD-WORKBENCH-UI.md）：上面四步隨時可跳，左邊固定「現在」與「接下來」，右邊一直是 3D。
 *  點一下＝選取，四步都一樣：清單與 3D 一起亮，能做的事固定在「選到的」卡片（docs/SDD-WORKBENCH-UI.md「一致的操作」）。
 *  這裡只管畫面與派送；放入、裝上、電控與空間的計算都在原本的模組。有機器人才載入。 */
import { S, motorAnglesNow } from './state.js';
import { FUNCTIONS, functionById, owners, groupsOf, sourceEntry } from './my-robot.js';
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { moduleSpecMeta } from './module-spec-meta.js';
import { normalizeProjectName } from './project-name.js';
import { overLimit } from './machine-summary.js';
import { createLoad } from './load-ui.js';
import { OWN_FLAT, OWN_UPRIGHT, ZONES, wheelMotors } from './module-card.js';
import { boardType, KITS } from './board-specs.js';
import { layersOf, lowGap, MAX_STAND, minStand, ownBoard, standOf, SOLIDS, stackParts, UNO_OUTLINE } from './board-stack.js';
import { BATTERIES, DECK_KIT, ELECTRONICS_DEFAULTS, batteryFor, blocklyCount, blocklyMax, boardInfo, boardsFor, checkOutputs, powerNotes, unmeasured, wiringNotes } from './electronics.js';
import { libraryFor } from './mech-lang/library-list.js';
import { el, button, nameOf, save, space, addSlot, dropSlot, drawOwn, addMechanism, dropGroup, dropBoards, runAssembly, runResize, isWorking, chassisIn } from './my-robot-ui.js';
import { icon } from './icons.js';
import { createHotkeys } from './hotkeys.js';
import { createMeasure } from './measure-ui.js';
import { createStageMenu } from './stage-menu.js';
import { faceImage, facing } from '../blocks3d/board-face.js';
import { createProps } from './stage-props.js';
import { GRIP_MAX } from './prop-check.js';
import { createPickAlign } from './pick-align.js';
import { WAYS } from './places.js';
import { boardName, createStageSelect, sameThing, stillThere, thingOfPart } from './stage-select.js';
import { AXES, addHold, alignTo, axesOf, canAlign, holdFrom, gapTo, basesOf, holdOf, keptHold, setGap, sideName, stepGap, tellAlign } from './align.js';
import { createSimulation } from './stage-sim.js';
import { solidsAt } from './seat-rule.js';


const CSS = `
#stageNav{display:none}body.robot-stage #syringeControls{display:none}body.robot-stage #stageNav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));flex:1 1 560px;align-self:stretch;margin:-10px 0;border-left:1px solid var(--l1)}
body.robot-stage :is(#modeSwitch,.project-name){display:none}body.robot-stage .app-identity{min-width:0}
#stageNav button{display:flex;align-items:center;gap:12px;min-width:0;min-height:62px;padding:0 14px;border:0;border-right:1px solid var(--l1);border-bottom:3px solid transparent;border-radius:0;background:transparent;color:var(--t1);font:inherit;text-align:left;cursor:pointer}
#stageNav button[aria-current=step]{background:var(--s3);border-bottom-color:var(--ac)}#stageNav i{font:500 21px var(--num);color:var(--t2)}#stageNav :is([aria-current=step],.next) i{color:var(--a2)}
#stageNav span{min-width:0;line-height:1.35}#stageNav b{display:block;font-size:16px}#stageNav small{display:block;font-size:13px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#stageNav small.bad{color:var(--bd)}#stageNav em{margin-left:auto;font-style:normal;font-size:13px;color:var(--a2);border:1px solid var(--l2);padding:1px 6px;white-space:nowrap}
#stagePanel,#simBar{display:none}body.robot-stage[data-mode=bench]:not(.stage-manual) #stagePanel{display:flex;flex-direction:column;position:absolute;left:0;top:0;bottom:0;width:348px;z-index:5;background:var(--s1);border-right:1px solid var(--l1);box-sizing:border-box}
body.robot-stage[data-mode=bench]:not(.stage-manual) #view3d{left:348px!important;right:0!important;top:0!important;bottom:0!important}body.robot-stage[data-mode=bench]:not(.stage-manual) :is(#benchList,#benchPanel,#assemblyDesignShelf,#assemblyMembership,.controls,.canvas-status,#lessonSequenceBtn,.canvas-top,.hint,.tray,.inspector-panel,#moduleEditor,.lesson-card){display:none!important}body.robot-stage[data-mode=bench]:not(.stage-manual) .canvas-wrap::after{display:none}
.sg-top{padding:14px 20px 12px;border-bottom:1px solid var(--l1)}.sg-cue{font-size:13px;color:var(--a2)}.sg-top h2{margin:2px 0 0;font-size:19px;line-height:1.35}.sg-top p{margin:3px 0 0;font-size:14px;color:var(--t2);line-height:1.5}
.sg-body{flex:1;min-height:0;overflow-y:auto;padding:14px 20px;display:flex;flex-direction:column;gap:12px}.sg-body>*{flex:none}.mr-busy .sg-body{pointer-events:none;opacity:.45}
.sg-foot{padding:10px 20px 14px;border-bottom:1px solid var(--l1)}.sg-foot footer{display:flex;gap:8px;align-items:center}.sg-top{border-bottom:0!important;padding-bottom:0!important}
.sg-sel{flex:none;box-sizing:border-box;min-height:104px;max-height:58%;overflow-y:auto;padding:12px 20px 14px;border-top:3px solid var(--ac);background:var(--s2)}.sg-sel h3{margin:0;font-size:18px;line-height:1.35}.sg-sel small{display:block}.sg-where{font-size:14px;color:var(--t2);line-height:1.5}.sg-why{margin-top:8px;font-size:13px;line-height:1.5;color:var(--t2)}.sg-none{margin:0;font-size:15px;line-height:1.6;color:var(--t2)}.sg-acts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:10px}#stagePanel .sg-acts button{display:flex;align-items:center;gap:10px;background:var(--s1);font-size:15px;font-weight:700}#stagePanel .sg-acts [aria-pressed=true]{background:var(--ac);border-color:var(--ac);color:var(--on)}.sg-fine>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:14px;color:var(--t2)}.sg-fine>summary::before{content:'▸';margin-right:8px;color:var(--a2)}.sg-fine[open]>summary::before{content:'▾'}.sg-fine .sg-more{padding:0}.sg-fine .sg-spot{border:0;padding:0;margin:0}.sg-fine .sg-spot>b{display:none}
.sg-list .sg-line>.sg-item{min-height:44px!important;padding:4px 12px}.sg-item b{flex:none;max-width:62%;font-size:15px;font-weight:500}.sg-item small{flex:1;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sg-row[data-open] .sg-item{box-shadow:inset 3px 0 0 var(--ac)}.sg-row[data-open] .sg-item b{font-weight:700}.sg-only{display:flex;align-items:center;gap:8px;font-size:14px;color:var(--t2)}.sg-only span{flex:1}.sg-foot .mr-status{flex:1;font-size:14px;line-height:1.5}#stagePanel button,#simBar button,#stageDraw button{font:inherit;min-height:44px;cursor:pointer;border:1px solid var(--l2);border-radius:var(--r);background:transparent;color:var(--t1);padding:6px 12px}
#stagePanel .sg-go,#stageDraw .sg-go{flex:1;min-height:50px;background:var(--ac);border-color:var(--ac);color:var(--on);font-size:16px;font-weight:700}#stagePanel button:disabled{opacity:.5;cursor:default}#stagePanel .sg-dash{border-style:dashed}
#stagePanel label{display:block;font-size:13px;color:var(--t2);min-width:0}#stagePanel :is(input,select){display:block;box-sizing:border-box;width:100%;min-height:44px;margin-top:2px;padding:4px 10px;border:1px solid var(--l2);border-radius:var(--r);background:var(--s0);color:var(--t1);font:16px var(--num)}#stagePanel select,#stagePanel input[type=text]{font-family:inherit}
.sg-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.sg-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.sg-head{font-size:14px;color:var(--t2)}.sg-alt{margin-top:auto}
.sg-sq{width:10px;height:10px;box-sizing:content-box;flex:none;border:2px solid var(--c);background:transparent}.on>.sg-sq,.sg-sq.on{background:var(--c)}
.sg-row{border:1px solid var(--l1);background:var(--s2);margin-bottom:-1px;position:relative}.sg-row[data-open]{border-color:var(--ac);background:var(--s3);z-index:1}.sg-line{display:flex}.sg-line>button{border:0!important}
.sg-line>button:first-child{flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-align:left;min-height:54px!important}.sg-line span{min-width:0;line-height:1.4}.sg-line b,.sg-line small{display:block;overflow-wrap:anywhere}.sg-line small{font-size:13px;color:var(--t2)}.sg-line .warn{color:var(--wn)}.sg-more{padding:0 12px 12px;display:grid;gap:8px}.sg-list{padding-bottom:1px}
.sg-add>summary{display:flex;align-items:center;justify-content:center;min-height:44px;margin-top:9px;border:1px dashed var(--l2);cursor:pointer;list-style:none}.sg-add>summary::-webkit-details-marker{display:none}.sg-add[open]>summary{margin-bottom:8px}.sg-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(68px,1fr))}.sg-tabs button{padding:4px 2px!important;min-height:52px!important;border-color:var(--l1)!important;border-bottom:3px solid var(--c)!important;border-radius:0!important;line-height:1.3}.sg-tabs [aria-pressed=true]{background:var(--s3)!important}.sg-tabs b,.sg-tabs small{display:block}.sg-tabs small{font-size:13px;color:var(--t2)}
.sg-using{display:flex;align-items:center;flex-wrap:wrap;gap:8px;border:1px solid var(--l1);background:var(--s2);padding:8px 10px 8px 12px}.sg-using span{flex:1 1 120px;line-height:1.4}.sg-using b{display:block}.sg-using small{font-size:13px;color:var(--t2)}
#stagePanel .sg-card{padding:0;display:flex;flex-direction:column;text-align:left;overflow:hidden;background:var(--s2);border-color:var(--l1)}#stagePanel .sg-card[aria-pressed=true]{border-color:var(--c)}.sg-card img{display:block;width:100%;height:92px;object-fit:cover;filter:grayscale(1) brightness(1.3)}.sg-spot{border:1px solid var(--l1);background:var(--s2);padding:10px 12px;margin-top:8px}.sg-spot>b{display:block;margin-bottom:6px;font-size:14px}.sg-spot .sg-two{margin-top:8px}.sg-face summary{min-height:44px;display:flex;align-items:center;cursor:pointer;color:var(--a2);font-size:14px}.sg-face svg{display:block;width:100%;max-height:300px}.sg-face ol{margin:8px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.5}.sg-face li{display:flex;gap:8px;padding:4px 0;border-top:1px solid var(--l1)}.sg-face li>i{flex:none;width:22px;height:22px;border-radius:50%;background:#ffce85;color:#22303d;font:700 13px/22px var(--num);text-align:center}.sg-face li small{display:block;font-size:13px;color:var(--t2)}.sg-face p{margin:8px 0 0;font-size:13px;line-height:1.5;color:var(--t2)}.sg-board{display:block;width:100%;height:78px;padding:8px 10px 0;color:var(--c)}.sg-card span{padding:8px 10px;line-height:1.4}.sg-card b{display:block;font-size:14px}.sg-card small{display:block;font-size:13px;color:var(--t2)}
.sg-note{border:1px solid var(--l2);padding:8px 12px;font-size:14px;line-height:1.5}.sg-note.warn{background:var(--wnb);color:var(--wn)}.sg-note.bad{background:var(--bdb);color:var(--bd)}.sg-note.ok{background:var(--okb);color:var(--ok)}
.sg-wire{display:flex;align-items:center;gap:10px;min-height:40px;border:1px solid var(--l1);background:var(--s2);margin-bottom:-1px;padding:2px 12px;font-size:14px}.sg-wire i{font:500 14px var(--num);min-width:52px;color:var(--c)}.sg-wire span{flex:1}
#stagePanel .sg-piece{display:flex;width:100%;align-items:center;gap:12px;border:0;border-bottom:1px solid var(--l1);border-radius:0;text-align:left;padding:4px 10px}.sg-piece span{flex:1;min-width:0;overflow-wrap:anywhere}.sg-piece small{font:14px var(--num);color:var(--t2);white-space:nowrap}#stagePanel .sg-piece[aria-pressed=true]{background:var(--sel);font-weight:700}
body.robot-stage[data-mode=bench][data-stage="3"]:not(.stage-manual) #simBar:not([hidden]){display:flex;align-items:stretch;position:absolute;left:364px;right:16px;bottom:16px;z-index:4;border:1px solid var(--l2);background:var(--s1);min-height:56px}
#simBar button{border:0;border-right:1px solid var(--l1);border-radius:0;white-space:nowrap;font-size:14px;border-bottom:3px solid transparent}#simBar [aria-pressed=true]{border-bottom-color:var(--ac)}#simBar .sim-go{display:flex;align-items:center;justify-content:center;gap:8px;min-width:104px;background:var(--ac);color:var(--on);font-weight:700;font-size:15px}.sim-tracks{display:flex;overflow-x:auto}.sim-bar{flex:1 1 60px;align-self:center;height:4px;margin:0 16px;background:var(--l1)}.sim-bar i{display:block;height:100%;width:0;background:var(--ac)}.sim-out{align-self:center;padding-right:16px;font:14px var(--num);white-space:pre}
.sg-count{display:grid;grid-template-columns:1fr 48px 48px;gap:8px;align-items:center;margin:10px 0}.sg-count b,.sg-count small{display:block}.sg-count small{font-size:13px;line-height:1.5;color:var(--t2)}#stagePanel .sg-count button{min-height:48px;padding:0;font-size:20px}.sg-align{display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:6px 8px;align-items:center;margin:8px 0}.sg-align>span{font-size:14px;color:var(--t2)}#stagePanel .sg-align button{padding:4px 2px}.sg-align .sg-stand{font-size:13px;gap:2px}.sg-align-with,.sg-align>.sg-note{grid-column:1/-1}#stageDraw{display:none}body.robot-stage:not([data-mode=bench]) #stageDraw{display:flex;align-items:center;gap:16px;padding:8px 16px;background:var(--s1);border-bottom:1px solid var(--l1)}#stageDraw p{flex:1;margin:0;font-size:15px;line-height:1.5}#stageDraw .sg-go{flex:none;min-height:44px;padding:0 20px}
.board-tag{position:absolute;z-index:3;transform:translate(-50%,-50%);pointer-events:none;background:var(--s1);border:1px solid #c6a6ff;padding:3px 8px;font-size:13px;line-height:1.35;white-space:nowrap}.board-tag.guess{border-style:dashed}.board-lines{position:absolute;inset:0;width:100%;height:100%;z-index:2;pointer-events:none;overflow:visible}.board-lines path{stroke:#c6a6ff;stroke-width:1.2}.board-tag small{display:block;color:var(--t2)}
.sg-size{display:grid;gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--l1)}.sg-size p{margin:0;font-size:14px;line-height:1.55}.sg-size .warn{color:var(--wn)}.sz-field{display:grid;gap:4px;font-weight:600}.sz-field small{font-weight:400;color:var(--t2);font-size:13px;line-height:1.45}.sz-line{display:grid;grid-template-columns:minmax(0,1fr) 84px;gap:10px;align-items:center}.sz-line input{min-width:0;width:100%;min-height:44px;accent-color:var(--ac)}.sz-acts{display:flex;flex-wrap:wrap;gap:8px}.sz-acts button{flex:1 1 auto;min-height:44px}.sz-acts .primary{background:var(--ac);border-color:var(--ac);color:var(--on);font-weight:700}.sz-acts button:disabled{opacity:.45}.sz-facts{display:grid;gap:2px;padding:10px 12px;border:1px solid var(--l1);background:var(--s2)}
.sg-gap{display:grid;grid-template-columns:44px minmax(0,1fr) 44px auto;gap:6px;align-items:end}.sg-gap button{min-height:44px;font-size:18px;padding:0}.sg-gap button:disabled,.sg-gap input:disabled{opacity:.45}.sg-gap>span{align-self:center;padding-top:20px;font-size:14px;min-width:62px}.sg-hold label{display:grid;gap:3px;font-size:13px;color:var(--t2)}.sg-hold select,.sg-hold input{width:100%;min-width:0;min-height:44px;box-sizing:border-box;font-size:15px}
.sg-holds{margin-top:10px;display:grid;gap:12px}.sg-hold{display:grid;gap:6px;padding-left:10px;border-left:3px solid var(--l1)}.sg-hold span{flex:1}.sg-hold .warn{color:var(--wn)}
@media(min-width:900px){body.robot-stage[data-mode=bench]:not(.stage-manual) .view-presets{width:auto;max-height:none;overflow:visible;background:var(--s1);border-color:var(--l2)}body.robot-stage[data-mode=bench]:not(.stage-manual) .view-presets summary{color:var(--t1)}}
@media(max-width:1180px){#stageNav em{display:none!important}body.robot-stage .app-version{display:none}}
@media(max-width:899px){body.robot-stage .appbar{flex-wrap:wrap;gap:0 8px;padding:6px 10px 0}body.robot-stage #stageNav{order:3;flex:1 0 100%;margin:4px -10px 0;border-left:0;border-top:1px solid var(--l1)}#stageNav button{min-height:52px;padding:2px 4px;flex-direction:column;align-items:center;justify-content:center;gap:0;text-align:center}#stageNav i{display:none}#stageNav b{font-size:15px}#stageNav span{max-width:100%}
body.robot-stage[data-mode=bench]:not(.stage-manual) .mobile-tabs,body.robot-stage[data-mode=bench]:not(.stage-manual) .work-sheet,body.robot-stage[data-mode=bench]:not(.stage-manual) .mobile-panel{display:none!important}body.robot-stage .app-commands{display:flex!important}body.robot-stage :is(#btnUndo,.app-identity,.app-identity h1){display:block!important}.board-tag small{display:none}body.robot-stage .app-commands .cmd-menu{display:block!important}
body.robot-stage[data-mode=bench]:not(.stage-manual) #view3d{left:0!important;bottom:58%!important}body.robot-stage[data-mode=bench]:not(.stage-manual) #stagePanel{top:42%;width:auto;right:0;border-right:0;border-top:1px solid var(--l1)}.sg-top{padding:8px 14px}.sg-top h2{font-size:17px}.sg-body{padding:10px 14px}.sg-foot{order:9;border-bottom:0;padding:6px 14px calc(8px + env(safe-area-inset-bottom))}.sg-foot footer{margin-top:0}.sg-top p{display:none}.sg-sel{min-height:0;padding:8px 14px}.sg-sel .sg-cue{display:none}.sg-sel h3{font-size:16px}.sg-acts{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:6px}#stagePanel .sg-acts button{flex-direction:column;justify-content:center;gap:2px;padding:4px 2px;font-size:13px}
.sg-list{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;scrollbar-width:none}.sg-list>.sg-row{flex:none;margin:0}.sg-list .sg-item small:not(.warn){display:none}.sg-list .sg-item b{max-width:none}
body.robot-stage[data-mode=bench][data-stage="3"]:not(.stage-manual) #simBar:not([hidden]){left:8px;right:8px;bottom:calc(58% + 8px);min-height:44px}#simBar .sim-go{min-width:76px}.sim-bar{display:none}.sim-out{display:none}.sim-tracks{flex:1}#stageDraw{flex-wrap:wrap;gap:6px 12px!important}#stageDraw p{font-size:14px}}
@media(max-width:899px){.sg-sel:not(:has(.sg-fine[open])) .sg-holds{display:none}}
@media(max-width:899px) and (max-height:500px){body.robot-stage[data-mode=bench]:not(.stage-manual) #view3d{right:50%!important;bottom:0!important}body.robot-stage[data-mode=bench]:not(.stage-manual) #stagePanel{top:0;left:50%;right:0}body.robot-stage[data-mode=bench][data-stage="3"]:not(.stage-manual) #simBar:not([hidden]){right:calc(50% + 8px);bottom:8px}}`;

// 每個功能一個顏色：清單的方塊與 3D 共用。[板面, 邊線]
export const FN_COLORS = { chassis: ['#5a80b4', '#8fc0ff'], intake: ['#3f93a8', '#8fd6e8'], lift: ['#b0644f', '#ff9d83'], arm: ['#c4863a', '#ffb858'], gripper: ['#36a27a', '#5fe3ab'], shooter: ['#b8577d', '#ff9dc2'], storage: ['#8c8a3a', '#dede7a'], aim: ['#5f74c4', '#a9b8ff'], electronics: ['#7d62b8', '#c6a6ff'], '': ['#8795a3', '#c3ced9'] };
const ACT_ICONS = { swap: 'M4 8h13l-3-3M20 16H7l3 3', move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', drop: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', see: 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6', all: 'M4 12a8 8 0 1 0 3-6M4 4v5h5' };
const LIMITS = [['lengthMm', '長'], ['widthMm', '寬'], ['heightMm', '高']], STEPS = ['規劃', '機構', '組立', '製作'];
const LAST = 'blocks.stage';   // 上次停在哪一步；只影響重開後的畫面，不存進作品
const light = () => document.documentElement.dataset.theme === 'light', colorOf = fn => FN_COLORS[fn || ''][light() ? 0 : 1];
const f1 = v => Number(Number(v).toFixed(1)), $ = id => document.getElementById(id);

export function createStage(app) {
  // 裝不上的原因留在面板上，不只閃一下。
  const api = { ...app, notify: (text, ms) => { app.notify(text, ms); note = /先放在旁邊：/.test(text) ? text : ''; sig = ''; }, propose: (root, step) => propose(root, step) };
  const clear = new Set(); let stage = 0, fn = 'chassis', adding = false, sel = null, focus = '', fine = false, moving = false, list = 'cut', manual = false, sig = '', plan = null, planKey = '', note = '', hint = '', lastSize = null, unproject = null, face = '', said = null, seen = false, fresh = true, panel, body, foot, card, nav, strip;
  // 針筒借用模擬列的一圈時間，由目前位置伸到底、縮回、再回原位。
  // 只求解預覽副本，停止時由原本的 pose 還原畫面。
  const pumps = () => S.comps.filter(c => c.type === 'syringe' &&
    S.modules.some(m => m.id === c.moduleId && /^own-/.test(m.source)));
  function trialPose(angles) {
    const pump = pumps().find(c => Object.hasOwn(angles, c.id));
    if (!pump) return api.pose(angles);
    const { [pump.id]: phase, ...motors } = angles, stroke = pump.spec.stroke;
    const extension = stroke - Math.abs(stroke - (pump.extension + phase * stroke / 180) % (2 * stroke));
    const work = workNow();
    const frame = solidsAt({ ...work, comps: work.comps.map(c => c === pump ? { ...c, extension } : c) }, motors);
    if (frame) api.viewer()?.update(frame.model);
  }
  const sim = createSimulation({ ...api, pose: trialPose }, () => { sig = ''; sync(); }), light0 = {}, props = createProps(api, () => { const first = !framed; sig = ''; sync(); if (first && props.ready()) { framed = true; setTimeout(() => api.viewer()?.fitTo(null, { fill: .62, insetBottom: 70 }), 60); } }); let framed = false;

  function build() {
    if (nav) return;
    document.head.append(Object.assign(el('style', '', CSS), { id: 'stageCss' }));
    nav = Object.assign(el('nav'), { id: 'stageNav' }); nav.setAttribute('aria-label', '四個步驟'); document.querySelector('.appbar .app-identity').after(nav);
    strip = Object.assign(el('div'), { id: 'stageDraw' }); document.querySelector('.appbar').after(strip);
    panel = Object.assign(el('section'), { id: 'stagePanel' }); panel.setAttribute('aria-label', '目前步驟'); body = el('div', 'sg-body'); foot = el('footer');
    const top = el('div', 'sg-top'), end = el('div', 'sg-foot'); card = el('section', 'sg-sel'); card.setAttribute('aria-label', '選到的'); end.append(foot); panel.append(top, end, body, card);
    const wrap = document.querySelector('.canvas-wrap'); wrap.append(panel, sim.bar);
  }
  const box = () => ({ dialog: panel, foot, close() {} });
  const groups = id => groupsOf(S.modules, S.topo.robot, id), slots = () => FUNCTIONS.filter(f => f.id in S.topo.robot.slots);
  const wired = () => { const e = S.topo.robot.electronics; return e && S.topo.robot.space?.built ? e : null; };   // 至少裝了一樣電控
  const filled = f => f.id === 'electronics' ? !!(wired()?.kit && wired()?.battery) : groups(f.id).length > 0;
  const loose = () => chassisIn() ? slots().flatMap(f => f.id === 'chassis' ? [] : groups(f.id).map(g => ({ f, g }))).filter(({ g }) => !S.modules.find(m => m.id === g.root)?.mount) : [];
  const over = () => lastSize ? overLimit(lastSize, S.topo.sizeLimit) : [];
  const todo = () => slots().find(f => !filled(f));
  /** 馬達屬於哪個功能；底盤的 TT 馬達是輪子。 */
  function motors() {
    const own = owners(S.modules, S.topo.robot), out = new Map();
    for (const c of S.comps) for (const p of [c, c.p1, c.p2, c.p3, ...(c.holes || []), ...(c.standardBlank?.mountHoles || [])]) if (p?.physicalMotor && !out.has(String(p.physicalMotor))) out.set(String(p.physicalMotor), { id: String(p.physicalMotor), fn: own.get(c.moduleId) || '', servo: (p.motorType || c.motorType) === 'mg995' });
    return [...out.values()].sort((a, b) => a.id - b.id);
  }
  const need = () => { const all = motors(), tt = all.filter(m => !m.servo); return { chassis: tt.filter(m => m.fn === 'chassis').length + wheelMotors(S.comps), motors: tt.filter(m => m.fn !== 'chassis').length, servos: all.length - tt.length }; };

  const go = async (n, id) => { sim.stop(); if (own?.on()) own.close(); seating?.close(); const near = face && (n !== 2 || id && id !== 'electronics'); if (near) face = ''; try { localStorage.setItem(LAST, `${n}/${id || fn}`); } catch { /* 沒有儲存空間：下次照進度開 */ } if (n !== 2 || id !== fn) { note = hint = ''; said = null; } stopMove(); pick.clear(); manual = false; stage = n; if (id) { if (sel?.fn !== id) sel = { fn: id }; fn = id; } else if (n === 2 && sel?.fn) fn = sel.fn; if (S.mode !== 'bench') await window.blocks.setMode('bench'); sig = ''; sync(); api.redraw3D(); sync(); const x = xray(); if (x !== seen || near) { seen = x; const own = owners(S.modules, S.topo.robot); if (x) api.viewer()?.fitTo(k => own.get(/Mod\d+/.exec(k || '')?.[0]) === 'chassis', { fill: .6, insetBottom: 90 }); else api.viewer()?.fitTo(null, { fill: .62, insetBottom: 70 }); } };
  const redo = () => { sig = ''; sync(); };
  const stopMove = () => { stopSize(); if (moving) { moving = false; asking = null; pick.reset(); } };
  let asking = null;   // { root, step }：正在建議這一組放哪裡；step＝放入之後的復原步數，確認時合成一步
  /** 選取：四步都一樣，只換「選到的是誰」，不跳頁。在「機構」那步，下面的選單跟著換。 */
  function choose1(t) {
    focus = '';
    const x = xray(), near = face && t?.board !== face; stopMove(); pick.clear(); if (!sameThing(t, sel)) said = null; if (near) face = ''; sel = t;
    if (stage === 2 && t?.fn && (t.fn in S.topo.robot.slots || t.fn === 'electronics')) { if (fn !== t.fn) note = hint = ''; fn = t.fn; }
    if (own?.on() && t?.fn !== own.fn()) own.close();
    redo(); if (near || x !== xray()) { seen = xray(); api.redraw3D(); }
    panel.querySelector('.sg-list [data-open]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // ---- 清單用的小零件 ----
  const sq = (id, on) => { const s = el('i', `sg-sq${on ? ' on' : ''}`); s.style.setProperty('--c', colorOf(id)); s.setAttribute('aria-hidden', 'true'); return s; };
  const line = (id, on, title, sub, click, cls = '') => { const r = el('div', 'sg-row'), l = el('div', 'sg-line'), b = button('', click), t = el('span'); t.append(el('b', '', title), el('small', cls, sub)); b.append(sq(id, on), t); l.append(b); r.append(l); r.dataset.fn = id; return r; };
  const number = (label, key, value, commit, more = {}) => { const l = el('label', '', label), i = Object.assign(el('input'), { type: 'number', step: 'any', inputMode: 'decimal', value: value ?? '', ...more }); i.dataset.key = key; i.onchange = () => { if (!i.checkValidity()) { i.reportValidity(); return; } commit(i.value.trim() === '' ? undefined : Number(i.value)); }; l.append(i); return l; };
  const choose = (label, key, options, value, commit) => { const l = el('label', '', label), s = el('select'); s.dataset.key = key; s.append(...options.map(([v, t]) => new Option(t, v, false, v === value))); s.onchange = () => commit(s.value); l.append(s); return l; };
  const say = (cls, text) => el('div', `sg-note ${cls}`, text);

  // ---- 清單與「選到的」：四步共用 ----
  const every = () => 'electronics' in S.topo.robot.slots || stage !== 2 ? slots() : [...slots(), functionById('electronics')];   // 電控一直都在，不必先到「規劃」加
  const boardsIn = () => S.topo.robot.space?.built ? (S.topo.robot.space.boards || []).map(b => b.id) : [];
  const groupIn = t => t?.root ? groups(t.fn || null).find(g => g.root === t.root) : t && !t.board && t.fn !== 'electronics' ? groups(t.fn)[0] : undefined;
  const partOf = (p, t) => t.board ? p.id === (S.topo.robot.space?.boards || []).find(b => b.id === t.board)?.part && p.fn === 'electronics' : p.fn === t.fn && (!t.root || !!groupIn(t)?.ids.includes(p.mod));
  const partName = id => (S.comps.find(c => c.id === id)?.name || '').replace(/，長邊右端為車頭/, '');
  function thingName(t, full) { if (t.board) return boardName(t.board); const f = functionById(t.fn), n = f ? nameOf(f) : '其他零件', q = full && stage === 4 && t.part && partName(t.part); return q ? `${n}・${q}` : f && groups(f.id).length > 1 && t.root ? `${n}・${groupIn(t)?.name || ''}` : n; }
  const seatName = k => { const q = S.topo.robot.space?.place?.[k], mec = wheelMotors(S.comps) > 0; return !q ? '' : q.zone === 'on' ? `「${nameOf(functionById(q.host))}」上` : mec && q.zone === 'cabin' ? '車體中間' : mec && q.zone !== 'wrist' && !/^side/.test(q.zone) ? q.x < 0 ? '後橫板' : '前橫板' : ZONES.find(z => z.id === q.zone)?.label || ''; };
  /** 四步都是同一份清單：左邊是誰，右邊是這一步關心的事。 */
  function items(others) {
    const box1 = el('div', 'sg-list'), waiting = loose(), cut = stage === 4 ? pieces() : [];
    const add = (t, id, on, name, meta, cls = '') => { const r = el('div', 'sg-row'), l = el('div', 'sg-line'), b = button('', () => choose1(t), 'sg-item'), live = sameThing(t, sel) || !t.board && !!sel && !sel.board && sel.fn === t.fn && !(sel.root && t.root); b.append(sq(id, on), el('b', '', name), el('small', cls, meta)); b.setAttribute('aria-pressed', String(live)); if (live) r.dataset.open = ''; b.onpointerenter = e => { if (e.pointerType === 'mouse') select.point(t); }; b.onpointerleave = () => select.point(null); l.append(b); r.append(l); r.dataset[t.board ? 'board' : 'fn'] = t.board || t.fn; box1.append(r); return l; };
    const count = t => { const n = cut.filter(p => partOf(p, t)).length; return n ? `切 ${n} 片` : '買現成'; };
    for (const f of every()) {
      const g = groups(f.id);
      if (f.id === 'electronics') {
        const e = wired(), full = filled(f); add({ fn: f.id }, f.id, full, nameOf(f), full ? stage === 1 ? kitName() : stage === 4 ? count({ fn: f.id }) : '已裝' : e ? e.kit ? '還沒選電池模組' : '還沒選控制板' : '還沒選', full ? '' : 'warn');
        if (sel?.fn === f.id || stage === 2 && fn === f.id) for (const id of boardsIn()) add({ fn: f.id, board: id }, f.id, true, boardName(id), stage === 1 ? /^battery/.test(id) ? '電池模組' : '控制板' : stage === 4 ? count({ fn: f.id, board: id }) : seatName(`board-${id}`)); continue;
      }
      if (!g.length) { add({ fn: f.id }, f.id, false, nameOf(f), '還沒選', 'warn'); continue; }
      for (const q of g) {
        const un = waiting.some(w => w.g.root === q.root), l = add({ fn: f.id, root: q.root }, f.id, true, g.length > 1 ? `${nameOf(f)}・${q.name}` : nameOf(f), stage === 4 ? count({ fn: f.id, root: q.root }) : un ? '還沒裝上' : stage === 1 ? q.name : f.id === 'chassis' ? stage === 3 ? '底座' : '已裝' : stage === 3 && seatName(q.root) || '已裝', un ? 'warn' : '');
        if (un && stage === 3) { const b = button('裝上', () => { api.pause(); propose(q.root); }); b.setAttribute('aria-label', `裝上${nameOf(f)}`); l.append(b); }
      }
    }
    if (others) for (const q of groupsOf(S.modules, S.topo.robot, null)) add({ fn: '', root: q.root }, '', true, q.name, '其他零件');
    return box1;
  }
  // ---- 改尺寸（docs/SDD-MODULE-RESIZE.md）----
  let sizer = null, sizeTool = null, edited = null, knob = { key: null, info: null };
  const RESIZABLE = new Set(['rack-lift', 'apriltag-rack-lift', 'block-gear-gripper', 'fused-gear-gripper', 'parallel-arm', 'compact-parallel-claw', 'compact-crab-claw', 'rack-parallel-gripper', 'geared-dual-gripper', 'vex-v5-dual-jaw-claw', 'scissor-lift']);   // 已開放整組改尺寸的機構；其餘仍進設計頁逐件改
  const resizable = g => !!g && g.ids.some(id => RESIZABLE.has(sourceEntry(S.modules.find(m => m.id === id))?.id)), shapeOf = g => JSON.stringify([S.comps.filter(c => g.ids.includes(c.moduleId)), Object.entries(S.topo.params).filter(([k]) => S.comps.some(c => g.ids.includes(c.moduleId) && Object.values(c).includes(k)))]);
  const stopSize = () => { if (sizer) { sizer = null; sizeTool.close(); } };
  const editParts = async g => { stopSize(); edited = { root: g.root, fn: sel?.fn, shape: shapeOf(g), on: !!S.modules.find(m => m.id === g.root)?.mount }; await window.blocks.setMode('design'); window.blocks.setDesignFocus(g.root); };
  async function startSize(g) {
    sim.stop(); stopMove(); said = null; note = ''; const { createSizer } = await import('./module-resize-ui.js');
    sizeTool ||= createSizer({ api, ink: () => light() ? '#22303d' : '#ffffff', close: () => { stopSize(); redo(); }, parts: () => { const now = sizer; stopSize(); editParts(now); }, changed: () => { sizeTool.sync(); redo(); },
      apply: async (group, id, values, told) => { const { root, why } = await runResize(box(), api, group, id, values, told); if (root) { stopSize(); sel = { ...sel, root }; said = { key: root, text: told }; } else if (why) { note = `沒有改：${why}`; sizer = groupIn(sel); if (sizer) sizeTool.open(sizer); } redo(); } });
    sizer = g; redo(); await sizeTool.open(g); if (!sizeTool.root()) { stopSize(); editParts(g); }
  }
  /** 卡片上一直看得到：和原範例差在哪裡、原理還成不成立。 */
  function knobRows(g) {
    if (!resizable(g) || sizer) return []; const key = shapeOf(g); if (knob.key !== key) { knob = { key, info: null }; import('./module-resize-ui.js').then(m => m.readKnobs(g).then(info => { if (knob.key !== key) return; knob.info = info && { broken: info.broken, edited: info.edited, text: m.tellChanged(info) }; redo(); })).catch(e => console.error(e)); return []; }
    const i = knob.info; if (!i) return []; return [...(i.broken ? [say('warn', i.broken)] : []), ...(i.edited ? [el('small', 'sg-where', '已逐件改過，和原範例不同')] : i.text ? [el('small', 'sg-where', `和原範例不同：${i.text}`)] : [])];
  }
  /** 從設計頁改完尺寸回來：重新裝好並檢查互撞。 */
  function backFromParts() { const was = edited; edited = null; const g = was && groups(was.fn || '').find(q => q.root === was.root); if (g && was.on && shapeOf(g) !== was.shape) { note = ''; setTimeout(() => runAssembly(box(), api, S.topo.robot, { again: [g.root] })); } }
  /** 左下角固定的卡片：選到誰、裝在哪裡、同樣的四個動作。不能用的變灰，並說明原因。 */
  function selCard() {
    if (!sel) { const back = clear.size ? [button('全部恢復不透明', () => see(null), 'sg-dash')] : []; if (back[0]) back[0].dataset.act = 'all'; card.replaceChildren(el('p', 'sg-none', S.comps.length ? '點一個零件，3D 或清單都可以。這裡會出現能對它做的事。' : '選好機構後，點它就能搬、改或換掉。'), ...back); return; }
    const f = functionById(sel.fn), g = groupIn(sel), b = sel.board, name = thingName(sel), chassis = sel.fn === 'chassis', elec = sel.fn === 'electronics', empty = !b && (elec ? !wired() : !g), mec = wheelMotors(S.comps) > 0, on = b ? seatName(`board-${b}`) : g && !chassis ? S.modules.find(m => m.id === g.root)?.mount ? seatName(g.root) || '車上' : '' : '';
    const kind = b ? /^battery/.test(b) ? '電池模組' : '控制板' : elec ? kitName() || '還沒選控制板和電池' : g ? g.name : '還沒選機構', state = empty ? '' : chassis ? '整台車的底座' : elec && !b ? '' : on ? `裝在${on}` : '還沒裝上';
    const e = S.topo.robot.electronics, q = need(), blockly = b && /^blockly/.test(b), now = blockly ? blocklyCount(e, q) : 0, last = blockly && b === (now > 1 ? `blockly-${now}` : 'blockly'), keepOne = q.motors > 0 || q.servos > 0 || q.chassis > 4, carried = !!b && S.topo.robot.space?.place?.[`board-${b}`]?.zone === 'on';
    const why = b ? blockly ? !last ? '要少一塊，請先拿掉最後加的那塊。' : now <= 1 && keepOne ? '機構的馬達要接在這塊板上，不能拿掉。' : '' : /^battery/.test(b) ? '' : '控制板是一組的，要換或拿掉請選「電控」。' : chassis ? '車體是底座，其他機構裝在它上面。' : elec ? empty ? '' : '要搬的話，點其中一塊板子。' : g && !on ? asking ? '按「放這裡」才會裝上。也可以點 3D 上別的位置，或先轉方向。' : '裝到車上之後才能搬。' : '';
    const acts = el('div', 'sg-acts'), act = (key, text, run, label) => { const n = button('', run || (() => {})); n.dataset.act = key; n.disabled = !run; n.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ACT_ICONS[key]}"/></svg>`; n.append(el('span', '', text)); n.setAttribute('aria-label', label || `${text}${name}`); acts.append(n); return n; };
    act('swap', empty ? '選一個' : '換一個', f ? async () => { const t = sel; await go(2, sel.fn); if (t.board) { sel = t; redo(); } body.querySelector(b && /^battery/.test(b) ? '[data-battery]' : '.sg-card')?.scrollIntoView({ block: 'center' }); } : null);
    const m = act('move', asking ? '先放旁邊' : moving ? '取消搬動' : '搬', moving ? () => stopMove() : !empty && (b || g && on && !chassis && f) ? startMove : null); m.setAttribute('aria-pressed', String(moving));
    act('edit', '改尺寸', empty ? null : elec ? b ? null : () => space(api) : chassis ? mec ? null : () => space(api) : sizer ? () => { stopSize(); redo(); } : isOwnGroup(g) ? () => openOwn(g.root) : resizable(g) ? () => startSize(g) : () => editParts(g)).setAttribute('aria-pressed', String(!!sizer));
    act('drop', '拿掉', b ? blockly ? last && !(now <= 1 && keepOne) ? () => setBlockly(now - 1) : null : /^battery/.test(b) ? () => putBoards({ battery: null }) : null : elec ? wired() ? () => dropBoards(api) : 'electronics' in S.topo.robot.slots ? () => save({ ...S.topo.robot, slots: Object.fromEntries(Object.entries(S.topo.robot.slots).filter(([k]) => k !== 'electronics')), electronics: undefined }) : null : g ? f ? () => dropGroup(f, g, api) : null : chassis ? null : () => dropSlot(sel.fn));
    acts.lastChild.title = '快捷鍵：Delete';
    const veil = b || elec ? 'chassis' : sel.fn || '', gone = clear.has(veil);   // 選到板子時，擋住它的是車體
    act('see', `${b || elec ? '車體' : ''}${gone ? '恢復' : '變透明'}`, empty || stage === 4 || xray() ? null : () => see(veil), `${gone ? '恢復' : '變透明'}：${b || elec ? '車體' : name}`).setAttribute('aria-pressed', String(gone));
    if (clear.size > (gone ? 1 : 0)) act('all', '全部恢復', () => see(null), '全部恢復不透明');
    const out = [el('div', 'sg-cue', '選到的'), el('h3', '', name), el('small', 'sg-where', [kind, state].filter(Boolean).join('・'))]; if (sel.part && stage === 4) { const c = pieces().find(p => p.id === sel.part); if (c) out.push(el('small', 'sg-where', `這一片：${c.name}（${f1(c.mm)} mm）`)); }
    if (own?.on() && stage === 2 && own.fn() === sel.fn) { for (const k of ['swap', 'edit', 'see', 'all']) acts.querySelector(`[data-act=${k}]`)?.remove(); act('all', '結束設計', () => { own.close(); redo(); }).dataset.act = 'done'; card.replaceChildren(...out, acts, ...(asking && why ? [el('small', 'sg-why', why)] : [])); return; }   // 正在設計：留空間給上面的步驟
    out.push(acts); if (why) out.push(el('small', 'sg-why', why)); const key = b ? `board-${b}` : g?.root; if (key) out.push(...holdRows(key)); if (!b && g) out.push(...knobRows(g)); if (sizer && sizeTool.node()) { card.replaceChildren(...out, sizeTool.node()); return; }
    if (!f) out.push(button('手動接合…', () => { sim.stop(); manual = true; redo(); }, 'sg-dash'));
    else if (!empty && (b || g)) { const d = el('details', 'sg-fine'); d.open = fine; d.append(el('summary', '', '更多調整')); if (fine) d.append(b ? spotBox(b) : seatBox(f, g)); d.ontoggle = () => { if (d.open !== fine) { fine = d.open; redo(); } }; out.push(d); if (!fine) out.push(...saidLine(key)); const pic = b && boardFace(b, name); if (pic) out.push(pic); }
    card.replaceChildren(...out);
  }

  // ---- 1 規劃 ----
  function planStep() {
    const name = el('label', '', '名稱'), i = Object.assign(el('input'), { type: 'text', value: S.topo.projectName || '', maxLength: 40 }); i.dataset.key = 'name';
    i.onchange = () => save(S.topo.robot, { projectName: normalizeProjectName(i.value) || '我的機器人' }); name.append(i);
    const task = el('label', '', '任務（它要完成什麼）'), k = Object.assign(el('input'), { type: 'text', value: S.topo.robot.task || '', maxLength: 60 }); k.dataset.key = 'task'; k.onchange = () => save({ ...S.topo.robot, task: k.value.trim() }); task.append(k);
    const rest = FUNCTIONS.filter(f => !(f.id in S.topo.robot.slots)), d = el('details', 'sg-add'), sum = el('summary', '', '＋ 加一個功能');
    if (rest.length) { d.open = adding; d.ontoggle = () => { adding = d.open; }; d.append(sum); for (const f of rest) { const r = line(f.id, false, nameOf(f), f.hint, () => { adding = false; addSlot(f.id); go(2, f.id); }); r.querySelector('button').dataset.add = f.id; d.append(r); } }
    const size = el('div', 'sg-three'); for (const [q, t] of LIMITS) size.append(number(t, `limit/${q}`, S.topo.sizeLimit?.[q], v => { const next = { ...S.topo.sizeLimit }; if (v) next[q] = v; else delete next[q]; save(S.topo.robot, { sizeLimit: Object.keys(next).length ? next : undefined }); }, { min: 1, max: 10000 }));
    body.append(items(), ...(rest.length ? [d] : []), name, task, el('div', 'sg-head', '最大尺寸 mm（比賽有規定才填，留白＝不限制）'), size);
    props.fields(body, number, v => { framed = false; save({ ...S.topo.robot, props: v }); }); props.result(body, say);
    // 還空白的時候才問：不做整車的人從這裡離開四步
    if (!S.comps.length && !S.modules.length) { const t = el('div', 'sg-two'); t.append(button('只畫機構', () => window.blocks.drawMechanism()), button('只做道具', () => window.blocks.openProps())); body.append(el('div', 'sg-head sg-alt', '不做整車？'), t); }
    return ['決定要做什麼機器人', '車體大小不用填，裝上機構後自動算。'];
  }

  // ---- 2 機構 ----
  const kitName = () => { const e = S.topo.robot.electronics; return e ? [KITS.find(k => k.id === e.kit)?.name, BATTERIES.find(b => b.id === e.battery)?.name].filter(Boolean).join('＋') : ''; };
  function partStep() {
    const f = functionById(fn) && (fn in S.topo.robot.slots || fn === 'electronics') ? functionById(fn) : slots()[0]; fn = f.id;
    body.append(items());
    if (f.id === 'electronics') return electronicsStep();
    if (own?.on() && own.fn() === f.id) return own.panel(body);
    const mine = groups(f.id);
    const grid = el('div', 'sg-two');
    for (const id of f.modules) {
      const entry = BUILTIN_MODULES.find(m => m.id === id), b = button('', () => addMechanism(f, entry, api, box()), 'sg-card'), t = el('span'), img = Object.assign(el('img'), { src: `media/modules/${id}.webp`, alt: '', loading: 'lazy', width: 480, height: 300 });
      b.dataset.module = id; b.style.setProperty('--c', colorOf(f.id)); b.setAttribute('aria-pressed', String(mine.some(g => g.name === entry.name))); t.append(el('b', '', entry.name), el('small', '', moduleSpecMeta(id)?.catalogHint || entry.description)); const ballMm = S.topo.robot.props?.ballMm; if (ballMm > 0 && GRIP_MAX[id]) t.append(el('small', GRIP_MAX[id] >= ballMm ? 'ok' : 'bad', `可夾到 ${GRIP_MAX[id]} mm${GRIP_MAX[id] >= ballMm ? '' : `，夾不住 ${ballMm} mm 的球`}`)); b.append(img, t); grid.append(b);
    }
    for (const entry of libraryFor(f.id)) {
      const b = button('', () => addMechanism(f, entry, api, box()), 'sg-card'), t = el('span');
      b.dataset.library = entry.file;
      b.style.setProperty('--c', colorOf(f.id));
      b.style.minHeight = '44px';
      b.setAttribute('aria-pressed', String(mine.some(g => g.name === entry.name)));
      t.style.overflowWrap = 'anywhere';
      t.append(el('b', '', entry.name), el('small', '', '難度 ' + entry.level), el('small', '', entry.principle));
      b.append(t); grid.append(b);
    }
    if (note) body.append(say('bad', note));
    const go3D = mine.find(isOwnGroup); if (go3D) body.append(button('繼續設計這個機構', () => openOwn(go3D.root), 'sg-dash')); body.append(grid);
    if (f.id === 'chassis') body.append(button('＋ 自己畫一個', () => drawOwn(f, api), 'sg-dash')); else { const two = el('div', 'sg-two'), b = button('＋ 自己設計', () => startOwn(f), 'sg-dash'); b.dataset.act = 'own'; two.append(b, button('在平面圖裡畫', () => drawOwn(f, api), 'sg-dash')); body.append(two); }
    return [`替「${nameOf(f)}」選一個機構`, !grid.childElementCount ? '還沒有現成的，可以自己畫。' : mine.length === 1 ? '點別的就直接換掉，其他功能不變。' : mine.length ? '這一格有好幾組，再點會多加一組。' : f.id === 'chassis' ? '點一下選車體。' : chassisIn() ? '先看建議位置，再按「放這裡」。' : '建議先選車體。'];
  }
  /** 選套組：整組板子一起裝上；還沒選電池就連配好的電池一起，已經選過的不換。 */
  // 選控制板：先看建議的位置，按確認才裝（docs/SDD-WORKBENCH-UI.md）
  let seating = null; const boardZones = () => { const mec = wheelMotors(S.comps) > 0; return (mec ? ['sideL', 'sideR', 'cabin', 'deck'] : ['cabin', 'rear', 'deck']).map(z => [z, mec && z === 'cabin' ? '車體中間' : mec && z === 'deck' ? '橫板' : ZONES.find(q => q.id === z).label]); };
  const pickKit = async kit => {
    const patch = { kit, ...(wired()?.battery ? {} : { battery: batteryFor(kit, wheelMotors(S.comps) > 0) }) }; api.pause(); said = null; note = hint = '';
    seating ||= (await import('./boards-preview.js')).createBoardsPreview({ work: workNow, choose, say, zones: boardZones, flat: (plan, list) => pick.flat(plan, list), host: () => $('view3d'), viewer: () => api.viewer(), ink: () => light() ? { fill: '#7d62b8', line: '#5b3fa0', text: '#22303d', halo: '#ffffff' } : { fill: '#7d62b8', line: '#c6a6ff', text: '#ffffff', halo: '#11181f' }, redo: () => redo() });
    readPlan(); if (!seating.open(boardsWith(patch))) putBoards(patch); else seen = false;
  };
  const putPreview = () => { const robot = seating.robot(); seating.close(); api.pause(); return runAssembly(box(), api, robot); };
  /** 改 Blockly 板的塊數。先排排看，放不下就說明，車子不動。 */
  async function setBlockly(count) {
    const r = S.topo.robot, now = blocklyCount(r.electronics, need());
    if (count > now) {
      const { planRobot, placeOf, canCarry } = await import('./robot-space.js'), tryOne = place => { const robot = structuredClone({ ...r, space: { ...r.space, place: place || r.space?.place || {} }, electronics: { ...r.electronics, blockly: count } }), p = planRobot(workNow(), robot); return { robot, p: p.plan, full: !p.plan || p.lost.length > 0 || p.plan.issues.some(i => i.level === 'error' && i.keys?.some(k => /^board-blockly/.test(k) || p.plan.carried.some(c => c.hostKey === k))) }; };
      const got = tryOne();
      if (got.full && count === now + 1) {   // 車體沒有位置：看哪個機構帶得走
        const before = planRobot(workNow(), structuredClone({ ...r, space: r.space || {} })).plan;
        for (const h of before?.items.filter(canCarry) || []) { const t = tryOne({ ...placeOf(before, r.space?.place), [`board-${count > 1 ? `blockly-${count}` : 'blockly'}`]: { zone: 'on', host: h.fn, auto: true } }); if (t.full) continue; api.pause(); await runAssembly(box(), api, t.robot); said = { key: 'blockly', text: `車體沒有位置了，第 ${count} 塊改裝在「${nameOf(functionById(h.fn))}」上，會跟著它一起移動。` }; redo(); return; }
      }
      if (got.full) { said = { key: 'blockly', bad: true, text: `這台車放不下 ${count} 塊 Blockly 板，維持 ${now} 塊。可以移開或拿掉一個機構，或改用會自動加長的「外包側板底盤」。` }; redo(); return; }
    }
    putBoards({ blockly: count });
  }
  const boardsWith = patch => { const r = S.topo.robot; return structuredClone({ ...r, slots: { ...r.slots, electronics: r.slots.electronics || [] }, electronics: { ...ELECTRONICS_DEFAULTS, kit: null, battery: null, ...r.electronics, ...patch } }); };
  function putBoards(patch) { said = null; api.pause(); runAssembly(box(), api, boardsWith(patch)); }
  /** 板子的外形圖：有板檔的用實際板面；其餘照實際比例畫外框與固定孔，沒量過的畫虛線。 */
  function boardArt(ids) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), add = (t, a) => { const n = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); svg.append(n); }; let x = 4;
    for (const id of ids) { const b = boardInfo(id), w = b.w || 60, h = b.h || 40, y = 52 - h / 2; const pic = faceImage(id); if (pic) { add('image', { href: pic, x, y, width: w, height: h }); x += w + 8; continue; }
      if (!ownBoard(id)) { const { color, parts } = SOLIDS.shield, hex = c => `#${c.toString(16).padStart(6, '0')}`; add('polygon', { points: UNO_OUTLINE.map(([p, q]) => `${x + p},${y + h - q}`).join(' '), fill: hex(color) }); for (const [x0, y0, x1, y1, , c] of parts) add('rect', { x: x + x0, y: y + h - y1, width: x1 - x0, height: y1 - y0, fill: hex(c) }); x += w + 8; continue; }   // 二板主控：從上面看到的是馬達盾板
      add('rect', { x, y, width: w, height: h, rx: 3, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, ...(b.holes ? {} : { 'stroke-dasharray': '6 4' }) }); for (const q of [...b.holes || [], ...b.more || []]) add('circle', { cx: x + q.x, cy: y + h - q.y, r: 2.6, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 }); if (b.cells) for (let k = 0; k < b.cells; k++) add('rect', { x: x + w / 2 - b.cells * 10 + k * 20 + 1, y: y + h / 2 - Math.min(28, h / 2 - 8), width: 18, height: Math.min(56, h - 16), rx: 4, fill: 'currentColor', 'fill-opacity': .28 }); x += w + 8; }
    svg.setAttribute('viewBox', `0 0 ${Math.max(200, x)} 104`); svg.setAttribute('class', 'sg-board'); svg.setAttribute('aria-hidden', 'true'); return svg;
  }
  /** 一塊板的實際板面與接頭編號；打開時 3D 也轉到這塊板的正面。 */
  function boardFace(id, name) {
    const src = faceImage(id), type = boardType(id); if (!src) return null;
    const d = el('details', 'sg-face'), sum = el('summary', '', '看板面與接頭'); d.dataset.board = id; d.append(sum); d.open = face === id;
    const fill = () => import('./board-ports.js').then(({ PORTS, PORT_NOTES }) => {
      if (d.querySelector('ol')) return; const b = boardInfo(id), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), add = (t, a, text) => { const n = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); if (text) n.textContent = text; svg.append(n); }, ol = el('ol');
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${name}的板面，${PORTS[type].length} 個接頭有編號`); add('image', { href: src, width: b.w, height: b.h });
      PORTS[type].forEach(([title, use, x, y], i) => { add('circle', { cx: x, cy: b.h - y, r: 3.6, fill: '#ffce85', stroke: '#22303d', 'stroke-width': .5 }); add('text', { x, y: b.h - y + 1.7, 'text-anchor': 'middle', 'font-size': 4.8, 'font-weight': 700, fill: '#22303d' }, i + 1); const li = el('li'), t = el('span', '', title); t.append(el('small', '', use)); li.append(el('i', '', i + 1), t); ol.append(li); });
      d.append(svg, ol); if (PORT_NOTES[type]) d.append(el('p', '', PORT_NOTES[type]));
    });
    d.ontoggle = () => { if (d.open) { const move = face !== id; face = id; overlay(); if (move) api.redraw3D(); body.querySelectorAll('.sg-face[open]').forEach(o => { if (o !== d) o.open = false; }); fill().then(() => { if (move) d.scrollIntoView({ block: 'start' }); }); if (move) look(id); } else if (face === id) { face = ''; overlay(); api.redraw3D(); const own = owners(S.modules, S.topo.robot); api.viewer()?.fitTo(k => own.get(/Mod\d+/.exec(k || '')?.[0]) === 'chassis'); } };
    if (d.open) fill(); return d;
  }
  /** 相機轉到板子正面，稍微偏上。 */
  function look(id) {
    const b = (api.model()?.brackets || []).find(q => q.board === id), v = api.viewer(); if (!b?.at || !v) return;
    const f = facing(b), k = ['x', 'y', 'z'], c = k.map(q => b.center[q]), n = k.map(q => f.n[q]), flat = Math.abs(n[2]) > 0.5;
    v.setCameraPose({ target: c, position: c.map((x, i) => x + n[i] * 240 + (flat ? -f.v[k[i]] * 70 : i === 2 ? 50 : 0)) });
  }
  /** 一排可選的卡片：現在用的亮起來，點別的就換。 */
  function choices(title, list, now, best, pick, art, more) {
    const grid = el('div', 'sg-two'); body.append(el('div', 'sg-head', title));
    for (const q of list) { const b = button('', () => { if (q.id !== now) pick(q.id); }, 'sg-card'), t = el('span'); b.style.setProperty('--c', colorOf('electronics')); b.setAttribute('aria-pressed', String(q.id === now)); t.append(el('b', '', `${q.name}${q.id === best ? '・建議' : ''}`), el('small', '', more(q))); b.append(art(q), t); grid.append(b); }
    body.append(grid); return grid;
  }
  function electronicsStep() {
    const e = wired() || S.topo.robot.electronics || {}, mec = wheelMotors(S.comps) > 0;
    if (!chassisIn()) { body.append(say('warn', '控制板與電池裝在車體上，請先選車體。')); return ['先選車體，再放電控', '選好車體，這裡就能挑控制板和電池模組。']; }
    if (seating?.on()) return seating.panel(body);
    const put = [...(mec ? [...KITS].reverse() : KITS)], power = [...BATTERIES].sort((a, b) => (b.id === (mec ? DECK_KIT.battery : ELECTRONICS_DEFAULTS.battery)) - (a.id === (mec ? DECK_KIT.battery : ELECTRONICS_DEFAULTS.battery)));
    const plain = id => boardInfo(id)?.name.replace(/（.*）/, '');
    choices('① 控制板', put, wired()?.kit, mec ? DECK_KIT.kit : null, kit => pickKit(kit), k => boardArt(k.boards), k => `${k.boards.map(plain).join('、')}${wired()?.battery ? '' : `；電池一起裝上「${BATTERIES.find(b => b.id === batteryFor(k.id, mec)).name}」`}`).querySelectorAll('button').forEach((b, i) => { b.dataset.kit = put[i].id; });
    if (wired()?.kit) {   // Blockly 板幾塊
      const q = need(), now = blocklyCount(e, q), max = blocklyMax(e), used = q.motors > 0 || q.servos > 0 || q.chassis > 4, line = el('div', 'sg-count'), t = el('span'); t.append(el('b', '', `Blockly 板 ${now} 塊`), el('small', '', `${max > 1 ? `最多 ${max} 塊` : '二板只能接 1 塊'}；每塊 4 路馬達、2 路舵機${used ? '' : '。現在還沒有機構用到，先留好位置'}`));
      const set = (v, text, off) => { const b = button(text, () => setBlockly(v)); b.disabled = off; b.dataset.blockly = text === '＋' ? 'more' : 'less'; b.setAttribute('aria-label', text === '＋' ? '多裝一塊 Blockly 板' : '少裝一塊 Blockly 板'); return b; };
      line.append(t, set(now - 1, '－', now <= (used ? 1 : 0)), set(now + 1, '＋', now >= max)); body.append(line); if (said?.key === 'blockly') { body.append(...saidLine('blockly')); }
    }
    choices('② 電池模組', power, wired()?.battery, mec ? DECK_KIT.battery : null, battery => putBoards({ battery }), b => boardArt([b.id]), b => `${b.cells} 串，${f1(b.cells * 3)}～${f1(b.cells * 4.2)} V；${b.w} × ${b.h} mm；${b.regulated ? '有' : '沒有'} 5 V／3.3 V 輸出`).querySelectorAll('button').forEach((b, i) => { b.dataset.battery = power[i].id; });
    if (!wired()) return ['選控制板和電池模組', mec ? '這台建議三板：主控與電源各鎖一側立板，底盤控制板放中間，新增的機構由 Blockly 板控制。' : '各選一個，點一下就裝上；車體會自動加長到放得下。'];
    const n = need(), ids = boardsFor(e, n), check = checkOutputs(e, n);
    const wires = el('div'), all = motors(), boards = ids.map(id => boardInfo(id, e)), seats = S.topo.robot.space?.place || {}, free = boards.map(b => ({ b, motors: b.motors || 0, servos: b.servos || 0, host: seats[`board-${b.id}`]?.zone === 'on' ? seats[`board-${b.id}`].host : '' })), rows = new Map(), homeOf = m => m.fn === 'gripper' && !free.some(q => q.host === 'gripper') ? 'arm' : m.fn; wires.append(el('div', 'sg-head', `接線建議　馬達 ${check.need.motors}／${check.have.motors} 路・舵機 ${check.need.servos}／${check.have.servos} 路`));
    if (wheelMotors(S.comps)) { const at = free.find(q => q.b.id === 'drive') || free.find(q => q.motors > 3); if (at) at.motors -= 4; const w = el('div', 'sg-wire'); w.style.setProperty('--c', colorOf('chassis')); w.append(el('i', '', '四輪'), el('span', '', '車體 JGA25-371 馬達'), el('b', '', at ? at.b.name.replace(/（.*）/, '') : '沒有空的輸出')); wires.append(w); }
    for (const m of all) { const k = m.servo ? 'servos' : 'motors', at = free.find(q => q[k] > 0 && q.host && q.host === homeOf(m)) || free.find(q => q[k] > 0 && !q.host) || free.find(q => q[k] > 0); if (at) at[k]--;   // 先接自己機構上的那塊
      const key = `${m.fn}/${m.servo}/${at?.b.id}`; if (!rows.has(key)) rows.set(key, { m, at, ids: [] }); rows.get(key).ids.push(m.id); }
    for (const { m, at, ids: q } of rows.values()) { const w = el('div', 'sg-wire'), i = el('i', '', q.map(x => `M${x}`).join(' ')); w.style.setProperty('--c', colorOf(m.fn)); if (q.length > 2) i.textContent = `M${q[0]}–M${q.at(-1)}`; w.append(i, el('span', '', `${m.fn ? nameOf(functionById(m.fn)) : '其他'} ${m.servo ? 'MG995' : 'TT 馬達'}`), el('b', '', at ? at.b.name.replace(/（.*）/, '') : '沒有空的輸出')); wires.append(w); }
    body.append(wires); for (const x of wiringNotes(ids)) body.append(say('', x)); if (free.some(q => q.host)) body.append(say('', '裝在機構上的 Blockly 板，馬達線留在機構裡；只要從車體拉 I²C 和電源線過去。拆下機構時，拔這兩組線就好。'));
    if (note) body.append(say('bad', note)); if (hint) body.append(say('ok', hint));
    for (const x of [...check.lines, ...powerNotes(e, n, wheelMotors(S.comps))]) body.append(say('warn', x));
    if (check.more > 0) { const b = button(`再加 ${check.more} 塊 Blockly 板`, () => setBlockly(blocklyCount(e, n) + check.more), 'sg-dash'); b.dataset.blockly = 'enough'; body.append(b); }
    const miss = boards.filter(b => !/^blockly-/.test(b.id) && unmeasured(b).length).map(b => `${b.name.replace(/（.*）/, '')}：${unmeasured(b).join('、')}`); if (miss.length) body.append(say('', `還要量：${miss.join('；')}。`));
    return ['看電控放哪裡、線怎麼接', '車殼變透明，點一塊板子就能搬。'];
  }

  /** 一塊板子的精確調整：位置、方向、高度、對齊與板面。 */
  function spotBox(id) {
    const p = readPlan(); if (!p) return el('small', 'sg-head', '正在量位置…');
    const mec = wheelMotors(S.comps) > 0, key = `board-${id}`, zones = mec ? ['sideL', 'sideR', 'cabin', 'deck'] : ['cabin', 'rear', 'deck'], onto = (p.plan?.items || []).filter(p.canCarry || (() => false)).map(h => [`on:${h.fn}`, `「${nameOf(functionById(h.fn))}」上`]), zoneName = z => mec && z === 'cabin' ? '車體中間' : mec && z === 'deck' ? '橫板' : ZONES.find(q => q.id === z)?.label;
    const up = p.plan?.carried?.find(q => q.key === key), i = p.plan?.items?.find(q => q.key === key); if (up) return carryBox(up, [...zones.map(z => [z, zoneName(z)]), ...onto]); if (!i) return el('small', 'sg-head', '這塊板還沒有位置。');
    const wall = /^side/.test(i.zone), box1 = el('div', 'sg-spot'), three = el('div', 'sg-three'), two = el('div', 'sg-two'), name = i.label.replace(/（.*）/, ''); box1.append(el('b', '', name)); const layers = layersOf(i.key.slice(6), name); if (layers.length) box1.append(el('small', 'sg-stack', `由下往上：${layers.map(t => t.replace(/（.*）/, '')).join(' → ')}`));
    three.append(choose('位置', `zone/${i.key}`, [...zones.map(z => [z, zoneName(z)]), ...(/^board-blockly/.test(i.key) ? onto : [])], i.zone, zone => rezone(i.key, zone)));
    const spin = button('轉 90°', () => move(i.key, { turn: ((i.turn || 0) + 1) % 4 })), home = button('回預設', () => move(i.key, { reset: true })); spin.setAttribute('aria-label', `${name}轉 90°`); home.setAttribute('aria-label', `${name}回預設位置`); two.append(spin, home); box1.append(three); const line = alignBox(i); if (line) box1.append(line); if (i.uno) box1.append(el('small', 'sg-stack', '現在用車體原有的 4 孔，不用鑽；移動後要新鑽孔。')); box1.append(two); if (mec) box1.append(el('small', 'sg-stack', '高低從立板最下緣量起；能用原有的孔就用，不行才找能新鑽的位置。')); return box1;
  }

  const loads = createLoad({ redo: () => { if (stage === 3) redo(); }, number, say, commit: v => save({ ...S.topo.robot, props: v }), fix: q => { const g = groups(q.fn).find(isOwnGroup); return g && (() => openOwn(g.root, q.fn).then(() => own.motor(q.motor))); } });
  // ---- 3 組立 ----
  const workNow = () => ({ comps: S.comps, modules: S.modules, params: S.topo.params, fabrication: S.fabrication, counter: S.counter, sizeLimit: S.topo.sizeLimit, assemblyMembers: S.topo.assemblyMembers });
  const workSig = () => JSON.stringify([asking?.root, asking && [S.modules.find(m => m.id === asking.root)?.source, shapeOf({ ids: [asking.root] })], S.modules.map(m => [m.id, m.mount]), S.topo.robot, S.topo.sizeLimit, S.comps.length, S.fabrication]);
  /** 排空間用的機器人：正在建議的那一組先當作要裝上。 */
  const robotNow = () => { const r = S.topo.robot, p = asking && r.space?.place?.[asking.root]; if (!p) return r; const { wait, ...rest } = p; return { ...r, space: { ...r.space, place: { ...r.space.place, [asking.root]: rest } } }; };
  /** 建議一組機構放哪裡：先看，按「放這裡」才裝上；也可以自己點別的地方或轉方向。 */
  function propose(root, step = 0) {
    const own = owners(S.modules, S.topo.robot).get(root); if (!own) return; sim.stop(); stopMove(); manual = false; face = ''; said = null; note = ''; const r = S.topo.robot;
    if (!r.space?.place?.[root]?.wait) S.topo.robot = { ...r, space: { ...r.space, place: { ...r.space?.place, [root]: { ...r.space?.place?.[root], wait: true } } } };
    sel = { fn: own, root }; if (stage === 2) fn = own; else if (stage !== 3) stage = 3; asking = { root, step }; moving = true; redo(); pick.begin(root, true);
  }
  function readPlan() {   // 量每個機構要一兩秒，展開某一列才量，量完記住
    const key = workSig(); if (planKey === key) return plan; planKey = key; plan = null;
    setTimeout(async () => { const { planRobot, placeOf, canCarry } = await import('./robot-space.js'); if (planKey !== key) return; try { const r = structuredClone(robotNow()); r.space ||= {}; plan = { ...planRobot(workNow(), r), planRobot, placeOf, canCarry }; } catch (e) { console.error(e); plan = { plan: null }; } redo(); }, 30); return null;
  }
  /** 「搬」：3D 點要對齊的邊線或實體；四步都能用。 */
  const pick = createPickAlign(api, {
    on: () => moving && free3D(), done: () => { if (!moving) return; const x = xray(); moving = false; asking = null; if (x !== xray()) { seen = xray(); api.redraw3D(); } redo(); }, busy: () => isWorking(), deck: () => plan?.ch?.deck, ready: () => planKey === workSig() ? plan?.plan || null : null, plan: () => { const p = readPlan(); return p ? p.plan || false : null; },
    dims: () => { const key = !moving && !sizer && free3D() && sel && (sel.board ? `board-${sel.board}` : sel.root); return key && plan?.plan?.items.some(i => i.key === key) ? key : null; }, hold: holdOnly, move: (key, patch, text, hold) => (focus = hold ? `dist/${hold.axis}` : '', plan.plan.items.some(i => i.key === key) ? move(key, patch, text, hold, asking?.step || 0) : carryTo(key, patch, text)), carry: (key, spot, text) => carryTo(key, spot, text), lit: () => { select.sync(); if (asking) redo(); }, grown: () => { const s = plan?.resize; return s && s.from && s.to ? `車體會改成 ${plan.plan.ch.A} × ${plan.plan.ch.B} mm。` : ''; },
    replan: place => { const robot = structuredClone(robotNow()); robot.space = { ...robot.space, place: { ...plan.placeOf(plan.plan, robot.space?.place), ...place } }; return plan.planRobot(workNow(), robot).plan; },
    ink: () => light() ? { pick: '#0b6b7a', target: '#22303d', guide: '#0b6b7a', bad: '#c4312b', halo: '#ffffff' } : { pick: '#4fd1e0', target: '#ffffff', guide: '#4fd1e0', bad: '#ff5a52', halo: '#11181f' }
  });
  // ---- 直接在車上設計（docs/SDD-OWN-IN-CAR.md）：用到才載入 ----
  let own = null; const isOwnGroup = g => !!g?.ids.some(id => [OWN_UPRIGHT, OWN_FLAT].includes(S.modules.find(m => m.id === id)?.source));
  const ownTool = async () => own ||= (await import('./own-ui.js')).createOwn(api, {
    box, redo: () => redo(), hush: () => pick.clear(), asking: () => !!asking, shift: () => pick.shift(), visible: () => stage === 2 && free3D(), trial: async f => { await go(3, f); sim.start('all'); }, flat: root => editParts({ ...groups(own.fn()).find(g => g.root === root), root }),
    ask: (root, step) => { if (!chassisIn()) return false; propose(root, step); return true; }, ink: () => light() ? { pick: '#0b6b7a', target: '#22303d', bad: '#c4312b', halo: '#ffffff' } : { pick: '#4fd1e0', target: '#ffffff', bad: '#ff5a52', halo: '#11181f' }
  });
  async function startOwn(f) { if (api.busy()) return; sim.stop(); stopMove(); note = hint = ''; const o = await ownTool(); if (stage !== 2 || fn !== f.id) await go(2, f.id); await o.start(f); }
  async function openOwn(root, at) { sim.stop(); stopMove(); stopSize(); note = hint = ''; const f = at || sel?.fn || fn, o = await ownTool(); if (stage !== 2 || fn !== f) await go(2, f); o.open(root, f); }
  const free3D = () => S.mode === 'bench' && !!S.topo.robot && !manual && !face && !sim.state()[0] && !!stage;
  const ruler = createMeasure(api, { ready: () => free3D() && !moving && !isWorking() && !!api.viewer(), changed: () => redo(), ink: () => light() ? { pick: '#0b6b7a', target: '#22303d', guide: '#5d6c7a', halo: '#ffffff' } : { pick: '#4fd1e0', target: '#ffffff', guide: '#9fb0bf', halo: '#11181f' } });
  let readingPart = false;
  const canPick = () => !readingPart && S.mode === 'bench' && !!S.topo.robot && !manual && !!stage && !isWorking();
  document.addEventListener('mech-highlight', e => {
    readingPart = e.detail;
    select.sync();
  });
  const select = createStageSelect(api, {
    edit: () => {
      const button = card.querySelector('[data-act="edit"]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      if (!button.disabled) { button.click(); return; }
      const why = sel.board ? '這是固定規格的電控零件，不能改尺寸。' : sel.fn === 'chassis' ? '這台底盤尺寸固定，不能改尺寸。' : '請先選好機構再改尺寸。';
      const message = el('small', 'sg-why', why);
      message.setAttribute('role', 'status');
      card.querySelector('.sg-acts').after(message);
    },
    on: canPick, seeInside: () => xray(), clear: t => !t.board && stage !== 4 && clear.has(t.fn || ''), picked: () => own?.on() && !asking && stage === 2 ? null : sel, choose: t => choose1(t), moving: () => moving, targets: () => pick.hosts().map(root => ({ fn: owners(S.modules, S.topo.robot).get(root), root })), tapMove: (x, y, kind) => pick.tap(x, y, kind), measuring: () => ruler.on() || !!own?.busy(), tapMeasure: (x, y, kind) => !!own?.tap(x, y) || ruler.tap(x, y, kind),
    onlyPart: () => stage === 4, quiet: () => sim.state()[0] || !!face || sel?.board && xray() && stage === 2, name: t => thingName(t, true)
  });
  createHotkeys({ on: canPick, busy: () => isWorking(), moving: () => moving || ruler.on(), fit: () => api.viewer()?.setViewPreset('fit'), measure: () => ruler.toggle() });
  createStageMenu({ on: () => canPick() && !moving && !ruler.on(), thingAt: (x, y) => select.thingAt(x, y), choose: t => choose1(t), title: () => sel ? thingName(sel) : '', acts: () => [...card.querySelectorAll('.sg-acts button')],
    more: () => [...(free3D() ? [{ id: 'measure', text: '量距離', keys: 'M', run: () => ruler.start() }] : []), { id: 'fit', text: '看全部', keys: 'F', run: () => api.viewer()?.setViewPreset('fit') }] });
  const tape = button('量距離', () => ruler.toggle()); tape.id = 'measureBtn'; tape.title = '點兩個孔、邊或面，看相距多少（快捷鍵 M）';
  function startMove() { const key = sel.board ? `board-${sel.board}` : sel.root || groups(sel.fn)[0]?.root; sim.stop(); face = ''; said = null; const x = xray(); moving = true; if (x !== xray()) { seen = xray(); api.redraw3D(); } redo(); pick.begin(key); }
  /** 上下：銅柱多高。最短的叫「貼底板」（立板上是貼立板）；焊腳要留空，所以不是 0。 */
  function heightRow(i) {
    const id = i.key.slice(6), below = layersOf(id, '').length > 0, low = minStand(id), usual = i.uno ? 15 : standOf(id), face = /^side/.test(i.zone) ? '立板' : i.zone === 'cabin' ? '底板' : '板面', stuck = i.uno && id === 'drive', now = stuck ? 15 : i.stand || usual, least = i.uno ? 5 : low;
    const set = v => {
      note = hint = ''; if (stuck) { said = { key: i.key, bad: true, text: '現在用原有的 4 孔，板子跨在橫管和多孔梁上面，降不下去。先按前後或左右「置中」離開它們，再按「貼底板」。' }; redo(); return; }
      if (v === now) { said = { key: i.key, text: `本來就是銅柱 ${v} mm。` }; redo(); return; }
      move(i.key, { stand: v }, `銅柱 ${v} mm，${below ? '最下面的 D1 R32' : '電路板'}離${face} ${i.uno ? v : lowGap(id, v)} mm${v === least ? '，留給焊腳' : ''}。`);
    };
    const a = button(`貼${face}`, () => set(least)), b = button('標準', () => set(usual)), n = number('銅柱 mm', `stand/${i.key}`, now, v => set(v ?? usual), { min: least, max: MAX_STAND, step: 0.5 }); a.dataset.align = 'up/lo'; b.dataset.align = 'up/std'; n.className = 'sg-stand';
    return [el('span', '', /^side/.test(i.zone) ? '離板' : '上下'), a, b, n];
  }
  const saidLine = key => { if (said?.key !== key) return []; const n = say(said.bad ? 'bad' : 'ok', said.text); n.dataset.said = ''; n.setAttribute('role', 'status'); return [n]; };
  /** 裝在機構上的 Blockly 板：選哪片板、格孔位置與方向；位置以那片板最靠左下的固定孔算。 */
  function carryBox(i, zones) {
    const name = i.label.replace(/（.*）/, ''), id = i.key.slice(6), box1 = el('div', 'sg-spot'), three = el('div', 'sg-three'), two = el('div', 'sg-two'), faces = [...new Map(i.spots.map(q => [`${q.part}|${q.under}`, `${q.name}・${q.face}`]))], same = i.spots.filter(q => q.part === i.part && q.under === i.under);
    // 照輸入的那個方向找最近能放的孔位；另一個方向盡量不動
    const step = (k, v) => { const want = Math.round((v ?? 0) / 8), other = k === 'a' ? 'b' : 'a', far = q => Math.abs(q[k] - want) * 100 + Math.abs(q[other] - i[other]), q = same.filter(s => s.turn === i.turn).sort((m, n) => far(m) - far(n))[0]; if (!q || q.a === i.a && q.b === i.b) { said = { key: i.key, bad: true, text: '那個方向沒有別的孔位放得下。' }; redo(); return; } reseat(i, { a: q.a, b: q.b }, q[k] !== want || q[other] !== i[other] ? '那一格放不下，已移到最近能鎖的孔位。' : ''); };
    box1.dataset.carried = id; box1.append(el('b', '', name), el('small', 'sg-stack', `鎖在「${i.hostName}」自己的板上，移動、拆下或換位置時會一起走。`));
    three.append(choose('位置', `zone/${i.key}`, zones, `on:${i.host}`, zone => rezone(i.key, zone)), number('板上橫向', `a/${i.key}`, f1(i.a * 8), v => step('a', v), { step: 8 }), number('板上縱向', `b/${i.key}`, f1(i.b * 8), v => step('b', v), { step: 8 })); box1.append(three);
    if (faces.length > 1) box1.append(choose('鎖在哪一面', `face/${i.key}`, faces, `${i.part}|${i.under}`, v => { const [part, under] = v.split('|'); reseat(i, { part, under: under === 'true', a: undefined, b: undefined }); })); else box1.append(el('small', 'sg-stack', `鎖在：${faces[0][1]}（4 顆 M3，銅柱 ${i.stand} mm）`));
    const spin = button('轉 90°', () => { const turns = [1, 2, 3].map(k => (i.turn + k) % 4), t = turns.find(k => same.some(q => q.turn === k)); if (t === undefined) { said = { key: i.key, bad: true, text: '轉了會碰到機構的零件，維持原來的方向。' }; redo(); return; } reseat(i, { turn: t }); }), home = button('回預設', () => reseat(i, null)); spin.setAttribute('aria-label', `${name}轉 90°`); home.setAttribute('aria-label', `${name}回預設位置`); two.append(spin, home); box1.append(two, ...saidLine(i.key));
    return box1;
  }
  /** 換到車體的某一區，或裝到某個機構上（on:功能）。 */
  function rezone(key, zone) { if (zone.startsWith('on:')) return carryTo(key, { zone: 'on', host: zone.slice(3), auto: true }); const now = plan.plan.items.find(i => i.key === key); if (now) return move(key, { zone }); carryTo(key, { zone }); }
  const reseat = (i, patch, told = '') => carryTo(i.key, patch ? { zone: 'on', host: i.host, part: i.part, under: i.under, turn: i.turn, a: i.a, b: i.b, ...(i.custom ? { stand: i.stand } : {}), ...patch } : { zone: 'on', host: i.host, auto: true }, told);
  function carryTo(key, spot, told = '') {
    said = null; note = hint = ''; const robot = structuredClone(S.topo.robot); robot.space = { ...robot.space, place: { ...plan.placeOf(plan.plan, robot.space?.place), [key]: JSON.parse(JSON.stringify(spot)) } };
    const next = plan.planRobot(workNow(), robot), got = next.plan?.carried.find(c => c.key === key), hostKeys = got ? [got.hostKey] : [key], bad = next.plan?.issues.find(i => i.level === 'error' && i.keys.some(k => hostKeys.includes(k)));
    if (spot.zone === 'on' && !got) { said = { key, bad: true, text: `「${nameOf(functionById(spot.host))}」上沒有放得下 Blockly 板的板面：要一片不會動、四個孔都空著，而且動作時不會碰到的板。維持原來的位置。` }; redo(); return; }
    if (bad) { said = { key, bad: true, text: `這裡放不下：${bad.text}` }; redo(); return; }
    if (told) said = { key, text: told };
    api.pause(); runAssembly(box(), api, robot);
  }
  /** 對齊按鈕：每個方向三顆（貼一邊、置中、貼另一邊），加一個「和別人對齊」。 */
  function alignBox(i) {
    const p = plan?.plan, wrap = el('div', 'sg-align'); if (!p || !canAlign(i)) return null;
    const run = (axis, how, partner) => { const r = alignTo(p, i.key, axis, how), text = tellAlign(r, axis, how, partner); note = hint = ''; const hold = holdFrom(p, i.key, axis, how, r); if (!r.why && !r.moved && hold) { holdOnly(i.key, hold, text); return; } if (r.why || !r.moved) { said = { key: i.key, text, bad: !!r.why }; redo(); return; } move(i.key, r.patch, text, hold); };
    for (const axis of axesOf(i)) { wrap.append(el('span', '', AXES[axis].name)); for (const how of ['lo', 'mid', 'hi']) { const b = button(how === 'mid' ? '置中' : AXES[axis][how], () => run(axis, how)); b.dataset.align = `${axis}/${how}`; b.setAttribute('aria-label', `${i.label.replace(/（.*）/, '')}${how === 'mid' ? `${AXES[axis].name}置中` : AXES[axis][how]}`); wrap.append(b); } }
    if (i.board) wrap.append(...heightRow(i));
    wrap.append(...saidLine(i.key));   // 結果寫在這張卡片裡，不用捲回最上面看
    return wrap;
  }
  /** 只改了關係、位置沒動：不用重新量，直接改手上的配置，畫面才不會閃。 */
  function sameSeats(key) { const i = plan?.plan?.items.find(q => q.key === key), hold = S.topo.robot.space?.place?.[key]?.hold; if (!i) return; if (hold) i.hold = { ...hold }; else delete i.hold; delete i.heldWhy; planKey = workSig(); }
  /** 位置本來就對，只記住關係。 */
  function holdOnly(key, hold, text) { const robot = structuredClone(S.topo.robot), place = JSON.parse(JSON.stringify(plan.placeOf(plan.plan, robot.space?.place))); addHold(place, key, hold); said = { key, text }; const others = JSON.stringify(Object.entries(place).filter(([k]) => k !== key).map(([, q]) => q.hold)) === JSON.stringify(Object.entries(plan.placeOf(plan.plan, robot.space?.place)).filter(([k]) => k !== key).map(([, q]) => q.hold)), old = plan; save({ ...robot, space: { ...robot.space, place } }); if (others) { plan = old; sameSeats(key); } redo(); }
  /** 放開一條關係；位置不變。 */
  function letGo(key, axis) { const robot = structuredClone(S.topo.robot), q = robot.space.place[key]; if (q?.hold) { delete q.hold[axis]; if (!Object.keys(q.hold).length) delete q.hold; } said = { key, text: '已放開，位置不變。' }; const old = plan; save(robot); plan = old; sameSeats(key); redo(); }
  /** 位置：每個方向先選基準，再訂離基準多少 mm。沒選基準前不能填距離。 */
  function holdRows(key) {
    if (moving || sizer || !S.topo.robot.space?.built) return []; const p = readPlan()?.plan; if (!p) return plan ? [] : [el('small', 'sg-head', '正在量位置…')]; const i = p.items.find(q => q.key === key); if (!canAlign(i)) return [];
    const wrap = el('div', 'sg-holds'); wrap.append(el('small', 'sg-head', '位置：先選基準，再訂距離'));
    const run = (r, axis) => { note = hint = ''; if (r.why) { said = { key, bad: true, text: r.text }; redo(); return; } if (!r.moved) holdOnly(key, r.hold, r.text); else move(key, r.patch, r.text, r.hold); };
    for (const axis of axesOf(i)) {
      const kept = i.hold?.[axis], h = kept && holdOf(kept), base = h ? [h.side, h.to, h.at].join('|') : '', list = basesOf(p, key, axis), g = base ? gapTo(p, key, axis, base) : null, row = el('div', 'sg-hold'), line = el('div', 'sg-gap'); row.dataset.axis = axis;
      if (g && !list.some(q => q.value === base)) list.unshift({ value: base, text: `${sideName(axis, h.side)}對${g.line.text}` });
      const pickBase = choose(AXES[axis].name, `base/${axis}`, [['', g ? '不設基準（放開）' : '選基準…'], ...list.map(q => [q.value, q.text])], g ? base : '', v => {
        if (!v) { letGo(key, axis); return; } const now = gapTo(p, key, axis, v), q = holdOf(v); focus = `dist/${axis}`; holdOnly(key, { axis, ...q, off: now.raw }, `基準是${now.line.text}，現在距離 ${Math.abs(now.shown)} mm。改數字就會移過去。`);
      });
      const dist = number('距離', `dist/${axis}`, g ? g.shown : '', v => run(setGap(p, key, axis, base, v ?? 0), axis)), step = (t, d, name) => { const b = button(t, () => run(stepGap(p, key, axis, base, d), axis)); b.dataset.step = `${axis}/${d}`; b.setAttribute('aria-label', `${AXES[axis].name}距離${name}一格`); return b; };
      line.append(step('−', -1, '減'), dist, step('＋', 1, '加'), el('span', '', !g?.way ? 'mm 對齊' : g.shown < 0 ? `＝${g.way} ${Math.abs(g.shown)}` : `mm ${g.way}`)); row.append(pickBase); if (g) row.append(line); const why = i.heldWhy?.[axis]; if (why) row.append(el('small', 'warn', `現在做不到：${why}`)); wrap.append(row);
    }
    return [wrap];
  }
  function move(key, patch, told = '', hold = null, step = 0) {
    said = null;    const robot = structuredClone(S.topo.robot), now = plan.plan.items.find(i => i.key === key); robot.space = { ...robot.space, place: { ...plan.placeOf(plan.plan, robot.space?.place) } }; robot.space.place[key] = patch.zone ? { ...patch } : now.uno && patch.stand ? { zone: now.zone, stand: patch.stand } : { zone: now.zone, x: now.x, y: now.y, ...(Number.isFinite(now.z) ? { z: now.z } : {}), ...(Number.isFinite(now.turn) ? { turn: now.turn } : {}), ...(now.stand ? { stand: now.stand } : {}), ...keptHold(now, patch), ...patch }; if (hold) addHold(robot.space.place, key, hold); if (patch.reset) delete robot.space.place[key];
    if (patch.reset) { const z = plan.planRobot(workNow(), robot).plan?.items.find(i => i.key === key)?.zone; for (const i of plan.plan.items) if (i.board && i.key !== key && i.zone === z && /^side|^cabin$/.test(z)) delete robot.space.place[i.key]; }   // 對調過的另一塊也回預設
    const other = /^side|^cabin$/.test(patch.zone || '') && plan.plan.ch.decks && plan.plan.items.find(i => i.board && i.key !== key && i.zone === patch.zone); if (other) robot.space.place[other.key] = { zone: now.zone };   // 那裡已經有板子：兩塊對調
    const next = plan.planRobot(workNow(), robot), bad = next.plan?.issues.find(i => i.level === 'error' && i.keys.includes(key));
    if (bad) { said = { key, bad: true, text: `這裡放不下：${bad.text}` }; redo(); return; }
    const got = next.plan.items.find(i => i.key === key), off = ['x', 'y', 'z'].some(k => Number.isFinite(patch[k]) && Math.abs(got[k] - patch[k]) > 0.05);
    const lost = next.plan.items.filter(i => i.heldWhy && i.key !== key && !plan.plan.items.find(q => q.key === i.key)?.heldWhy).map(i => `「${i.label.replace(/（.*）/, '')}」`); if (lost.length) told = `${told || '已搬好。'}${lost.join('、')}放不下，沒有跟著對齊。`;
    note = hint = ''; if (told || off) said = { key, text: told || `已移到最近${/^side/.test(got.zone) ? '能固定' : '對得到孔'}的位置。` }; api.pause(); const view = api.viewer()?.getCameraPose?.(); Promise.resolve(runAssembly(box(), api, robot)).then(() => { if (view) api.viewer()?.setCameraPose(view); if (step > 0 && S.undoStack.length === step + 1) S.undoStack.splice(step); });   // 只動一塊板，視角留在原地才看得出差別
  }
  /** 一個機構的精確調整：放哪一區、前後左右、對齊。 */
  function seatBox(f, g) {
    const more = el('div', 'sg-more'), p = readPlan(), seat = p?.plan?.items?.find(i => i.key === g.root);
    if (!p) more.append(el('small', 'sg-head', '正在量每個機構占多大…')); else if (!p.plan) more.append(el('small', 'sg-head', '這個車體沒有水平的標準板，不能排位置。'));
    else if (f.id === 'chassis') { const m = p.least || p.plan, c = m.ch; more.append(el('small', 'sg-head', c.decks ? '這台尺寸固定，機構鎖在前、後兩片橫板原有的孔上。' : `放現在這些，車體至少要長 ${c.A + 20} × 寬 ${f1(c.box.hi[1] - c.box.lo[1])} × 高 ${f1(c.box.hi[2])} mm。`), button('改車體大小、看上視圖…', () => space(api)), button('改車體的零件…', () => editParts(groups('chassis')[0]))); }
    else if (!seat) more.append(el('small', 'sg-head', '這個機構沒有標準座板，請用「手動接合」。'));
    else {
      const arm = p.plan.items.some(k => k.fn === 'arm'), zones = seat.fn === 'gripper' && arm ? ['wrist', 'front', 'deck'] : ['front', 'deck', 'rear'], three = el('div', 'sg-three');
      three.append(choose('位置', 'pos/zone', zones.map(z => [z, ZONES.find(q => q.id === z).label]), seat.zone, zone => move(seat.key, { zone })));
      if (!seat.on && !seat.fitted && !seat.alone) three.append(choose('朝向', 'pos/turn', WAYS.map((w, n) => [String(n), `朝${w}`]), String(seat.turn || 0), n => move(seat.key, { turn: Number(n) })));
      const line = alignBox(seat); more.append(three, ...(line ? [line] : []), el('small', 'sg-head', seat.on ? '裝在手臂末端，跟著手臂移動。' : seat.fitted ? '貼著車頭，寬度跟著車體算。' : seat.alone || '孔位一格 8 mm；改了會重新裝好並檢查互撞。'), button('用拖的排位置（上視圖）…', () => space(api)));
    }
    return more;
  }
  function fitStep() {
    body.append(items(true));
    for (const t of over()) body.append(say('bad', `${t}。把機構往車尾移、換小一點的，或改最大尺寸。`));
    const r0 = sim.result(); if (r0) body.append(r0.hits.length ? say('bad', `模擬時撞到：${r0.hits.slice(0, 3).map(h => h.text).join('；')}`) : say('ok', `模擬 ${r0.samples} 個姿勢，沒有互撞。`));
    if (note) body.append(say('bad', note));
    props.result(body, say, true); loads.panel(body);
    body.append(button('手動接合…', () => { sim.stop(); manual = true; redo(); }, 'sg-dash'));
    return ['看放不放得下、會不會撞', '點一個機構或板子就能搬；按「模擬」看它動。'];
  }

  // ---- 4 製作 ----
  function pieces() {
    const own = owners(S.modules, S.topo.robot), byId = new Map(S.comps.map(c => [c.id, c])), out = [];
    for (const p of api.model()?.materialParts || []) { const c = byId.get(p.partId); if (c && c.wheelWidthMm === undefined && !out.some(q => q.id === c.id)) out.push({ id: c.id, mod: c.moduleId, fn: own.get(c.moduleId) || '', name: (c.name || '零件').replace(/，長邊右端為車頭/, ''), mm: p.geometry.thicknessMm }); }
    return out.sort((a, b) => FUNCTIONS.findIndex(f => f.id === a.fn) - FUNCTIONS.findIndex(f => f.id === b.fn));
  }
  function makeStep() {
    body.append(items()); const tabs = el('div', 'sg-tabs'), cut = pieces(); for (const [k, t] of [['cut', `切割片 ${cut.length}`], ['buy', '要買的'], ['order', '組裝順序']]) { const b = button(t, () => { list = k; redo(); }); b.setAttribute('aria-pressed', String(list === k)); b.style.setProperty('--c', list === k ? 'var(--ac)' : 'var(--l1)'); tabs.append(b); } body.append(tabs);
    const box1 = el('div'), mine = list === 'cut' && sel ? cut.filter(p => partOf(p, sel)) : []; if (mine.length && mine.length < cut.length) { const h = el('div', 'sg-only'); h.append(el('span', '', `只列「${thingName(sel)}」的 ${mine.length} 片`), button('看全部', () => choose1(null))); body.append(h); } body.append(box1);
    const item = (id, name, more, click, on) => { const b = button('', click || (() => {}), 'sg-piece'); b.append(sq(id, false), el('span', '', name), el('small', '', more)); if (click) b.setAttribute('aria-pressed', String(!!on)); else b.disabled = false; box1.append(b); };
    if (list === 'cut') for (const p of mine.length ? mine : cut) item(p.fn, p.name, `${f1(p.mm)} mm`, () => { const t = thingOfPart(p.id); if (sel?.part === p.id) delete t.part; choose1(t); }, sel?.part === p.id);
    if (list === 'buy') {
      const all = motors(), by = new Map(); for (const m of all) { const k = `${m.fn}|${m.servo ? 'MG995 舵機' : 'TT 馬達'}`; by.set(k, (by.get(k) || 0) + 1); }
      const wheels = S.comps.filter(c => c.wheelWidthMm !== undefined).length; if (wheels) by.set('chassis|輪子', wheels); const ready = wheelMotors(S.comps) / 4; if (ready) by.set('chassis|原車體（照底盤 2026 圖組好）', ready);
      for (const [k, n] of by) { const [q, t] = k.split('|'); item(q, t, `${n} 個`); }
      if (filled({ id: 'electronics' }) && S.topo.robot.electronics) { const ids = boardsFor(S.topo.robot.electronics, need()); for (const id of ids) if (ownBoard(id)) item('electronics', boardInfo(id, S.topo.robot.electronics).name, '1 塊'); for (const p of stackParts(ids)) item('electronics', p.name, `${p.count} 塊`); }
      body.append(say('', '螺絲、螺帽、角碼的長度與數量列在「製作包」。'));
    }
    if (list === 'order') { const ready = wheelMotors(S.comps) > 0, order = [['chassis', ready ? '車體：照原圖組好底盤' : '車體：底板、側板、馬達、輪子']]; if (filled({ id: 'electronics' })) order.push(['electronics', ready ? '主控與電源鎖在兩側立板，底盤控制板放中間，Blockly 用托板鎖在橫板' : '控制板與電池放進車體，再蓋上頂板']); for (const f of [...slots()].sort((a, b) => (a.id === 'gripper') - (b.id === 'gripper'))) if (!['chassis', 'electronics'].includes(f.id)) for (const g of groups(f.id)) order.push([f.id, `${nameOf(f)}：先組好「${g.name}」，再鎖上${f.id === 'gripper' && groups('arm').length ? '手臂末端' : '車體'}`]); order.forEach(([q, t], i) => item(q, `${i + 1}. ${t}`, '')); body.append(say('', '每一步的接合面與螺絲寫在「製作包」。')); }
    const more = el('div', 'sg-two'); more.append(button('角碼生成器', () => window.blocks.openBracketMaker()), button('CNC 加工（G-code）…', () => window.blocks.exportLinksDxf('cnc')), button('製作包（清單與步驟）', () => window.blocks.downloadBuildPack()), button('匯出 STEP', () => window.blocks.exportStep()), button('製作設定與板厚', () => window.blocks.openFabrication()), button('存檔', () => window.blocks.saveFile())); body.append(more);
    if (S.topo.robot.electronics) { const miss = boardsFor(S.topo.robot.electronics, need()).map(id => boardInfo(id, S.topo.robot.electronics)).filter(b => unmeasured(b).length); if (miss.length) body.append(say('warn', '切割前先量電池模組的高度和各塊板的重量，車體裡的高度才準。')); }
    return ['切板子、買零件、組起來', '點一片，3D 會亮出它裝在哪裡；點 3D 也會找到是哪一片。'];
  }

  // ---- 接下來 ----
  function nextStep() {
    if (sim.state()[0]) return ['停止模擬', () => sim.stop(), 3];
    if (sizer) return sizeTool.ready() ? ['套用新尺寸', () => sizeTool.apply(), 0] : ['先改一個數字', () => {}, 0];
    if (asking) return pick.ready() ? ['放這裡', () => pick.confirm(), 0] : [plan ? '點 3D 上亮起來的地方' : '正在量位置…', () => {}, 0];
    if (stage === 2 && fn === 'electronics' && seating?.on()) return ['裝在這些位置', putPreview, 0, 'boards'];
    if (stage === 2 && own?.on() && own.fn() === fn) return own.next();
    const t = todo() || (stage === 2 && fn === 'electronics' && !filled(functionById(fn)) ? functionById(fn) : undefined);
    if (t && (stage !== 2 || t.id !== fn)) return [`選${nameOf(t)}`, () => go(2, t.id), 2];
    if (t) { if (t.id === 'electronics') { const e = wired(), best = wheelMotors(S.comps) ? DECK_KIT : ELECTRONICS_DEFAULTS; return !e?.kit ? [`裝上「${KITS.find(k => k.id === best.kit).name}」`, () => pickKit(best.kit), 2] : [`裝上「${BATTERIES.find(b => b.id === best.battery).name}」`, () => putBoards({ battery: best.battery }), 2]; } const e = BUILTIN_MODULES.find(m => m.id === t.modules[0]); return e ? [`裝上「${e.name}」`, () => addMechanism(t, e, api, box()), 2] : ['自己設計一個', () => startOwn(t), 2]; }
    if (slots().length === 1) return stage === 1 ? ['加一個功能', () => { adding = true; redo(); body.querySelector('.sg-add')?.scrollIntoView({ block: 'start' }); }, 1] : ['回「規劃」加功能', () => { adding = true; go(1); }, 1];
    if (stage === 3 && over().length) return ['改最大尺寸', () => go(1), 1];
    const w = loose()[0]; if (w && note) return [`換一個${nameOf(w.f)}`, () => go(2, w.f.id), 2];
    if (w) return [`把「${w.g.name}」裝上`, () => { api.pause(); propose(w.g.root); }, stage === 2 ? 2 : 3];
    if (stage === 3) { if (!sim.result()) return ['跑一次模擬', () => sim.start('all'), 3]; if (sim.result().hits.length) return ['看哪裡撞到', () => { manual = true; redo(); }, 3]; }
    if (stage === 4) return ['下載切割檔（DXF）', () => window.blocks.exportLinksDxf(), 4];
    return sim.result() && !over().length && stage !== 2 ? ['到「製作」', () => go(4), 4] : ['到「組立」', () => go(3), 3];
  }

  function render() {
    if (/先放在旁邊/.test(note) && !loose().length) note = '';
    const keep = document.activeElement?.closest?.('#stagePanel') ? document.activeElement.dataset.key : '', at = body.scrollTop, low = card.scrollTop, sameStep = body.dataset.at === `${stage}/${fn}`;
    body.replaceChildren(); const [now, hint] = [planStep, partStep, fitStep, makeStep][stage - 1](), [text, run, target, tag] = nextStep();
    panel.firstChild.replaceChildren(el('div', 'sg-cue', '現在'), el('h2', '', now), el('p', '', hint)); const b = button(text, run, 'sg-go'); if (tag) b.dataset.act = tag; foot.replaceChildren(b, ...(tag === 'boards' ? [button('不裝', () => { seating.close(); redo(); })] : [])); selCard(); card.scrollTop = low;
    body.dataset.at = `${stage}/${fn}`; body.scrollTop = sameStep ? at : 0; const next = focus && window.matchMedia('(pointer:fine)').matches && panel.querySelector(`[data-key="${window.CSS.escape(focus)}"]:not(:disabled)`); if (next) { next.focus(); next.select(); focus = ''; } else if (keep) panel.querySelector(`[data-key="${window.CSS.escape(keep)}"]`)?.focus();
    const late = new Set(loose().map(l => l.f.id)), done = slots().filter(f => filled(f) && !late.has(f.id)).length, r = sim.result(), bad = over(), w = loose().length, subs = [`${slots().length} 個功能`, `${done}／${slots().length} 已裝`, bad.length ? bad[0] : w ? `${w} 個還沒裝上` : r ? r.hits.length ? '模擬時有互撞' : '模擬過了' : done > 1 ? '還沒模擬' : '選完再看', done > 1 ? `${pieces().length} 片要切` : '先看看'];
    nav.replaceChildren(...STEPS.map((name, i) => { const n = i + 1, q = button('', () => go(n)), t = el('span'); q.dataset.step = n; t.append(el('b', '', name), el('small', n === 3 && (bad.length || r?.hits.length) ? 'bad' : '', subs[i])); q.append(el('i', '', `0${n}`), t); if (n === stage) q.setAttribute('aria-current', 'step'); else if (n === target) { q.className = 'next'; q.append(el('em', '', '下一步')); } return q; }));
    const own = owners(S.modules, S.topo.robot).get(S.designFocus) || Object.entries(S.topo.robot.slots).find(([, v]) => v.includes(S.designFocus) || v.includes('#root'))?.[0], f = functionById(own), p = el('p'); p.append(el('span', 'sg-cue', '現在　'), document.createTextNode(`自己畫${f ? `「${nameOf(f)}」` : ''}的零件，拖圖上的點或打數字都可以。`));
    strip.replaceChildren(p, button(f && f.id !== 'chassis' ? '畫好了，裝到車上' : '畫好了，回機構', async () => { await go(2, f?.id); const w = f && loose().find(q => q.f.id === f.id); if (w) propose(w.g.root); }, 'sg-go'));
  }

  // ---- 3D ----
  /** 使用者自己切換的透明：以功能（車體、手臂…）為單位，只影響畫面，不存進作品，也不算一步復原。null＝全部恢復。 */
  function see(key) { if (key === null) clear.clear(); else if (!clear.delete(key)) clear.add(key); api.redraw3D(); redo(); }
  const xray = () => (stage === 2 && fn === 'electronics' || moving && !!sel?.board) && !!S.topo.robot.electronics && !!S.topo.robot.space?.built;
  /** 功能色只是分組用，調淡一點；青色留給「選到的」。 */
  const mute = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), g = v.reduce((a, b) => a + b) / 3; return `#${v.map(c => Math.round(c * .55 + g * .45 * (light() ? 1.1 : .9)).toString(16).padStart(2, '0')).join('')}`; };
  /** 依功能上色、加邊線；電控那一步車殼透明，製作那一步只亮選到的那片。 */
  function dress(scene) {
    if (!S.topo.robot || manual || !stage || !scene?.materialParts) return;
    props.dress(scene, stage === 1 || stage === 3, { paint: light() ? { ball: '#e07a1f', basket: '#c9a46a', line: '#7a5c2e', text: '#4d5f70' } : { ball: '#ff9a3c', basket: '#c9a46a', line: '#ffce85', text: '#ffce85' } });
    const own = owners(S.modules, S.topo.robot), byId = new Map(S.comps.map(c => [c.id, c])), inside = xray(); for (const k of clear) if (!groups(k || null).length) clear.delete(k);
    scene.materialParts = scene.materialParts.map(p => {
      const c = byId.get(p.partId) || byId.get(String(p.partId).split('/')[0]), mod = c?.moduleId || p.moduleId || /Mod\d+/.exec(p.pickKey || '')?.[0]; if (!c && !/frame/.test(p.pickKey || '') || c?.wheelWidthMm !== undefined) return p;
      const x = inside || clear.has(own.get(mod) || ''), [fill, edge] = FN_COLORS[own.get(mod) || ''], ink = light() ? '#22303d' : edge;
      if (stage === 4) return { ...p, color: light() ? '#aeb9c4' : '#485664', edge: light() ? '#5d6c7a' : '#6f8294' };
      return x ? { ...p, color: `${fill}`.replace(/.$/, d => d === '0' ? '1' : '0'), edge, xray: true } : { ...p, color: mute(fill), edge: light() ? ink : mute(ink) };
    });
    const boards = (scene.brackets || []).filter(b => b.board), e = S.topo.robot.electronics, place = S.topo.robot.space?.place || {};
    if (boards.length) {
      scene.brackets = scene.brackets.map(b => b.board ? { ...b, edge: '#c6a6ff', ...(face === b.board ? { bare: true } : {}) } : b);
      // 還沒量的板子：用估的外形畫框，位置由同一層的板子推出來。
      const ref = boards.find(b => place[`board-${b.board}`]?.zone === 'cabin'), r = ref && place[`board-${ref.board}`];
      if (r) for (const [k, q] of Object.entries(place)) { const id = k.slice(6), info = k.startsWith('board-') && boardInfo(id, e); if (!info || q.zone !== 'cabin' || boards.some(b => b.board === id) || !(info.w > 0)) continue; const [w, h] = (q.turn || 0) % 2 ? [info.h, info.w] : [info.w, info.h]; scene.brackets.push({ center: { x: ref.center.x + q.x - r.x, y: ref.center.y + q.y - r.y, z: ref.center.z }, axes: [{ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 1 }], size: { x: w, y: h, z: 1.6 }, board: id, ghost: true, edge: '#c6a6ff' }); }
    }
  }
  let tags = [];
  function tagBoards(v) {
    const want = xray() && stage === 2 && v && !face && !moving ? (api.model()?.brackets || []).filter(b => b.board) : []; tags.forEach(t => t.node.remove()); tags = []; unproject?.(); unproject = null; if (!want.length) return;
    const host = $('view3d'), info = id => boardInfo(id, S.topo.robot.electronics);
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'ui-ico board-lines'); svg.setAttribute('aria-hidden', 'true'); host.append(svg);
    tags = want.map(b => { const node = el('div', `board-tag${b.ghost ? ' guess' : ''}`, info(b.board).name.replace(/（.*）/, '')), miss = unmeasured(info(b.board)), path = document.createElementNS(NS, 'path'); if (miss.length) node.append(el('small', '', `待量：${miss.join('、')}`)); host.append(node); svg.append(path); return { b, node, path }; });
    tags.push({ node: svg });
    // 標籤排在畫面下緣，拉線到板子，才不會互相蓋住。
    const place = () => {
      const r = host.getBoundingClientRect(), real = tags.filter(t => t.b), at = v.projectPoints(real.map(t => t.b.center)), order = real.map((t, i) => i).sort((a, b) => (at[a]?.x || 0) - (at[b]?.x || 0)), slot = r.width / real.length, tall = r.width < 560;
      order.forEach((i, k) => { const p = at[i], t = real[i], x = slot * (k + 0.5), y = r.height - (tall ? 26 + 40 * (real.length - 1 - k) : 44); t.node.hidden = !p; t.node.style.left = `${tall ? r.width / 2 : x}px`; t.node.style.top = `${y}px`; t.path.setAttribute('d', p ? `M${p.x - r.left} ${p.y - r.top}L${tall ? r.width / 2 : x} ${y - 18}` : ''); });
    }; place(); unproject = v.subscribeProjection(place);
  }
  /** 還沒裝上的零件不算在車上；全都裝好就回 null。 */
  function aside() { const off = new Set(loose().flatMap(l => l.g.ids)); if (!off.size) return null; const of = new Map(S.comps.map(c => [c.id, c.moduleId])); return (k, id) => !off.has(of.get(id) || of.get(String(id || '').split('/')[0]) || /Mod\d+/.exec(k)?.[0]); }
  /** 車頭朝哪一邊：照車體最上面那片水平板的方向，和排機構用的是同一個；有的底盤那片板是反著放的。 */
  function frontSide() {
    const mine = new Set(chassisIn()?.ids || groups('chassis')[0]?.ids || []), plates = new Set(S.comps.filter(c => mine.has(c.moduleId) && c.standardBlank?.kind === 'plate').map(c => c.id));
    const top = (api.model()?.materialParts || []).filter(p => plates.has(p.partId) && Math.abs(p.pose.matrix[10]) > .9).sort((a, b) => b.pose.matrix[14] - a.pose.matrix[14])[0]; return top && top.pose.matrix[0] < -.5 ? -1 : 1;
  }
  let tagKey = '';
  function overlay() {
    const v = api.viewer(); if (!v?.stageOverlay) return;
    if (S.mode !== 'bench' || !S.topo.robot || manual || !stage) { v.stageOverlay.hide(); tagBoards(null); tagKey = ''; return; }
    if (v.viewUp === 'z' || !S.comps.length) v.stageOverlay.show({ limit: stage === 4 || xray() ? null : S.topo.sizeLimit, line: light() ? '#0b6b7a' : '#4fd1e0', bad: light() ? '#c4312b' : '#ff5a52', text: light() ? '#4d5f70' : '#a9b9c9', front: frontSide(), car: aside() });
    const key = JSON.stringify([xray(), stage === 2, moving, face, (api.model()?.brackets || []).filter(b => b.board).map(b => [b.board, b.center])]); if (key !== tagKey) { tagKey = key; tagBoards(v); }
  }

  /** 每次重畫後呼叫；內容沒變就不動 DOM。 */
  function sync() {
    const on = !!S.topo.robot; document.body.classList.toggle('robot-stage', on); if (!on) { sim.stop(); ruler.stop(); tape.hidden = true; stage = 0; manual = false; sig = ''; overlay(); return; }
    build(); if (!stage) {
      stage = !chassisIn() ? 1 : todo() ? 2 : 3; if (fresh && chassisIn()) try { const [n, f] = (localStorage.getItem(LAST) || '').split('/'); if (n > 0 && n < 5) { stage = Number(n); if (f in S.topo.robot.slots) fn = f; } } catch { /* 照進度開 */ } fresh = false; setTimeout(() => api.redraw3D()); }
    if (api.busy()) manual = true;   // 接合預覽只在手動接合的面板確認
    document.body.classList.toggle('stage-manual', manual && S.mode === 'bench'); document.body.dataset.stage = stage; if (isWorking()) { select.sync(); return; }
    if (sel && !stillThere(sel)) { sel = sel.fn in S.topo.robot.slots ? { fn: sel.fn } : null; stopMove(); }
    if (edited && S.mode === 'bench') backFromParts();
    const key = JSON.stringify([!!sizer, sizer && sizeTool.ready(), !!sizer && !!sizeTool.node(), knob.info, stage, fn, adding, sel, fine, moving, said, list, manual, note, S.mode, S.designFocus, light(), S.topo.robot, S.topo.projectName, S.topo.sizeLimit, S.modules.map(m => [m.id, m.name, m.source, m.mount?.to]), S.comps.length, lastSize, planKey === workSig() && !!plan, sim.state()]);
    sim.sync(stage === 3 && !manual && S.mode === 'bench' ? tracks() : []);
    if (key !== sig) { sig = key; render(); } overlay(); pick.sync(); select.sync(); ruler.sync(); own?.sync(); if (seating?.on() && (stage !== 2 || fn !== 'electronics' || S.mode !== 'bench')) seating.close(); seating?.draw(); tape.hidden = !free3D() || moving; tape.setAttribute('aria-pressed', String(ruler.on())); if (!tape.isConnected) document.getElementById('view3d').append(tape);
  }
  /** 模擬列的軌道：輪子一組，其他馬達各一條。 */
  function tracks() { const all = motors(), wheels = all.filter(m => m.fn === 'chassis' && !m.servo); return [...pumps().map((c, i, list) => ({ ids: [c.id], label: list.length === 1 ? '針筒' : '針筒 ' + (i + 1), spin: true })), ...(wheels.length ? [{ ids: wheels.map(m => m.id), label: '輪子', spin: true, color: colorOf('chassis') }] : []), ...all.filter(m => !wheels.includes(m)).map(m => ({ ids: [m.id], label: `M${m.id} ${m.fn ? nameOf(functionById(m.fn)) : ''}`, color: colorOf(m.fn) }))]; }
  window.blocks.stage = (n, id) => go(n, id);
  window.addEventListener('machine-size', e => { lastSize = e.detail; if (!isWorking()) sync(); });
  return { sync, dress };
}

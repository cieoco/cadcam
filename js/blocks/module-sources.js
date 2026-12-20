/** 積木範例能否「加入模組」的唯一登記（docs/SDD-BLOCK-MODULE-CATALOG.md）。
 *  kind：single 單模組／composite 複合模組／open 僅供開啟／pending 待核對。
 *  status 為「通過」且指定 module（builtin-module-list.js 的 id）才列入「積木模組」；新增積木範例時同步登記。
 *  幾何、孔位與馬達一律取自範例本身，這裡不抄任何尺寸。只隨模組面板載入，不進啟動。 */
export const MODULE_SOURCES = {
  'block-gear-gripper': { kind: 'single', module: 'block-gear-gripper', status: '通過' },
  'four-wheel-chassis': { kind: 'composite', module: 'four-wheel-chassis', status: '通過' },
  'four-wheel-gripper-car': { kind: 'open', status: '不適用', note: '整車；底盤與夾爪已各自登記，不重複列作夾爪。' },
  'compact-claw-car': { kind: 'open', status: '不適用', note: '整車；底盤與夾爪已各自登記，不重複列作夾爪。' },
  'lifting-claw-car': { kind: 'pending', status: '未測', note: '升降臂子組件屬第 3 輪，先確認邊界與對外接口。' },
  'roller-frame': { kind: 'composite', module: 'roller-frame', status: '通過' },
  'block-servo-sweeper': { kind: 'pending', status: '未測' },
  'vex-iq-linq-scoop-lift': { kind: 'pending', status: '未測' },
  'vex-v5-dual-jaw-claw': { kind: 'pending', status: '未測' },
  'vex-iq-armbot-sixbar-arm': { kind: 'pending', status: '未測' },
  'vex-iq-vrex-walking-leg': { kind: 'pending', status: '未測' },
  'vex-iq-fling-catapult-arm': { kind: 'pending', status: '未測' },
  'vex-iq-flex-chassis-lift': { kind: 'pending', status: '未測' },
  'vex-iq-armbot-desktop-3d': { kind: 'pending', status: '未測' },
  'amb82-pan-tilt-gimbal': { kind: 'pending', status: '未測' },
  'apriltag-rack-lift': { kind: 'pending', status: '未測' },
  'crank-slider-pusher': { kind: 'pending', status: '未測' },
  'barrier-gate': { kind: 'pending', status: '未測' },
  'scissor-lift': { kind: 'pending', status: '未測' },
  'geared-dual-gripper': { kind: 'pending', status: '未測' },
  'geared-reduction-lift': { kind: 'pending', status: '未測' }
};

export const isAcceptedModule = entry => {
  const source = MODULE_SOURCES[entry?.source];
  return !!source && source.module === entry.id && source.status === '通過' && ['single', 'composite'].includes(source.kind);
};

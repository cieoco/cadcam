/** 積木範例能否「加入模組」的唯一登記（docs/SDD-BLOCK-MODULE-CATALOG.md）。
 *  kind：single 單模組／composite 複合模組／open 僅供開啟／pending 待核對。
 *  status 為「通過」且指定 module（builtin-module-list.js 的 id）才列入「積木模組」；新增積木範例時同步登記。
 *  整機裡可單獨取用的設計登記在 parts（鍵是模組 id），整機本身仍是僅供開啟。
 *  幾何、孔位與馬達一律取自範例本身，這裡不抄任何尺寸。只隨模組面板載入，不進啟動。 */
export const MODULE_SOURCES = {
  'mecanum-chassis': { kind: 'composite', module: 'mecanum-chassis', status: '通過' },
  'stackable-organizer': { kind: 'composite', module: 'stackable-organizer', status: '通過' },
  'panel-drawer-cabinet': { kind: 'composite', module: 'panel-drawer-cabinet', status: '通過' },
  'panel-modular-tool-rack': { kind: 'composite', module: 'panel-modular-tool-rack', status: '通過' },
  'napkin-holder': { kind: 'composite', module: 'napkin-holder', status: '通過' },
  'two-ear-tote': { kind: 'composite', module: 'two-ear-tote', status: '通過' },
  'slope-front-bin': { kind: 'composite', module: 'slope-front-bin', status: '通過' },
  'cross-divider-box': { kind: 'composite', module: 'cross-divider-box', status: '通過' },
  'stackable-workshop': { kind: 'composite', module: 'stackable-workshop', status: '通過' },
  'finger-organizer': { kind: 'composite', module: 'finger-organizer', status: '通過' },
  'drawer-cabinet': { kind: 'composite', module: 'drawer-cabinet', status: '通過' },
  'modular-tool-rack': { kind: 'composite', module: 'modular-tool-rack', status: '通過' },
  'block-gear-gripper': { kind: 'single', module: 'block-gear-gripper', status: '通過' },
  'four-wheel-chassis': { kind: 'composite', module: 'four-wheel-chassis', status: '通過' },
  'four-wheel-gripper-car': { kind: 'open', status: '不適用', note: '整車；底盤與夾爪已各自登記，不重複列作夾爪。' },
  'compact-claw-car': { kind: 'open', status: '不適用', note: '整車；底盤與夾爪已各自登記，不重複列作夾爪。' },
  'everybot-118': { kind: 'open', status: '不適用', note: '整車；底盤、進料與投球各自有描述檔，不重複列作模組。' },
  'lifting-claw-car': {
    kind: 'open', status: '不適用', note: '整車；右軸座與補強板要同時接上板和升降臂，拆開會留下外部引用，不列入。',
    parts: { 'fused-gear-gripper': { kind: 'single', status: '通過' } }
  },
  'geared-lift-arm': { kind: 'composite', module: 'geared-lift-arm', status: '通過' },
  'roller-frame': { kind: 'composite', module: 'roller-frame', status: '通過' },
  'block-servo-sweeper': { kind: 'single', module: 'block-servo-sweeper', status: '通過' },
  'vex-iq-linq-scoop-lift': { kind: 'single', module: 'vex-iq-linq-scoop-lift', status: '通過' },
  'vex-v5-dual-jaw-claw': { kind: 'single', module: 'vex-v5-dual-jaw-claw', status: '通過' },
  'vex-iq-armbot-sixbar-arm': { kind: 'composite', module: 'vex-iq-armbot-sixbar-arm', status: '通過' },
  'vex-iq-vrex-walking-leg': { kind: 'single', module: 'vex-iq-vrex-walking-leg', status: '通過' },
  'vex-iq-fling-catapult-arm': { kind: 'single', module: 'vex-iq-fling-catapult-arm', status: '通過' },
  'vex-iq-flex-chassis-lift': { kind: 'open', status: '不適用', note: '整車車架，自帶底板與立塔；加進另一台底盤沒有用途。' },
  'vex-iq-armbot-desktop-3d': { kind: 'open', status: '不適用', note: '整機已有 16 個設計，達上限，加不進任何已有作品。' },
  'amb82-pan-tilt-gimbal': { kind: 'composite', module: 'amb82-pan-tilt-gimbal', status: '通過' },
  'apriltag-rack-lift': { kind: 'composite', module: 'apriltag-rack-lift', status: '通過' },
  'crank-slider-pusher': { kind: 'single', module: 'crank-slider-pusher', status: '通過' },
  'barrier-gate': { kind: 'composite', module: 'barrier-gate', status: '通過' },
  'linkage-roller-intake': { kind: 'composite', module: 'linkage-roller-intake', status: '通過' },
  'ball-indexer': { kind: 'composite', module: 'ball-indexer', status: '通過' },
  'flip-transfer': { kind: 'composite', module: 'flip-transfer', status: '通過' },
  'gear-turret': { kind: 'composite', module: 'gear-turret', status: '通過' },
  'flywheel-hood': { kind: 'composite', module: 'flywheel-hood', status: '通過' },
  'escapement-gate': { kind: 'composite', module: 'escapement-gate', status: '通過' },
  'scissor-lift': { kind: 'single', module: 'scissor-lift', status: '通過' },
  'geared-dual-gripper': { kind: 'composite', module: 'geared-dual-gripper', status: '通過' },
  'geared-reduction-lift': { kind: 'composite', module: 'geared-reduction-lift', status: '通過' },
  'swap-tool-arm': { kind: 'composite', module: 'swap-tool-arm', status: '通過' },
  'parallel-arm': { kind: 'composite', module: 'parallel-arm', status: '通過' },
  'four-wheel-box-chassis': { kind: 'composite', module: 'four-wheel-box-chassis', status: '通過' },
  'compact-parallel-claw': { kind: 'single', module: 'compact-parallel-claw', status: '通過' },
  'rack-parallel-gripper': { kind: 'single', module: 'rack-parallel-gripper', status: '通過' },
  'ball-intake-car': { kind: 'open', status: '不適用', note: '整車；底盤與進料已各自登記。' },
  'dual-roller-intake': { kind: 'single', module: 'dual-roller-intake', status: '通過' },
  'compact-crab-claw': { kind: 'single', module: 'compact-crab-claw', status: '通過' },
  'four-wheel-claw-rover': { kind: 'open', status: '不適用', note: '整車；底盤與蟹爪已各自登記。' },
  'vex-v5-clawbot-3d': { kind: 'open', status: '不適用', note: '整車；底盤與夾爪已各自登記，舉臂未單獨界定。' }
};

export const isAcceptedModule = entry => {
  const source = MODULE_SOURCES[entry?.source];
  const item = source?.parts?.[entry?.id] || (source && source.module === entry.id ? source : null);
  return item?.status === '通過' && ['single', 'composite'].includes(item.kind);
};

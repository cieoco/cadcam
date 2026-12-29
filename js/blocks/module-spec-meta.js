/**
 * Non-geometric standardization metadata for accepted built-in modules (SDD-MODULE-TO-MACHINE §3–§5).
 * Lazy-loaded only; never included in startup bundle and never duplicates example geometry or dimensions.
 */
import { BUILTIN_MODULES } from './builtin-module-list.js';
import { isAcceptedModule } from './module-sources.js';

const CHASSIS_FORWARD_AXIS = Object.freeze({
  status: '待核對',
  axis: null,
  reason: '底盤前後對稱，範例未指定車頭方向，須由組立或任務指定'
});

const COMMON_CUT_UNVERIFIED = ['雷射切縫補償與實體組裝'];

export const MODULE_SPEC_META = Object.freeze({
  'stackable-organizer': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態十二板指接榫與定位板',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-products.mjs'],physicalTested:false,unverified:['實物配合與拆裝','堆疊穩定性']},
    catalogHint:'上盒垂直提放；實物配合未測。'
  },
  'panel-drawer-cabinet': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態十五板指接榫盒櫃',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-products.mjs'],physicalTested:false,unverified:['實物配合與拆裝','抽屜滑動與防脫']},
    catalogHint:'抽屜行程為模擬限制；實物配合與防脫未測。'
  },
  'panel-modular-tool-rack': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態十板支架與可換附件',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-products.mjs'],physicalTested:false,unverified:['實物配合與拆裝','承載能力與穩定性']},
    catalogHint:'A、B 位可換附件；實物配合未測。'
  },
  'napkin-holder': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態五板貫穿榫',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-tenon.mjs'],physicalTested:false,unverified:['榫頭鬆緊與拆裝','提起時底板是否鬆脫']},
    catalogHint:'底板靠榫頭摩擦固定；實物配合未測。'
  },
  'two-ear-tote': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態五板貫穿榫',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-tenon.mjs'],physicalTested:false,unverified:['榫頭鬆緊與拆裝','提起承重與端板鬆脫']},
    catalogHint:'端板靠摩擦防止外滑；承重未測。'
  },
  'slope-front-bin': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態五板貫穿榫',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/panel-tenon.mjs'],physicalTested:false,unverified:['榫頭鬆緊與拆裝','底板防脫']},
    catalogHint:'底板靠榫頭摩擦固定；實物配合未測。'
  },
  'cross-divider-box': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態七板指接榫與半搭接',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/module-catalog.mjs','test/box-finger-export.mjs'],physicalTested:false,unverified:['實物試切與拆裝','承載能力']},
    catalogHint:'可改盒尺寸、隔板厚度及分隔位置；須依實測板厚與刀徑核對槽寬。'
  },
  'stackable-workshop': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態雙層指接榫盒',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'以下盒底面放置於平面',hostForOthers:'下盒四壁頂緣支承同底面上盒，左右定位板限制側移',toolEnd:null,transferNote:'沿垂直方向提放上盒'},
    evidenceIndex:{tests:['test/module-catalog.mjs','test/module-standard-m4.mjs','test/stack-workshop.mjs'],physicalTested:false,unverified:['實物配合與拆裝','承載能力','抗傾覆']},
    catalogHint:'兩片可拆定位板限制側移，實物配合、承載與抗傾覆待測。'
  },
  'drawer-cabinet': {
    primaryUse:'收納',secondaryUses:[],motionKind:'抽屜手動直線拉出，無動力',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'櫃底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/drawer-cabinet.mjs','test/browser/drawer-cabinet.cjs'],physicalTested:false,unverified:['滑動與防脫','承載能力']},
    catalogHint:'櫃體算一件、每個抽屜算一件，共 15 片；可改淨空與留櫃量。'
  },
  'modular-tool-rack': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態，托板可在兩個位置互換',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'架底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/tool-rack.mjs','test/browser/tool-rack.cjs'],physicalTested:false,unverified:['插接鬆緊與防脫','承載能力']},
    catalogHint:'架體與托板算一件、收納盒算一件，共 11 片；工具孔依實際工具直徑設定。'
  },
  'finger-organizer': {
    primaryUse:'收納',secondaryUses:[],motionKind:'靜態五板指接榫',gripKind:null,payload:null,forwardAxis:null,
    mountRoles:{attachToHost:'底板外側，安裝方式待核對',hostForOthers:null,toolEnd:null,transferNote:null},
    evidenceIndex:{tests:['test/box-finger-geometry.mjs','test/box-finger-export.mjs'],physicalTested:false,unverified:['實物配合','承載能力']},
    catalogHint:'修改整盒內長、寬、高與板厚，核對 CNC 或雷射切割輪廓。'
  },
  'block-gear-gripper': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機經齒輪與連桿帶動雙側夾指同步開合',
    gripKind: '雙側',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於升降臂工具端或載台表面',
      hostForOthers: '僅作末端夾爪，不建議再疊加大型負載模組',
      toolEnd: '雙側彎桿夾指供夾持物件，不可作結構固定端',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/module-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '承載能力', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '雙側齒輪連桿同步夾爪，夾持力與承載未驗證。'
  },
  'mecanum-chassis': {
    primaryUse: '移動',
    secondaryUses: ['載台承接'],
    motionKind: '四顆麥輪各自驅動（外形示意，未模擬行駛）',
    gripKind: null,
    payload: null,
    forwardAxis: CHASSIS_FORWARD_AXIS,
    mountRoles: {
      attachToHost: '本身為車體底座（根設計）；不裝在其他機構上',
      hostForOthers: '前、後兩片橫板用原有的 16 mm 孔距承接機構，不另外鑽孔；直立或孔位湊不上的機構自動加小底座',
      toolEnd: null,
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/mecanum-chassis.mjs', 'test/mecanum-robot.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '麥輪行駛', '原車體重量與馬達電流', '橫板實際對孔', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '固定尺寸麥輪底盤，機構鎖在前、後橫板；行駛與承載未測。'
  },
  'four-wheel-chassis': {
    primaryUse: '移動',
    secondaryUses: ['載台承接'],
    motionKind: '四輪獨立原地旋轉驅動',
    gripKind: null,
    payload: null,
    forwardAxis: CHASSIS_FORWARD_AXIS,
    mountRoles: {
      attachToHost: '本身為車體底座（根設計）；通常不直接裝在其他活動機構上',
      hostForOthers: '根底板與上層承接板可承接機構；上板在範例中僅定位，安裝重載前須確認鎖固方式',
      toolEnd: null,
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/four-wheel-chassis.mjs', 'test/chassis-tab-nut.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '地面行進與輪胎摩擦', '上層承接板鎖固強度', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '四輪雙層 TT 底盤，上板可承接機構但範例尚未鎖固，承載與行進未測。'
  },
  'roller-frame': {
    primaryUse: '輸送與推送',
    secondaryUses: ['垂直輸送'],
    motionKind: '四軸滾筒與鏈條連續垂直提升並後送',
    gripKind: null,
    payload: {
      kind: '球體',
      targetDiameterMm: 42,
      targetLiftMm: 250,
      note: '設計需求規格，實體夾持與運球未測'
    },
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以導引背板或內側板安裝於車體底盤上，須先確認底盤車頭與出口朝向',
      hostForOthers: '僅導引背板與內側板可作結構承接，外側軸承補強板為插銷層不對外承接',
      toolEnd: null,
      transferNote: '背板頂面與四軸通道定義入球、上升與後送出口，送球出口非鎖固孔或機械輸出軸'
    },
    evidenceIndex: {
      tests: ['test/roller-transfer.mjs', 'test/conveyor-instances.mjs'],
      physicalTested: false,
      unverified: ['實體運球與球體接觸', '鏈條張力', '承載能力', 'JGA25-370 負載實測', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '五板四軸垂直輸送架與後送球路示意，實體運球、鏈張力與負載未測。'
  },
  'geared-lift-arm': {
    primaryUse: '升降',
    secondaryUses: ['夾爪載臂'],
    motionKind: '舵機經齒輪減速帶動單擺臂升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '直立座板立在底盤頂板或支撐架上',
      hostForOthers: '座板為固定基準；臂為單側支承，另一側需獨立第二支點才具雙側支撐',
      toolEnd: '臂末端的水平「末端座板」可裝夾爪等工具，隨臂擺動',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/my-robot-join.mjs', 'test/module-standard-m3.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '齒側間隙', '單側懸臂變形', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單側支承齒輪減速升降臂，末端座板可裝夾爪，承載與齒隙未測。'
  },
  'fused-gear-gripper': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機帶動對嚙齒輪一體夾指雙側同步開合',
    gripKind: '雙側',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以夾爪固定座板接至升降臂工具端或機架固定端',
      hostForOthers: '僅作末端夾爪，不供其他模組承接',
      toolEnd: '一體式左右夾指僅供夾取物件，不可作結構安裝面',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/blocks-3d-completed-examples.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '齒側間隙', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '一體齒輪雙側同步小夾爪，夾持力與齒隙未測。'
  },
  'swap-tool-arm': {
    primaryUse: '升降', secondaryUses: ['夾爪載臂'], motionKind: '舵機經 2:1 齒輪減速帶動舉臂，末端水平座板隨臂轉動', gripKind: null, payload: null, forwardAxis: null,
    mountRoles: { attachToHost: '水平固定底座以四顆 M3 鎖在車體頂板', hostForOthers: '末端座板承接夾爪', toolEnd: '末端座板，依 8 mm 孔格鎖四顆 M3', transferNote: null },
    evidenceIndex: { tests: ['test/seat-rule.mjs', 'test/my-robot-join.mjs'], physicalTested: false, unverified: ['舵機能否舉起夾爪與物件', '末端角碼強度與手臂下垂'] },
    catalogHint: '末端有座板，夾爪可直接裝上或更換；舉重能力未測。'
  },
  'parallel-arm': {
    primaryUse: '升降', secondaryUses: ['夾爪載臂'], motionKind: '2:1 齒輪帶動平行連桿，末端全程水平升降', gripKind: null, payload: null, forwardAxis: null,
    mountRoles: { attachToHost: '底座以四顆 M3 鎖在車頭', hostForOthers: '末端座板承接夾爪', toolEnd: '末端座板保持水平，鎖四顆 M3', transferNote: null },
    evidenceIndex: { tests: ['test/parallel-arm.mjs'], physicalTested: false, unverified: ['舉重能力', '連桿晃動與角碼強度'] },
    catalogHint: '夾爪全程水平，可夾地上的東西；舉重能力未測。'
  },
  'geared-reduction-lift': {
    primaryUse: '升降',
    secondaryUses: ['鏟斗舉升'],
    motionKind: '立座舵機經齒輪減速帶動舉臂擺動升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於桌面或車體載台',
      hostForOthers: '底座與垂直立板可作固定安裝基準，舉臂為活動端',
      toolEnd: '舉臂末端的水平「末端座板」可裝夾爪，隨臂擺動',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/common-manipulators.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '重載傾覆力矩', '齒側間隙', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '含固定底座與立板之減速舉臂模組，承載與傾覆力矩未測。'
  },
  'geared-dual-gripper': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '立座舵機帶動雙齒輪對嚙使雙側夾指對稱開合',
    gripKind: '雙側',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於載台或平台',
      hostForOthers: '固定底座與垂直座板可作安裝基準，雙齒輪與夾指為活動端',
      toolEnd: '左右彎臂夾指供夾持物件',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/common-manipulators.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '齒側間隙', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '立座雙齒輪對嚙雙側夾爪，夾持力與齒隙未測。'
  },
  'apriltag-rack-lift': {
    primaryUse: '升降',
    secondaryUses: ['視覺標靶定位'],
    motionKind: '舵機驅動齒輪齒條純垂直直線升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於平台或底盤',
      hostForOthers: '底座與垂直立塔為固定基準；齒條上端標靶背板隨齒條升降，僅供輕量標靶或小件掛載',
      toolEnd: '導槽齒條與頂端背板為直線升降輸出端',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/rack-face-candidate.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '齒條導槽摩擦與間隙', '齒側間隙', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '齒輪齒條純垂直直線升降架，長槽摩擦、齒隙與承重未測。'
  },
  'amb82-pan-tilt-gimbal': {
    primaryUse: '轉向與開閉',
    secondaryUses: ['視覺雲台'],
    motionKind: '雙舵機串聯水平旋轉與垂直俯仰二自由度轉向',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以安裝底板鎖固於平台或車體，兩片支撐腳架高固定底座',
      hostForOthers: '固定底座為固定基準；載台與相機背板隨舵機旋轉俯仰，僅供輕量感測器安裝',
      toolEnd: '末端相機安裝背板為二軸轉向輸出端',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/blocks-3d-completed-examples.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '走線餘裕與重心', '實板孔距配合', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '雙舵機二自由度雲台，實板孔距、走線餘裕與承重未測。'
  },
  'scissor-lift': {
    primaryUse: '升降',
    secondaryUses: [],
    motionKind: '舵機曲柄滑塊推動雙層剪刀臂垂直倍增升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於底盤或桌面平台',
      hostForOthers: '僅固定座板可作安裝基準；活動滑塊與剪刀臂均為運動件，不可當固定座',
      toolEnd: '頂端剪刀樞軸為升降輸出端，範例未附獨立載台平台',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/slider-pipeline.mjs', 'test/drop-mount.mjs'],
      physicalTested: false,
      unverified: ['滑軌導槽間隙與全行程干涉', '承載能力', '頂部平台承重', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '固定座板搭配活動滑塊驅動雙層剪刀升降，滑塊不可作固定座且滑軌摩擦與承重未測。'
  },
  'crank-slider-pusher': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '舵機曲柄連桿帶動滑塊往復直線推送',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於機架或輸送帶側邊',
      hostForOthers: '僅固定座板可作安裝基準；滑塊為直線往復運動件，不可當固定座',
      toolEnd: '水平滑塊為直線推送輸出端',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/slider-pipeline.mjs'],
      physicalTested: false,
      unverified: ['滑軌導槽間隙與全行程干涉', '推料接觸與摩擦', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '曲柄滑塊直線推料機構，滑槽間隙、摩擦與推料接觸未測。'
  },
  'barrier-gate': {
    primaryUse: '轉向與開閉',
    secondaryUses: [],
    motionKind: '舵機經四連桿帶動彎臂柵欄於水平與直立間開閉',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於平台',
      hostForOthers: '固定底座與垂直立柱可作固定基準，柵欄橫桿為擺動輸出端',
      toolEnd: '彎臂柵欄橫桿為開閉擺臂',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/blocks-3d-completed-examples.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '長桿重心負載', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '四連桿升降柵欄模組，長臂重心承載與切縫補償未測。'
  },
  'linkage-roller-intake': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '舵機經四連桿收放擺臂，TT 馬達帶滾輪連續旋轉',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於平台',
      hostForOthers: '固定底座與進料側板可作固定基準，擺臂與滾輪為活動件',
      toolEnd: '擺臂末端的滾輪',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['球的接觸與輸送', '擺臂單側支承剛性', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '四連桿收放滾輪進料，收料接觸與支承剛性未測。'
  },
  'ball-indexer': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '舵機直驅三臂轉盤，每 60° 分度',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以安裝底板鎖在平台或底盤，兩片支撐腳架高頂板',
      hostForOthers: '頂板與支撐腳可作固定基準，三臂轉盤為旋轉件',
      toolEnd: '三臂轉盤臂間的分格',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['球的滾動與接觸', '分度精度', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '三格分球盤，球的接觸、出球口與定位精度未測。'
  },
  'flip-transfer': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '舵機帶托座翻轉 160°',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於平台',
      hostForOthers: '底座與兩片側板可作固定基準，翻轉臂與托座為活動件',
      toolEnd: '托座底板與左右擋片',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['球的接觸與脫離', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '翻轉交接臂，球的接觸與脫離未測。'
  },
  'gear-turret': {
    primaryUse: '轉向與開閉',
    secondaryUses: [],
    motionKind: '小齒輪帶大齒輪轉台，2:1 減速、方向相反',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以安裝底板鎖在平台或底盤，兩片支撐腳架高轉台座',
      hostForOthers: '底板與支撐腳可作固定基準，上層轉台板為旋轉件',
      toolEnd: '上層轉台板的安裝孔',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['單軸支承與偏心負載', '齒隙', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '2:1 齒輪轉台，偏心承載與齒隙未測。'
  },
  'flywheel-hood': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: 'TT 飛輪連續轉，舵機調整導板仰角 0° 到 28°',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以水平固定底座安裝於平台',
      hostForOthers: '底座、飛輪座與舵機座可作固定基準，飛輪與導板為活動件',
      toolEnd: '飛輪與導板之間的球道出口',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['球的壓縮與彈道', '飛輪轉速與平衡', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單飛輪與導板，只示範構造，不能實際發射。'
  },
  'escapement-gate': {
    primaryUse: '轉向與開閉',
    secondaryUses: [],
    motionKind: '舵機擺動搖臂，使兩支擋球指交替抬起',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以球道底板安裝於平台',
      hostForOthers: '球道底板與側板可作固定基準，搖臂與擋球指為擺動件',
      toolEnd: '兩支擋球指',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/ftc-frc-batch1.mjs'],
      physicalTested: false,
      unverified: ['球的接觸與放行節奏', '擋球指撞擊強度', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '交替放行閘，球的接觸與放行節奏未測。'
  },
  'block-servo-sweeper': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '舵機經四連桿帶動彎桿撥臂往復掃掠推送',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以標準固定座板安裝於底盤或桌面平台',
      hostForOthers: '固定座板可作安裝基準，彎桿撥臂為擺動輸出端',
      toolEnd: '彎桿撥臂末端供掃掠撥動物件',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/module-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['物件接觸與推力', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '舵機四連桿撥臂掃掠模組，推力與物件接觸未測。'
  },
  'vex-iq-linq-scoop-lift': {
    primaryUse: '升降',
    secondaryUses: ['物件盛接'],
    motionKind: '舵機經平行四連桿帶動前鏟斗沿圓弧保持水平升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於車架或塔架側面',
      hostForOthers: '固定座板可作安裝基準，平行臂與前鏟斗為圓弧升降件',
      toolEnd: '前鏟斗供水平盛接與舉升物件',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '物件接觸與盛接穩定性', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單平面平行四連桿鏟斗升降，沿圓弧維持水平但承載與接觸未測。'
  },
  'vex-v5-dual-jaw-claw': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機經中心曲柄與雙連桿帶動左右夾指雙側開合',
    gripKind: '雙側',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於機械臂末端或載台',
      hostForOthers: '固定座板可作安裝基準，連桿夾指為活動端',
      toolEnd: '左右彎臂夾指供雙側夾取物件',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '物件接觸', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單舵機曲柄連桿雙側夾爪，物件接觸與夾持力未測。'
  },
  'vex-iq-armbot-sixbar-arm': {
    primaryUse: '升降',
    secondaryUses: [],
    motionKind: '舵機帶動兩段串聯平行四連桿保持末端水平升降',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於底盤或支撐立座',
      hostForOthers: '固定座板可作安裝基準，肘部與前伸腕部板隨臂平行升降',
      toolEnd: '腕部板上緣的「末端座板」保持水平，可裝輕量夾爪或工具',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '多連桿間隙與剛性', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '兩段平行四連桿水平舉升力臂，承載與關節間隙未測。'
  },
  'vex-iq-vrex-walking-leg': {
    primaryUse: '移動',
    secondaryUses: [],
    motionKind: '馬達連續旋轉經曲柄搖桿帶動彎腿閉合步態軌跡',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '需安裝於車體側面並保留腿部低於座板的活動空間',
      hostForOthers: '機身座板可作側向固定基準，曲柄與彎腿為連續運動件',
      toolEnd: '彎腿足端接觸地面推進，非載物安裝座',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['地面接觸與行走模擬', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單腿 TT 馬達連續步態連桿，須裝於車側且地面行走與承重未測。'
  },
  'vex-iq-fling-catapult-arm': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: '馬達連續旋轉經急回曲柄搖桿帶動投球臂慢壓快拋',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以高塔固定座板安裝於底盤或平台',
      hostForOthers: '高塔座板可作安裝基準，三叉投球臂為高速擺動端',
      toolEnd: '前翹球托供放置待拋球體，非固定接點',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-mechanisms.mjs'],
      physicalTested: false,
      unverified: ['球體接觸與拋射彈道', '承載能力', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: 'TT 急回曲柄投球臂，僅具幾何運動，球體接觸與拋射未模擬。'
  },
  'four-wheel-box-chassis': {
    primaryUse: '移動',
    secondaryUses: ['載台承接'],
    motionKind: '四輪獨立原地旋轉驅動',
    gripKind: null,
    payload: null,
    forwardAxis: CHASSIS_FORWARD_AXIS,
    mountRoles: {
      attachToHost: '本身為車體底座（根設計）；側板離地低，僅適合平整地面',
      hostForOthers: '上頂板以榫槽鎖固且頂面平整，可承接塔架或輸送機構',
      toolEnd: null,
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-clawbot.mjs'],
      physicalTested: false,
      unverified: ['承載能力', '地面行進與輪胎摩擦', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '外包側板鎖固雙層 TT 底盤，上頂板平整可承接機構，承載與行進未測。'
  },
  'compact-parallel-claw': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機經齒輪與平行四連桿帶動內折夾指保持平行開合',
    gripKind: '平行',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以精簡固定座板安裝於機械臂末端或載台',
      hostForOthers: '固定座板可作安裝基準，齒輪與平行夾指為活動端',
      toolEnd: '左右內折平行夾指供夾持物件',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-clawbot.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '齒側間隙', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '雙小齒輪平行四連桿內折夾爪，夾持力與齒隙未測。'
  },
  'compact-crab-claw': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機經對嚙齒輪直驅左右內勾爪旋轉開合',
    gripKind: '雙側',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以精簡固定座板安裝於機械臂末端或底盤前端',
      hostForOthers: '固定座板可作安裝基準，雙齒輪與內勾爪為活動端',
      toolEnd: '左右內勾蟹爪供旋轉夾持物件（非平行夾持）',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/iq-clawbot.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '齒側間隙', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '雙齒輪直驅旋轉內勾蟹爪，非平行夾持，夾持力與齒隙未測。'
  },
  'rack-parallel-gripper': {
    primaryUse: '夾取',
    secondaryUses: [],
    motionKind: '舵機經單一小齒輪帶動上下齒條反向直線移動',
    gripKind: '平行',
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以固定座板安裝於機械臂末端或載台',
      hostForOthers: '固定座板可作安裝基準，齒條與夾指為活動端，開到最大時會超出座板兩側',
      toolEnd: '左右 L 型夾指直邊供夾持物件，開合時不前後移動',
      transferNote: null
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/rack-parallel-gripper.mjs'],
      physicalTested: false,
      unverified: ['夾持力', '齒側間隙', '長槽摩擦', '物件接觸', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單齒輪雙齒條直線開合夾爪，夾持力、齒隙與長槽摩擦未測。'
  },
  'dual-roller-intake': {
    primaryUse: '輸送與推送',
    secondaryUses: [],
    motionKind: 'TT 馬達經 1:1 外嚙合齒輪對，帶兩個滾輪反向同速連續旋轉',
    gripKind: null,
    payload: null,
    forwardAxis: null,
    mountRoles: {
      attachToHost: '以座板水平安裝於車頭上方，滾輪朝下',
      hostForOthers: '座板可作安裝基準，齒輪與滾輪為活動端',
      toolEnd: '兩滾輪之間供 Ø42 mm 球通過，外緣須貼約 3 mm 軟墊',
      transferNote: '只把球拉進滾輪後方，不含導槽與儲存'
    },
    evidenceIndex: {
      tests: ['test/module-catalog.mjs', 'test/dual-roller-intake.mjs'],
      physicalTested: false,
      unverified: ['抓取摩擦', '軟墊壓縮', '安裝離地高度', '隔柱晃動', ...COMMON_CUT_UNVERIFIED]
    },
    catalogHint: '單馬達雙滾輪反向進料，外緣須貼軟墊，抓取與安裝高度未測。'
  }
});

// Verify at module load that MODULE_SPEC_META covers every accepted built-in module ID.
const _acceptedIds = BUILTIN_MODULES.filter(isAcceptedModule).map(m => m.id);
const _missing = _acceptedIds.filter(id => !Object.hasOwn(MODULE_SPEC_META, id));
if (_missing.length) {
  throw new Error(`MODULE_SPEC_META missing accepted module(s): ${_missing.join(', ')}`);
}

export function moduleSpecMeta(id) {
  return typeof id === 'string' && Object.hasOwn(MODULE_SPEC_META, id) ? MODULE_SPEC_META[id] : null;
}

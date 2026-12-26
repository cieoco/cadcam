// 電腦與手機共用的指令清單（純資料）；run＝'window.blocks.函式' 或 '#元素id'；modes＝只在該模式出現。
export const COMMAND_GROUPS = [
  { id: 'add', label: '新增' }, { id: 'edit', label: '調整' }, { id: 'view', label: '視圖' },
  { id: 'project', label: '專案' }, { id: 'help', label: '說明' }
];
// 常用零件直接呈現，少用零件再展開；不要求初學者先理解機構分類。
export const ADD_SECTIONS = [
  { id: 'common', label: '基本結構', hint: '孔數決定大小，再點畫布放置', primary: true },
  { id: 'other', label: '動力與傳動', hint: '馬達、齒輪、滑軌與輪子' },
  { id: 'case', label: '箱體與傢俱', hint: '整理盒、抽屜櫃、工具架' },
  { id: 'modules', label: '加入模組', hint: '從完整機構開始' }
];
const B = 'window.blocks.';
// [id, 名稱, 圖示, 說明, 函式, ...參數]
const add = (section, rows) => rows.map(([id, label, icon, tip, run, ...args]) => ({ id, group: 'add', section, label, icon, tip, run: B + run, args, modes: ['design'] }));
export const COMMANDS = [
  ...add('common',[['pin','插銷','⊙','點兩個孔連接；可轉、鎖固或拔除','startPin']]),
  ...add('common',[['bar','桿件','🔵','單排孔數','openStandardBlank','bar'],['plate','板材','🟩','長×寬孔數','openStandardBlank','plate'],['lshape','L型件','Ⅼ','兩臂孔數與臂寬；同平面','openStandardBlank','l'],['arms','彎桿／多臂件','Y','2-3臂','openStandardBlank','arms']]),
  ...add('case', [['organizer','整理盒','▤','定外框或調內尺寸與板厚'],['stack','堆疊盒','☰','兩層'],['cabinet','抽屜櫃','▥','兩層'],['rack','工具架','╘','可換位'],['napkin','餐巾架','⊔','貫穿榫'],['tote','提籃','⊓','雙耳'],['bin','斜口盒','◣','零件盒']].map(r=>[...r,'openBoxMaker',r[0]])),
  ...add('other', [['wheel', 'TT 輪子', '🛞', '獨立輪子 65×15 mm，新增後可調尺寸', 'openWheel'], ['disk', '圓盤', '⚪', '中心孔與工作孔', 'startDrawDisk'], ['motor', '馬達', '🔴', 'TT／N20', 'openMotorChoice']]),
  ...add('other', [['anchor', '固定支點', '📌', '新增獨立固定點；也可點現有孔固定', 'addAnchor'],
    ['rail', '滑軌', '🟩', '畫軌道讓滑塊走', 'startDrawRail'],
    ['servo', '舵機', '🟦', 'MG995', 'pickMotorType', 'mg995'],
    ['linear', '線性致動器', '🟢', '沿滑軌推拉', 'pickMotorType', 'linear'], ['syringe', '液壓針筒', '💧', '10cc 管夾固定', 'addFixedSyringe']]),
  ...add('other', [['gearPair', '齒輪對', '⚙️', '成對嚙合', 'addGearPair'], ['rackPinion', '齒輪齒條', '▥', '直線滑台', 'addRackPinion'], ['chain', '鏈輪＋鏈條', '⛓️', '#25 鏈條', 'startChainDrive']]),
  { id: 'undo', group: 'edit', label: '復原', icon: '↩', tip: '復原上一步', run: 'window.blocks.undo' },
  { id: 'redo', group: 'edit', label: '重做', icon: '↪', tip: '重做剛才復原的一步', run: 'window.blocks.redo' },
  { id: 'deleteSelected', group: 'edit', label: '刪除選取', icon: '🗑', danger: true, tip: '刪除選取零件', run: 'window.blocks.deleteSelectedPart', modes: ['design'] },
  { id: 'releaseMesh', group: 'edit', label: '分開咬合', icon: '⚙️', tip: '讓選取的齒輪與嚙合的齒輪分開，齒輪留在原位', run: 'window.blocks.releaseGearMesh', modes: ['design'] },
  { id: 'fitView', group: 'view', label: '置中', icon: '⊡', tip: '置中畫布', run: 'window.blocks.fitView' },
  { id: 'view3d', group: 'view', label: '3D', tip: '目前設計的立體檢查（唯讀）', run: 'window.blocks.toggle3D', modes: ['design'] },
  { id: 'rulers', group: 'view', label: '尺規', tip: '顯示完整尺規（關閉時只留比例尺）', run: 'window.blocks.toggleRulers', modes: ['design'] },
  { id: 'dimension', group: 'view', label: '量尺', icon: '📏', tip: '量兩點距離、離地高度、水平距離或移動量，並顯示全行程最小／最大', run: 'window.blocks.startDimension', modes: ['design'] },
  { id: 'designList', group: 'project', label: '設計清單', icon: '🗂', run: 'window.blocks.openDesignList', modes: ['bench'] },
  { id: 'save', group: 'project', label: '存檔', icon: '💾', tip: '儲存整份作品（所有設計與組立接合）', run: 'window.blocks.saveFile' },
  { id: 'open', group: 'project', label: '開啟', icon: '📂', tip: '開啟作品（替換目前作品）', run: 'window.blocks.openFile' },
  { id: 'examples', group: 'project', label: '範例…', icon: '📘', tip: '選擇機構範例（可載入或加入模組）', run: 'window.blocks.openExamples' },
  { id: 'share', group: 'project', label: '分享', icon: '🔗', tip: '複製分享連結', run: 'window.blocks.share' },
  { id: 'fabrication', group: 'project', label: '製作設定與零件輸出', icon: '⚙️', run: 'window.blocks.openFabrication' },
  { id: 'exportVideo', group: 'project', label: 'MP4 動畫（10 秒）', icon: '🎬', run: 'window.blocks.exportVideo' },
  { id: 'buildPack', group: 'project', label: '製作包', icon: '📋', tip: '板件清單＋五金清單＋組裝步驟（可列印）', run: 'window.blocks.downloadBuildPack' },
  { id: 'exportStep', group: 'project', label: '匯出 STEP', icon: '📐', tip: '匯出板件與選配零件，CAD 可開', run: 'window.blocks.exportStep' },
  { id: 'clearAll', group: 'project', label: '清空全部', icon: '🗑', danger: true, tip: '清空目前全部零件', run: 'window.blocks.confirmClearAll' },
  { id: 'guide', group: 'help', label: '設計引導', icon: '🧭', run: 'window.blocks.openGuide', modes: ['design'] },
  { id: 'help', group: 'help', label: '操作說明', icon: '❓', run: 'window.blocks.openHelp' },
  { id: 'startGallery', group: 'help', label: '功能範例', icon: '🧩', tip: '開始畫面：從空白、雨刷、齒輪、針筒、組立挑一個開始', run: 'window.blocks.openStartGallery' },
  { id: 'teaching', group: 'help', label: '教學單元', icon: '🎓', tip: '另開分頁', run: 'window.blocks.openTeaching' },
  { id: 'version', group: 'help', label: '版本', icon: '🏷', tip: '查看版本與更新紀錄', run: '#versionBtn' },
  { id: 'feedback', group: 'help', label: '建議與回饋', icon: '💬', tip: '到 GitHub 提出建議或回報問題（另開分頁）', href: 'https://github.com/cieoco/cadcam/issues/new' }
];
export const SHORTCUTS = ['undo', 'fitView', 'view3d'];

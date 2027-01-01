// 共用指令清單；run＝'window.blocks.函式' 或 '#元素id'；modes＝只在該模式出現。
export const COMMAND_GROUPS = [
  { id: 'add', label: '新增' }, { id: 'edit', label: '調整' }, { id: 'view', label: '視圖' },
  { id: 'project', label: '專案' }, { id: 'works', label: '作品與範例' }, { id: 'out', label: '輸出' }, { id: 'help', label: '說明' }
];
// 畫零件的工具箱：四頁，每頁最多 5 個，不用捲動；「加入模組」收在最下面。整車與道具（盒櫃）不是零件，放「專案」。教學頁寫有這些分類名稱，改名要一起改。
export const ADD_SECTIONS = [
  { id: 'parts', label: '零件' }, { id: 'join', label: '連接' }, { id: 'power', label: '動力' }, { id: 'drive', label: '傳動' },
  { id: 'modules', label: '加入模組', hint: '從現成機構拿一個來改' }
];
const B = 'window.blocks.';
// [id, 名稱, 說明, 函式, ...參數]；圖示在 icons.js，用同一個 id
const add = (section, rows) => rows.map(([id, label, tip, run, ...args]) => ({ id, group: 'add', section, label, icon: id, tip, run: B + run, args, modes: ['design'] }));
export const COMMANDS = [
  ...add('parts', [['plate', '板材', '長×寬孔數', 'openStandardBlank', 'plate'], ['bar', '桿件', '單排孔數', 'openStandardBlank', 'bar'], ['lshape', 'L型件', '兩臂孔數與臂寬；同平面', 'openStandardBlank', 'l'],
    ['arms', '彎桿／多臂件', '2-3臂', 'openStandardBlank', 'arms'], ['disk', '圓盤', '中心孔與工作孔', 'startDrawDisk']]),
  ...add('join', [['pin', '插銷', '點兩個孔連接；可轉、鎖固或拔除', 'startPin'], ['anchor', '固定支點', '新增獨立固定點；也可點現有孔固定', 'addAnchor'], ['rail', '滑軌', '畫軌道讓滑塊走', 'startDrawRail']]),
  ...add('power', [['motor', '馬達', 'TT／N20', 'openMotorChoice'], ['servo', '舵機', 'MG995', 'pickMotorType', 'mg995'],
    ['syringe', '液壓針筒', '10cc 管夾固定', 'addFixedSyringe'], ['linear', '線性致動器', '沿滑軌推拉', 'pickMotorType', 'linear']]),
  ...add('drive', [['gearPair', '齒輪對', '成對嚙合', 'addGearPair'], ['rackPinion', '齒輪齒條', '直線滑台', 'addRackPinion'], ['chain', '鏈輪＋鏈條', '#25 鏈條', 'startChainDrive'],
    ['wheel', 'TT 輪子', '獨立輪子 65×15 mm，新增後可調尺寸', 'openWheel']]),
  { id: 'undo', group: 'edit', label: '復原', icon: '↩', tip: '復原上一步', run: 'window.blocks.undo' },
  { id: 'redo', group: 'edit', label: '重做', icon: '↪', tip: '重做剛才復原的一步', run: 'window.blocks.redo' },
  { id: 'deleteSelected', group: 'edit', label: '刪除選取', danger: true, tip: '刪除選取零件', run: 'window.blocks.deleteSelectedPart', modes: ['design'] },
  { id: 'releaseMesh', group: 'edit', label: '分開咬合', tip: '讓選取的齒輪與嚙合的齒輪分開，齒輪留在原位', run: 'window.blocks.releaseGearMesh', modes: ['design'] },
  { id: 'fitView', group: 'view', label: '置中', icon: '⊡', tip: '置中畫布', run: 'window.blocks.fitView' },
  { id: 'view3d', group: 'view', label: '3D', tip: '目前設計的立體檢查（唯讀）', run: 'window.blocks.toggle3D', modes: ['design'] },
  { id: 'rulers', group: 'view', label: '尺規', tip: '顯示完整尺規（關閉時只留比例尺）', run: 'window.blocks.toggleRulers', modes: ['design'] },
  { id: 'dimension', group: 'view', label: '量尺', tip: '量兩點距離、離地高度、水平距離或移動量，並顯示全行程最小／最大', run: 'window.blocks.startDimension', modes: ['design'] },
  { id: 'save', group: 'project', label: '存檔', tip: '儲存整份作品', run: 'window.blocks.saveFile' },
  { id: 'open', group: 'project', label: '開啟', tip: '開啟並替換目前作品', run: 'window.blocks.openFile' },
  { id: 'mech', group: 'project', label: '機構說明…', tip: '查看零件與連接關係', run: 'window.blocks.openMech' },
  { id: 'versions', group: 'project', label: '比較版本…', tip: '保存、比較或換回整份作品', run: 'window.blocks.openVersions' },
  { id: 'share', group: 'project', label: '分享', tip: '複製分享連結', run: 'window.blocks.share' },
  { id: 'theme', group: 'project', label: '深色／淺色', tip: '切換深色或淺色畫面；投影時用淺色較清楚', run: 'window.blocks.toggleTheme' },
  { id: 'clearAll', group: 'project', label: '清空全部', danger: true, tip: '清空目前全部零件', run: 'window.blocks.confirmClearAll' },
  { id: 'myRobot', group: 'works', label: '我的機器人', tip: '回到四步工作台；還沒有就從空白開始', run: 'window.blocks.openRobot' },
  { id: 'ballCar', group: 'works', label: '撿球車', tip: '填球徑與最大外形，自動組成整車', run: 'window.blocks.openBoxMaker', args: ['ballCar'] },
  { id: 'props', group: 'works', label: '道具與收納…', tip: '比賽道具與日常收納：籃子、斜口盒、櫃子、堆疊盒…', run: 'window.blocks.openProps' },
  { id: 'examples', group: 'works', label: '範例…', tip: '選擇機構範例（可載入或加入模組）', run: 'window.blocks.openExamples' },
  { id: 'designList', group: 'works', label: '設計清單', run: 'window.blocks.openDesignList', modes: ['bench'] },
  { id: 'buildPack', group: 'out', label: '製作包', tip: '板件清單＋五金清單＋組裝步驟（可列印）', run: 'window.blocks.downloadBuildPack' },
  { id: 'fabrication', group: 'out', label: '製作設定與零件輸出', run: 'window.blocks.openFabrication' },
  { id: 'exportStep', group: 'out', label: '匯出 STEP', tip: '匯出板件與選配零件，CAD 可開', run: 'window.blocks.exportStep' },
  { id: 'exportVideo', group: 'out', label: 'MP4 動畫（10 秒）', run: 'window.blocks.exportVideo' },
  { id: 'guide', group: 'help', label: '設計引導', run: 'window.blocks.openGuide', modes: ['design'] },
  { id: 'help', group: 'help', label: '操作說明', run: 'window.blocks.openHelp' },
  { id: 'startGallery', group: 'help', label: '功能範例', tip: '開始畫面：從空白、雨刷、齒輪、針筒、組立挑一個開始', run: 'window.blocks.openStartGallery' },
  { id: 'teaching', group: 'help', label: '教學單元', tip: '另開分頁', run: 'window.blocks.openTeaching' },
  { id: 'version', group: 'help', label: '版本', tip: '查看版本與更新紀錄', run: '#versionBtn' },
  { id: 'feedback', group: 'help', label: '建議與回饋', tip: '到 GitHub 提出建議或回報問題（另開分頁）', href: 'https://github.com/cieoco/cadcam/issues/new' }
];
export const SHORTCUTS = ['undo', 'fitView', 'view3d'];

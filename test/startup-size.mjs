import {startupSize} from '../tools/startup-size.mjs';
import {check,report} from './_harness.mjs';
const r=startupSize();
check('範例確認、模組目錄、範本建構與轉換均按需載入',
  !r.paths.includes('js/blocks/builtin-module-list.js') && !r.paths.includes('js/blocks/example-entry.js') && r.lazyEntries.includes('js/blocks/example-entry.js') &&
  ['builtin-templates','module-block-recipes','bucket-module-templates'].every(name=>!r.paths.includes('js/blocks/'+name+'.js')));
check('基本2D不載入Three.js',!r.paths.includes('js/vendor/three.module.js'));
check('基本2D不載入錄影套件',!r.paths.includes('js/vendor/mediabunny/mediabunny.mjs'));
check('3D與錄影保留動態入口',r.lazyEntries.includes('js/blocks3d/viewer.js')&&r.lazyEntries.includes('js/blocks/video-export.js'));
// 2026-10-23：加入毫米尺規，保留約 10 KB 的增量上限。
// 2026-10-23：加入鏈輪與 #25 鏈條核心（約 12 KB），上限放寬到 1.925MB。
// 2026-10-23：鏈傳動（S1–S3）保留完整註解後，上限再放寬到 1.93MB，原因是鏈輪與鏈條功能。
// 2026-10-24：榫槽接合共用幾何、保存封裝與2D/3D橋接增加約22 KB（基準1,929,444 bytes）；試片下載仍懶載入。
// 2026-10-24：盒體矩形輪廓、能力封裝及 UI 接頭使目前為 1,961,308 bytes；生成與驗證介面仍懶載入。
// 2026-10-28：卡榫盒子 B2 的多組榫槽幾何與上蓋閉合接合（已存盒體不開對話框也要能讀取與輸出）使目前為 1,971,474 bytes，上限放寬到 1.9725MB；啟動瘦身另案處理。
// 2026-10-28：P1 卡榫盒子改為外掛，生成與介面程式移出啟動；保存契約（box-contract）與外掛登記仍在啟動，總量不低於 1.97MB，上限維持 1.9725MB。
// 2026-10-28：固定軸共用選取／精確角度與不可用狀態增加約 2 KB，目前 1,973,959 bytes。
// 2026-10-28：合成桿段選擇與編輯接頭約 1.2 KB（目前 1,975,060 bytes），幾何重算仍懶載入。
// 2026-11-05：共用裝配孔位核對與既有編輯入口接線，增量約 20 KB；無新增依賴或載入 3D。
// 2026-11-06：機架附屬孔保存／跟隨及輸出契約；機架參數面板延後載入，啟動淨增約 1.2 KB。
// 2026-11-07 數位積木 G5：修正孔徑預設（12.96→M3 3.2 mm，單一來源）需 +320 bytes，依前例放寬 1 KB，不以刪掉必要契約縮小數字。
// 2026-11-07 G5-P2 直角孔格對齊：轉接座孔對宿主孔格、佔位長度與滑動吸附（orthogonal-joint／assembly／bench／module-ops），啟動淨增約 1.7 KB，放寬到 2.007MB。
// 2026-11-07 G5-P3：合成聯集修正與預設 13 mm（外形聯集補切重合邊，修方環棍寬 13 時「未閉合」；搖臂孔依棍寬保留），啟動淨增約 1.5 KB，放寬到 2.009MB（主模型追認）。
// 2026-11-07 G1–G7 審查修正：板厚與接合種類傳遞、偏移保存精度約增 1 KB；保留必要驗證，預算調為 2.010 MB。
// 2026-11-07：六連桿範例與短教學約 3.5 KB，沿用既有操作／求解，無新增依賴。
// 2026-11-07：三個 IQ 用途範例與短教學、直線輸入單位修正約 9 KB；沒有新求解器或依賴。
// 2026-11-07：原圖剪式台所需的活動軌道閉環約束、保存與原操作接頭淨增約 11.5 KB；無新增依賴，3D 仍懶載入。
// 2026-11-07 本地 IQ 第一包：獨立升降與組立範例、合成臂角碼孔共用幾何約增 9.1 KB，未增加依賴。
// 2026-11-07：共用兩孔齒輪傳動與 M.A.D. Box 範例淨增約 5.4 KB；沒有新依賴。
// 2026-11-07：三份共用板件的 IQ 被動工具資料與來源教學約 5 KB，無新操作或依賴。
// 2026-11-07：被動輪爪的來源、支承座與輪胎外形約增 5.4 KB；重用既有操作，無新依賴。
// 2026-11-08：範例標準 N×M 機架、保存政策與共用輸出幾何淨增 4,195 bytes（基準 2,059,187）；無新依賴，預算調為 2.064 MB。
// 2026-11-08 H01／24 mm 固定環：共用耳距、標準板包覆與干涉診斷較前輪完成值增 1,257 bytes（2,063,790→2,065,047）；不增加第三方依賴。
// 2026-11-08 Linq：新增單側齒輪四連桿／固定托物段與教學資料，作者helper移除初始化循環；2,065,047→2,069,710（+4,663 bytes），無新第三方依賴。
// 2026-11-08 Linq孔位重建：實體托盤與掛接、來源比例資料增4,214 bytes（2,069,710→2,073,924）；沿既有模組，無新依賴。
// 2026-11-08：三類孔格結構與共用局部孔支援，2,074,980→2,091,543（+16,563 bytes）；設定面板按需載入，無新求解器／依賴。
// 2026-11-08：新增前同一候選的拖拉／數字、定位與確認生命週期，2,091,543→2,094,418（+2,875 bytes）；把手與面板仍按需載入。
// 2026-11-08：真實標準座板的占孔還原／共用候選與保存保護，2,094,418→2,103,317（+8,899 bytes）；兩個舵機例按需載入，無新依賴。
// 2026-11-08：矩形輸出料、舵盤占孔與有效螺絲共同核對，2,103,317→2,111,463（+8,146 bytes）；沿既有bar求解，無新增依賴。
// 2026-11-08：TT共用輪轂／N20明選規格、全作品占孔與型號一致入口，2,111,463→2,116,497（+5,034 bytes）；兩新例及安裝面板懶載入，無新依賴。
// 2026-11-08：12例已核對的座板／輸出板作者recipe與提示，2,116,497→2,121,897（+5,400 bytes）；不遷移舊作品，無新核心或依賴。
// 2026-11-08：扭力合併的輕量loads正規化、保存及製作包請求凍結，2,121,897→2,125,494（+3,597 bytes）；估算核心與UI仍懶載入。
// 2026-11-08：固定座板的嚴格教學辨識、任務改長同步真孔，2,125,494→2,127,533（+2,039 bytes）；無新依賴或求解器。
// 2026-11-08：TT扁軸直連選項、共用孔槽檢查及2D孔形，首次JS約2.132MB；未新增依賴。
// 2026-11-09：針筒板材輸出共用材料場景與逐孔檢查，增加約12 KB；不新增幾何或求解依賴。
// 2026-11-09：設為機架入口與狀態提示約1.7 KB；候選驗證仍按需載入。
// 2026-11-09：固定環格孔占用、已鑽孔保存與拆除還原共用既有安裝檢查，首次約2.150MB；編輯候選與介面仍按需載入。
// 2026-11-09：共用已用格孔判定、輸出與畫布淡化增加約2 KB，首次約2.152MB；開孔選項仍懶載入。
// 2026-11-09：板材共用整件拖曳、局部孔與間接引用保護增加約1.5 KB，無新依賴。
// 2026-11-10：標準板材與L型件共用圓角輪廓，首次2,155,575 bytes；新增約1 KB純幾何，無新依賴。
// 2026-11-10：獨立馬達存檔、相容封裝、選取及模擬診斷增加約2.2 KB；安裝候選與UI維持懶載入。
// 2026-11-10：獨立馬達共用剛體拖曳／數值位移檢查，現值2,160,506 bytes，保留約1.5 KB餘裕；不增加依賴。
// 2026-11-10：MG995舵盤依實際板厚外露與輸出疊層間隙，實測2,162,218 bytes；3D viewer仍按需載入。
// 2026-11-10：既有桿件端孔拖接動力的輕量接頭增加500 bytes，實測2,163,358；候選規劃仍懶載入。
// 2026-11-10：占用軸心的共同剛體定位／自由度核對增加748 bytes至2,164,106；不恢復加工孔，無新依賴。
// 上限 2026-11-11 經使用者同意由 2,165,000 放寬到 2,200,000（操作一致性 SDD §6）；再調高仍需使用者同意。
// 2026-11-15：實際接觸榫槽、逐接點保存與雙端外形合併淨增約11KB；核心需支援已存作品直接重開／輸出，介面仍懶載入。
// 2026-11-15：榫接組數隨板邊長平均配置的保存契約與幾何約增0.6 KB。
// 2026-11-15：尺寸修改基準、連接孔保留與共用拖曳語意約增4.5 KB，沿原同步修改管線。
// 2026-11-15：使用者同意主線插銷與底盤組立整合後上限2.230 MB，實測2,229,460 bytes。
// 2026-11-16：使用者同意局部軸向堆疊與銷柱同步後，本次上限2.233 MB；實測2,232,895 bytes。再提高仍需同意。
// 2026-11-28：模組逐一積木化（範例與模組範本的標準積木轉換在啟動時建立）；使用者同意上限放寬到2.240 MB，實測2,236,707 bytes。
// 2026-12-21：拖放直接定位與固定（新模組按需載入，啟動檔只留接頭與兩處修正）實測2,240,449 bytes；使用者同意上限放寬到2.241 MB。
// 2026-12-21：重做按鈕與「未放入組立的設計不參與放入干涉」實測2,242,253 bytes；使用者同意上限放寬到2.2425 MB。
check('首次JS原始大小低於2.2425MB',r.bytes<2242500);
check('扭力UI與估算核心按需載入',!r.paths.includes('js/blocks/torque-ui.js')&&!r.paths.includes('js/core/required-torque.js')&&!r.paths.includes('js/core/actuator-speed.js'));
check('舵機座板範例按需載入',!r.paths.includes('js/blocks/servo-mount-examples.js')&&!r.paths.includes('js/blocks/motor-plate-examples.js'));
check('標準結構設定面板按需載入',!r.paths.includes('js/blocks/standard-blank-ui.js')&&r.lazyEntries.includes('js/blocks/standard-blank-ui.js'));
check('機架編輯介面延後載入',!r.paths.includes('js/blocks/frame-hole-editor.js')&&!r.paths.includes('js/blocks/frame-panel.js'));
check('合成尺寸候選計算延後載入',!r.paths.includes('js/blocks/bar-fusion-resize.js')&&r.lazyEntries.includes('js/blocks/bar-fusion-resize.js'));
check('盒體生成介面（外掛）延後載入',!r.paths.includes('js/plugins/box-maker/box-generator.js')&&!r.paths.includes('js/plugins/box-maker/box-dialog.js')&&r.lazyEntries.includes('js/plugins/box-maker/index.js'));
check('歷史紀錄點開才載入',!r.paths.includes('js/version-history.js')&&r.lazyEntries.includes('js/version-history.js'));
check('組立固定方式與選面設定按需載入',!r.paths.includes('js/blocks/fastener-choice.js')&&!r.paths.includes('js/blocks/face-wizard-ui.js')&&r.lazyEntries.includes('js/blocks/fastener-choice.js')&&r.lazyEntries.includes('js/blocks/bench-connection-session.js'));
check('製作包清單與 HTML 僅在匯出時載入', ['build-plan','face-export'].every(name =>
  !r.paths.includes('js/blocks/'+name+'.js') && r.lazyEntries.includes('js/blocks/'+name+'.js')));
report('startup-size');

# 接力單｜Codex 與 Claude 共用

兩位助手輪流在同一份本機程式碼工作：`C:\project\cadcam`，分支 `robot-module-space`。使用者 2026-12-31 指示：先在本機 commit，全部做完、使用者試過並同意後才 push。

## 現在誰在施工

**無**

開始前把上面改成「Claude」或「Codex」，加上時間與包號。這一行不必先 commit，兩邊看得到同一個檔。

## 規則

1. **一次一位。** 上面寫著對方的名字就不要改任何檔案。只有使用者說「接手」時例外。
2. **開工先看三件事：** 這一頁、`git log -5`、`git status`。除了這一頁和未追蹤檔，不應有其他變更；有的話先問使用者。
3. **一次只領一包。** 通過該包測試就 commit，同一個 commit 更新這一頁，施工者改回「無」。
4. **不 push、不合併 `main`、不換分支。** 不用 `git reset`、`git checkout -- 檔案`、`git clean`、`git stash`。
5. **接手做到一半的工作：** 先讀 `git diff` 和新增檔，再決定續作。不還原、不重寫，看不懂就問使用者。
6. **commit 只加自己改的檔案**，不要 `git add -A`：資料夾裡有使用者未追蹤的檔案，`output/` 不提交。

每包固定檢查：改過 `js/` 或頁面要執行 `node tools/load-graph.mjs`、`node test/load-graph.mjs`、`node test/startup-size.mjs`，再跑相關測試；改畫面要用瀏覽器看 1320 與 390 寬。全套測試留到整批最後跑一次。版本這一批固定 2026.12.31.4，每包在 `js/version-history.js` 同一筆補一句。

## 這一批：手感包

| 包 | 內容 | 完成的樣子 | 狀態 |
|---|---|---|---|
| H1 | 鍵盤與縮放 | Ctrl+Z／Ctrl+Y、Delete、F；打字與視窗開著時不搶鍵；滾輪朝游標放大 | 完成（Claude） |
| H2 | 點兩下編輯 | 3D 點兩下零件＝選到它並按「改尺寸」；不能改的說明原因；點一下的反應不變慢；手機不誤觸 | 完成（Codex） |
| H3 | 右鍵選單 | 3D 右鍵零件出現和「選到的」卡片相同的動作，共用同一份判斷；右鍵拖曳仍是平移；Esc 或點外面關閉 | 完成（Claude） |
| H4 | 3D 量測 | 點兩個邊線、孔或面，顯示距離與 X／Y／Z 分量；不改作品、不進復原；沿用「搬」的點選程式 | 完成（Claude） |
| H5 | 整批驗收 | 全套測試、相關瀏覽器測試、桌機與手機各看一次 | 完成（Claude） |
| T1 | 量到同一個位置 | 自動接力試跑：顯示「同一個位置」 | 完成（Claude 施工、Codex 審查） |
| S1–S3 | 速度包 2026.12.31.5 | 沒動到的機構不再重算；見 [SPEED-PACK.md](SPEED-PACK.md) | 完成（Claude） |
| D1 | 自己設計機構：修通流程 2027.01.01.1 | 空白 → 板 → 桿 → 插銷 → 底座 → 舵機 → 裝上車 → 重開，桌機與手機照提示走得完；`test/browser/own-mechanism.cjs`、`test/own-design.mjs` | 完成（Claude） |
| D2 | 直接在車上設計 2027.01.01.2 | 立板 → 從孔拉桿 → 末端板 → 舵機 → 回頭改 → 試動，全程在 3D；桌機與手機；見 [SDD-OWN-IN-CAR.md](SDD-OWN-IN-CAR.md) | 完成（Claude） |

## 自動接力的工作（程式讀這一段）

由 `C:\project\ai-relay` 的控制程式領取；格式錯了就不會開始。每包列出只能改的檔案和指定測試，完成後由程式把 `status` 改成 `done`。

~~~ai-relay-v1
{
 "batch": "parts1",
 "packages": [
  {
   "id": "B1",
   "goal": "把兩支過時的瀏覽器測試更新到現在的操作流程：preview-edit 與 syringe-inline",
   "accept": [
    "啟動瀏覽器的寫法和 test/browser/hotkeys.cjs 相同（有 CHROMIUM 環境變數用內附瀏覽器，否則 channel: 'msedge'），網址一律用 TEST_URL，不再寫死 Chrome 路徑、埠號或磁碟路徑",
    "操作步驟對照目前的 blocks.html 與 js/blocks/ 更新；原本在檢查的行為（預覽中選零件、改尺寸、復原、沒有網頁錯誤）要保留，不能為了通過而刪掉檢查",
    "手機寬度 390 與桌機寬度都要測",
    "只改測試；如果發現程式真的有錯，不要改程式，在測試裡用註解寫清楚並保留會失敗的檢查"
   ],
   "files": [
    "test/browser/preview-edit.cjs",
    "test/browser/syringe-inline.cjs"
   ],
   "tests": [
    "browser:preview-edit",
    "browser:syringe-inline"
   ],
   "status": "pending"
  },
  {
   "id": "B2",
   "goal": "把兩支過時的瀏覽器測試更新到現在的操作流程：servo-output-plate 與 motor-plates",
   "accept": [
    "啟動瀏覽器的寫法和 test/browser/hotkeys.cjs 相同，網址一律用 TEST_URL，不再寫死 Chrome 路徑、埠號或磁碟路徑",
    "操作步驟對照目前的 blocks.html 與 js/blocks/ 更新；原本檢查的行為（輸出孔數、固定孔不能點、播放後位置、沒有網頁錯誤）要保留，不能為了通過而刪掉檢查",
    "手機寬度 390 與桌機寬度都要測",
    "只改測試；如果發現程式真的有錯，不要改程式，在測試裡用註解寫清楚並保留會失敗的檢查"
   ],
   "files": [
    "test/browser/servo-output-plate.cjs",
    "test/browser/motor-plates.cjs"
   ],
   "tests": [
    "browser:servo-output-plate",
    "browser:motor-plates"
   ],
   "status": "pending"
  },
  {
   "id": "B3",
   "goal": "整車資訊加上翻車檢查：機構動到各種姿勢時，重心還在不在輪子圍起來的範圍內",
   "accept": [
    "新檔 js/blocks/tip-check.js 是純資料、沒有 DOM。supportOf(model, comps) 由輪子（wheelWidthMm 有值的零件）最低點與輪寬兩端算出俯視的凸多邊形；tipOf(polygon, point) 回傳重心到最近一邊的距離（mm），在外面是負值，並指出是車頭、車尾、左邊還是右邊",
    "worstTip(work) 用 js/blocks/seat-rule.js 現有的 motorRanges、solidsAt 對每顆會動的機構馬達取最小、0、最大三個角度，組合最多 27 個，回傳餘量最小的那個姿勢；車輪馬達不算",
    "js/blocks/machine-summary-ui.js 的展開內容加一行：餘量大於等於 10 mm 寫「機構動到最遠時，重心離輪子外緣還有 N mm」，0 到 10 mm 加「很接近，容易翻」，負值寫「會往車頭翻，超出 N mm」並用現有的 over 樣式",
    "有零件沒有重量資料、沒有輪子或輪子不到三個接地點時，寫明缺什麼、不給結論，不可以當成安全",
    "用到才以動態 import 載入，不增加啟動檔案；播放中不重算，姿勢停下後才算，作品沒變就用上次的結果",
    "test/machine-summary.mjs 新增檢查：手算得出的方形輪距與偏心重心、超出時為負值與方向、重量不明時沒有結論、examples/ball-intake-car.json 有結果"
   ],
   "files": [
    "js/blocks/tip-check.js",
    "js/blocks/machine-summary-ui.js",
    "test/machine-summary.mjs"
   ],
   "tests": [
    "machine-summary"
   ],
   "status": "pending"
  },
  {
   "id": "B4",
   "goal": "再開放一種夾爪整組改尺寸：立座雙齒輪夾爪（geared-dual-gripper）",
   "accept": [
    "先讀 docs/SDD-MODULE-RESIZE.md，照「新增一種機構」的步驟做；配方搬到 js/blocks/machines/geared-dual-gripper.js 成為可帶參數的函式，recipes/geared-dual-gripper.mjs 改成用預設值呼叫它，產生的 examples/geared-dual-gripper.json 不能改變",
    "開放爪長（8 mm 一格）與張開角度兩個參數；範圍由全行程不互撞、切得出來決定，不要自己猜",
    "KNOBS 加上 read、facts、lift、broken，寫法比照同檔案的 compact-crab-claw；說明文字用學生看得懂的話",
    "不要改 js/blocks/stage-ui.js；開放按鈕（RESIZABLE）由 Claude 最後接上",
    "test/module-resize-more.mjs 新增檢查：範圍的四個角落、讀得回原尺寸、改了再改回去和原來相同、逐件改過的不覆蓋、裝車後不互撞"
   ],
   "files": [
    "js/blocks/machines/geared-dual-gripper.js",
    "recipes/geared-dual-gripper.mjs",
    "js/blocks/module-resize.js",
    "test/module-resize-more.mjs",
    "docs/SDD-MODULE-RESIZE.md"
   ],
   "tests": [
    "module-resize",
    "module-resize-more"
   ],
   "status": "pending"
  },
  {
   "id": "B5",
   "goal": "比較版本：把現在的車存成一個版本，之後並排看大小、重量與零件差多少",
   "accept": [
    "新檔 js/blocks/version-compare.js 是純資料：factsOf(summary, comps) 取長寬高、重量（有零件沒有重量時標「至少」）、切割片數、馬達數與舵機數；compareFacts(a, b) 回傳每一列的兩個數字與差值，沒有資料的列寫「不知道」而不是 0",
    "新檔 js/blocks/version-compare-ui.js：視窗列出存過的版本（名稱可改、最多 5 個、可刪）與現在的作品並排，差值用加減號；按「換回這個版本」先問一次，換回後可以按復原。用 js/blocks/my-robot-ui.js 匯出的 shell、el、button 做視窗",
    "版本連同作品快照存在瀏覽器的 localStorage，讀寫都要 try/catch；存不下時明白告訴使用者沒有存成功",
    "在 js/blocks/ui-commands.js 的「專案」群組加「比較版本…」，在 js/blocks/app.js 只加一個動態載入的 window.blocks.openVersions，不改其他地方",
    "手機寬度 390 時表格不能左右捲動，按鈕高度至少 44px",
    "test/ui-commands.mjs 新增檢查：指令存在；factsOf 與 compareFacts 的數字、不知道的列、相同版本差值為 0"
   ],
   "files": [
    "js/blocks/version-compare.js",
    "js/blocks/version-compare-ui.js",
    "js/blocks/ui-commands.js",
    "js/blocks/app.js",
    "test/ui-commands.mjs"
   ],
   "tests": [
    "ui-commands",
    "machine-summary"
   ],
   "status": "pending"
  }
 ]
}
~~~

## 交接紀錄（新的在上面）

### D2｜2027-01-01 Claude

- 新檔 `js/blocks/own-ops.js`（計算）、`own-ui.js`（畫面）；`stage-ui.js` 只接起來。測試 `test/own-in-car.mjs`、`test/browser/own-in-car.cjs`（1320、390）。
- 順帶改了共用的 `seat-rule.js`：`motionIssue` 多一個選用參數，只有自己設計的機構用；`own-flat` 的隔柱可到 20 mm。其他機構的結果不變。
- 全套 449／449；瀏覽器 own-in-car、own-mechanism、my-robot、select、move、hotkeys、menu-measure、pick-align 通過。
- 沒測：實機手機、真實滑鼠手感。齒輪、滑軌、針筒還是到平面圖加。

### 排程 parts1｜2027-01-01 Claude

- 老師同意「直接在車上設計」，由 Claude 在雲端做（D2，會改 `stage-ui.js`）。上面五包互不重疊，由自動接力（`C:\project\ai-relay\trial.bat`）輪流做、互相審查。
- 接力進行中，不要手動改這個資料夾。

### H5｜2026-12-31 Claude

- 全套 446／446。瀏覽器：menu-measure、hotkeys、select（含 H2 點兩下）、move、pick-align、board-face、my-robot 通過，含 1320 與 390 寬。
- 驗收時抓到偶發錯誤並修好：內附 Three.js 的射線打到面積為零的三角形會中斷，原有點選也受影響。修補在 `js/vendor/three.module.js`，有「cadcam 修補」註解；換新版 Three.js 時要保留。反例在 `test/measure.mjs`。
- 修補後重跑量測、選取相關測試；沒有再跑一次全套。
- 待使用者：在電腦上試手感，同意後才 push。下一批建議「速度包」：加一個機構 3 秒內完成。

### H3、H4｜2026-12-31 Claude

- 審查 H2：通過。單擊不等待、觸控不誤觸、共用卡片按鈕，沒有要改的地方。
- 右鍵選單 `js/blocks/stage-menu.js`：逐一照抄 `.sg-acts` 的按鈕，之後卡片加動作，選單自動跟著有。
- 量距離 `js/blocks/measure.js`（算式）、`measure-ui.js`（點選與畫線），`viewer.js` 新增 `hitsAt()`。沒有沿用「搬」的點選程式：它只認得板子與頂板的邊，認不得孔。
- 測試：`test/measure.mjs` 16 項、`test/browser/menu-measure.cjs`（1320、390）。
- 沒測：真實滑鼠手感、實機手機。馬達、輪子與控制板只能量面，不能吸附孔。

### H2｜2026-12-31 Codex

- 3D 滑鼠在 400 ms、5 px 內連點同一片零件或同一塊電控板，沿用「選到的」卡片的改尺寸按鈕。單擊立即選取，已在編輯時保持開啟。固定底盤、規格固定的電控板在卡片內說明原因。
- 觸控及筆維持原點選；搬動時交回既有對齊操作。沒有新視窗。
- 通過載入圖、啟動大小與 test/browser/select.cjs（Edge 1320、390 觸控模擬），涵蓋底盤、手臂、手機連點、復原紀錄及原有搬動。未測實機、手寫筆與每種電控板。
- 下一包 H3。可共用 stage-select.js 的 thingAt 與 stage-ui.js 的 selCard 動作，記得保留右鍵拖移。

### H1｜2026-12-31 Claude

- 新檔 `js/blocks/hotkeys.js`：鍵盤只觸發既有按鈕與指令，不另寫一套操作；在 `stage-ui.js` 接上。
- `js/blocks3d/viewer.js`：開啟 OrbitControls 的 `zoomToCursor`。
- 數字欄位：還沒送出的字，Ctrl+Z 還原文字；已套用後才復原作品。
- 測試：`test/browser/hotkeys.cjs`。
- 沒測：真實滑鼠與觸控板的手感、實機手機雙指縮放、Mac 的 Cmd 鍵。
- 下一步：H2。點兩下的判斷建議放在 `stage-select.js` 的 `tap()` 附近。

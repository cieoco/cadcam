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
 "batch": "parts3",
 "packages": [
  {
   "id": "E1",
   "goal": "再開放三種機構整組改尺寸：齒條升降、積木夾爪、一體齒輪小夾爪",
   "accept": [
    "先讀 docs/SDD-MODULE-RESIZE.md 的「新增一種機構」，做法比照 js/blocks/machines/dual-jaw-claw.js。三種是 rack-lift（齒條升降）、block-gear-gripper（積木夾爪）、fused-gear-gripper（一體齒輪小夾爪）；目前的定義用搜尋 id 找到",
    "預設尺寸產生的作品必須和現在完全相同，現有範例與模組不能改變",
    "每種開放一到兩個參數：齒條升降是行程（齒條與導軌一起變長），夾爪是爪長或張開角度。範圍由全行程不互撞、切得出來決定；真的不能安全改的參數就不要開放，在文件寫原因",
    "KNOBS 加 read、facts、lift、broken；js/blocks/stage-ui.js 只改 RESIZABLE 那一行",
    "test/module-resize-more.mjs 新增：範圍的角落、讀得回原尺寸、改了再改回去相同、逐件改過的不覆蓋、裝車後不互撞。順便更正文件「尚未開放」那一句（立座雙齒輪夾爪已開放）"
   ],
   "files": [
    "js/blocks/machines/*.js",
    "js/blocks/module-resize.js",
    "js/blocks/stage-ui.js",
    "test/module-resize-more.mjs",
    "docs/SDD-MODULE-RESIZE.md",
    "js/blocks/examples.js",
    "js/blocks/block-built-examples.js",
    "js/blocks/parallel-gripper-example.js",
    "js/blocks/builtin-module-list.js",
    "recipes/apriltag-rack-lift.mjs"
   ],
   "tests": [
    "module-resize",
    "module-resize-more"
   ],
   "status": "done"
  },
  {
   "id": "E2",
   "goal": "自己設計的機構：28 齒減速不再和底板的榫槽孔衝突",
   "accept": [
    "js/blocks/own-ops.js 的 addReduction 在 28 齒、預設底板（11 × 7 孔）時會和立板榫槽的孔衝突。先寫出失敗的測試並找出真正原因，再修正",
    "可以改小齒輪的位置、把底板加大到另一個尺寸，或移動桿子以外還沒用到的孔；不能拿掉榫槽或螺絲，也不能放寬互撞與孔邊距離的檢查",
    "test/own-in-car.mjs：16、20、24、28、32、36 齒在預設底板都要嘛成功、要嘛說出正確原因；28 齒必須成功，而且全行程不互撞、存檔重開不變、拿掉減速後底板的孔恢復",
    "更新 docs/SDD-OWN-IN-CAR.md「還沒做」那一條"
   ],
   "files": [
    "js/blocks/own-ops.js",
    "test/own-in-car.mjs",
    "docs/SDD-OWN-IN-CAR.md"
   ],
   "tests": [
    "own-in-car",
    "load-check"
   ],
   "status": "done"
  },
  {
   "id": "E3",
   "goal": "自己設計的機構可以做對開夾爪：先做計算部分",
   "accept": [
    "在 js/blocks/own-ops.js 新增 addMirror(work, id, { bar })：把已經由舵機帶動的那根桿子配上一根左右相反的桿子，兩根桿子各固定一個齒數相同的標準齒輪（模數 4，中心距＝齒數×4 mm，必須落在 8 mm 格孔），所以轉的方向相反、角度相同",
    "第二根桿子和第一根一樣長、左右對稱；齒數由程式選第一個放得下而且不互撞的。齒輪用兩個插銷固定在桿子上，做法參考 addReduction 與 js/blocks/machines/geared-dual-gripper.js。底板不夠大時沿用 addReduction 的自動加大",
    "已經有齒輪減速時，可以一起成立就成立；不行就說明要先拿掉減速。dropMotor、dropPart、resizePart、turnBar 對有對開的機構仍然正確：改一邊的長度或角度，另一邊跟著對稱；stepsOf 多列一步「對開」；另外提供 mirrorsOf 與 dropMirror",
    "純資料、不改輸入、沒有 DOM；回傳形式和 js/blocks/own-ops.js 其他函式相同（ok、work、reason）。做不到時說明原因，作品維持原樣。沿用既有模組的計算，不另寫求解，不新增作品格式；存檔重開後結果相同",
    "test/own-in-car.mjs：兩桿角度相反而且相等、長度跟著改、拿掉後恢復、全行程不互撞、放不下時說明原因"
   ],
   "files": [
    "js/blocks/own-ops.js",
    "test/own-in-car.mjs",
    "docs/SDD-OWN-IN-CAR.md"
   ],
   "tests": [
    "own-in-car"
   ],
   "status": "done"
  },
  {
   "id": "E4",
   "goal": "直接在車上設計：對開夾爪的按鈕",
   "accept": [
    "需要 own-ops.js 的 addMirror、mirrorsOf、dropMirror。還沒有這些函式就不要自己重寫，直接說明缺少並停止",
    "點舵機那一步，在「齒輪減速」旁邊加「做成左右對開」；已經對開時改成「拿掉對開」。「做過的步驟」列出對開，點了能回來",
    "沿用 own-ui.js 現有的面板樣式與「先看建議、再確認」的流程，一次復原；390 寬時按鈕至少 44 px 高、畫面不橫向捲動；文字用學生看得懂的短句。test/browser/own-in-car.cjs 在 1320 與 390 寬都操作一次新功能。該測試會跑很久，只加必要的步驟"
   ],
   "files": [
    "js/blocks/own-ops.js",
    "test/own-in-car.mjs",
    "docs/SDD-OWN-IN-CAR.md",
    "js/blocks/own-ui.js",
    "js/blocks/stage-ui.js",
    "js/blocks/stage-menu.js",
    "test/browser/own-in-car.cjs"
   ],
   "tests": [
    "own-in-car",
    "browser:own-in-car"
   ],
   "status": "done"
  },
  {
   "id": "E5",
   "goal": "自己設計的機構可以加滑軌和針筒：先做計算部分",
   "accept": [
    "在 js/blocks/own-ops.js 新增 addSlide(work, id, { hostId, holeId, stroke, deg })：在板子上加一條直線滑軌和一片會滑的標準板，用舵機帶小齒輪與齒條推動；做法、零件與限制照 rack-lift 與 recipes/apriltag-rack-lift.mjs，行程取 8 mm 的倍數，並算出舵機角度與行程的關係",
    "新增 addSyringe(work, id, { hostId, holeId, barId, barHoleId })：針筒一端固定在板子上、推桿接桿子的孔，照 js/blocks/syringe-installation.js 的安裝規則與程式，選第一個整個行程都推得動、不互撞的裝法",
    "兩者都要有對應的拿掉函式（dropSlide、dropSyringe），stepsOf 會列出；dropPart、resizePart 不會留下斷掉的零件",
    "純資料、不改輸入、沒有 DOM；回傳形式和 js/blocks/own-ops.js 其他函式相同（ok、work、reason）。做不到時說明原因，作品維持原樣。沿用既有模組的計算，不另寫求解，不新增作品格式；存檔重開後結果相同",
    "test/own-in-car.mjs：滑板沿直線走完整行程、針筒推得動桿子、存檔重開不變、拿掉後恢復、全行程不互撞、裝在車上可以組立、放不下時說明原因"
   ],
   "files": [
    "js/blocks/own-ops.js",
    "test/own-in-car.mjs",
    "docs/SDD-OWN-IN-CAR.md",
    "js/blocks/seat-rule.js"
   ],
   "tests": [
    "own-in-car",
    "syringe-installation",
    "load-check"
   ],
   "status": "done"
  },
  {
   "id": "E6",
   "goal": "直接在車上設計：滑軌和針筒的按鈕",
   "accept": [
    "需要 own-ops.js 的 addSlide、dropSlide、addSyringe、dropSyringe。還沒有這些函式就不要自己重寫，直接說明缺少並停止",
    "工具列加「滑軌」與「針筒」：滑軌點板子上的孔，填行程與方向；針筒先點板子上的孔，再點桿子上的孔。先看到半透明的建議，再確認。工具按鈕變多後在手機仍然排得下",
    "「做過的步驟」列出它們，點了可以改行程或拿掉；試動時會跟著動",
    "沿用 own-ui.js 現有的面板樣式與「先看建議、再確認」的流程，一次復原；390 寬時按鈕至少 44 px 高、畫面不橫向捲動；文字用學生看得懂的短句。test/browser/own-in-car.cjs 在 1320 與 390 寬都操作一次新功能。該測試會跑很久，只加必要的步驟"
   ],
   "files": [
    "js/blocks/own-ops.js",
    "test/own-in-car.mjs",
    "docs/SDD-OWN-IN-CAR.md",
    "js/blocks/own-ui.js",
    "js/blocks/stage-ui.js",
    "js/blocks/stage-menu.js",
    "test/browser/own-in-car.cjs"
   ],
   "tests": [
    "own-in-car",
    "browser:own-in-car"
   ],
   "status": "done"
  },
  {
   "id": "E7",
   "goal": "四輪雙層底盤可以改大小",
   "accept": [
    "範例 four-wheel-chassis 目前是固定尺寸。比照可以改大小的箱型底盤（js/blocks/robot-space.js 的 boxSpec、chassisSpace、boxChassis），讓它可以改長與寬，車上加了機構時也能依建議加大",
    "預設尺寸必須和現在完全相同，範例與舊作品不能改變。側板、底板、榫槽、角碼、螺絲孔、四顆 TT 馬達與輪子跟著移動，仍然左右對稱，零件清單與加工圖一致",
    "範圍由不互撞與切得出來決定；超出時說明原因。改大小一次復原，已裝上的機構與電控不會掉，放不下就說明並維持原樣",
    "test/four-wheel-chassis.mjs 新增：範圍的角落、改了再改回去相同、裝著機構改大小、存檔重開。更新 docs/SDD-ROBOT-MODULE-SPACE.md 的「尚未支援」"
   ],
   "files": [
    "js/blocks/robot-space.js",
    "js/blocks/machines/*.js",
    "js/blocks/four-wheel*.js",
    "js/blocks/my-robot*.js",
    "js/blocks/module-card.js",
    "js/blocks/stage-ui.js",
    "js/blocks/space-ui.js",
    "js/blocks/examples.js",
    "js/blocks/space.js",
    "js/blocks/module-card-data.js",
    "js/blocks/seat-rule.js",
    "test/four-wheel-chassis.mjs",
    "test/space.mjs",
    "docs/SDD-ROBOT-MODULE-SPACE.md"
   ],
   "tests": [
    "four-wheel-chassis",
    "space"
   ],
   "status": "done"
  }
 ]
}
~~~

## 交接紀錄（新的在上面）

### parts3 整體審查、2027.01.01.5｜2027-01-01 Claude

- E1–E7 由 Codex 施工、Claude 逐包審查，都通過。整體審查另外修了：
  - 「四輪雙層底盤」在畫面上仍顯示尺寸固定：重畫時馬達佔用的孔會移到 `standardBlank.mountHoles`，判斷和改尺寸只看 `holes`。**測試要用畫面實際持有的資料（先過 `planActuatorPlateHoles`），不能只用原始範例。**
  - 滑軌在預設底板 77 個孔都放不下、針筒只有少數孔可用：新增 `fitSlide`／`fitSyringe`，建議附近的孔或加大底板，學生確認才裝。
  - 建議的樣子超出畫面、加大的底板沒畫出來；手機上舊的「伸出量」面板擋住 3D。
- 新測試：`test/own-fit.mjs`、`test/browser/chassis-size.cjs`；`resize-more.cjs` 多三種機構，`own-in-car.cjs` 改用預設底板加滑軌。
- 沒測：實機手機、真實零件。平放的板子多半放不下滑軌的舵機，會建議先立起來。

### 排工作 parts3｜2027-01-01 Claude

- 老師指示：不用先試用，做到全部完成再一次試用，這段期間不 push。Codex 施工，Claude 審查。
- E1–E7 依序做；E4 靠 E3、E6 靠 E5。全部完成後由 Claude 更新版本紀錄並做畫面驗收。

### 合併 parts2、2027.01.01.4｜2027-01-01 Claude

- C1、C2 由 Codex 施工。C2 等審查時，雲端已同時做完計算和畫面，合併採用雲端版本：多了底板自動加大、換齒數、拿掉減速與「馬達夠不夠力」的按鈕；併入 C2 較周到的兩點（先歸還舵機原佔的孔、改桿長時保護齒輪插銷）。
- 測試：`test/own-in-car.mjs` 33 項、`test/browser/own-in-car.cjs`（1320、390）。
- 沒測：實機手機、真實零件。28 齒在預設底板會和榫槽孔衝突，會說明並維持原樣。

### 合併 parts1、2027.01.01.3｜2027-01-01 Claude

- B1–B5 由 Codex 施工，和雲端的「馬達夠不夠力」「電控先看位置」合併。B3 修正一處：`four-wheel-chassis` 的頂板反著放，翻車方向說反了；現在和工作台標「車頭」同一個規則。
- B4 的夾爪已接上「改尺寸」按鈕（`stage-ui.js` 的 `RESIZABLE`）。
- 新增 `test/browser/versions.cjs`、`load-check.cjs`。`my-robot-join.cjs`（三台車從空白到輸出）桌機與手機六趟通過，在合併前跑的。
- 下一批 parts2 已排在上面，視窗開著就會自動開始。C2 的畫面由 Claude 之後接上。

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

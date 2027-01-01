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
 "batch": "parts4",
 "packages": [
  {
   "id": "L1",
   "goal": "機構描述語言：從作品讀出關係模型",
   "accept": [
    "先讀 docs/SDD-MECH-LANG.md，照它的詞彙、模型與決定做；指定的測試檔是規格，可以增加檢查，不可刪改或放寬，認為有錯就說明並停止",
    "新增 js/blocks/mech-lang/read.js，匯出 describe(work)。共用孔、插銷鎖固（pinLocks）、模組接合（mount）、齒輪 mesh、齒條 pinion、滑軌、針筒都要讀；已有的讀法（connection-descriptor.js、pin-ops.js、motor-part.js、used-holes.js）能用就用，不重寫",
    "非標準外形列為 custom，讀不懂的列入 unknown 並寫中文原因；不可為了通過測試依範例名稱或 id 特別處理",
    "純資料，不改輸入，沒有 DOM"
   ],
   "files": [
    "js/blocks/mech-lang/*.js",
    "test/mech-read.mjs",
    "docs/SDD-MECH-LANG.md"
   ],
   "tests": [
    "mech-read"
   ],
   "status": "pending"
  },
  {
   "id": "L2",
   "goal": "機構描述語言：寫成中文、讀回來、產生成績單",
   "accept": [
    "先讀 docs/SDD-MECH-LANG.md，照它的詞彙、模型與決定做；指定的測試檔是規格，可以增加檢查，不可刪改或放寬，認為有錯就說明並停止",
    "需要 js/blocks/mech-lang/read.js；沒有就說明缺少並停止",
    "新增 js/blocks/mech-lang/text.js：format(model) 與 parse(text)。parse 成功回傳 { ok: true, model }，失敗回傳 { ok: false, line, reason }。依模組群分段；零件名稱可能有空白或括號，要能無歧義地讀回",
    "段落開頭可以加 # 重點（例如「M5 轉 120 度，舉臂轉 60 度」），只放算得準的",
    "新增 tools/mech-report.mjs，產生 docs/MECH-LANG-REPORT.md 並提交；沒有完整描述的範例各寫一句原因。數字照實",
    "在 docs/README.md 加上成績單的連結"
   ],
   "files": [
    "js/blocks/mech-lang/*.js",
    "test/mech-text.mjs",
    "tools/mech-report.mjs",
    "docs/MECH-LANG-REPORT.md",
    "docs/SDD-MECH-LANG.md",
    "docs/README.md"
   ],
   "tests": [
    "mech-read",
    "mech-text"
   ],
   "status": "pending"
  },
  {
   "id": "L3",
   "goal": "機構描述語言：關係檢查",
   "accept": [
    "先讀 docs/SDD-MECH-LANG.md，照它的詞彙、模型與決定做；指定的測試檔是規格，可以增加檢查，不可刪改或放寬，認為有錯就說明並停止",
    "需要 js/blocks/mech-lang/read.js；沒有就說明缺少並停止",
    "新增 js/blocks/mech-lang/check.js：relationIssues(model) 回傳 [{ kind, text, parts }]。kind 至少有 loose（沒有連到底座）、idle-motor（馬達帶不動別的零件）、motor-mount（馬達沒有裝在板子上）。直接帶動桿子、輪子或板子的馬達不算 idle",
    "只報告確定的問題；寧可少報，不可誤報。custom 與 unknown 牽涉到的不下結論。把所有範例跑過一遍，誤報要修，真的問題列在 docs/SDD-MECH-LANG.md",
    "文字用學生看得懂的短句，說出哪個零件、缺什麼"
   ],
   "files": [
    "js/blocks/mech-lang/*.js",
    "test/mech-check.mjs",
    "docs/SDD-MECH-LANG.md"
   ],
   "tests": [
    "mech-read",
    "mech-check"
   ],
   "status": "pending"
  },
  {
   "id": "L4",
   "goal": "機構描述語言：唯讀的「機構說明」畫面",
   "accept": [
    "先讀 docs/SDD-MECH-LANG.md，照它的詞彙、模型與決定做；指定的測試檔是規格，可以增加檢查，不可刪改或放寬，認為有錯就說明並停止",
    "需要 read.js、text.js、check.js；缺少就說明並停止",
    "js/blocks/ui-commands.js 的專案選單加「機構說明…」，執行 window.blocks.openMech；js/blocks/mech-lang/ui.js 用到才載入，做法比照 js/blocks/version-compare-ui.js",
    "畫面 id 是 mechText：最上面列出關係檢查的問題（沒有就不顯示），下面依模組群分段列出文字。每一句是按鈕，data-parts 是牽涉的零件 id，點了 aria-pressed=true，3D 的零件亮起來（用 viewer 的 glow），再點或關閉就恢復。另有複製全文（data-act=copy）和關閉（data-act=close）",
    "桌機放在旁邊，不要擋住整個 3D；手機放在下方，3D 仍看得到。只看不改，不進復原",
    "390 寬不橫向捲動，按鈕至少 44 px 高"
   ],
   "files": [
    "js/blocks/mech-lang/*.js",
    "js/blocks/ui-commands.js",
    "js/blocks/app.js",
    "js/blocks/stage-ui.js",
    "test/browser/mech-text.cjs",
    "docs/SDD-MECH-LANG.md"
   ],
   "tests": [
    "mech-read",
    "mech-text",
    "mech-check",
    "browser:mech-text"
   ],
   "status": "pending"
  }
 ]
}
~~~

## 交接紀錄（新的在上面）

### 排工作 parts4：機構描述語言第 1 階段｜2027-01-01 Claude

- 老師授權 Claude 主導邏輯、Codex 施工驗證。規格 [SDD-MECH-LANG.md](SDD-MECH-LANG.md)，驗收測試已先寫好，所以 `mech-*` 測試在 L1–L3 完成前會失敗，這是預期的。
- 只新增「看」的功能，不改作品格式與現有操作。不 push。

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

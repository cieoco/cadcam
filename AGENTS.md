# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## 這是什麼

一個瀏覽器端的**機構積木**設計工具，主入口是 `blocks.html`，支援連桿、滑軌、齒輪等機件的 2D 運動模擬、唯讀 3D 預覽與 SVG／DXF 零件輸出。作品存檔為 `blocks.json`。UI 文字以繁體中文為主。舊版 `mechanism.html` 的閉環連桿設計器與 `mechanism.json` ARM 交換流程保留供查考，已凍結（不修 bug、不加功能）。

本專案是**純 ES6 modules 靜態載入**——沒有 build step、沒有 bundler、沒有 `package.json`、不需 npm 安裝，全部直接在瀏覽器執行。3D 使用 `js/vendor/` 內附的 Three.js，並非完全沒有第三方程式。

## 產品方向與共同開發原則（2026-10-10）

本節是 Codex 與 Claude 共用的方向規則；`CLAUDE.md` 引用本檔，不另外維護一套產品目標。具體契約、階段與驗收見 [Blocks／AI／教學 SDD](docs/SDD-BLOCKS-AI-TEACHING.md)。既有 FTC 模組與框架穩定化 SDD 的有效契約、相容要求及已授權工作仍適用；本節不代表重做或取消那些工作。

2026-11-05 使用者修正方向：在維持既有運作下做減法。依 [減法修正 SDD](docs/SDD-RAPID-MECHANISM-VALIDATION.md)，先合併針筒安裝的重複流程，刪除被取代的入口、步驟與狀態；不另加理想驅動、目標或比較層。每輪只處理已確認的摩擦點，保留候選提交、復原、保存與驗證契約。 同日使用者要求全面朝「直接操作＋精確數值」修正：同一參數共用候選與驗證，不增加模式切換；滑桿不等於圖上直接操作，視角旋轉不等於零件旋轉。全操作盤點與缺口記在同一 SDD，逐包驗收。

- **目標（2026-12-28 使用者確認：介面以機器人為主，盒櫃與傢俱為外掛，不分模式；取代 12-25 的「並重」）：** 面向零基礎學生與機構設計者，以有來源的 FTC 應用案例，建立能修改、模擬、組立及逐步製作的機構。優先選擇可用 2D 輪廓／孔／槽加工板件，再以角碼、轉軸及現成零件組成的 2.5D 實作；不等同任意 3D CAD。
- **同一作品、同一規則：** 圖形介面、教學與未來 AI 使用 Blocks snapshot 與共同操作／驗證語意。`comps`／`params` 等持久化資料經既有正規化與編譯；不要讓 AI 另寫一套求解器，或用舊版 steps 格式取代可編輯的 Blocks 作品。
- **範例驅動：** 一次貫通一個實際案例，先列輸入、預期動作、反例及能力缺口，再最小實作、驗證、整理證據。第一個新案例為單伺服夾爪；單側活動、雙側連動等結構須明確標示，不能混稱平行夾爪。候選圖不等於已確認施工規格。
- **逐步抽出操作介面：** 優先重用既有域模組；只有案例需要時才抽出建立／修改／驗證的共同入口。預覽不改正式作品，確認沿用復原與保存流程。MCP 是後續接頭，不先為它重寫全域狀態、存檔格式或增加依賴。
- **簡潔與教學：** 工具維持少量、直覺的操作；教程採「學什麼 → 實操 → 反思 → 解決一個問題」，每次先改一個變數。長說明放教程，不堆到畫布上。
- **完成證據：** 依案例驗證幾何／孔距、有效運動範圍、失敗回饋、修改復原、保存重開與適用輸出；UI 改動另做瀏覽器驗收。不能用動畫順暢代替加工就緒或實物成功。
- **誠實界限：** 分別標示概念示意、模擬已驗證、加工資料已核對、實物已測。來源案例、板材化改製推論、未驗證尺寸分開記錄；板厚、刀具與外購件規格缺失時，不聲稱可直接加工。接觸、摩擦、承載、全行程干涉與 AI／MCP 僅按實際覆蓋範圍說明。
- **LOOP 與省 token：** 定向盤點 → 小包實作 → 定向測試 → 必要整合／瀏覽器驗收 → 記錄。小修改直接完成；只有有邊界且值得分工的工作才依使用者授權交辦，遵守現行單一寫入者要求。模型選擇依當次授權與環境能力，不把歷史模型名稱當成所有任務的強制設定；發布遵守當次授權及適用 SDD，不因文件提及 MCP 就部署服務。


### 模型分工與成本控制（2026-11-15 使用者授權）

- 問題確認後，主助手先訂出修改範圍、預期行為、反例與驗收條件，再安排施工；主助手負責最後差異審查、必要的整合與瀏覽器驗收，不以施工助手自述完成代替驗收。
- 使用者授權將邊界清楚、值得委派的小包工作交給較低成本且能力足夠的模型，包含局部修改與定向測試。依當次可用模型及任務難度選擇，不綁定固定模型名稱；複雜架構、跨模組問題或反覆修正失敗時，才提高模型能力或由主助手接手。
- 小到委派成本高於直接處理的修改，由主助手直接完成。不得為省 token 省略必要驗證，也不為小修改反覆跑全套測試；只有影響範圍、失敗或新證據需要時才擴大測試。
- 委派只提供必要檔案、規格、目前證據與驗收條件，避免反覆傳送完整歷史或大量日誌。遵守單一寫入者要求，同一檔案不安排多名助手同時修改。
- 若環境無法選用所需模型，簡短說明實際限制；不得聲稱已切換主對話模型、已使用低價模型或已節省特定費用而無依據。
- 此授權僅涵蓋工作分工，不取代發布授權；使用者要求本地試用、暫停或不 push 時，繼續遵守。

### 必須交接：直覺操作與參數設定並存（2026-11-05 再確認）

- **直接操作不以表單為前置。** 拿插銷、點孔、拖放等畫布操作，不得自動展開選件／選孔表單或強迫先操作側欄。操作中只給簡短提示；精確設定由使用者主動展開。只有真正重疊的目標需要具名短選項，沿原畫布提示呈現，不另開設定頁。
- **普通孔連接只有插銷入口（2026-11-15）。** 新增積木可幾何對齊，但孔保持獨立；拖曳只改姿態，不自動共孔，也不另跳第二孔固定確認。插銷負責連接、可轉／鎖固與拔除，舊作品共孔保持相容。馬達輸出、針筒與滑軌的專用安裝契約仍保留，不以移除普通拖孔流程為由刪掉其功能。

- **同一個動作，兩種輸入。** 位置、方向、孔位與尺寸等適合圖上操作的量，需同時能點選／拖曳及輸入精確數值；兩者同步，使用同一候選、限制、裝配核對、復原與保存。不增加「直覺／參數」模式切換，也不重複一套設定視窗。
- **尺寸拖曳用整數，精確欄位保留小數。** 圖上尺寸把手以 1 mm 取整，僅完成拖曳才提交；只點選、取消或復原保留原小數。不能在保存或求解時套用拖曳取整，也不把姿態、相機或受約束的平面位置一律取整。
- 使用者再次確認直覺操作先用整數、細調用參數。合成時允許將近直線（軸線偏差 1° 內）的相接桿段在候選中對齊，須顯示結果、保留孔距，確認才套用；不能把其他數字輸入或求解得到的精確夾角一律取整。
- **先知道在改哪個物件。** 共用孔或重疊零件必須在圖上標明修改對象；有歧義才讓使用者選。選項用可辨識的零件名稱／形狀及圖上高亮對應，不能只給 H7Coupler／H7Turn 等內部代號要求使用者猜。
- **拖動的結果必須符合所選動作。** 改板上的連接孔位置、改連桿長度、試動機構是不同動作，不能互相冒充。受約束時清楚顯示允許方向或原因；不為了讓孔跟著手指走就暗改其他桿長或拆掉連接。單純滑桿不算圖上直接操作。
- **逐項驗收，不籠統報完成。** 同一物件用拖曳與數字改同一個量，核對結果、失敗／取消、一次復原及保存重開；UI 做手機與桌機驗收。交接必須列出已完成、僅部分支援、尚未實作及下一個具體缺口，不能把完成針筒固定環當成所有孔位已完成。
- 目前具體缺口及實作狀態只維護在 [減法修正 SDD](docs/SDD-RAPID-MECHANISM-VALIDATION.md)，後續助手開工前先讀；以上是持續適用的產品要求，不只是本輪建議。

### 呈現與開孔通則（2026-12-13 使用者確認）

- **加工開孔＝實體需要才開孔。** 標準孔格件（標準板／標準桿／標準齒輪）預設只開真正有實體零件或五金用到的孔：共孔插銷／連桿／齒輪／滑塊／3D 選面插銷（`selection.pin`）、馬達軸心／舵盤與輪轂螺絲／穿板槽與耳孔、針筒接點與管夾、榫槽（`tab-nut`）／角碼／轉接座，以及使用者顯式指定（「全部格孔」`drill: 'all'` 或單孔 `manufactured: true`）。純內部索引與幾何定位參考（`designInstance.map`、3D 選面組立中的 `module.base` 與 `face-part-*` 輸出 `at`、未接零件的板角定錨 `p1`／`p2`、標準齒輪未共用的角度參考點 `p2`）一律不開孔；舊版 2D 單板範例與舊版非標準齒輪維持原相容契約。
- **標準齒輪固定 8 mm 孔陣（2026-12-13 使用者確認，方案 2）。** 標準齒輪（`standardBlank: { kind: 'gear' }`）比照標準積木固定腹板孔位表（不針對個別範例亂開特例孔）：凡落於安全環帶 `14 mm ≤ r ≤ (R − 1.25·m) − 5 mm` 內的 8 mm 格點 `(8i, 8j)` 即為標準孔位；主力 **16 齒／模數 4（R＝32 mm，節距與 8 mm 孔格整齊對齊）固定為對稱 12 孔**：`(±16, 0)、(0, ±16)、(±16, ±8)、(±8, ±16)`（12 齒為純軸心 0 外孔；20 齒以上依同環帶自動擴展）。預設僅加工實體用到的孔，未用標準孔在 2D 淡化供直接點插銷，側欄同標準板提供「只開用到的孔（預設）／全部格孔」切換（可一鍵輸出 12 孔通用積木輪），且 3D 僅在實際共孔處繪製實體插銷，不在空孔或未共用 `p2` 畫假銷。
- **3D 預覽＝實體存在才呈現。** 3D 畫面只畫實物存在的零件與五金（板件、桿件、馬達、真實插銷、螺絲／螺帽、角碼、隔圈），不畫沒有實體對應的數學定位符號（例如未共用板角 `p1`／`p2`／`p3` 的深灰圓柱或地錨黑點），避免誤導與污染 3D 未檢查項目。
- **2D／3D／SVG／DXF 單一真相。** 2D 設計畫布（實心孔＝會加工、淡化格點＝8 mm 備用選點）、3D 板件挖洞、SVG／DXF 匯出與製作包孔數清單，全部共用 `js/blocks/used-holes.js` 同一判定，不得分歧。
- **全部開孔採主動開關。** 單片零件在設計側欄可切換「只開用到的孔（預設）／全部格孔」；若後續於匯出視窗提供「標準板改開全部 8 mm 格孔」，須為預設關閉的主動勾選，且不改動原作品資料。

### 多軸機構設計與共用核心修改經驗（2026-12-13 整理）

- **先對齊結構拓樸再實作。** 建立自訂或多軸機構前，先以「固定底座 → 各軸自由度與驅動方式 → 承載板件 → 末端件」和使用者對齊配置，不靠猜外形直接產生範例。
- **馬達直驅標準板，不墊無謂轉接桿。** MG995、TT（輪轂／扁軸）與 N20（特定規格）支援直接以標準板任意有效格孔為輸出軸心；能直接帶動旋轉板時，不額外加中間連桿轉接。
- **90° 正交交接必帶實體緊固且避免單榫旋轉。** 固定板與活動標準板皆支援 M3 榫槽鎖固（`tab-nut`）；正交受力接面預設至少採 **2 組榫槽**（`setCount: 2`，對接直邊需 ≥ 83.15 mm，可採奇數對稱格寬如 11 格／93 mm，同時置中配置馬達舵盤孔與雙榫並避讓螺絲孔）。
- **改動共用核心的跨管線防漏檢查。**
  - 凡修改 `js/` 檔案，必須重新執行 `node tools/load-graph.mjs` 並通過 `node test/load-graph.mjs`，避免瀏覽器與 CI 載入圖過期。
  - 涉及開孔判定（`used-holes.js`）或馬達停放格孔（`standardBlank.mountHoles`）時，必須同步核對 2D 畫布（`app.js` `orthoExtrasNow`、`render-scene.js`）、3D 預覽（`scene-model.js`、`part-pose.js`、`hole-display.js`）、支撐與關聯檢查（`support-validation.js`、`relations.js`）及 SVG／DXF 匯出（`part-geometry.js`、`exporters.js`），確認所有管線一致。
  - 2-DOF 以上多軸機構除單軸掃描外，須補做跨軸組合姿態（例如 `M1 × M2` 格點）的 3D 材料干涉檢查，並在瀏覽器近距檢視各板角落開孔、實體緊固件與未檢查項目數。

## 兩位助手接力（2026-12-31 使用者指示）

Codex 與 Claude 輪流在同一份本機程式碼施工。**改任何檔案前先讀 [接力單](docs/RELAY.md)**：確認沒有人在施工、寫上自己的名字、一次只做一包，通過測試就在本機 commit 並更新接力單。不 push、不換分支、不用會丟掉修改的 git 指令。

## 執行與測試

- **本地驗收後才發布（2026-11-15 使用者修正，取代先前持續發布授權）：** 完成修正並通過適用測試與 UI 驗收後，可以先 commit；由使用者在本地測試，明確確認本批工作告一段落、可以 push 後，才推送。未確認前不 push、不合併到遠端主線或觸發發布。只提交本次工作的檔案，不夾帶無關變更；回報本地提交與待驗收項目。獲准推送後另行確認部署狀態，不將 push 成功當成已上線。

必須透過 HTTP 提供（ES6 `import` 無法在 `file://` 下運作）：

```bash
python -m http.server 8000   # 然後開啟 http://localhost:8000
```

`index.html` 直接轉址到繪圖工具 `blocks.html`，保留 query 與分享 hash；`teaching.html` 提供學習目錄，由工具的「說明 → 教學單元」另開。舊版 `mechanism.html` 沒有 `?type=` 參數時顯示機構 chooser；帶 `?type=fourbar`（等）時載入舊機構工作頁。`?mode=wizard` 與 `?template=<id>` 也是舊版 multilink 設計器的參數，不是 blocks 的入口。

沒有 npm test runner，但已有 `test/*.mjs` Node 驗收腳本，共用 `test/_harness.mjs`；Node 22 以上可直接執行，例如 `node test/slider-crank.mjs`。`node test_blocks_schema.mjs` 驗證 blocks 範例與作品正規化。`test_hull.js` 是獨立幾何腳本。UI 改動仍須透過 HTTP 在瀏覽器實際操作；Node 通過不能替代瀏覽器驗收。

部署透過 GitHub Pages（`.github/workflows/jekyll-gh-pages.yml`，靜態發佈 repo 根目錄）。線上 demo 路徑仍沿用舊的 `cadcam` URL。

## 架構

### Blocks 主線（目前工作入口）

- `js/blocks/app.js` 為 UI 控制器，透過 `core/topology.js` 的 `compileTopology` 與 `multilink/solver.js` 的 `solveTopology`／`sweepTopology` 編譯及求解；並非經由舊 Engine Facade。
- `js/blocks/state.js` 保存共用狀態；`input.js`／`tools.js` 處理指標與繪圖，`panels.js` 與各 `*-editor.js` 處理編輯，render 相關模組負責呈現。
- `js/blocks/examples.js` 與 `example-controller.js` 管理 blocks 範例與教學卡。
- `js/blocks/schema.js` 定義作品正規化與 snapshot；`storage.js` 處理自動存檔、JSON 開啟／下載與分享；`exporters.js` 負責現有 SVG／DXF 輸出。
- `js/blocks3d/scene-model.js` 與 `viewer.js` 負責唯讀 3D；Three.js 懶載入。
- 修改 blocks state／作品形狀前先讀 `state.js`、`schema.js`、`storage.js`；涉及核心或 ARM 交換格式時另讀對應 schema。保持純邏輯與 DOM 分離，不在 core 加入 DOM 操作。

以下章節記錄凍結的舊版架構；共用求解器仍被 blocks 使用，修改時需檢查兩者影響。

### 舊版 Core / UI 分層（Engine Facade）

計算邏輯放在 `js/core/`，是純函式（不碰 DOM）。UI 放在 `js/ui/`，只處理 DOM 與事件。兩者透過單一 **Engine Facade** 溝通：`js/core/mechanism-engine.js`，對外暴露四個進入點：

- `computeEnginePreview` — solve + trajectory + preview/view state（主要的 render 路徑）
- `computeEngineSweep` — 對驅動角度做 sweep / 掃描分析
- `computeEngineExport` — 把 DXF / 零件檔案組成 `ExportBundle`
- `clampEngineParam` — 動態參數約束的 clamp

Facade 組合了各 state builder：`preview-state.js`、`view-state.js`、`sweep-state.js`、`export.js`、`param-constraints.js`。它們的輸入 / 輸出形狀記錄在 `CORE-SCHEMA.md`——**修改任何 state 形狀前先讀它**，因為 `js/ui/controls.js` 依賴這些 contract。驗證邏輯在 `js/core/validation/` 底下（`health-report.js` 產生統一的 `PASS/WARN/FAIL` 格式，供 `js/ui/diagnostics/panel.js` 使用）。

編輯時請維持這條邊界：不要在 `js/core/` 呼叫 DOM API，也不要把求解數學放進 `js/ui/`。

### 機構登錄與動態載入

`js/mechanism-config.js` 是中央登錄表。每個機構是一筆 `MECHANISMS[id]`，宣告它的 UI（`parameters`、`partSpecs`、`simNotes`）**以及**模組路徑與 function 名稱：

```
solverModule / solveFn        例如 './fourbar/solver.js' + 'solveFourBar'
visualizationModule / renderFn
partsModule / partsFn
```

`js/mechanism-loader.js` 讀取 `?type=` 參數、查出對應條目、動態 `import()` 那三個模組（帶 cache-busting query string），並掛到 `window.mechanismModules = { solver, visualization, parts, config }`。參數表單的 HTML 由 `parameters`/`partSpecs` 陣列生成——新增一個滑桿就是新增一筆陣列條目。

**新增機構的步驟：** 在 `MECHANISMS` 加一筆條目，建立 `js/<name>/{solver,visualization,parts}.js` 並 export 對應的 function，若要出現在首頁則再加進 `mechanism-loader.js` 的 `ENTRY_CHOOSER_ITEMS`。完整模式（單自由度的 constructive-geometry solver，如 `js/jansen/`）見 `.agent/workflows/how_to_add_complex_mechanism.md`。

每個機構各自獨立一個資料夾（`js/fourbar/`、`js/slider-crank/`、`js/rack-pinion/`、`js/parallelogram/`、`js/multilink/`、`js/jansen/`、`js/bardrawer/`），都遵循相同的 `solver` / `visualization` / `parts` 三件組。

### Multilink wizard（最複雜的部分）

multilink 機構是使用者自訂的通用 topology，而非固定連桿。它的 solver（`js/multilink/solver.js`，`solveTopology`）採用 **constructive geometry**：依序走過 `steps`，從已知節點推算每個節點（dyad / 兩圓交點與 line-circle 交點），適用於單自由度機構。

topology 可用兩種方式編輯並保持同步：視覺化 **Wizard**（`js/ui/wizard.js`，`MechanismWizard`）與原始 JSON 的 `<textarea id="topology">`。`mechanism-loader.js` 直接在 SVG 上接好繪圖 / pan / zoom / snap 互動（`setupLinkClickHandler`）——加點、畫桿、拖曳合併節點、等長 / 正交 / 網格鎖點。範本放在 `js/examples/`，是帶有 `_wizard_data` 欄位的 JSON；新範本在 `js/examples/index.js`（`EXAMPLE_TEMPLATES`）註冊。選用的 `_templateMeta` 驅動學習卡（`learningGoal / keyParams / commonFailure / nextStep`）。

multilink 三角形參數命名：`gParam` = 底邊（P1-P2）、`r1Param` = P1-P3、`r2Param` = P2-P3；JSON step 的 key `g_param`/`r1_param`/`r2_param` 與上述 1:1 對應。

### Remote sync（僅開發用的 digital twin）

`js/remote-sync.js`（`RemoteSync`）是一個 WebSocket **client**，連到 `ws://127.0.0.1:8765` 的 PyQt master，並用即時的馬達遙測（`motor_feedback` / `control_event` JSON 訊息）驅動模擬的 `theta`。詳見 `SOFTWARE_DESIGN_DOCUMENT.md`。這是開發 / 硬體功能——**不屬於**公開的靜態 demo，不應視為必要流程。

## 慣例（出自 `.agent/rules.md`）

- **禁止順便修改。** 不要重構、重新命名或重排與當前任務無關的程式碼，改動範圍要最小化。
- **大範圍 bug 修復前先確認。** 若修復需要大範圍邏輯變動，先說明計畫；主動提醒可能的跨模組副作用。
- **保留現有風格與註解**（包含既有的中英文註解）——不要為了簡潔而刪除。

## 參考文件

- [文件總索引](docs/README.md) 收錄規格、教學及工作紀錄。新增、移動或刪除文件時同步更新索引；`TEACHING-TRIAL.md` 只替換一段現況，詳細更新與驗證記入 `docs/TEACHING-CHANGELOG.md`，不再新增「目前狀態」段落。

- `docs/SDD-BLOCKS-AI-TEACHING.md` — 範例驗證、共用操作與 AI／教學分階段規格
- `docs/SDD-FTC-MODULES.md` — FTC 快速原型與可重組模組的產品原則
- `docs/SDD-FRAMEWORK-STABILIZATION-2026-10-09.md` — 現行組立穩定化契約；狀態另見工作紀錄
- `CORE-SCHEMA.md` — engine 輸入 / 輸出形狀（PreviewState、ViewState、SweepState、ExportBundle）
- `docs/mechanism-schema.md` — 匯出給 `arm` 的 `mechanism.json` 交換格式
- `.agent/workflows/how_to_add_complex_mechanism.md` — 新增固定 topology 機構的做法
- `README.md` — 功能總覽與支援的機構類型（中文）

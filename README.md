Linkage 閉環機構拓樸工具

> 聚焦於閉環機構拓樸、2D 模擬、零件佈局與 DXF 輸出的機構設計工具

> ⚠️ **2026-07 起主入口改為「🧩 機構積木」（`blocks.html`）**——像樂高一樣拖放零件組機構，含 2D 模擬 / 3D 預覽 / 教學範例 / DXF 輸出。
> 舊的表單式設計器 `mechanism.html` **已凍結**（bug 不修、功能不加），檔案保留只為不讓舊連結失效；本文件中與 mechanism.html 相關的段落僅供查考。

## 試用方式

文件入口：[文件總索引](docs/README.md) · [教學現況](docs/TEACHING-TRIAL.md) · [教學更新紀錄](docs/TEACHING-CHANGELOG.md)。

範例視窗可載入整份作品，或把有對應模組的機構加入目前作品。提供雙側平行四連桿夾爪等 33 個範例入口與 9 個內建模組；可改尺寸、試播及組立。干涉報告可定位並回相關設計修改，檢查仍受既有幾何與材料範圍限制。

### 線上試用

- 目前可用：
  - 🧩 機構積木（主入口）：https://cieoco.github.io/cadcam/ （即 `blocks.html`）
  - 舊版表單式設計器（已凍結）：https://cieoco.github.io/cadcam/mechanism.html
- 備註：
  - 線上 demo 若尚未同步更名，路徑仍沿用舊的 `cadcam` URL

### 本機試用

```bash
cd C:\project\cadcam
python -m http.server 8000
```

然後開啟：

- `http://localhost:8000`

### 公開試用站注意事項

- 公開試用站以靜態前端功能為主
- 本機 `remote-sync` / websocket 同步能力屬於開發用途
- 這類功能不應當作公開 demo 的必要流程

[![Live Demo](https://img.shields.io/badge/🚀_線上試用-Live_Demo-success?style=for-the-badge)](https://cieoco.github.io/cadcam/)
[![機構積木](https://img.shields.io/badge/🧩_機構積木-Blocks_Sandbox-blue?style=for-the-badge)](https://cieoco.github.io/cadcam/blocks.html)

> 備註：線上 demo 若尚未同步更名，路徑可能仍沿用舊的 `cadcam` URL。

## 讓 AI 幫忙設計

需要電腦上有 Node.js 與本 repo。AI 在自己的草稿修改，送到畫面變成「AI 提案」，只有你按「套用」才會改到作品（[規格](docs/SDD-AI-LIVE-PROPOSALS.md)）。公開試用站沒有這個功能。

- **Claude Code**：在 repo 資料夾開啟即可，會讀取 `.mcp.json`（第一次詢問時同意使用）。
- **Claude 桌面版**：「設定 → 開發者 → 編輯設定」，在 `claude_desktop_config.json` 加入下面內容（路徑改成你的 repo 位置），存檔後重新啟動：

```json
{
  "mcpServers": {
    "cadcam-blocks": {
      "command": "node",
      "args": ["C:\\project\\cadcam\\tools\\blocks-mcp.mjs"]
    }
  }
}
```

對 AI 可以直接說：

1. 「打開畫布，幫我做一個兩層的抽屜櫃。」
2. 「看看我畫布上的作品，把抽屜加寬到能放 130 mm 的工具。」
3. 「用 MG995 做一個擺臂，擺動 0 到 30 度，並檢查能不能加工。」

AI 給的網址是本機位址（`http://127.0.0.1:8791/blocks.html`），瀏覽器的自動暫存與公開站分開；要保留作品請照常存檔。

## H02／H03：固定筒身抬臂與夾具

[針筒延伸教程](teaching-hydraulic.html) 參考教師提供的 F3D 孔距與管夾、片狀推桿外形。H02 比較 144／176 mm 驅動孔；H03 觀察一體式夾臂開合。0–20 mm 是教學區間，非實物行程；影片附採樣結果，完整裝配及加工仍待核對。

## H01：固定針筒單臂抬升

「專案 → 範例…」可載入新版 H01：管夾固定筒身，水平推桿透過 80 mm 短連桿帶動單臂。先觀察 0–20 mm 行程，再在「針筒設定」比較活動臂長 60／80／100 mm，掃描候選後確認；取消或復原可回到原作品。筒身與管夾外形參考教師模型，20 mm 為教學區間，未依實物校正。

舊 H01 存檔仍保留兩端鉸接，不會自動替換為不同機構；要用新版請從範例重新載入。設計模式可匯出 2D／3D MP4。新版 H01 與 H02／H03 同屬固定筒身案例，完整安裝未核對，暫不輸出加工檔；舊鉸接作品的概念座板輸出保留。操作與界限見 [液壓實作與驗收](docs/SDD-H01-HYDRAULIC.md)。

## 齒輪與夾爪合成一片

在設計畫面點夾爪板或齒輪，再按「合成一片」。目前支援同一設計內共用軸心與輸出孔的齒輪＋三點板（內建齒輪夾爪可直接使用）。齒輪與板件原參數保留，改齒數、孔距、板寬或爪端長度後，2D、3D 與 SVG／DXF 外框會重新計算。點「齒輪設定」或「夾爪／板件設定」切換原編輯器；「解除合成」保留修改後的參數。

合成板沿用板件的材料與板厚；加工只輸出一份齒輪名稱的合成外框，重複孔位合併。作品以板件的 `fusedWith` 記錄齒輪 ID，保留來源而不攤平成線段，存檔與模組複製皆保留此關係。合成後夾爪改為與齒輪同層，請測試開合範圍；干涉檢查仍屬近似取樣。若孔距無法形成板件或孔位超出外框，需修正參數或解除合成後才能匯出。第一版尚不支援合成板件上的額外角碼孔與馬達安裝槽，匯出會提示先解除合成。

## 🎯 專案概述

這是一個模組化的閉環機構拓樸工具，專為創客、學生與工程師設計。它聚焦在機構本身，而不再內建製造刀路流程：

1. **入口** - `index.html` 轉址到 `blocks.html`（機構積木）；舊的 `mechanism.html` chooser 已凍結。
2. **參數化設計** - 輸入設計參數，即時 2D 物理模擬。
3. **多連桿精靈** - 透過互動式介面，自由組裝桿件與三角形，或載入經典範本（如夾爪、曲柄滑塊）。
4. **檢核導向** - 內建輸入、拓樸、求解檢核與 diagnostics panel，先看出問題，再修機構。
5. **零件輸出** - 產生零件佈局、DXF 與 `mechanism.json`，供後續 CAD、`arm` 或製造工具接續使用。

## ✨ 主要特色

- 🎨 **即時視覺化** - 2D 動畫模擬，直觀理解機構運動
- 🛠️ **多連桿設計器** - 像樂高一樣組裝連桿，支援自動求解與拖拉編輯
- 📁 **範本系統** - 內建平行四連桿、夾爪、曲柄滑塊等多種範本，並附學習提示
- ⚙️ **參數化設計** - 調整參數立即看到效果
- 📐 **閉環拓樸管理** - 聚焦四連桿、多連桿、平行四邊形等閉環機構
- 🧩 **零件佈局輸出** - 支援 DXF 與零件預覽，方便交由其他製造工具接續
- 🔁 **ARM 交換格式** - 可輸出 `mechanism.json` 給 `arm` 作為閉環機構拓樸中介格式
- 🎯 **工程防呆** - 內建 validation report、sanity summary 與 diagnostics panel
- 🚪 **單一主入口** - `blocks.html`（機構積木）；`index.html` 僅保留轉址用途，`mechanism.html` 為凍結的舊版

## 🗂️ 專案結構

*(省略部分技術細節，詳見程式碼)*

```
linkage/
├── index.html                  # 極簡轉址頁，會導向 blocks.html
├── blocks.html                 # 主入口：機構積木（拖放零件組機構）
├── mechanism.html              # 舊版表單式設計器（已凍結）
├── js/
│   ├── blocks/                 # 機構積木：app.js 控制器 + 各域模組（gear/slider/motor/plate/node…）
│   ├── blocks3d/               # 積木頁的唯讀 3D 預覽
│   ├── core/topology.js        # 角色 → 求解步驟編譯（blocks 共用）
│   ├── multilink/solver.js     # constructive-geometry 求解核心（blocks 共用）
│   ├── utils/                  # 齒形 / 凸輪等共用幾何
│   ├── mechanism-loader.js     # （凍結）舊版載入器
│   ├── ui/                     # （凍結）舊版 wizard / controls / diagnostics
│   └── ...
├── test/                       # Node 驗收測試（node test/<name>.mjs）
└── ...
```

## 🧱 目前 blocks 架構與驗收

`js/blocks/app.js` 是目前主入口的 UI 控制器，直接使用 `js/core/topology.js` 編譯與 `js/multilink/solver.js` 求解。編輯、輸入、繪製分在 `js/blocks/` 的對應模組；`js/blocks3d/` 提供唯讀 3D 預覽，使用內附的 Three.js，無需 npm 安裝或 build。

DXF／SVG 匯出先選「目前設計」「所選零件」或「目前組立」，核對檔名與數量後再下載。設計模式預設目前分頁；組立模式預設目前組立。手機可直接在匯出視窗選零件，聯集件保持整片輸出；所選零件不額外加入機架。取消不下載；多檔下載遭阻擋時可使用逐一下載按鈕。

作品由 `js/blocks/schema.js` 正規化，`storage.js` 提供 `blocks.json` 存取、自動還原與分享。blocks 的加工匯出為 SVG／DXF，目前包含連桿、板件、齒輪與機架；滑軌本體不在零件匯出清單內。舊版 `mechanism.json` ARM 交換格式不等同於 blocks 作品格式。

Node 22 以上可直接執行 `node test/<name>.mjs`；例如 `node test/slider-crank.mjs`、`node test/gear-pair.mjs`。完整驗收執行 `node tools/test-runner.mjs`，不需 npm／build；CI 固定使用已驗證的 Node `22.14.0`。清單在 `test/manifest.json`，包含頂層驗收與根目錄 schema／分享／hull 腳本；helpers 僅供匯入，fixtures 與瀏覽器驗收不獨立當成 Node 腳本。

Runner 依清單順序、每支獨立程序執行，任一失敗／例外／90 秒逾時會回傳非零 exit code；新增或刪除頂層測試須同步清單。完整 log 與 commit／環境／結果在 `output/acceptance/`，可用 `--output <目錄>` 指定位置，或重複 `--test test/<name>.mjs` 做定向驗收。PR 與每個分支 push 均跑同一清單；Pages 只在 main push 或手動 main 執行，且必須先通過同一 commit 的測試。UI 仍須在 HTTP 網站實際操作驗收。

blocks 主頁、組立精靈與相關測試 HTML 的 import map／入口版本由 `tools/load-graph.mjs` 產生。修改載入圖中的 JS、HTML，或新增 blocks／blocks3d 模組、測試 HTML 後，依序執行：

```bash
node tools/load-graph.mjs
node tools/load-graph.mjs --check
node tools/test-runner.mjs
```

生成區塊與 `js/load-graph.js`／`js/load-graph.json` 應一併提交；不要手改 import map。CI 先執行 `--check`，缺檔、重複 map 或過期生成會阻擋驗收。版本來自整張圖的內容 hash，queryless 與既有 `?v=` import 均導向同一模組；`three` 裸 specifier 也包含在圖中。模組 import 限靜態字串（動態 `import('…')` 可帶 options），computed import 會被拒絕；模組 import 的非 `v` query／fragment 也會被拒絕，以免產生另一個 state 單例。程式建立 module script 時使用 `moduleEntryUrl(specifier, import.meta.url)`，其他入口 query／fragment 仍保留。新測試頁放在 `test/` 頂層並使用 module script 即可被納入。

整圖 token 與 UI 發布版本分開：badge 仍由 `js/version-info.js` 管理，施工期間不自動增加。主頁與 iframe 的 ready／init／confirm 會核對整圖 token，異批載入時提示重新整理並拒絕確認。舊版 `mechanism.html` 維持凍結，不納入這張圖。

本批驗證範圍、證據與限制見 [第一批收尾紀錄](docs/CLOSEOUT-BATCH-1.md)。

### 舊版 Engine Facade 架構（歷史查考）

核心邏輯已抽離成 `js/core/`，UI 只處理 DOM 與事件，透過「Engine Facade」單一入口呼叫核心計算。

- `js/core/mechanism-engine.js`
  - `computeEnginePreview`：求解 + 軌跡 + preview/view state
  - `computeEngineSweep`：掃描分析 (sweep)
  - `computeEngineExport`：DXF 與零件輸出整理
  - `clampEngineParam`：動態參數約束
- `js/core/preview-state.js`：整理求解結果、軌跡資料、訊息、DXF preview
- `js/core/validation/`
  - `health-report.js`：統一檢核結果格式
  - `input-validator.js`：輸入與範本資料檢查
  - `topology-validator.js`：閉環拓樸合理性檢查
  - `solve-validator.js`：求解與解的完整性檢查
- `js/core/view-state.js`：UI 顯示狀態計算 (警告/面板/顯示策略)
- `js/core/sweep-state.js`：掃描結果彙整
- `js/core/export.js`：匯出流程彙整
- `js/core/param-constraints.js`：動態參數限制

UI 端主要留在 `js/ui/controls.js`、`js/ui/wizard.js` 與 `js/ui/diagnostics/panel.js`，負責：
- DOM 更新與事件綁定
- 將輸入組裝成 engine 所需資料，並依回傳狀態渲染
- 將 `validationReport` / `sanitySummary` 顯示為可讀的 diagnostics

此分層降低 UI 與求解器耦合，提升可測試性與可維護性。


## 🔧 支援的機構類型

### ✅ 已實作機構

#### 1. 四連桿機構（Four-Bar）

- **應用**：擺動輸出、軌跡控制
- **特點**：最經典的機構，參數完整。

#### 2. 曲柄滑塊機構（Crank-Slider）

- **應用**：直線往復運動、引擎活塞
- **特點**：旋轉轉直線，行程明確。

#### 3. 齒輪齒條機構（Rack & Pinion）

- **應用**：長行程直線傳動、滑台
- **特點**：精確控制位置。

#### 4. 🦀 多連桿機構 (Multilink Wizard) **(NEW)**



- **應用**：客製化複雜機構 (如夾爪、仿生獸腿、折疊機構)
- **特點**：
  - **互動編輯**：提供「新增二孔桿」、「新增三角桿」等工具。
  - **範本系統**：支援載入 JSON 範本 (如夾爪、模擬滑塊)。
  - **自動求解**：內建 Dyad Solver，自動計算節點位置。

### Triangle Parameter Naming (Multilink)

- gParam: base length (P1-P2)
- r1Param: side length (P1-P3)
- r2Param: side length (P2-P3)
- JSON step keys use g_param / r1_param / r2_param and map 1:1 to the above.

#### 5. ✏️ 桿件繪圖工具 (Bar Drawer) **(NEW)**

- **應用**：純粹的 2D 零件繪製
- **特點**：不涉及運動模擬，專注於繪製連桿外型與孔位，產生 DXF。

## 🚀 快速開始

### 1. 啟動方式

由於專案使用 ES6 模組 (import/export)，**不可直接點擊 HTML 檔案開啟**，必須透過本地伺服器：

**推薦：VS Code Live Server**

1. 安裝 "Live Server" 擴充套件
2. 右鍵點擊 `index.html`
3. 選擇 "Open with Live Server"

**替代方案：Python**

```bash
python -m http.server 8000
```

瀏覽器開啟 `http://localhost:8000`

### 2. 使用流程（機構積木）

1. **進入主入口**：開啟 `http://localhost:8000`（自動轉到 `blocks.html`），或載入內建課堂範例。
2. **組機構**：拖放桿件 / 結構板 / 齒輪 / 滑軌，端點靠近會吸附合併（合併＝連接）。
3. **上動力**：把 TT馬達 / MG995 / 線性致動器放到接點，按 ▶ 播放。
4. **量測與檢核**：設軌跡點看工作範圍 / 夾持開口，狀態列顯示 DOF 與嚙合警告。
5. **輸出**：下載 DXF / SVG 零件圖、存檔或分享連結；3D 預覽確認疊放。

## 🔁 與其它工具的關係

- `linkage`
  - 管閉環機構拓樸、2D 模擬、連桿配置與 DXF 輸出
- `cad`
  - 管單一零件 CAD 與 `part.json`
- `arm`
  - 管 3D 組裝、URDF 與機械手臂模擬
- `svg2gcode-project`
  - 管製造刀路與 G-code

## 🛠️ 開發指南 (給維護者)

### 如何新增多連桿範本？

1. 在 `js/examples/` 資料夾中建立新的 JSON 檔案 (參考 `gripper.json`)。
2. 確保 JSON 包含 `_wizard_data` 欄位，定義桿件 (Bar/Triangle) 與點位 (Fixed/Floating)。
3. 建議同時加入 `_templateId` 與 `_templateMeta`，讓學習卡可以顯示 `learningGoal / keyParams / commonFailure / nextStep`。
4. 在 `js/examples/index.js` 的 `EXAMPLE_TEMPLATES` 陣列中加入新條目。

*(更多模組擴充細節請參考原始程式碼架構)*

## 📝 版本歷史

### v4.0 - 2026-07-12

- 🧩 **主入口改為機構積木**：`index.html` 轉址到 `blocks.html`；`mechanism.html` 凍結棄置。
- 🏗️ **blocks 架構整理**：app.js 抽出 gear / slider / motor / plate / node 等域模組（`createXxx(deps)` 工廠），量測純計算獨立。
- 🧪 **Node 驗收測試**：`test/*.mjs` 覆蓋求解範例與各域模組。
- ⚡ **拖曳效能**：pointermove 併入 rAF、拖曳中暫停軌跡掃描；修復清空後殘留幽靈機架板。

### v3.2 - 2026-03-25

- 🧪 **Validation 骨架**：加入 `health-report`、輸入 / 拓樸 / 求解檢核。
- 🩺 **Diagnostics Panel**：工作頁可直接顯示 `PASS / WARN / FAIL` 與修正建議。
- 📘 **範本學習卡**：範本可附帶學習目標、關鍵參數、常見失敗與下一步。
- 🚪 **主入口整合**：`mechanism.html` 成為單一主入口，`index.html` 改為極簡轉址頁。

### v3.1 - 2025-12-28 (Feature Release)

- ✨ **多連桿互動精靈**：支援互動式桿件組裝與編輯。
- 📂 **範本系統**：新增夾爪、模擬滑塊、平行四連桿範本。
- ✏️ **桿件繪圖工具**：獨立的繪圖模式。
- 🎨 **UI 優化**：首頁新增快速入口，全螢幕模式優化。

### v3.0 - 2025-12-26

- ✨ 新增多種機構類型（曲柄滑塊、齒輪齒條）
- 🔧 機構配置系統重構

### v1.0 - 初始版本

- 🎯 四連桿機構基本功能

## 🤝 貢獻指南

歡迎提交 Issue 和 Pull Request！本專案適合教學與 Maker 使用。

## 📄 授權

本專案原創程式碼採用 [MIT 授權條款](LICENSE)。第三方元件依各自授權條款使用，不因本專案的 MIT 宣告而變更：

- Three.js 與擷取的 ShapeUtils／Earcut：MIT，保留原始碼中的授權聲明及 [授權文件](js/vendor/shape-utils.LICENSE.txt)。
- Mediabunny（MP4 錄影匯出）：[MPL-2.0](js/vendor/mediabunny/LICENSE)，版本與來源見 [SOURCE.txt](js/vendor/mediabunny/SOURCE.txt)。

使用或散布第三方元件時，請保留其著作權與授權聲明，並遵循各元件所附條款。

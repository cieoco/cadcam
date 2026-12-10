# SDD — 8 mm 積木配方起稿器、本地 MCP 接頭與純 JSON 範例管線（路線 A）

日期：2026-12-10（Asia/Taipei）  
狀態：本地實作與驗收完成（未 push；對應 [SDD-BLOCKS-AI-TEACHING.md](SDD-BLOCKS-AI-TEACHING.md) P3／P4 本地試點）。

---

## 0. 目標與原則

解決「從零在網頁搭出新實作範例費力」與「收錄範例須手改多個 JS 與 25 支 HTML」兩個痛點：
- **同一作品、同一規則**：直接呼叫專案既有純函式（`standard-blank.js`、`arm-blank.js`、`pin-ops.js`、`actuator-installation.js`、`wheel.js`、`member-frame.js`、`design-instances.js`、`face-candidate.js`、`schema.js`、`export-scope.js`），**不另寫求解器、不改存檔格式**。
- **零 npm 依賴、零啟動 JS 負擔**：核心 API 與本地 stdio MCP 放在 `tools/`（純 Node 22+）；純 JSON 範例載入放在既有的按需懶載入路徑（`unit-start-examples.js` → `json-examples.js`），**首次啟動 JS 增量為 0 bytes**，且後續新增範例只動 `examples/index.json` 與 `examples/<id>.json`，不觸發 `load-graph.mjs` 重寫 HTML。
- **可編輯產出與誠實界限**：產出物是 100% 標準 `blocks.json`（含相容 `blocks-envelope`），可直接在 `blocks.html` 開啟、拖曳微調、復原、存檔與輸出；`check_work` 明確區分「幾何可解／單姿態材料無干涉／加工核對」，不宣稱實物試切或承載已驗證。

---

## 1. 系統分層

```text
[ 本地 AI（Claude / Codex / Antigravity / Cursor）或 CLI ]
          │  stdio JSON-RPC 2.0（零依賴）
          ▼
[ tools/blocks-mcp.mjs ]           ← 薄接頭：initialize / tools/list / tools/call
          │
          ▼
[ tools/blocks-agent-api.mjs ]     ← 高階積木會話 API、配方執行器與 check_work 健檢
          │
          ▼
[ js/blocks/* & js/core/* ]        ← 既有標準積木、求解、3D 材料干涉、SVG/DXF 匯出
```

---

## 2. 工具契約（`blocks-agent-api.mjs` 與 `blocks-mcp.mjs` 共用）

所有孔位參數對外一律採 **1-based 人類可讀座標**（不必查內部 `Blank1_H16_8` ID）：
- 矩形板材（`plate`）／L 型件（`lshape`）：`[col, row]`（例：`[1, 1]` 為左下角 `p1`，`[cols, 1]` 為右下角 `p2`，`[1, rows]` 為左上角 `p3`）。
- 直桿（`bar`）：整數 `k`（`1..holes`，1 為 `p1`，`holes` 為 `p2`）。
- 彎桿／多臂件（`arms`）：`'center'` 或 `'arm1:k'`／`'arm2:k'`／`'arm3:k'`（1-based 臂與孔序）。

| 工具名稱 | 用途 | 關鍵輸入 | 回傳／防呆 |
| --- | --- | --- | --- |
| `create_work` | 建立空白會話 | `name`, `thicknessMm?`, `cableNotch?` | `workId`＋初始摘要；MG995 預設沿用現行 6×2 出線缺口 |
| `load_work` | 載入既有 `blocks.json` 至會話 | `path` 或 `json` | 經 `prepareMotorParts`＋`normalizeSnapshot` 驗證，不改原檔 |
| `inspect_work` | 精簡盤點目前設計、零件、馬達、組立 | `workId` | 精簡 JSON（不含數百個未使用格孔），省 token |
| `add_part` | 在指定設計放標準積木 | `workId`, `design`, `kind`（`plate`/`bar`/`lshape`/`arms`/`wheel`）, `id`, 孔數/角度/位置, `ground?`, `drill?` | 呼叫 `makeStandardBlank`/`makeArmBlank`/`planWheel`/`planMemberFrame` |
| `mount_motor` | 在板或世界裝馬達並選擇性接輸出 | `workId`, `design`, `motorType`（`tt`/`n20`/`mg995`）, `on?`, `hole?`, `face?`, `angleDeg?`, `servo?`, `drives?`, `outputPlate?` | 呼叫 `planMotorInstallation`＋`convertStandardOutput`，停用衝突格孔並核對座板 |
| `insert_pin` | 以插銷連接兩件的指定孔 | `workId`, `design`, `partA`, `holeA`, `partB`, `holeB`, `locked?` | 自動平移未連自由件或閉環插入；呼叫 `planInsertPin`＋`planPinLock`；失敗回傳明確原因不污染作品 |
| `place_design` | 將設計加入 3D 組立 | `workId`, `design`, `as?`, `plane`（`xy`/`xz`/`yz`） | 首次加入原設計，重複加入呼叫 `createDesignInstance` 成共用實例 |
| `mate_designs` | 設定 3D 面關係與可選固定方式 | `workId`, `child`, `host`, `relations[]`（`mate`/`flush`/`center`＋`offsetMm`）, `fastener?`（`tab-nut`＋`setCount`／`bracket`） | 呼叫 `buildFaceCandidate`＋`validateFaceCandidate`，不合法或衝突直接拒絕 |
| `build_recipe` | 一次執行完整宣告式配方 | `recipe`（`name`, `designs`, `assembly`） | 依序走上述同一套工具並自動附帶 `check_work` 報告 |
| `check_work` | 全面健檢 | `workId`, `checkExport?`, `checkMaterial?` | 回傳 `{ ok, motion, material, machining, export, shareRoundtrip, issues[] }` |
| `save_work` | 輸出標準可編輯 `blocks.json` | `workId`, `outPath` | 經 `toMotorParts`＋`storedProject` 封裝寫出，保證網頁「專案 → 開啟」完全相容 |

---

## 3. 純 JSON 範例資料夾管線（`examples/`）

- **`examples/index.json`**：單一清單，每筆宣告 `{ id, title, file, capability, checkMode, note, lesson }`。
- **`examples/<id>.json`**：直接存放標準 `blocks.json`（由網頁存檔或 `build_recipe` 產出）。
- **瀏覽器按需載入**：新增 `js/blocks/json-examples.js`，由既有的按需模組 `js/blocks/unit-start-examples.js` 動態載入；在瀏覽器開啟「📘 範例…」或帶 `?example=<id>` 深連結時 `fetch('examples/index.json')`，點擊才載入該 `.json`（或於目錄註冊完成預備），列於「積木範例」區，**不增加首次啟動 JS 大小**。
- **一鍵收錄腳本**：`node tools/add-example.mjs <work.json> --id <id> --title <名稱> [--capability ...] [--mode motion|static|practice]`，自動以 `check_work` 健檢過關後寫入 `examples/<id>.json` 並更新 `examples/index.json`。
- **通用驗收測試**：`test/json-examples.mjs` 自動讀取 `examples/index.json`，對所有條目驗證正規化、分享往返、運動／姿態與匯出，後續新增純 JSON 範例不必再改測試碼。

---

## 4. 驗收條件

1. **工具與 MCP 驗收（`test/blocks-agent-mcp.mjs`）**：
   - 以配方建立真實試點機構，驗證 2D 積木、馬達、插銷、3D 共用實例／面接合／榫槽，並驗證壞孔位／孔距不合／無效面關係等反例被明確拒絕且不破壞原會話。
   - 啟動真實子程序 `node tools/blocks-mcp.mjs`，透過真實 stdin/stdout JSON-RPC 驗證 `initialize`、`tools/list`、`tools/call`（`build_recipe`、`check_work`、`save_work`）。
2. **純 JSON 範例管線驗收（`test/json-examples.mjs`）**：
   - 驗證 `examples/index.json` 內試點範例通過正規化、分享往返、運動範圍與適用匯出。
3. **框架與啟動預算回歸**：
   - `node tools/load-graph.mjs`、`node tools/load-graph.mjs --check`、`node test/startup-size.mjs`（維持 `≤ 2,240,000 bytes`）與既有 `test/example-library.mjs` 等全數通過。
4. **瀏覽器驗收（桌機＋手機 `390×844`）**：
   - 透過本地 HTTP 打開 `blocks.html`，從「📘 範例…」載入純 JSON 試點範例（及 `?example=<id>` 深連結），確認可播放、可切 3D／組立檢視、無 console 錯誤。

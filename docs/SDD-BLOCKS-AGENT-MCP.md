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

## 4. Armbot 對照與 LOOP（2026-12-12）

以 [VEX IQ Armbot 228-4444-751 原廠手冊](https://content.vex-academy.com/VEX-SUPPORT/228-4444/228-4444-751_Armbot-20150901.pdf) 的完成圖、底座、雙側臂及夾爪分解圖作為對照。原機的低座、四角外伸支撐、斜上臂、平伸雙側前臂與活動夾爪都要能從畫面辨認。以 8 mm 孔格改製，記錄改製孔數與傳動替代，保留舊範例 ID。

1. 建立回轉、抬肩、屈肘、開合的父子關係。單獨驅動一軸時查末端世界位置，排除假關節、固定叉爪、重疊同層與只轉相機。
2. 用原始視角和側視核對輪廓，檢查兩側支撐與爪指。小包調整後由配方重建作品，逐次檢查孔槽、材料、分享與輸出。
3. 桌機與手機觸控模擬進組立試動，驗證編輯復原。保留原機對照、取樣範圍與尚缺的實物證據。

### 2026-12-13 第一輪本地驗收

- 15 個設計。19×15 底板、四腳墊、16 孔上臂與 19 孔前臂。四顆 MG995 直驅取代原機齒輪傳動，朝下雙指沿用 V5 連桿改製。外側桿靠橫撐跟隨，未做雙側軸承。底座兩樑共四組 M3 榫槽，其他跨設計接面僅定位。
- 反例為肩部由 −9° 跳到 +3° 時，32 mm 肘架可能翻到另一交點。改為 56 mm，雙向以每步最多 12° 比較連續解與冷啟動解。另修正轉台旋轉後世界外框重疊的誤報，以板件法線投影確認間距，仍保留穿透與資料不足的警告。
- 固定其餘軸在 0°，M1（−15°～10°）與 M2（−15°～20°）分別使腕架高度改變 36.4、86.5 mm。M3（±45°）使腕架橫向移動 356.8 mm。M4（−30°、0°、30°）爪尖孔距 21.5、79.9、136.3 mm。兩臂同降至 −15° 時三個開度的板件最低離桌 21.1 mm。
- 配方驗收共 12 個世界姿態未發現已檢板件穿透。分享往返、孔槽檢查及 SVG、DXF 各 27 片通過。Chrome 1280×900 和 390×844 觸控模擬逐軸播放、暫停、右視及透過編輯 API 將 M1 上限 10° 改為 9° 後一次復原。未涵蓋所有角度組合、馬達外殼和全部五金。下一輪先核對腕座、肘架固定與走線，再做承載及實物試夾。

### 2026-12-13 第二輪接合檢查

外側上臂以輸出板外框置中會偏半格（4 mm）。配方現在沿上臂方向補回半格，新增外肩板、肘底板、外肘板及外腕板，縮短前臂橫撐並加寬轉台。四個腳墊合併為同一設計，保留四片輸出。共用完 16 個設計名額，SVG、DXF 各 31 片。

驗收在原位、兩組回轉搭配高低臂及雙臂同升同降時，比對外側四組實際加工孔的世界軸線和板面貼合，容差 0.01 mm。15 個取樣姿態的已檢材料未發現穿透。桌機與手機觸控模擬逐軸播放、暫停及復原通過。外側仍靠橫撐帶動，軸孔貼合並不構成轉動約束。後續須補跨設計轉軸、軸向間隙、支承固定及五金干涉驗證。

### 2026-12-13 第三輪角碼與馬達外殼

- 按 3D 預覽的 40×20×38 mm MG995 外殼回查，原版 M2 穿入上臂輸出板、肘架，M4 穿入前臂輸出板、腕架。肘軸間距由 24 改成 40 mm，M2 朝前、M4 朝下，移開腕座旁的機身。M3 腕架橫移更新為 379.4 mm。
- 採用預設 13×9.5×7 mm 帶牙角碼。肩座 3、外肩座 2、肘底撐及外肘座各 2、腕架與外腕座各 2。轉台偏移 20 mm 避開肩座角碼螺絲頭，夾爪側角碼沿接縫偏移 −3 mm。三片外側支承板改只指定四個軸孔，角碼另生成配對孔。保留底座四組榫槽。
- 配方驗收涵蓋 17 個姿態，含肩肘 3×3、底座與雙臂組合、低位開合。每姿態檢查 129 件模型材料，含四個伺服外殼包絡。SVG、DXF 各 31 片。桌機與手機初始組立仍列 26 個未檢項目，配方外殼檢查未接入即時畫面。未驗證定位接面固定、跨設計轉軸、馬達耳片、線材與承載。

### 2026-12-13 第四輪固定、轉軸與動態干涉

- 轉台由 M3 直接驅動標準板。四片腳墊分別用兩顆 90° 金屬角碼固定，全機共 21 顆。上臂及前臂各用兩支隔柱（61、45 mm）搭配 M3 穿栓橫撐，肘架另用兩支穿栓。外側四支 Ø3 軸銷各有兩端止擋。16 個設計、28 片板，SVG、DXF 各 28 片，分享往返通過。
- 選面組立保存為 axles-v1，沿用原求解關係。附加五金依兩片板的實際加工孔定位，缺孔、不同軸、板距不符要回報未檢。這些五金不會單獨建立新的閉環運動約束。原先 26 項包含 4 個伺服、18 個插銷圖示與 4 個支承符號。現檢查四個伺服外殼、11 支共孔銷與四支外側軸銷。刪除多餘轉台桿，排除兩個爪尖端點和重複支承符號。
- 配方 audit_recipe.mjs 檢查 98 個姿態，包括肩肘 5° 格點、轉台與夾爪單軸 5°、四軸極限組合及低位開合。每姿態 219 件模型材料，含同模組比對，零未檢、零發現。低位爪尖在 M4 −30°、0°、30° 離桌 23.9、18.1、22.5 mm。
- 手機低幀率播放曾在 M2 由 −14° 反向到 −4° 時翻成交叉四連桿，造成上拉桿穿入前臂隔柱。播放及錄影在換向幀和下一幀清除舊方向速度預測。test/assembly-parallel-pin.mjs 比對兩種起始方向連續解與獨立解，並覆蓋孔位錯移、錯誤間距、保存和五金清單。桌機與手機觸控模擬檢查 3D、四軸播放暫停、角度修改及復原。
- 原廠 IQ 夾爪的藍色齒輪組帶動連桿。本版沿用 V5 雙指曲柄連桿，未還原 IQ 的齒輪傳動。以上僅為取樣模擬，未驗證連續掃掠、馬達耳片及線材、止擋槽、螺紋、公差、承載及實物裝配。

### 2026-12-13 第五輪雙齒輪同步夾爪

- 參考 geared-dual-gripper 的固定軸、對嚙、標準 8 mm 孔格與每指兩銷固定。保留原腕座、17×10 座板、背裝 M4 與角碼。省略 IQ 原機多級傳動及指端連桿，兩指繞軸開合。
- 16 齒、模數 4 的匯出齒廓在 −7.2°、7.2°、18.4°、18.5°、26.5°、26.6° 取樣時相交。保留軸距 64 mm，改用 20 齒、模數 3.2 的等比齒輪。每輪 16 個備用格點，實際固定孔在左右各自的 (±16, ±16) mm。軸孔與舵盤另依實際裝配開孔。
- M4 從 −17° 到 30°，兩指端點中心距由 19.9 增至 157.0 mm。test/assembly-parallel-pin.mjs 每 1° 檢查對稱與開口遞增，每 0.01° 比對兩片匯出齒廓。這些數字不代表物件可夾寬度或實物齒隙。加工前須試切核對切縫、側隙、軸銷配合和夾持力。
- 標準孔格版驗收 96 個整臂姿態，每姿態 218 件受檢，無未檢或穿透。低位三個開合角度離桌 22.0、19.2、32.6 mm。SVG、DXF 各 27 片，分享往返、桌機及手機觸控模擬 M4 播放與復原通過。

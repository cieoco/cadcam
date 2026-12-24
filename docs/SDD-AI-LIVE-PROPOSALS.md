# SDD｜AI 提案、人確認：把本地 AI 接到畫面

日期 2026-12-25。使用者決定先接入 AI，取代 [模組到整機](SDD-MODULE-TO-MACHINE.md)「何時延續 AI」的等待條件。該處的手作驗收項目保留，不因本案視為通過。沿用 [積木 MCP](SDD-BLOCKS-AGENT-MCP.md) 的工具，不另寫求解器、不改存檔格式。

## 1. 使用者怎麼用

1. 在支援本地 MCP 的 AI（Claude 桌面版、Claude Code、Codex 等）登記 `node tools/blocks-mcp.mjs`。
2. 對 AI 說「打開畫布」。AI 回一個本機網址，用瀏覽器開啟，就是原本的 Blocks，多一塊「AI 提案」。
3. 說要做什麼。AI 讀取目前作品，在自己的草稿修改、檢查，再送出提案。
4. 畫面顯示改了什麼、檢查結果與未驗證項目，可切換「目前／提案」預覽。使用者按「套用」或「退回」，退回可寫一句原因，AI 讀得到。
5. 套用後照常手動微調，一步復原。

## 2. 不可違反的規則

- AI 沒有套用、覆蓋、存檔到使用者作品的工具。只有畫面上的按鈕能套用。
- 提案記住出發時的作品。使用者中途改過，提案標為過期，不可套用，AI 須重讀。
- 檢查由軟體在送出時重跑，不採用 AI 自述。有錯誤（材料互撞、無法求解、讀回失敗）的提案仍可預覽，但不能套用。加工不可行只警告，並寫出原因。
- 固定標示未驗證：實物配合、承載、磨耗。
- 橋接只綁 127.0.0.1，核對 Host 與 Origin，寫入需自訂標頭與隨機權杖，不開 CORS，不送任何資料到外部，不存金鑰。只提供 repo 內靜態檔案，擋路徑跳脫與 `.git`、點檔。
- 公開網站與一般開啟方式不載入任何 AI 程式。AI 面板由橋接伺服器在回傳 blocks.html 時插入。

## 3. 元件

| 檔案 | 責任 |
|---|---|
| `tools/blocks-live.mjs` | 本機 HTTP：靜態檔、事件串流、作品讀取、提案與決定。連接埠 8791 起，被占用往後找 |
| `tools/blocks-mcp.mjs`、`blocks-agent-api.mjs` | 新工具，沿用既有會話 |
| `js/blocks/ai-review-ui.js` | 面板、差異、預覽、套用與退回 |
| `js/blocks/work-diff.js` | 純函式：兩份作品的新增、移除、修改，以名稱與尺寸描述 |
| `.mcp.json` | Claude Code 專案設定 |

### 新工具

- `open_canvas`：啟動橋接並回網址與是否已有畫面連上。
- `read_canvas`：把畫面目前作品讀進新會話，回 workId、摘要、選取中的零件。
- `propose_to_canvas({workId,title,reason})`：workId 必須來自 read_canvas（或空白畫布的 create_work）。重跑檢查與差異後送到畫面。新提案取代未決定的舊提案。
- `proposal_status({proposalId,waitSeconds})`：waiting、applied、rejected（含使用者原因）、stale、superseded。
- `list_panel_products`、`panel_product({workId,kind,settings,part})`：整理盒、堆疊盒、抽屜櫃、工具架的新增與整組修改，呼叫既有 planBoxChange 與 planProductChange，回傳錯誤原樣保留。`set_drawer_open` 調整開度。
- `check_work` 增加 CNC 刀徑檢查，寫出每片不可行的原因。
- `initialize` 回傳 instructions，說明流程、孔距與板厚規則，要求先讀後改、一次一案、誠實列出未驗證。

## 4. 驗收

1. 真實子程序 MCP 加真實瀏覽器：空白畫布提案抽屜櫃、套用、復原。已有作品改尺寸、退回並讀到原因。使用者中途修改後提案過期。互撞提案不能套用。重新整理畫面後提案仍在。
2. 安全反例：錯誤 Host、跨站 Origin、缺權杖、路徑跳脫、點檔、過大內容皆被拒。
3. 桌機 1366 與手機 390 寬，面板不遮主要操作，按鈕 44 px。
4. 既有 MCP、完整測試與首次載入上限通過。沒有橋接時頁面不請求 AI 檔案。

## 5. 施工紀錄（2026-12-25）

本地完成，工具共 24 個。測試見 `test/blocks-live.mjs`、`test/work-diff.mjs`、`test/browser/ai-proposals.cjs`。

- 預覽固定用 3D 覆蓋目前畫面，不切到組立模式，因為切換會建立根設計而改動作品。
- 沒接上主組立的設計不做互撞檢查，面板會列名提醒。
- 本機網址與公開網站的自動暫存分開，要延續線上的作品須先存檔再開啟。
- 尚未以真的 AI 客戶端在 Windows 上連過。

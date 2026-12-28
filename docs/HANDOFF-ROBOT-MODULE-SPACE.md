# 交接｜模組與空間施工

分支 `robot-module-space`，2026-12-28。規格與施工紀錄是 [SDD-ROBOT-MODULE-SPACE.md](SDD-ROBOT-MODULE-SPACE.md)，原則見 [SDD-MY-ROBOT.md](SDD-MY-ROBOT.md)。

## 現況

- A 到 G 七包完成，已含 `main` 的 6 mm 堆疊盒。版本 2026.12.29.1（12-29：每次從空白四步進入、零件工具箱四頁、道具與收納移到「專案」，見 SDD-WORKBENCH-UI 3.1；在本分支待使用者試用，未併 `main`）；線上為 2026.12.28.8（已併入 `main` 的麥輪底盤：以前、後兩片橫板承接，座標與孔格在 `js/blocks3d/mecanum-solids.js`，小底座在 `robot-assemble.js` 的 `fitSeats`；四步工作台，見 [SDD-WORKBENCH-UI.md](SDD-WORKBENCH-UI.md)）。
- 使用者 2026-12-28 同意合併 `main`；`main` 會自動更新網站。

## 試用重點

1. 第一次開啟就是空白的機器人：上面四步（規劃、機構、組立、製作）隨時可跳，照左下「接下來」走就會完成。
2. 在「機構 → 電控」點控制板就放進車體；「組立」可改位置、按「模擬」。
3. 按「更改」換一個機構，其他不動。

## 規則

- 不推 `main`。改 `js/` 後執行 `node tools/load-graph.mjs` 並提交產生的檔案。首次載入上限 2,242,500 bytes。
- 改了目錄機構的配方：`node tools/build-recipe.mjs` 重建範例，再執行 `node tools/module-cards.mjs`。
- 新測試登記在 `test/manifest.json`，單支上限 90 秒。`output/` 不提交。

## 從哪裡看起

| 要做的事 | 檔案 |
|---|---|
| 模組卡、區域、平放或直立、不能裝的原因 | `js/blocks/module-card.js` |
| 電控套組、路數、電池提醒、托板、製作包 | `js/blocks/electronics.js`，板子資料在 `board-specs.js` |
| 方塊檢查、自動排列、底盤推算 | `js/blocks/space.js` |
| 作品 ↔ 空間資料 | `js/blocks/robot-space.js` |
| 排空間視窗 | `js/blocks/space-ui.js` |
| 重建底盤、鑽板孔、依位置接合 | `js/blocks/robot-assemble.js` |
| 找孔與互撞 | `js/blocks/seat-rule.js` |
| 功能清單畫面 | `js/blocks/my-robot-ui.js` |
| 存檔欄位 `robot.space`、`robot.electronics` | `js/blocks/schema.js` 的 `keepRobot` |

測試：`test/space.mjs`、`robot-assemble.mjs`、`electronics.mjs`、`module-card.mjs`；瀏覽器 `test/browser/robot-space.cjs`、`my-robot-join.cjs`、`my-robot.cjs`，環境變數寫在 `machine-summary.cjs` 開頭。

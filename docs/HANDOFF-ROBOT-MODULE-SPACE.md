# 交接｜模組與空間施工

分支 `robot-module-space`，2026-12-28。規格是 [SDD-ROBOT-MODULE-SPACE.md](SDD-ROBOT-MODULE-SPACE.md)，原則見 [SDD-MY-ROBOT.md](SDD-MY-ROBOT.md)。

## 現況

- 七包都還沒施工，從 A 包開始。B 包只完成板子資料：`js/blocks/board-specs.js`、`test/board-specs.mjs`。
- 版本 2026.12.28.4 已有「我的機器人」、依通則自動接合、換一格不動其他格。
- 等使用者說「開始」再施工。

- **開工第一步先合併 `main`。** 2026-12-28 `main` 多了 6 mm 堆疊盒三個提交（到 `d9d93e8b`），本分支還沒有。試合併的衝突：產生的 html 與 `js/load-graph.*`（重跑產生工具即可）、`test/module-ops.mjs` 的模組清單。模組總數的測試也要重新核對。

## 規則

- 每包完成就在本機提交並推到本分支。**不推 `main`**，它會自動更新網站；七包完成、使用者試用同意後才合併。
- 省 token：只讀相關檔案，平常只跑相關測試，全套測試留到 G 包。同一包連續兩次驗收不過就停下回報。
- D、E 由主模型做；F 的重複修改與 G 的文件整理可交給較便宜的模型，由主模型檢查。
- 改 `js/` 後執行 `node tools/load-graph.mjs` 並提交產生的檔案。首次載入上限 2,242,500 bytes，只剩約 200，新功能一律用到才載入。
- 新測試要登記在 `test/manifest.json`，單支上限 90 秒。`output/` 不提交。

## 從哪裡看起

| 要做的事 | 檔案 |
|---|---|
| 功能、候選、歸屬 | `js/blocks/my-robot.js` |
| 選機構與組立清單畫面 | `js/blocks/my-robot-ui.js` |
| 裝上、換掉、拆下 | `js/blocks/my-robot-join.js` |
| 找孔與互撞（計算最慢的地方） | `js/blocks/seat-rule.js` 的 `freeHoles`、`joinBySeat`、`motionIssue` |
| 取得立體外形 | `seat-rule.js` 的 `solidsAt`、`my-robot-place.js` 的 `spanX` |
| 可改尺寸的底盤 | `js/blocks/machines/ball-car.js` 的 `chassisRecipe({cols, rows})`；層高目前固定 |
| 配方轉成作品 | `js/blocks/machines/car-plan.js` 的 `carTemplate` |
| 拖曳與數值共用的把手 | `js/blocks/dimension-handle.js`，用法見 `machines/car-dialog.js` |
| 存檔欄位 `robot` | `js/blocks/schema.js` 的 `keepRobot` |

瀏覽器測試：`test/browser/my-robot.cjs`、`my-robot-join.cjs`，環境變數寫在 `machine-summary.cjs` 開頭。

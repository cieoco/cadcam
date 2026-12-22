# 交接：易用化（從「能完成」到「容易完成」）

2026-12-22。接手基準：本機 main，程式版本 `9a86b10d`，未 push。

## 先讀

1. `AGENTS.md`、`CLAUDE.md`：共用規則。
2. `docs/SDD-EXAMPLE-REBUILD.md` 的「易用化」一節：第 1～4 輪的基準、修改與結果。
3. `docs/TEACHING-CHANGELOG.md` 最上面四則。

## 使用者的要求

依序處理：孔位選取 → 組立操作 → 手機介面 → 操作效率（從空白重建三個代表機構並記錄次數）→ 真人驗收。

- 用 LOOP 方式逐項改善；每輪都重新驗證既有機構、拆裝、復原與保存。
- 維持原有操作介面，優先做減法，暫緩 AI 擴充。
- 用省 token 的方式與模型；告一段落就 commit。
- 以中文回覆。

## 目前狀態

第 1～3 輪完成，第 4 輪進行中，第 5 輪未開始。

第 4 輪已改：

| 項目 | 檔案 | 驗證程度 |
|---|---|---|
| 座板拖到桿件末端 24 mm 內，自動朝外、置中、重疊 20 mm | `js/blocks/drop-mount.js`（`barEndPose`） | 自動測試；桌機、手機模擬實際拖放＋金屬角碼＋復原／重做／重載／拆下 |
| 偏移被拒時原因顯示在欄位下方 | `js/blocks/mount-adjust.js` | 自動測試；桌機、手機畫面 |
| 微調改用「兩面有重疊」規則 | `js/blocks/mount-adjust.js`（`childReach`） | 只有自動測試，**畫面未驗** |
| 第二支點提示轉軸座標 | `js/blocks/second-support.js` | **未驗** |
| 角碼碰到槽口也就近試移；立板只固定一個角的說明 | `face-wizard-ui.js`、`face-mate-prototype.js`、`face-mount-contract.js` | **未驗** |
| 重新拖放後清掉舊訊息 | `js/blocks/bench-ui.js`（`select`） | 桌機、手機畫面 |

`9a86b10d` 只跑過 7 支相關測試，**完整測試還沒跑**（上次全過是 `e5a8285c`，390/390）。

## 接下來依序做

1. 跑完整測試，有失敗先修。
2. 在畫面上補驗上表三項「未驗」。微調：夾爪接臂端後把偏移 U 從 -101 改成 -95 應該成功，改成 -400 應該被拒並說明。
3. 處理兩個未解問題：
   - 已安裝的設計再從架上拖一次會多出一個。「再次加入會共用尺寸」是既有設計，先考慮加提示，不要直接改行為。
   - 插銷「依加工孔選取」的零件清單只寫「矩形板材 1～8」，沒有設計名稱，也混入所有設計。
4. 範例 03 手機從空白重測。上次實際 461 次，是這次修改前的數字；基準約 486。
5. 範例 01、02 手機與三例桌機從空白量測，填進 SDD。
6. 第 5 輪：準備任務單與觀察表。初次使用者由使用者安排，AI 模擬不能代替。

已知但未排入：接合精靈在手機只有約 390 × 319；全部格孔的板下方，齒輪不好點；重開後停在空白「未命名設計」未能重現；`module-mechanisms` 測試接近 90 秒上限。

## 硬性規則

- **push 前一定要使用者明確同意**；push main 會觸發 GitHub Pages 部署。
- 使用者自己有未提交的 `docs/README.md`、`docs/SDD-EXAMPLE-REBUILD.md` 修改：不要覆蓋、還原或混進自己的 commit。要改 SDD 時只提交自己的段落。
- 不提交 `output/`。
- 首次載入 JS 上限 2,242,500 bytes，目前 2,242,253，只剩約 250，註解也算。新功能放按需載入的模組；要提高上限先問使用者。`drop-mount.js`、`mount-adjust.js`、`second-support.js`、`face-wizard-ui.js` 是按需載入；`bench-ui.js`、`app.js`、`face-mount-contract.js` 會算進上限。
- 已存檔的固定方式不可自動移動或降級；「全部格孔」的板不可為了角碼略過格孔。
- 從空白驗收必須真的操作介面，不可改 JSON 或注入狀態；沒驗到的照實寫。
- 不順手重構，不刪既有註解。

## 指令

```bash
python -m http.server 8000                     # 開 http://localhost:8000/blocks.html
node tools/load-graph.mjs                      # 改過 js 或 html 後必跑，產生的 html 一起提交
node test/load-graph.mjs
node test/startup-size.mjs
node test/drop-bar-end.mjs                     # 臂端拖放
node tools/test-runner.mjs --output <暫存資料夾>  # 完整測試，約 10～18 分鐘
```

新測試要登記在 `test/manifest.json`。畫面驗收尺寸：桌機 1366 × 900、手機 390 × 900。

範例 03 完成作品：`output/module-catalog/ex3_claw.json`（不提交），從「專案」開啟後可直接試拆裝；它不能代替從空白驗收。

## 本機 git 注意

- `cloud-mtm` 分支與 `.git` 裡的 `stale-*` 檔是同步時留下的，不影響使用，刪除前先問使用者。
- 先前雲端工作區的測試腳本不在 repo，接手時需重寫。

---
name: manual-to-blocks-example
description: >-
  將 VEX IQ、V5、GO、FTC 或 LEGO 組裝手冊、分解圖、影片截圖與現有機構轉譯為本專案可編輯的 8 mm Blocks 積木配方和 JSON 範例。適用於核對原機相似度、修正傳動或裝配、驗證運動與加工輸出。Use for manual-to-Blocks conversion and fidelity audits in cadcam.
---

# VEX 機構轉譯成積木

以「快速原型＋數位樂高」為目標。讓學生看得懂動力怎麼傳、能換孔與改尺寸、能試動和復原。沿用現有編輯器與共用幾何，不新增專用畫面或另一套求解器。下列指令從專案根目錄執行。

## 1. 確認範圍與來源

- 先讀 AGENTS.md 與適用的 SDD。使用者只要比較時，回覆差異和證據即可。要修改指定作品時保留 ID、原有接口與可工作的部分。先看 git status，避免覆蓋其他助手的工作。
- 查 [手冊目錄](references/vex-catalog.md)、recipes 和 examples/index.json。優先採用使用者指定的版本。查不到來源時分清楚哪些是畫面觀察、哪些是推論。不要虛構頁碼、齒數或外購件尺寸。
- 對照完成圖、分解圖與反面，追到每個馬達、傳動級、支點、末端與支承。多軸新設計先沿用已確認的配置，若關鍵自由度或傳動有多種解讀且會改變教學目標，列出差異請使用者確認。已明確的部分繼續做。
- 依 [轉譯工作表](references/translation.md) 寫短摘要。簡單案例可放配方註解。記下預期量測、反例、驗收範圍及尚缺能力。原廠是齒輪時，換成曲柄會改變教學內容，不要默默替換。

## 2. 取得可核對的圖

使用已有 PDF 或從已確認的官方來源取得手冊，資料放在專案外。圖片可直接檢視。以下 PowerShell 需要 Python、Pillow，Node 腳本需 Node 22 以上。

~~~powershell
$skill = '.agents/skills/manual-to-blocks-example'
$tmp = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $tmp | Out-Null
# 將 $pdf 指向本機原廠手冊
python "$skill/scripts/extract_pdf_sheets.py" $pdf "$tmp/sheets"
~~~

先看 sheet_XX.jpg 再放大 img_NNN.jpg。檔號是內嵌 JPEG 的抽取順序，不能當頁碼。向量、JPX、遮罩、低解析圖或未抽到關鍵步驟時，直接檢視實際 PDF 頁面並核對印刷步驟。不要將手冊、抽圖或測試暫存加入版本庫。

## 3. 分段施工 LOOP

1. 固定座 → 一個驅動 → 一個輸出 → 負載件。優先重用可用的標準件和已驗證範例。先讓一軸可量測，再接下一個模組。
2. 編寫 recipes/<id>.mjs，以 [buildRecipe](../../../tools/blocks-agent-api.mjs) 建立作品。依 [轉譯工作表](references/translation.md) 選擇孔格、馬達、齒輪、銷與五金。保留可編輯的 comps、params、modules。避免手改生成 JSON。
3. 依 [驗收與除錯](references/verification.md) 跑定向測試。失敗時記錄軸角、零件、孔及預期值，每次改一個原因，先重現反例，再重跑受影響範圍。缺少實體幾何時記為部分驗證。不能移除零件、隱藏診斷或擅自縮小目標行程來取得通過。
4. 簡單單軸可參考 [Linq](../../../recipes/vex-iq-linq-scoop-lift.mjs)。整機參考 [Armbot](../../../recipes/vex-iq-armbot-desktop-3d.mjs) 的 auditMotion、跨軸姿態、支承及夾爪檢查。配方會執行 JavaScript，外來檔案先審查，僅執行可信的本機程式。

## 4. 驗收、收錄與交接

~~~powershell
$id = 'vex-iq-linq-scoop-lift'
node "$skill/scripts/audit_recipe.mjs" "recipes/$id.mjs" --dof 1 --parts 4 --report "$tmp/$id.audit.json" --out "$tmp/$id.raw.json"
~~~

上例是已存在的單軸案例，數值要依新案例重訂。先看報告中的 gaps 和 coverage。只在符合約定範圍後收錄。完整材料驗收請加 --strict。未通過時不要使用先前產生的舊檔。已有 ID 會被更新，先確認要更新的項目，保留原教學資料。

~~~powershell
node tools/add-example.mjs "$tmp/$id.raw.json" --id $id --title $title --mode motion --capability '可試動' --use $sourceAndLimits --learn $lesson --try $observe --try $editAndUndo
node test/json-examples.mjs
~~~

上列文字變數由工作表填入繁體中文。固定組立用 static，練習檔用 practice，勿藉切換模式跳過失敗。修改 js/ 後執行 node tools/load-graph.mjs、node tools/load-graph.mjs --check、node test/load-graph.mjs。新增測試要同步 test/manifest.json。依影響執行 node tools/test-runner.mjs。

透過 HTTP 驗收桌機與手機，更新手冊目錄及相關 SDD。交接附本地試用連結、配方與作品、原機差異、通過與未檢項目、實物待測事項及下一個具體缺口。依當次授權處理提交與發布。

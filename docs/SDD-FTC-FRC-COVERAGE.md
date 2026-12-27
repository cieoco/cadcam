# SDD｜FTC／FRC 機構涵蓋表與分批範例

日期 2026-12-25。使用者要求更有系統地新增機構範例，參考 FTC 與 FRC。本文件是範例庫的選題依據。既有 [FTC 機構庫規格](SDD-FTC-LIBRARY-DESIGN-PATHS.md) 的範例契約（穩定 ID、可改尺寸、接口、證據分級）繼續適用。

## 1. 來源

| 來源 | 用途 |
|---|---|
| [Game Manual 0 常見機構](https://gm0.org/en/latest/docs/common-mechanisms/index.html) | FTC 分類：底盤、傳動、直線運動、手臂、連桿、夾爪、主動進料、轉移、轉台 |
| [FIRST 課程：進料](https://www.firstinspires.org/hubfs/lms/frc-guided-experience/m2/l2-game-piece-intakes-pdf.pdf)、[發射與放置](https://www.firstinspires.org/hubfs/lms/frc-guided-experience/m2/l3-launchers-placers-pdf.pdf)、[升降、伸展與攀爬](https://www.firstinspires.org/hubfs/lms/frc-guided-experience/m2/l4-extenders-lift-reach-climb-pdf.pdf) | FRC 分類與動作 |
| [FRCDesign 機構範例](https://www.frcdesign.org/mechanism-examples/) | FRC 實機分類：進料、發射、升降、轉軸 |
| [FTC 2026–2027 BIOBUZZ 預告](https://www.firstinspires.org/community-blog/game-preview-field-elements) | 得分物為直徑約 3 吋（76 mm）塑膠球，任務含從地面收球、一次收多顆 |

來源只用於分類與動作原理。本庫範例的尺寸為 8 mm 孔格改製，不是任何隊伍的設計，也不代表符合比賽規則。FRC 2027 題目 2027-01-09 才公布，屆時再對照。

## 2. 依得分流程的涵蓋表

| 流程 | 需要的動作 | 現有代表 | 缺口與處理 |
|---|---|---|---|
| 收集 | 滾輪收球、伸出保險桿外、收回車內 | swing-intake、continuous-roller-intake（舊、局部示意） | **第 1 批**：連桿收放滾輪進料 |
| 夾取 | 單側、雙側、平行、齒輪夾爪 | 7 種以上 | 已足夠 |
| 輸送 | 滾輪、皮帶連續運送 | roller-frame | 已有 |
| 儲存分度 | 逐格轉位 | 無 | **第 1 批**：三格分球盤 |
| 放行 | 一次只放一顆 | barrier-gate（單純開關） | **第 1 批**：交替放行閘 |
| 轉移 | 直接、翻轉、交錯格柵、輸送 | tipping-bucket | **第 1 批**：翻轉交接臂 |
| 瞄準 | 轉台、仰角 | amb82 雲台（直驅、輕載） | **第 1 批**：齒輪轉台 |
| 發射 | 飛輪、弩臂、直線衝桿 | fling-catapult（只到拉緊） | **第 1 批**：單飛輪與可調導板 |
| 升降 | 單節、連續、同步伸縮、剪刀、四連桿、六連桿 | rack-lift、scissor-lift、sixbar、fourbar | 第 2 批：反向雙四連桿。同步伸縮需新能力 |
| 伸展 | 曲柄滑塊、齒條 | crank-slider-pusher、rack-pinion | 已有 |
| 攀爬 | 掛鉤臂、絞盤、伸縮臂 | 無 | 第 2 批：掛鉤臂。絞盤需新能力 |
| 腕部 | 單軸、差動、虛擬四連桿 | single-axis-wrist | 第 2 批評估 |
| 底盤 | 差速、全向 | 4 種 | 差速已足夠。麥克納姆輪需外購件與新能力 |

### 目前模擬做不到，不用假動畫冒充

球的滾動與接觸、彈射飛行、摩擦輸送量、同步伸縮的繩輪或皮帶比、行星滾動的虛擬四連桿、絞盤捲繩、麥克納姆輪。範例只驗證機構本身的運動、孔位、互撞與加工檔，並在說明寫明。

## 3. 第 1 批：球類流程六件

共同規則：標準積木、8 mm 孔格、M3，得分物以 76 mm 直徑作為淨空依據。優先重用現有零件與作法。每件固定座、動力、輸出、負載件分得清楚，至少一個學生可改的尺寸與一個看得見的結果。

| ID | 名稱 | 動作與驗收量 | 反例 |
|---|---|---|---|
| linkage-roller-intake | 連桿收放滾輪進料 | MG995 帶四連桿，滾輪軸由車內收起到車外放下，水平伸出量至少 64 mm，放下時滾輪軸離地高度小於球徑。TT 帶滾輪連續轉 | 桿長改到連桿無法閉合時行程檢查失敗 |
| ball-indexer | 三格分球盤 | MG995 直驅或齒輪帶三臂轉盤，60° 與 120° 分度。相鄰臂端淨距容得下 76 mm 球 | 臂縮短或臂數增加使淨距小於 76 |
| escapement-gate | 交替放行閘 | 一顆 MG995 帶搖臂兩指，任一時刻至少一指擋在球道內，兩指距離容得下一顆球 | 指距小於球徑，或存在兩指同時離開球道的角度 |
| flip-transfer | 翻轉交接臂 | 托座由收球側翻到交付側，轉角至少 150°，兩端點左右對稱誤差小於 2 mm，途中不碰座板 | 塔高不足時中途互撞 |
| gear-turret | 齒輪轉台 | 小齒輪帶大齒輪轉台，比值至少 2:1，轉台範圍與舵機行程關係正確 | 中心距與齒數不合時報未咬合 |
| flywheel-hood | 單飛輪與可調導板 | 飛輪輪面到導板的間隙小於球徑（全程壓縮量 4–12 mm），MG995 調導板仰角至少 25°，球道側向容得下球 | 輪徑過小時間隙大於球徑 |

飛輪以 TT 馬達示範轉向關係。TT 轉速不足以真的發射，說明必須寫明，不得暗示可發射。

### 每件交付

1. `recipes/<id>.mjs`，附量測函式與反例，驗收量由求解結果量出，不以配方常數自證。
2. `check_work` 全過且互撞檢查實際執行（`material.checked` 為真、`notChecked` 為空），另在行程兩端與中間取樣。
3. 跨設計組立者，各設計都接上主組立。
4. `examples/<id>.json` 與索引：用途、怎麼試、可改哪個尺寸、限制。能通過跨作品加入者登記為模組。
5. `test/ftc-frc-batch1.mjs` 覆蓋上表驗收量與反例。

### 第 1 批實測（2026-12-25，數位驗收）

| ID | 實測 | 片數／馬達 |
|---|---|---|
| linkage-roller-intake | 伸出 84.3 mm，放下時軸高 54.3 mm | 6／MG995＋TT |
| ball-indexer | 60°＋60°，臂端淨距 84.0 mm | 5／MG995 |
| escapement-gate | 任一角度至少一指在球道，兩指淨距 83.0 mm | 5／MG995 |
| flip-transfer | 轉角 160°，兩端高度與左右位置相同，擋片淨距 85.0 mm | 7／MG995 |
| gear-turret | 2:1，轉台 80°，方向相反，中心距 72.0 mm | 6／MG995 |
| flywheel-hood | 仰角 0°～28°，壓縮量 4.3～6.9 mm，側向淨空 63 mm | 6／TT＋MG995 |

構型修正。發射座原訂雙輪反轉，但兩顆馬達各自獨立，模型無法保證反向，且球會碰到輪座板。改用 FIRST 課程的單飛輪加導板。轉台的軸端螺帽原本頂到上層板，改由中心軸穿過上層板。六件的互撞檢查都包含軸端五金與馬達外殼。

未驗：實切、球的接觸與輸送、承載、齒隙、飛輪轉速。進料臂與放行指為單側支承。

## 4. 範例目錄依流程分組

`examples/index.json` 每筆增加 `task`，值為 collect、grip、move、store、release、transfer、aim、launch、lift、extend、drive、panels、other。範例視窗的「積木範例」依此分組並顯示中文組名，空組不顯示。原 ID、深連結與搜尋不變。

## 5. 第 2 批候選

反向雙四連桿升降、掛鉤攀爬臂、交錯格柵轉移、直線衝桿、差動腕部。先看第 1 批試用結果再排。

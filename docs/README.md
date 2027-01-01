# 文件總索引

先看 [專案 README](../README.md) 了解入口，再看 [AGENTS.md](../AGENTS.md) 與 [Blocks／AI／教學 SDD](SDD-BLOCKS-AI-TEACHING.md) 掌握現行方向。備課從 [教學現況](TEACHING-TRIAL.md) 與 [教學網頁](../teaching.html) 開始；建立、複習與應用步驟直接收錄於原七單元。

本索引涵蓋 Git 追蹤的 Markdown 文件（包含根目錄與 `.agent`），不收錄未追蹤草稿、輸出截圖及暫存資料。分類是閱讀用途，不代表規格全部已實作；完成程度以文件內狀態和相應驗收證據為準。歷史紀錄不覆蓋現行契約，舊版 mechanism 仍為凍結查考。

新增、移動或刪除文件時同步更新此索引。規格寫契約；現況頁保持精簡；詳細進度與驗收寫入工作／更新紀錄，避免在多份文件重複維護狀態。

## 入口與開發規範

- [RELAY.md](RELAY.md) — 接力單：Codex 與 Claude 共用，施工前先讀
- [SPEED-PACK.md](SPEED-PACK.md) — 速度包：做法、不能踩的線與量測
- [rules.md](../.agent/rules.md) — AI Coding Rules for this Project
- [how_to_add_complex_mechanism.md](../.agent/workflows/how_to_add_complex_mechanism.md) — 新增複雜機構開發指南
- [AGENTS.md](../AGENTS.md) — AGENTS.md
- [CLAUDE.md](../CLAUDE.md) — CLAUDE.md
- [README.md](../README.md) — README.md

## 產品與功能規格

- [新版機構積木教學 SDD](SDD-TEACHING-V2.md) — 手作課程、桌機與手機操作媒體、三個整機專題及 LOOP 驗收。

- [發布驗收與標準板教學修復](TEACHING-CHANGELOG.md#deployment-repair) — 嚴格課程辨識、同候選真孔重建、歷史幾何fixture與新版真干涉回歸。

- [扭力分支合併與估算界限](TEACHING-CHANGELOG.md#torque-merge) — 靜態需求、速度電流、同範圍製作包、保存及桌手機驗收；不支援掛接組立與圖上負載拖曳。
- [12個既有範例套用座板／輸出板](TEACHING-CHANGELOG.md#existing-actuator-plates) — 原動作與欠約束不變、分層、桌手機驗收及其餘28項保留原因。
- [TT與特定N20座板／輪轂輸出](TEACHING-CHANGELOG.md#tt-n20-plates) — 型號孔圖、明選試作、跨設計占孔及桌手機驗收；小孔與軸向裝配限制。
- [三列輸出板與舵盤固定](TEACHING-CHANGELOG.md#servo-output-plate) — 軸後一格、可選預設、四／雙螺絲、占孔及輸出驗收。

- [固定標準座板的致動安裝](TEACHING-CHANGELOG.md#actuator-standard-plates) — 真N×M板、占孔／還原、兩個舵機例及未驗證界限。

- [桿件／板材／同平面L型件](TEACHING-CHANGELOG.md#standard-structures) — 三類基本結構、真孔、凹角、數字／把手與保存驗收及限制；[新增前拖拉／精確參數](TEACHING-CHANGELOG.md#standard-structure-creation)。

- [從功能模組組成機器](SDD-MODULE-TO-MACHINE.md) — 第一階段以現有模組標準化用途、接口、可調參數及驗證證據，沿用原新增與組立操作。
- [新建機構與組立的直接操作](SDD-BLOCK-DIRECT-MANIPULATION.md) — 新增積木、拖放定位、自動對齊、固定與拆卸的 P1–P5 規格，以剪刀升降台接底盤量測操作次數及首次使用卡點。
- [SDD-EXAMPLE-REBUILD.md](SDD-EXAMPLE-REBUILD.md) — 積木範例從空白作品反向驗收，首案為四軸輸送架。
- [由外框剝殼產生板材作品](SDD-ENVELOPE-SHELL.md) — 先定最大長寬高，再拆面、分層、給功能，由程式產生板片與接合。
- [我的機器人：由任務到零件](SDD-MY-ROBOT.md) — 機器人、功能、機構、零件四層，範例是每個功能的候選，以接合通則互換。
- [四步工作台與科技感外觀](SDD-WORKBENCH-UI.md) — 規劃、機構、組立、製作隨時可跳，模擬列、電控透明圖與深淺色；待使用者試用。
- [引用範例後改尺寸](SDD-MODULE-RESIZE.md) — 每種機構開放幾個有意義的數字，照配方整組重產，先看再套用，自動重裝檢查。
- [機構描述語言](SDD-MECH-LANG.md) — 像電路 netlist 一樣，用文字描述誰接誰、誰帶動誰。見[範例成績單](MECH-LANG-REPORT.md)。
- [機構範例庫](MECH-LIBRARY.md) — 執行 `node tools/mech-library.mjs` 更新六關、量測與重複比對結果。新增案例請讀 [AI 撰寫指南](MECH-AUTHORING.md)。
- [直接在車上設計](SDD-OWN-IN-CAR.md) — 在 3D 裡立板、從孔拉桿、裝舵機，做過的步驟都能回去改。
- [CNC 加工](SDD-CNC.md)：製作步驟直接產生 G-code 的規則與界限。
- [比賽道具：對著球與籃子設計](SDD-COMPETITION-PROPS.md) — 填球徑與籃口高度，檢查夾不夾得住、拿不拿得到、放不放得進；第 1 包完成，待使用者試用。
- [模組與空間：機器人流程一次到位](SDD-ROBOT-MODULE-SPACE.md) — 機構與電控模組、空間配置、動態底盤到接合；七包完成，待使用者試用。
- [交接：模組與空間施工](HANDOFF-ROBOT-MODULE-SPACE.md) — 分支、現況、規則與檔案入口。
- [介面以機器人為主與整車資訊列](SDD-ROBOT-FIRST.md) — 盒櫃移到外掛分區，組立顯示尺寸、重量與重心；底盤＋前端、軸的精靈待施工。
- [由上到下組成機器](SDD-TOP-DOWN-MACHINE.md) — 先定任務、外框與分區，再由驗證過的模組算出尺寸與接合；第一個試驗為撿球車。
- [積木範例與加入模組共用目錄](SDD-BLOCK-MODULE-CATALOG.md) — 模組分類、來源共用、跨作品加入及驗收門檻。
- [SDD-RAPID-MECHANISM-VALIDATION.md](SDD-RAPID-MECHANISM-VALIDATION.md) — 在原有流程做減法；現行[可拆裝積木工程準則與分包驗收](SDD-RAPID-MECHANISM-VALIDATION.md#reversible-assembly)：零件獨立、組裝不綁順序、解除與接回、保存／模擬／製作分開檢查；另含全操作族盤點與既有直接／數值規則。
- [SDD-DESIGN-ASSEMBLY-FLOW.md](SDD-DESIGN-ASSEMBLY-FLOW.md) — 2D 設計與 3D 組立直覺轉換流程（P1–P4 已推送；驗收對照、直接選邊、新板固定重開與碰撞紅圈見第 10–13 節）：鑽入編輯與鄰居淡影、3D 現場落位、從組立面長出新板、定位後銜接固定。
- [SDD-BLOCKS-AGENT-MCP.md](SDD-BLOCKS-AGENT-MCP.md) — 8 mm 積木配方起稿器、零依賴本地 MCP 接頭與純 JSON 範例資料夾管線（路線 A）。
- [SDD-AI-LIVE-PROPOSALS.md](SDD-AI-LIVE-PROPOSALS.md) — AI 提案、人確認：本地 AI 經 MCP 送提案到畫面，使用者預覽後套用或退回。
- [SDD-CONNECTION-INTEGRITY.md](SDD-CONNECTION-INTEGRITY.md) — 接合關係的統一查詢與一致性檢查：可拆裝準則 P3／P4 的實作規格與 C0–C7 分包（針筒最後）
- [SDD-GRID-BLOCKS.md](SDD-GRID-BLOCKS.md) — 數位積木 8 mm 孔格（草案）：條／板／機架／角件對格、M3 孔、立體格與 3D 列印角件，離格須確認並標示
- [SDD-TWO-HOLE-BAR.md](SDD-TWO-HOLE-BAR.md) — 點兩孔放標準桿：取代自由畫桿，距離須為 8 mm 倍數、滑塊沿軌道微調、插銷由學生自己接
- [SDD-BENT-ARMS.md](SDD-BENT-ARMS.md) — 彎桿／多臂件：中心孔伸出 2～3 支單排孔臂、夾角可選（常用角度＋整數），鐘形曲柄夾爪範例
- [SDD-OPERATION-PIPELINE.md](SDD-OPERATION-PIPELINE.md) — 操作一致性：零件 × 動作對照表、共用動作流程、選取解讀與拖曳意圖（O0–O5）
- [SDD-PANEL-TENON.md](SDD-PANEL-TENON.md) — 貫穿榫、自由外形、CNC 避空與餐巾架；參考他人作品的版權界線
- [SDD-FTC-FRC-COVERAGE.md](SDD-FTC-FRC-COVERAGE.md) — FTC／FRC 機構涵蓋表、選題依據與分批範例
- [SDD-MOTOR-PART.md](SDD-MOTOR-PART.md) — 馬達是獨立零件（O5 規格；會改存檔形狀，待使用者確認後才施工）
- [RESEARCH-ACTUATOR-MOUNTING.md](RESEARCH-ACTUATOR-MOUNTING.md) — 研究報告：MG995／SG90／TT／N20 真實尺寸、與 8 mm 孔格的接合問題及處理順序
- [RESEARCH-ACTUATOR-TORQUE.md](RESEARCH-ACTUATOR-TORQUE.md) — 研究報告：MG995／SG90／TT／N20 扭力、轉速與齒輪比，虛功法估算需求扭力與實作順序

- [SDD-DISK-PLATE.md](SDD-DISK-PLATE.md) — 圓盤外徑、兩孔剛體、全局板厚與輸出契約。
- [SDD-SYRINGE-MOUNT-MODES.md](SDD-SYRINGE-MOUNT-MODES.md) — 固定環雙耳鎖固／只鎖一顆耳螺絲可轉、筒身夾持位置、共用配對孔與相容契約。

- [SDD-GEAR-HOLE-PLACEMENT.md](SDD-GEAR-HOLE-PLACEMENT.md) — 齒輪輸出孔起始角度、兩軸中線對稱配對及預覽保存契約。

- [SDD-GEAR-MEMBER-MOUNT.md](SDD-GEAR-MEMBER-MOUNT.md) — 鏡射夾指與齒輪共用雙孔的預覽、安裝、保存與驗收契約。

- [STEP-EXPORT.md](STEP-EXPORT.md) — 專案 → 匯出 STEP：板件寫成 B-rep 實體（匯出與不匯出的範圍、CAD 開啟方式、姿態矩陣約定、限制）。
- [PLUGINS.md](PLUGINS.md) — 外掛（要用才載入的功能）的登記、資料夾與保存資料契約。
- [板材設計與加工共用規格](SDD-PANEL-FABRICATION.md) — 可調式整理盒、CNC 與雷射切割驗收。
- [板材製品與模組化作品庫](SDD-PANEL-PRODUCT-LIBRARY.md) — 從指接榫整理盒延伸到分隔盒、堆疊盒、抽屜櫃及工具架，沿用現有操作與加工驗收。
- [SDD-MECHANISM-BOX.md](SDD-MECHANISM-BOX.md) — 機構用五片式參數盒體、組立與加工輸出契約。

- [SDD-LASER-TAB-NUT-JOINT.md](SDD-LASER-TAB-NUT-JOINT.md) — 3 mm 板材／M3 榫槽與螺母鎖固接合試作；含相容契約、輸出與試片，實物試切待驗證。

- [SDD-ACTUATOR-INSTALLATION.md](SDD-ACTUATOR-INSTALLATION.md) — 致動元件共同安裝流程、候選與驗收。

- [SDD-ROD-SYRINGE-CREATION.md](SDD-ROD-SYRINGE-CREATION.md) — 桿件自由創作、針筒選取與組立可見性 LOOP

- [SDD-ASSEMBLY-BENCH.md](SDD-ASSEMBLY-BENCH.md) — SDD — 組立台（把做好的模組「方便地」組起來並測試）
- [SDD-ASSEMBLY-MODULES.md](SDD-ASSEMBLY-MODULES.md) — SDD — 模擬補齊與模組組裝（數位樂高 M1）
- [SDD-ASSEMBLY-WIZARD.md](SDD-ASSEMBLY-WIZARD.md) — SDD — 六面體組立精靈
- [SDD-BLOCKS-AI-TEACHING.md](SDD-BLOCKS-AI-TEACHING.md) — SDD — Blocks 範例、共同操作與 AI／教學整合
- [SDD-BLOCKS-ARCHITECTURE.md](SDD-BLOCKS-ARCHITECTURE.md) — SDD — 機構積木（blocks）架構優化工作清單
- [SDD-BLOCKS-UI-LAYOUT.md](SDD-BLOCKS-UI-LAYOUT.md) — SDD — blocks 實作界面規劃
- [SDD-CREATION-FLOWS.md](SDD-CREATION-FLOWS.md) — 新增與修改操作流程（2026-10-11）
- [SDD-DESIGN-GUIDE.md](SDD-DESIGN-GUIDE.md) — 設計引導（第一輪）
- [SDD-DESIGN-SIMULATION-SCOPE.md](SDD-DESIGN-SIMULATION-SCOPE.md) — 設計分頁的模擬隔離（2026-10-12）
- [SDD-DIRECT-ASSEMBLY.md](SDD-DIRECT-ASSEMBLY.md) — 直接組裝操作規則（快速原型）
- [SDD-FRAMEWORK-STABILIZATION-2026-10-09.md](SDD-FRAMEWORK-STABILIZATION-2026-10-09.md) — SDD — 機構積木框架穩定化與 LOOP 施工
- [SDD-FTC-MODULES.md](SDD-FTC-MODULES.md) — FTC 功能模組：快速原型＋數位樂高
- [SDD-FTC-LIBRARY-DESIGN-PATHS.md](SDD-FTC-LIBRARY-DESIGN-PATHS.md) — FTC 機構庫、範例修改與空白建立雙路徑 LOOP
- [SDD-GRIPPER-AI-PILOT.md](SDD-GRIPPER-AI-PILOT.md) — SDD — 首例：沿用雙齒輪夾爪，驗證人工與 AI 共用操作
- [SDD-H01-HYDRAULIC.md](SDD-H01-HYDRAULIC.md) — H01／H02／H03 固定筒身模擬、外形參考與影片；舊鉸接作品相容及後續裝配規劃
- [SDD-KID-BLOCKS.md](SDD-KID-BLOCKS.md) — SDD — 角色優先的機構積木環境（給小朋友的機構學）
- [SDD-LIFT-BUCKET.md](SDD-LIFT-BUCKET.md) — 平行升降托斗 SDD
- [SDD-MATE-FACES.md](SDD-MATE-FACES.md) — SDD — 接合面：設計時先決定「從哪裡接」，手機精靈一次接一個
- [SDD-MOTION-RANGE-VALIDATION.md](SDD-MOTION-RANGE-VALIDATION.md) — SDD — 指定行程採樣驗證增量
- [SDD-MOTOR-REDESIGN.md](SDD-MOTOR-REDESIGN.md) — SDD — 機構積木「馬達」重設計（交接給實作 agent）
- [SDD-ORTHOGONAL-MOUNT.md](SDD-ORTHOGONAL-MOUNT.md) — SDD — 直角安裝（模組裝在互相垂直的平面上）
- [SDD-PARALLEL-LIFT-PILOT.md](SDD-PARALLEL-LIFT-PILOT.md) — SDD — 平行四連桿升降任務增量
- [SDD-PROJECT-NAMING.md](SDD-PROJECT-NAMING.md) — 作品與分頁命名第一階段
- [SDD-RIGID-GROUPS.md](SDD-RIGID-GROUPS.md) — 剛性群組：設計／組立第一輪
- [SDD-RIGID-MEMBERS.md](SDD-RIGID-MEMBERS.md) — 統一桿件：孔位決定運動，外形決定實體
- [SDD-SLIDER-PRISMATIC.md](SDD-SLIDER-PRISMATIC.md) — SDD — 機構積木「滑軌／滑塊」與「線性動力源（活塞）」
- [SDD-SUPPORT-VALIDATION.md](SDD-SUPPORT-VALIDATION.md) — 固定與動力支撐檢查（2026-10-11）
- [SDD-TIPPING-BUCKET-PILOT.md](SDD-TIPPING-BUCKET-PILOT.md) — SDD — 單軸翻斗教學試點
- [SDD-WORKSPACE-OPERATIONS.md](SDD-WORKSPACE-OPERATIONS.md) — 作品／設計／組立共同操作契約

## 教學現況與操作

- [TEACHING-TRIAL.md](TEACHING-TRIAL.md) — 教學與操作現況
- [mobile-six-face-wizard.md](mobile-six-face-wizard.md) — 手機六面體組立精靈（2026.10.07.8）
- [TEACHING-CHANGELOG.md](TEACHING-CHANGELOG.md) — 教學與操作更新紀錄
- [範例與紀錄通用名稱](TEACHING-CHANGELOG.md#generic-mechanism-names) — 顯示名稱、相容識別碼及驗收。
- [齒輪四連桿升降原圖孔位比例重建](TEACHING-CHANGELOG.md#iq-linq-lift) — 參考10:11:4:5孔距比例、實體托盤改製界限與定向驗收（2026-11-27 範例因離格刪除，紀錄保留）。

## 驗收與工作紀錄

- [CLOSEOUT-BATCH-1.md](CLOSEOUT-BATCH-1.md) — 第一批收尾對齊紀錄
- [CLOSEOUT-BATCH-2.md](CLOSEOUT-BATCH-2.md) — 第二批收尾：視圖與操作驗收
- [FRAMEWORK-DELIVERY-2026-10-10.md](FRAMEWORK-DELIVERY-2026-10-10.md) — 框架穩定化交付：2026.10.10.1
- [FRAMEWORK-WORKLOG-2026-10-09.md](FRAMEWORK-WORKLOG-2026-10-09.md) — 框架穩定化工作紀錄
- [FTC-LOOP.md](FTC-LOOP.md) — FTC 開發 LOOP 與模型分工
- [WORK-FTC-LIBRARY-DESIGN-PATHS.md](WORK-FTC-LIBRARY-DESIGN-PATHS.md) — FTC 機構庫雙路徑盤點、基準與施工紀錄
- [HANDOFF-BLOCKS-ARCH.md](HANDOFF-BLOCKS-ARCH.md) — 交接紀錄 — blocks 架構優化（feat/blocks-arch）
- [PERFORMANCE-ACCEPTANCE-2026-10-09.md](PERFORMANCE-ACCEPTANCE-2026-10-09.md) — 手機效能驗收
- [PILOT-LIFT-GRIP.md](PILOT-LIFT-GRIP.md) — 走通路徑：舉升＋夾取（2026-10-01 主模型實測）
- [PILOT-MATE-WIZARD.md](PILOT-MATE-WIZARD.md) — 試行記錄 — 接合精靈：齒條升降 ← 四連桿升降臂 ← 齒輪夾爪
- [WORK-GRIPPER-AI-PILOT-2026-10-10.md](WORK-GRIPPER-AI-PILOT-2026-10-10.md) — 雙齒輪夾爪 AI 操作試點工作紀錄
- [WORK-LIFT-BUCKET-2026-10-10.md](WORK-LIFT-BUCKET-2026-10-10.md) — 平行升降托斗實作紀錄（2026-10-10）
- [WORK-LIFT-BUCKET-CLEARANCE-2026-10-10.md](WORK-LIFT-BUCKET-CLEARANCE-2026-10-10.md) — 平行升降托斗分層避讓 — 2026-10-10
- [WORK-MOTION-RANGE-VALIDATION-2026-10-10.md](WORK-MOTION-RANGE-VALIDATION-2026-10-10.md) — 指定行程採樣驗證工作紀錄
- [WORK-PARALLEL-LIFT-PILOT-2026-10-10.md](WORK-PARALLEL-LIFT-PILOT-2026-10-10.md) — 平行四連桿升降任務工作紀錄
- [WORK-RIGID-GROUP-INTERFACE-2026-10-10.md](WORK-RIGID-GROUP-INTERFACE-2026-10-10.md) — 剛性群組安裝介面（2026-10-10）
- [WORK-RIGID-GROUPS-2026-10-10.md](WORK-RIGID-GROUPS-2026-10-10.md) — 剛性群組第一輪工作紀錄
- [WORK-STARTUP-OPTIMIZATION-2026-10-11.md](WORK-STARTUP-OPTIMIZATION-2026-10-11.md) — 首次載入瘦身
- [WORK-SUPPORT-VALIDATION-2026-10-11.md](WORK-SUPPORT-VALIDATION-2026-10-11.md) — 固定／動力支撐驗收
- [WORK-TIPPING-BUCKET-PILOT-2026-10-10.md](WORK-TIPPING-BUCKET-PILOT-2026-10-10.md) — 工作紀錄 — 單軸翻斗側視教學

## 舊版與背景參考

- [CORE-SCHEMA.md](../CORE-SCHEMA.md) — Core Engine Schema
- [SOFTWARE_DESIGN_DOCUMENT.md](../SOFTWARE_DESIGN_DOCUMENT.md) — Software Design Document (SDD) - Mechanism Digital Twin & Motor Control System
- [mechanism-format.md](mechanism-format.md) — 機構 JSON 格式規格 (Mechanism Format Spec)
- [mechanism-schema.md](mechanism-schema.md) — mechanism.json Schema
- [專案導覽.md](專案導覽.md) — 專案導覽（入門用，給人看的）
- [機構範例藍圖.md](機構範例藍圖.md) — 機構範例藍圖（example-driven 實作 × 自動驗收）

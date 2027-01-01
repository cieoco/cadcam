# 機構描述語言成績單

由 node tools/mech-report.mjs 產生。零件與關係分別按 parts、relations 計數，馬達另列。自訂只計 custom 零件，未辨識按 unknown 筆數計。讀回比對以名稱和分組取代內部編號。做回相同需由文字重建後通過 sameMachine 的外形面積、厚度及馬達行程取樣比對。

| 範例 | 零件 | 馬達 | 關係 | 自訂 | 未辨識 | 讀回相同 | 做回相同 | 原因 |
|---|---:|---:|---:|---:|---:|:---:|:---:|---|
| amb82-pan-tilt-gimbal | 8 | 2 | 6 | 0 | 0 | 是 | 否 | 水平旋轉載台：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| apriltag-rack-lift | 5 | 1 | 4 | 0 | 0 | 是 | 是 | — |
| ball-indexer | 6 | 1 | 5 | 0 | 0 | 是 | 否 | 分球盤轂板：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| ball-intake-car | 13 | 5 | 9 | 2 | 0 | 是 | 否 | 左滾輪：自訂外形無法重做。 |
| barrier-gate | 5 | 1 | 4 | 0 | 0 | 是 | 是 | — |
| block-servo-sweeper | 4 | 1 | 3 | 0 | 0 | 是 | 是 | — |
| compact-claw-car | 13 | 5 | 9 | 0 | 0 | 是 | 否 | 齒輪2：未連到底板。 |
| compact-crab-claw | 5 | 1 | 4 | 0 | 0 | 是 | 是 | — |
| compact-parallel-claw | 9 | 1 | 10 | 0 | 0 | 是 | 是 | — |
| crank-slider-pusher | 4 | 1 | 3 | 0 | 0 | 是 | 是 | — |
| cross-divider-box | 7 | 0 | 6 | 7 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| drawer-cabinet | 15 | 0 | 14 | 15 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| dual-roller-intake | 5 | 1 | 4 | 2 | 0 | 是 | 否 | 左滾輪：自訂外形無法重做。 |
| escapement-gate | 5 | 1 | 3 | 0 | 0 | 是 | 否 | 放行搖臂板：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| finger-organizer | 5 | 0 | 4 | 5 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| flip-transfer | 7 | 1 | 5 | 0 | 0 | 是 | 否 | 翻轉臂板：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| flywheel-hood | 6 | 2 | 3 | 0 | 0 | 是 | 否 | 導板舵臂：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| four-wheel-box-chassis | 8 | 4 | 4 | 0 | 0 | 是 | 是 | — |
| four-wheel-claw-rover | 13 | 5 | 9 | 0 | 0 | 是 | 是 | — |
| gear-turret | 7 | 1 | 8 | 0 | 0 | 是 | 是 | — |
| geared-dual-gripper | 6 | 1 | 5 | 0 | 0 | 是 | 是 | — |
| geared-lift-arm | 5 | 1 | 4 | 0 | 0 | 是 | 是 | — |
| geared-reduction-lift | 6 | 1 | 5 | 0 | 0 | 是 | 是 | — |
| lifting-claw-car | 19 | 6 | 19 | 2 | 0 | 是 | 否 | 左一體夾指：自訂外形無法重做。 |
| linkage-roller-intake | 6 | 2 | 4 | 0 | 0 | 是 | 否 | M2：缺少底板安裝孔或輸出件。 |
| mecanum-chassis | 2 | 0 | 0 | 2 | 0 | 是 | 否 | 前橫板：自訂外形無法重做。 |
| modular-tool-rack | 11 | 0 | 10 | 11 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| napkin-holder | 5 | 0 | 4 | 5 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| panel-drawer-cabinet | 15 | 0 | 14 | 15 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| panel-modular-tool-rack | 10 | 0 | 9 | 10 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| parallel-arm | 8 | 1 | 8 | 0 | 0 | 是 | 是 | — |
| rack-parallel-gripper | 6 | 1 | 6 | 0 | 0 | 是 | 是 | — |
| roller-frame | 5 | 0 | 4 | 0 | 0 | 是 | 否 | 導引背板：缺少固定底板。 |
| scissor-lift | 8 | 1 | 10 | 0 | 0 | 是 | 是 | — |
| slope-front-bin | 5 | 0 | 4 | 5 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| stackable-organizer | 12 | 0 | 11 | 12 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| stackable-workshop | 12 | 0 | 11 | 12 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| swap-tool-arm | 6 | 1 | 5 | 0 | 0 | 是 | 是 | — |
| two-ear-tote | 5 | 0 | 4 | 5 | 0 | 是 | 否 | 自訂1：自訂外形無法重做。 |
| vex-iq-armbot-desktop-3d | 27 | 4 | 25 | 0 | 0 | 是 | 否 | 轉台板：軸接頭固定孔超出板材或留邊不足1 mm，請加大板材或移入軸心。 |
| vex-iq-armbot-sixbar-arm | 7 | 1 | 7 | 0 | 0 | 是 | 是 | — |
| vex-iq-flex-chassis-lift | 6 | 1 | 5 | 0 | 0 | 是 | 是 | — |
| vex-iq-fling-catapult-arm | 4 | 1 | 3 | 0 | 0 | 是 | 是 | — |
| vex-iq-linq-scoop-lift | 4 | 1 | 3 | 0 | 0 | 是 | 是 | — |
| vex-iq-vrex-walking-leg | 4 | 1 | 3 | 0 | 0 | 是 | 是 | — |
| vex-v5-clawbot-3d | 25 | 6 | 24 | 0 | 0 | 是 | 是 | — |
| vex-v5-dual-jaw-claw | 6 | 1 | 7 | 0 | 0 | 是 | 是 | — |

完整描述需讀回相同、沒有自訂零件且沒有未辨識項目。

**完整描述 32 / 47（68.1%）**

**做回相同 23 / 47（48.9%）**

另計組好的夾取車（不列入範例比例），做回相同為是。

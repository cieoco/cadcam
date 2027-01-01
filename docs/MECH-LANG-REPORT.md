# 機構描述語言成績單

由 node tools/mech-report.mjs 產生。零件與關係分別按 parts、relations 計數，馬達另列。自訂只計 custom 零件，未辨識按 unknown 筆數計。讀回比對以名稱和分組取代內部編號。

| 範例 | 零件 | 馬達 | 關係 | 自訂 | 未辨識 | 讀回相同 | 未完整原因 |
|---|---:|---:|---:|---:|---:|:---:|---|
| amb82-pan-tilt-gimbal | 8 | 2 | 5 | 0 | 0 | 是 | — |
| apriltag-rack-lift | 5 | 1 | 4 | 0 | 0 | 是 | — |
| ball-indexer | 6 | 1 | 4 | 0 | 0 | 是 | — |
| ball-intake-car | 13 | 5 | 8 | 2 | 0 | 是 | 左滾輪（Ø53）、右滾輪（Ø53） 只能列為自訂。 |
| barrier-gate | 5 | 1 | 4 | 0 | 0 | 是 | — |
| block-servo-sweeper | 4 | 1 | 3 | 0 | 0 | 是 | — |
| compact-claw-car | 13 | 5 | 7 | 0 | 0 | 是 | — |
| compact-crab-claw | 5 | 1 | 4 | 0 | 0 | 是 | — |
| compact-parallel-claw | 9 | 1 | 10 | 0 | 0 | 是 | — |
| crank-slider-pusher | 4 | 1 | 3 | 0 | 0 | 是 | — |
| cross-divider-box | 7 | 0 | 6 | 7 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6 只能列為自訂。 |
| drawer-cabinet | 15 | 0 | 14 | 15 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9、自訂10、自訂11、自訂12、自訂13、自訂14 只能列為自訂。 |
| dual-roller-intake | 5 | 1 | 4 | 2 | 0 | 是 | 左滾輪（Ø53）、右滾輪（Ø53） 只能列為自訂。 |
| escapement-gate | 5 | 1 | 3 | 0 | 0 | 是 | — |
| finger-organizer | 5 | 0 | 4 | 5 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4 只能列為自訂。 |
| flip-transfer | 7 | 1 | 5 | 0 | 0 | 是 | — |
| flywheel-hood | 6 | 2 | 3 | 0 | 0 | 是 | — |
| four-wheel-box-chassis | 8 | 4 | 3 | 0 | 0 | 是 | — |
| four-wheel-claw-rover | 13 | 5 | 8 | 0 | 0 | 是 | — |
| gear-turret | 7 | 1 | 7 | 0 | 0 | 是 | — |
| geared-dual-gripper | 6 | 1 | 5 | 0 | 0 | 是 | — |
| geared-lift-arm | 5 | 1 | 4 | 0 | 0 | 是 | — |
| geared-reduction-lift | 6 | 1 | 5 | 0 | 0 | 是 | — |
| lifting-claw-car | 19 | 6 | 17 | 2 | 0 | 是 | 左一體夾指、右一體夾指 只能列為自訂。 |
| linkage-roller-intake | 6 | 2 | 4 | 0 | 0 | 是 | — |
| mecanum-chassis | 2 | 0 | 0 | 2 | 0 | 是 | 前橫板、後橫板 只能列為自訂。 |
| modular-tool-rack | 11 | 0 | 10 | 11 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9、自訂10 只能列為自訂。 |
| napkin-holder | 5 | 0 | 4 | 5 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4 只能列為自訂。 |
| panel-drawer-cabinet | 15 | 0 | 14 | 15 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9、自訂10、自訂11、自訂12、自訂13、自訂14 只能列為自訂。 |
| panel-modular-tool-rack | 10 | 0 | 9 | 10 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9 只能列為自訂。 |
| parallel-arm | 8 | 1 | 8 | 0 | 0 | 是 | — |
| rack-parallel-gripper | 6 | 1 | 6 | 0 | 0 | 是 | — |
| roller-frame | 5 | 0 | 4 | 0 | 0 | 是 | — |
| scissor-lift | 8 | 1 | 10 | 0 | 0 | 是 | — |
| slope-front-bin | 5 | 0 | 4 | 5 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4 只能列為自訂。 |
| stackable-organizer | 12 | 0 | 11 | 12 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9、自訂10、自訂11 只能列為自訂。 |
| stackable-workshop | 12 | 0 | 11 | 12 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4、自訂5、自訂6、自訂7、自訂8、自訂9、自訂10、自訂11 只能列為自訂。 |
| swap-tool-arm | 6 | 1 | 5 | 0 | 0 | 是 | — |
| two-ear-tote | 5 | 0 | 4 | 5 | 0 | 是 | 自訂、自訂1、自訂2、自訂3、自訂4 只能列為自訂。 |
| vex-iq-armbot-desktop-3d | 27 | 4 | 25 | 0 | 0 | 是 | — |
| vex-iq-armbot-sixbar-arm | 7 | 1 | 7 | 0 | 0 | 是 | — |
| vex-iq-flex-chassis-lift | 6 | 1 | 5 | 0 | 0 | 是 | — |
| vex-iq-fling-catapult-arm | 4 | 1 | 3 | 0 | 0 | 是 | — |
| vex-iq-linq-scoop-lift | 4 | 1 | 3 | 0 | 0 | 是 | — |
| vex-iq-vrex-walking-leg | 4 | 1 | 3 | 0 | 0 | 是 | — |
| vex-v5-clawbot-3d | 25 | 6 | 23 | 0 | 0 | 是 | — |
| vex-v5-dual-jaw-claw | 6 | 1 | 7 | 0 | 0 | 是 | — |

完整描述需讀回相同、沒有自訂零件且沒有未辨識項目。

**完整描述 32 / 47（68.1%）**

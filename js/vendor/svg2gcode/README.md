# svg2gcode CAM 核心（副本）

- 來源：https://github.com/cieoco/svg2gcode-project（同一位作者），commit `176c5ab8af53dfae24d1ad5c07f658136476d3b0`。
- 內容：`js/utils.js`、`js/cam/{operations,path-optimizer,validation}.js`，逐位元組相同。
- **不要在這裡改。** 要修請到原專案改，再複製過來，更新上面的 commit 與 `test/cnc-job.mjs` 的雜湊。
- cadcam 自己的部分（排版、偏移、檢查、分刀）在 `js/blocks/cnc-*.js`。

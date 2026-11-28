// 模組逐一積木化（2026-11-28，使用者核可可調尺寸、機架改標準底板）：重新設計的範例不再適用 2026-11 之前的
// 歷史結構基準（零件 ID、整份作品雜湊）。新的組成、接點、動作與逐件鑽孔改由 test/module-blocks.mjs 鎖定；
// c5／c6／motor-part-plans 等固定紀錄改記新設計的值並註明原因。
export const MODULE_REDESIGNS = {
  'parallel-gripper': '兩支機架桿＋自動底板改成一片 14×13 孔標準底板 PGBase（機架），MG995 裝在底板背面',
  'competition-roller-intake': '伺服三點板→22×8 孔標準座板、折線立柱→L 型件、曲柄→三列輸出板、折線擺臂→彎桿（7＋10 孔、90°）；接點不變'
};

// 產生 js/blocks/module-card-data.js：目錄裡每個機構的模組卡，供選機構時先看尺寸。機構改了就重跑：node tools/module-cards.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { inspectModule } from './blocks-agent-api.mjs';
import { FUNCTIONS } from '../js/blocks/my-robot.js';
import { builtinTemplate } from '../js/blocks/builtin-templates.js';
import { prepareMotorParts } from '../js/blocks/project-envelope.js';
import { templateWork } from '../js/blocks/seat-rule.js';
import { cardOf, defaultZone } from '../js/blocks/module-card.js';

export async function catalogueCard(fn, id) {
  await inspectModule({ moduleId: 'scissor-lift', id: 'scissor-lift' });   // 載入內建範本
  const t = builtinTemplate(id); await prepareMotorParts(t); const w = templateWork(t); await prepareMotorParts(w);
  const { tips, ...card } = cardOf(w, undefined, { moduleId: id, zone: defaultZone(fn, ['arm'], id) || 'chassis' }); return card;
}
export const catalogue = FUNCTIONS.flatMap(f => f.modules.map(id => [f.id, id]));
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = []; for (const [fn, id] of catalogue) rows.push(`  '${id}': ${JSON.stringify(await catalogueCard(fn, id))}`);
  writeFileSync(new URL('../js/blocks/module-card-data.js', import.meta.url), `/** 由 tools/module-cards.mjs 產生，不手改。單位 mm、g；座標見 module-card.js。 */\nexport const MODULE_CARDS = Object.freeze({\n${rows.join(',\n')}\n});\n`);
  console.log(`${rows.length} 張模組卡`);
}

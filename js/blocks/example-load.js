/** 只在需要 snapshot 時才載入建構模組或對應的 JSON。 */
import {readExampleIndex} from './example-index.js';

const nativeLoads = new WeakMap(), allLoads = new WeakMap();

function loadNative(examples, lessons) {
  if (!nativeLoads.has(examples)) {
    const pending = Promise.all([import('./unit-start-examples.js'), import('./four-wheel-chassis-example.js')])
      .then(async ([m,chassis]) => {
        await (await import('./design-instance-runtime.js')).loadDesignInstances();
        await m.register(examples, lessons);
        if (!examples.some(e => e.id === chassis.FOUR_WHEEL_CHASSIS_EXAMPLE.id)) examples.unshift(chassis.FOUR_WHEEL_CHASSIS_EXAMPLE);
      }).catch(error => { nativeLoads.delete(examples); throw error; });
    nativeLoads.set(examples,pending);
  }
  return nativeLoads.get(examples);
}

export async function load(examples, lessons, id) {
  if (id && examples.some(e => e.id === id)) return;
  const index = await readExampleIndex();
  if (id) {
    const entry = index.examples?.find(e => e.id === id);
    if (entry) {
      await (await import('./design-instance-runtime.js')).loadDesignInstances();
      return (await import('./json-examples.js')).loadJsonEntry(entry, examples, lessons);
    }
    if (new URL(import.meta.url).protocol === 'file:' || index.native?.some(e => e.id === id)) return loadNative(examples, lessons);
    return;
  }
  // 相容明確要求完整原生範例集的 Node 測試、MCP 與既有呼叫者。
  if (!allLoads.has(examples)) {
    const pending = loadNative(examples, lessons).then(async () => {
      if (index.examples?.length) {
        const {loadJsonEntry} = await import('./json-examples.js');
        await Promise.all(index.examples.map(entry=>loadJsonEntry(entry,examples,lessons)));
      }
    }).catch(error=>{allLoads.delete(examples);throw error;});
    allLoads.set(examples,pending);
  }
  return allLoads.get(examples);
}

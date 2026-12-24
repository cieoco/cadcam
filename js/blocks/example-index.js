/** 範例目錄僅讀取索引，作品檔由選取的入口按需載入。 */
let pending;
export function readExampleIndex(fetchIndex) {
  if (pending) return pending;
  // Node 的 DOM 測試也可能建立 window；本機 file: 模組不進行 HTTP。
  if (!fetchIndex && new URL(import.meta.url).protocol === 'file:') return Promise.resolve({examples:[],native:[]});
  return pending ||= (fetchIndex || fetch)(new URL('../../examples/index.json', import.meta.url), {cache:'no-cache'})
    .then(response => {
      if (!response.ok) throw Error('無法讀取範例目錄');
      return response.json();
    })
    .catch(error => { pending = null; throw error; });
}

export async function listExampleNames(examples) {
  const index = await readExampleIndex();
  const items = [...(index.native || []), ...examples, ...(index.examples || [])];
  return [...new Map(items.map(({id,title,note,catalog,capability,category,task}) =>
    [id,{id,title,note,catalog,capability,...(category?{category}:{}),...(task?{task}:{})}])).values()];
}

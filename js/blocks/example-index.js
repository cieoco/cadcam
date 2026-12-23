/** 範例目錄僅讀取索引，作品檔由選取的入口按需載入。 */
let pending;
export function readExampleIndex() {
  if (typeof window === 'undefined') return Promise.resolve({examples:[],native:[]});
  return pending ||= fetch(new URL('../../examples/index.json', import.meta.url), {cache:'no-cache'})
    .then(response => {
      if (!response.ok) throw Error('無法讀取範例目錄');
      return response.json();
    })
    .catch(error => { pending = null; throw error; });
}

export async function listExampleNames(examples) {
  const index = await readExampleIndex();
  const items = [...(index.native || []), ...examples, ...(index.examples || [])];
  return [...new Map(items.map(({id,title,note,catalog,capability}) =>
    [id,{id,title,note,catalog,capability}])).values()];
}

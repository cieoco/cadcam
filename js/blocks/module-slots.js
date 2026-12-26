/** 作品容量：一個盒子或櫃體的所有板片合計一件；最多 16 件，且總數不超過 64 片。 */
export const SLOT_LIMIT=16,PART_LIMIT=64;
/** 每個模組所屬的件：同組盒板共用一個鍵，其餘各自一件。 */
export function slotKeys(comps,modules){
  const group=new Map();
  for(const c of comps||[])if(c?.moduleId&&c.boxPanel?.rootPart&&!group.has(c.moduleId))group.set(c.moduleId,'box:'+c.boxPanel.rootPart);
  return (modules||[]).map((m,i)=>group.get(m?.id)||'module:'+(m?.id??'#'+i));
}
export const slotCount=(comps,modules)=>new Set(slotKeys(comps,modules)).size;
/** 加入 slots 件、parts 片後是否放得下；放不下回傳原因，放得下回傳空字串。 */
export function slotProblem(work,slots=1,parts=slots){
  const used=slotCount(work.comps,work.modules),total=(work.modules||[]).length;
  if(used+slots>SLOT_LIMIT)return `作品最多 ${SLOT_LIMIT} 件設計（一個盒子或櫃體算一件），目前 ${used} 件，還要加 ${slots} 件。請先移除不需要的設計。`;
  if(total+parts>PART_LIMIT)return `作品最多 ${PART_LIMIT} 片，目前 ${total} 片，還要加 ${parts} 片。請先移除不需要的設計。`;
  return '';
}
/** 讀檔時可保留的模組數：依序保留到件數或片數上限。 */
export function keptModules(comps,modules){
  const seen=new Set(),keys=slotKeys(comps,modules);
  const over=keys.findIndex((k,i)=>{seen.add(k);return seen.size>SLOT_LIMIT||i>=PART_LIMIT;});
  return over<0?modules.length:over;
}

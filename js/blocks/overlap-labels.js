/**
 * blocks / overlap-labels — 重疊選單與孔歸屬的白話名稱。按需載入：選單打開時才算標籤，不占首次載入。
 * 從 overlap-picker.js 移出（nodeLabel 原樣保留並補上馬達座孔），板上的格孔加上板內座標，同名的孔才分得出來。
 */
export function componentLabel(c) {
  const name = c.fusedWith ? '合成夾指' : (c.type === 'pulley' && c.kind === 'sprocket' ? '鏈輪' : ({gear:'齒輪',triangle:'夾指／板件',bar:'連桿',slider:'滑軌'})[c.type]);
  return `整個「${c.name||name}」`;
}

const holesOf = c => [...c.holes || [], ...c.standardBlank?.mountHoles || []];

// 不顯示內部代號
export function nodeLabel(comps,id){
  const own=comps.filter(c=>[c.p1,c.p2,c.p3,...holesOf(c)].some(p=>p?.id===id)),c=own[0],h=c&&holesOf(c).find(h=>h.id===id);
  const name=c=>c?.name||({gear:'齒輪',bar:'連桿',triangle:'板件'})[c?.type]||'零件';
  const at=h&&[h.u,h.v].every(Number.isFinite)?` (${Number(h.u.toFixed(1))}, ${Number(h.v.toFixed(1))})`:'';
  return own.length>1?`${own.map(name).join('／')}共用孔`:`「${name(c)}」${c?.type==='gear'&&h?'固定孔':h?h.v?`的孔${at}`:`第${h.u/8+1}孔`:'端孔'}`;
}

/** 選單項目的標籤：馬達軸心、機架孔、零件孔與整個零件。 */
export function itemLabel(item, comps) {
  if (item.kind === 'component') { const c = comps.find(c => c.id === item.id); return c ? componentLabel(c) : '零件'; }
  if (item.motor) return `${comps.some(c => c.motorType === 'mg995' && [c.p1, c.p2].some(p => p?.id === item.id)) ? '舵機' : '馬達'}軸心（動力／角度）`;
  const hole=comps.find(c=>c.frameHole&&c.p1.id===item.id);
  return hole?`機架孔 · 距基準孔 ${Number(hole.frameHole.u.toFixed(2))} mm${hole.frameHole.centered===false?` · 偏移 ${Number((hole.frameHole.v||0).toFixed(2))} mm`:""}`:nodeLabel(comps,item.id);
}

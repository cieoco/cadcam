/** 輸送架軸組與傳動的組裝狀態：存在作品 params，鍵尾接背板零件編號（liftAxes.Blank1），每組各自一份。
 *  複製時跟一般參數一起改號；鍵尾沒有編號的是舊檔寫法，只屬於作品裡原來那一組。純函式，不碰 DOM。 */
const BASE = /^(?:liftAxes|liftDrive|roller_[a-z]+)$/;
const own = (o, k) => Object.hasOwn(o, k);

// 舊寫法屬於哪一片背板：roller_* 固定是 Blank1；liftAxes 是第一片符合背板尺寸、還沒有自己狀態的板。
function legacyOwner(comps, params) {
  if (own(params, 'roller_count')) return 'Blank1';
  if (!params.liftAxes) return null;
  return comps.find(c => c.standardBlank?.kind === 'plate' && Math.abs(params[c.gParam] - 239) < .01 && Math.abs(params[c.r1Param] - 162) < .01 && !own(params, `liftAxes.${c.id}`))?.id || null;
}

/** 這片背板的狀態（鍵已去掉編號）；沒有裝任何東西回 null。 */
export function liftState(comps, params, guide) {
  const tail = `.${guide}`, entries = Object.entries(params || {});
  let found = entries.filter(([k]) => k.endsWith(tail) && BASE.test(k.slice(0, -tail.length))).map(([k, v]) => [k.slice(0, -tail.length), v]);
  if (!found.length && legacyOwner(comps || [], params || {}) === guide) found = entries.filter(([k]) => BASE.test(k));
  return found.length ? Object.fromEntries(found) : null;
}

/** 有狀態的背板，依零件順序；狀態還在但背板已換掉時也要列出，才能提示並拆下。 */
export function liftGuides(comps, params) {
  const ids = (comps || []).map(c => c.id).filter(id => liftState(comps, params, id));
  const old = legacyOwner(comps || [], params || {});
  if (old && !ids.includes(old)) ids.push(old);
  return ids;
}

/** 直接改寫 params；同時把舊寫法換成跟著背板的寫法。mask 為 0 表示全部拆下。 */
export function setLiftState(comps, params, guide, mask, stage) {
  if (params.liftAxes && legacyOwner(comps, params) === guide) { delete params.liftAxes; delete params.liftDrive; }
  if (mask) { params[`liftAxes.${guide}`] = mask; params[`liftDrive.${guide}`] = stage; }
  else { delete params[`liftAxes.${guide}`]; delete params[`liftDrive.${guide}`]; }
}

/** 這些零件帶走的狀態，一律用跟著背板的寫法；存成組合積木時使用。 */
export function liftParams(comps, params, parts) {
  return Object.fromEntries(parts.flatMap(c => Object.entries(liftState(comps, params, c.id) || {}).map(([k, v]) => [`${k}.${c.id}`, v])));
}

/** 刪除背板時一起清掉它的狀態，不動其他組。 */
export function dropLiftState(comps, params, id) {
  if (!liftState(comps, params, id)) return;
  const scoped = Object.keys(params).filter(k => k.endsWith(`.${id}`) && BASE.test(k.slice(0, -id.length - 1)));
  for (const k of scoped.length ? scoped : Object.keys(params).filter(k => BASE.test(k))) delete params[k];
}

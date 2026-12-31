/** 單一模組的編譯與求解快取（速度包 S1）：內容沒變就沿用上次的結果，數學一行不改。純資料，無 DOM。
 *  換了一個模組時，其他模組不必重算；沿馬達行程走時，沒接那顆馬達的模組也只算一次。 */
const LIMIT = 160, compiled = new Map(), solved = new WeakMap(), stats = { compileHit: 0, compileMiss: 0, solveHit: 0, solveMiss: 0 };
let on = true;
export const unitCacheStats = () => ({ ...stats });
/** 測試用：關掉快取，好和開著時逐一比對。 */
export function setUnitCache(value) { on = !!value; compiled.clear(); owners.clear(); }
const remember = (map, key, value, limit) => { if (map.size >= limit) map.delete(map.keys().next().value); map.set(key, value); return value; };
const recall = (map, key) => { const v = map.get(key); if (v !== undefined) { map.delete(key); map.set(key, v); } return v; };

/** 只有零件提到的名稱，或由零件編號衍生的名稱，才會影響這個模組；其他模組的參數不列入比對。 */
const owners = new Map();
function ownParams(text, comps, params) {
  const o = recall(owners, text) || remember(owners, text, { words: new Set(text.match(/"(?:[^"\\]|\\.)*"/g)), ids: comps.map(c => c?.id).filter(Boolean), known: new Map() }, LIMIT), out = [];
  for (const k of Object.keys(params)) { let own = o.known.get(k); if (own === undefined) o.known.set(k, own = /^ext/i.test(k) || o.words.has(JSON.stringify(k)) || o.ids.some(id => k.includes(id))); if (own) out.push([k, params[k]]); }
  return out;
}
/** live：畫面正在用的作品。求解器會直接讀零件物件，拖曳中零件原地改變，所以不能給快取的副本。 */
export function cachedCompile(comps, topo, compile, { live = false, mark = null } = {}) {
  const base = topo?.params || {};
  if (!on || live) return compile(comps, { ...topo, params: { ...base } }, new Set());
  const { params: _p, ...rest } = topo || {}, text = JSON.stringify(comps), key = text + '\n' + JSON.stringify([rest, ownParams(text, comps, base)]);
  let hit = recall(compiled, key);
  if (hit) stats.compileHit++;
  else {
    stats.compileMiss++;
    // 編譯結果會引用零件物件；存自己的副本，外面之後改零件不會弄髒快取。
    const own = { ...topo, params: { ...base } }, made = compile(structuredClone(comps), own, new Set()), extra = {};
    for (const k of Object.keys(made.params || {})) if (!Object.is(made.params[k], base[k])) extra[k] = made.params[k];
    hit = remember(compiled, key, { made, extra, joint: own.bodyJoint, answers: new Map() }, LIMIT);
  }
  // 外層與參數每次給新的一份，呼叫端改參數不會弄髒快取；求解答案共用。
  const out = { ...hit.made, params: { ...base, ...hit.extra } };
  if (mark && hit.joint !== undefined) mark.bodyJoint = hit.joint;   // 編譯器會在作品設定留下的記號，照舊補上
  solved.set(out, hit.answers);
  return out;
}

/** 這個模組求解時可能用到的點：標準板上沒接東西的格孔由板子位置推得，不必當種子。 */
const seeds = new WeakMap();
export function seedIds(unit) {
  let ids = seeds.get(unit); if (ids) return ids;
  const found = new Set(), walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (typeof v.id === 'string') found.add(v.id); for (const k in v) if (typeof v[k] === 'object') walk(v[k]); } };
  walk(unit._wizard_data); walk(unit.steps); walk(unit._syringes?.comps);
  for (const g of unit._passiveLocalHoles || []) for (const h of g.holes) found.delete(h.id);
  seeds.set(unit, ids = [...found]); return ids;
}

/** 求解：記下這次真的讀了哪幾顆馬達的角度，其他馬達怎麼轉都沿用同一個答案。 */
export function cachedSolve(unit, params, solve) {
  const answers = on ? solved.get(unit) : null;
  if (!answers || !params) return solve(unit, params);
  const { motorAngles, _prevPoints: prev, ...rest } = params, angles = motorAngles && typeof motorAngles === 'object' ? motorAngles : null;
  // 問題＝其他參數＋種子點＋它讀過的馬達角度；第一次讀到新的馬達就整批重來。
  answers.motors ||= [];
  const ask = () => { let at = prev ? '1' : '0'; if (prev) for (const id in prev) at += '|' + id + ',' + prev[id].x + ',' + prev[id].y; return JSON.stringify([rest, !!angles, angles && answers.motors.map(k => angles[k] ?? null)]) + at; };
  const key = answers.size ? ask() : '', hit = key && recall(answers, key);
  if (hit) { stats.solveHit++; return hit; }
  stats.solveMiss++;
  const read = new Set(answers.motors), note = k => { if (typeof k === 'string') read.add(k); };
  const watched = angles && new Proxy(angles, { get: (t, k) => { note(k); return t[k]; }, has: (t, k) => { note(k); return k in t; }, getOwnPropertyDescriptor: (t, k) => { note(k); return Reflect.getOwnPropertyDescriptor(t, k); }, ownKeys: t => { Object.keys(t).forEach(note); return Reflect.ownKeys(t); } });
  const sol = solve(unit, angles ? { ...params, motorAngles: watched } : params);
  if (read.size > answers.motors.length) { answers.clear(); answers.motors = [...read]; }
  return remember(answers, ask(), sol, LIMIT * 4);
}

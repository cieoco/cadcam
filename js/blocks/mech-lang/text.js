const kinds = { plate:'板', bar:'桿', gear:'齒輪', rack:'齒條', slide:'滑軌', wheel:'輪子', syringe:'針筒', custom:'自訂' };
const verbs = { pivot:'轉軸在', fixed:'鎖在', slide:'滑在', mesh:'咬合', push:'推動' };
const methods = { 'shared-holes':'共孔', pin:'插銷', 'tab-nut':'榫槽', screw:'螺絲', face:'面貼合', axle:'輪軸' };
const key = (table, word) => Object.keys(table).find(k => table[k] === word);

// 單一空格維持可讀，連續空格用跳脫保留。
const quote = s => JSON.stringify(s).replace(/ {2,}/g, spaces => '\\u0020'.repeat(spaces.length));
const label = s => /[\s()"\\#]|^M\d+$|^【|^自訂項$|^？$/.test(s) ? quote(s) : s;
const hole = at => at == null ? '' : '(' + at + ')';

export function format(model) {
  return formatRows(model).map(row => row.text).join('\n');
}

export function formatRows({ parts, motors, relations, unknown }) {
  const names = new Map(parts.map(p => [p.id, label(p.name)]));
  const ref = id => {
    if (!names.has(id)) throw new Error('找不到零件 ' + id);
    return names.get(id);
  };
  const lines = [], groups = new Map();
  let last;
  for (const p of parts) {
    if (last !== p.group) {
      last = p.group;
      if (last != null && !groups.has(last)) {
        const title = p.name.replace(/[【】\s]/g, '') || kinds[p.kind];
        let heading = title + '組';
        for (let i = 2; heading === '未分組' || [...groups.values()].includes(heading); i++) heading = title + '組' + i;
        groups.set(last, heading);
      }
      lines.push({ text: '【' + (groups.get(last) ?? '未分組') + '】' });
    }
    const size = 'cols' in p || 'rows' in p ? (p.cols ?? '?') + '×' + (p.rows ?? '?') :
      'holes' in p ? (p.holes ?? '?') + '孔' : 'teeth' in p ? (p.teeth ?? '?') + '齒' : '';
    lines.push({ text: [ref(p.id), kinds[p.kind], size].filter(Boolean).join(' '), parts: [p.id] });
  }
  for (const m of motors) {
    const words = [m.id, m.type === 'mg995' ? '舵機' : '馬達 ' + (m.type === 'tt' ? 'TT' : m.type ?? '自訂')];
    if (m.range) words.push(m.range.join('~') + '度');
    if (m.on) words.push('裝在', ref(m.on.part) + hole(m.on.at));
    if (m.drives != null) words.push('帶動', ref(m.drives));
    lines.push({ text: words.join(' '), parts: [m.id, m.on?.part, m.drives].filter(id => id != null) });
  }
  for (const r of relations) {
    const method = r.kind === 'fixed' && r.by === 'axle' ? 'screw' : r.by;
    const verb = (methods[method] ?? '') + verbs[r.kind];
    const empty = r.at && r.at.a == null && r.at.b == null;
    lines.push({ text: [ref(r.a) + hole(r.at?.a), verb, ref(r.b) + (empty ? '(?)' : hole(r.at?.b))].join(' '), parts: [r.a, r.b] });
  }
  for (const u of unknown) lines.push({ text: '自訂項 ' + (names.get(u.id) ?? '？') + ' ' + quote(u.why), parts: [u.id] });
  return lines;
}

function fail(reason) { throw new Error(reason); }

function position(token) {
  if (!token || token === '(?)') return null;
  const values = token.slice(1,-1).split(',');
  if (values.length === 1 && /^[1-9]\d*$/.test(values[0])) return Number(values[0]);
  if (values.length === 2) {
    if (values.every(v => /^-?\d+$/.test(v))) return values.map(Number);
    if (values.every(v => /^-?\d+(?:\.\d+)?mm$/.test(v))) return values;
  }
  fail('孔位錯誤 ' + token);
}

export function parse(text) {
  const parts = [], motors = [], relations = [], unknown = [];
  const ids = new Map();
  let line = 0, group = null;
  try {
    for (const raw of text.split(/\r?\n/)) {
      line++;
      const s = raw.trim().replace(/ +/g, ' ');
      if (!s || s.startsWith('#')) continue;
      if (/^【[^【】]+】$/.test(s)) {
        group = s === '【未分組】' ? null : s.slice(1,-1);
        continue;
      }
      const tokens = s.match(/"(?:\\.|[^"\\])*"|\([^()]*\)|[^\s"()]+|\S/g);
      const take = () => {
        const t = tokens.shift();
        if (!t) fail('句子不完整');
        return t.startsWith('"') ? JSON.parse(t) : t;
      };
      const lookup = name => ids.get(name) ?? fail('找不到零件 ' + name);
      const at = () => tokens[0]?.startsWith('(') ? tokens.shift() : undefined;
      const first = tokens[0], name = take();
      const kind = key(kinds, tokens[0]);
      if (first === '自訂項') {
        const missing = tokens[0] === '？';
        const target = take();
        unknown.push({ id:missing ? 'U' + unknown.length : lookup(target), why:take() });
      } else if (kind) {
        tokens.shift();
        if (!name || ids.has(name)) fail('零件名稱空白或重複 ' + name);
        const id = 'P' + (parts.length + 1);
        ids.set(name,id);
        const p = { id, name, kind };
        if (tokens.length) {
          const size = take();
          const count = v => v === '?' ? undefined : /^[1-9]\d*$/.test(v) ? Number(v) : fail('尺寸錯誤 ' + size);
          if (kind === 'plate' && size.split('×').length === 2) [p.cols,p.rows] = size.split('×').map(count);
          else if (kind === 'bar' && size.endsWith('孔')) p.holes = count(size.slice(0,-1));
          else if (kind === 'gear' && size.endsWith('齒')) p.teeth = count(size.slice(0,-1));
          else fail('尺寸錯誤 ' + size);
        }
        parts.push({ ...p, group });
      } else if (/^M\d+$/.test(first)) {
        if (motors.some(m => m.id === name)) fail('馬達重複 ' + name);
        const power = take();
        const type = power === '舵機' ? 'mg995' : power === '馬達' ? take() : fail('不認得 ' + power);
        const m = { id:name, type:type === 'TT' ? 'tt' : type === '自訂' ? null : type, range:null, on:null, drives:null };
        if (/^-?\d+(?:\.\d+)?~-?\d+(?:\.\d+)?度$/.test(tokens[0])) m.range = take().slice(0,-1).split('~').map(Number);
        if (tokens[0] === '裝在') {
          tokens.shift();
          m.on = { part:lookup(take()), at:position(at()) };
        }
        if (tokens[0] === '帶動') {
          tokens.shift();
          m.drives = lookup(take());
        }
        motors.push(m);
      } else {
        const a = lookup(name), left = at(), word = take();
        const by = Object.keys(methods).find(k => word.startsWith(methods[k]));
        const action = key(verbs, by ? word.slice(methods[by].length) : word);
        if (!action || (by && !['fixed','pivot'].includes(action))) fail('不認得 ' + word);
        const b = lookup(take()), right = at();
        const r = { kind:action, a, b };
        if (left || right) r.at = { a:position(left), b:position(right) };
        if (by) r.by = by;
        relations.push(r);
      }
      if (tokens.length) fail('不認得 ' + tokens.join(' '));
    }
    return { ok:true, model:{ parts, motors, relations, unknown } };
  } catch (e) {
    return { ok:false, line, reason:e.message };
  }
}

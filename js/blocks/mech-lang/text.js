const specs = {
  angle:'朝', width:'寬', rear:'後伸', thickness:'厚', lift:'抬高', armWidth:'臂寬', module:'模數',
  couplerDiameter:'聯軸徑',couplerLength:'聯軸長',flangePitch:'法蘭孔距',
  diameter:'輪徑', wheelWidth:'輪寬',
  length:'長', height:'身高', slotLength:'槽長', slotWidth:'槽寬', offset:'槽偏', margin:'留邊',
  carriage:'滑塊', inset:'退距', turn:'轉', rotation:'轉向', sets:'榫槽', spacer:'隔柱', along:'沿邊', bracketAngle:'夾角'
};
const flags = { flipped:'翻面', opposite:'反側', front:'正面', vertical:'直立', follow:'隨板', reversed:'反向',
  bracket:'角碼', fit:'靠邊', peer:'同接' };
const suffix = k => ['angle','turn','rotation','bracketAngle'].includes(k) ? '度' : k === 'sets' ? '組' : '';
const degrees=n=>Number(n.toFixed(1));
function details(p) {
  const words = [];
  if (p.kind==='chain') words.push(p.links+'節');
  if (p.arms) words.push('折臂'+p.arms.map((a,i)=>a.holes+'孔'+(i?degrees(a.angleDeg)+'度':'')).join('/'));
  if (p.legs) words.push('L形'+p.legs.join('×'));
  for (const [k,v] of Object.entries(specs)) if (k!=='bracketAngle' && p[k] != null) words.push(v+(suffix(k)==='度'?degrees(p[k]):p[k])+suffix(k));
  for (const [k,v] of Object.entries(flags)) if (p[k]) {
    words.push(v);
    if (k==='bracket' && p.bracketAngle!=null && p.bracketAngle!==90) words.push('夾角'+p.bracketAngle+'度');
  }
  if (p.faces) words.push('貼'+p.faces.join('到'));
  if (p.shift) words.push('偏移'+p.shift.join(','));
  for (const [kind,a,b,d] of p.constraints||[]) words.push(kind+a+'到'+b+'距'+d);
  if (p.anchors) words.push('定位'+p.anchors.map(hole).join(''));
  for (const pair of p.pairs || []) words.push('對孔'+pair.map(hole).join(''));
  return words;
}
function readDetails(p,tokens,at,allowed) {
  while (tokens.length) {
    const t=tokens.shift(), flag=key(flags,t);
    const k=Object.keys(specs).find(k=>t.startsWith(specs[k]) && t.endsWith(suffix(k)) &&
      /^-?\d+(?:\.\d+)?$/.test(t.slice(specs[k].length,t.length-suffix(k).length)));
    const bad=()=>fail('不認得 '+t);
    const put=(field,value)=>{
      if (!allowed.includes(field) || field in p || (typeof value==='number' && !Number.isFinite(value))) bad();
      p[field]=value;
    };
    if (k) put(k,Number(t.slice(specs[k].length,t.length-suffix(k).length)));
    else if (flag) put(flag,true);
    else if (/^折臂\d+孔(?:\/\d+孔\d+(?:\.\d+)?度){1,2}$/.test(t))
      put('arms',t.slice(2).split('/').map(s=>({holes:parseInt(s),angleDeg:parseFloat(s.split('孔')[1])||0})));
    else if (/^L形\d+×\d+$/.test(t)) put('legs',t.slice(2).split('×').map(Number));
    else if (/^貼[上下左右前後]面到[上下左右前後]面$/.test(t)) put('faces',t.slice(1).split('到'));
    else if (/^偏移-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(t)) put('shift',t.slice(2).split(',').map(Number));
    else if (allowed.includes('constraints') && /^(貼合|齊邊|置中)/.test(t)) {
      const m=t.match(/^(貼合|齊邊|置中)([上下左右前後]{1,2})到([上下左右前後]{1,2})距(-?\d+(?:\.\d+)?)$/);
      if (!m || !Number.isFinite(+m[4])) bad();
      (p.constraints??=[]).push([m[1],m[2],m[3],+m[4]]);
    } else if (t==='定位') {
      const anchors=[];
      while(tokens[0]?.startsWith('(')) anchors.push(position(at()) ?? bad());
      put('anchors',anchors.length?anchors:bad());
    } else if (t==='對孔' && allowed.includes('pairs')) (p.pairs??=[]).push([position(at())??bad(),position(at())??bad()]);
    else bad();
  }
}
import {axleMotors} from '../axle-set.js';
const kinds = { plate:'板', bar:'桿', gear:'齒輪', sprocket:'鏈輪', rack:'齒條', slide:'滑軌', wheel:'輪子', roller:'滾輪', syringe:'針筒', custom:'自訂' };
const verbs = { pivot:'轉軸在', fixed:'鎖在', slide:'滑在', mesh:'咬合', chain:'鏈條接', push:'推動' };
const methods = { 'shared-holes':'共孔', pin:'插銷', 'tab-nut':'榫槽', screw:'螺絲', face:'面貼合', axle:'輪軸' };
const key = (table, word) => Object.keys(table).find(k => table[k] === word);

// 單一空格維持可讀，連續空格用跳脫保留。
const quote = s => JSON.stringify(s).replace(/ {2,}/g, spaces => '\\u0020'.repeat(spaces.length));
const label = s => /[\s()"\\#]|^M\d+$|^【|^自訂項$|^？$/.test(s) ? quote(s) : s;

export function needText({kind,a,b,limit}) {
  if (kind === '舉起') return `需求 舉起 ${limit} g`;
  const who = a ? label(a) + (b ? ' 和 ' + label(b) : '') : '整體';
  const op = ['張開','移動'].includes(kind) ? '至少' : '至多';
  return `需求 ${who} ${kind}` + (kind === '保持方向' ? '' : ` ${op} ${limit} mm`);
}

function readNeed(tokens,take,lookup) {
  const expect = word => { if (take() !== word) fail('需求應寫「' + word + '」'); };
  const amount = unit => {
    const s = take();
    if (!/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/.test(s) || !Number.isFinite(+s)) fail('需求數字無效 ' + s);
    expect(unit);
    return +s;
  };
  if (tokens[0] === '舉起' && tokens.length === 3) {
    take();
    return {kind:'舉起',limit:amount('g')};
  }
  const a = take();
  if (a === '整體' && ['長','寬','高'].includes(tokens[0])) {
    const kind = take();
    expect('至多');
    return {kind,limit:amount('mm')};
  }
  lookup(a);
  const action = take();
  if (action === '保持方向') return {kind:action,a};
  if (action === '移動') {
    expect('至少');
    return {kind:action,a,limit:amount('mm')};
  }
  if (action !== '和') fail('不認得需求 ' + action);
  const b = take(), kind = take();
  lookup(b);
  if (a === b || !['張開','閉合'].includes(kind)) fail('無效的雙件需求 ' + kind);
  expect(kind === '張開' ? '至少' : '至多');
  return {kind,a,b,limit:amount('mm')};
}
const hole = at => at == null ? '' : '(' + at + ')';

export function format(model) {
  return formatRows(model).map(row => row.text).join('\n');
}

export function formatRows({ parts, motors, relations, unknown, needs = [] }) {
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
    lines.push({ text: [ref(p.id), kinds[p.kind], size, ...details(p)].filter(Boolean).join(' '), parts: [p.id] });
  }
  for (const m of motors) {
    const words = [m.id, m.type === 'mg995' ? '舵機' : '馬達 ' + (m.type === 'tt' ? 'TT' : axleMotors[m.type]?.name ?? m.type ?? '自訂')];
    if (m.range) words.push(m.range.map(degrees).join('~') + '度');
    if (m.on) words.push('裝在', ref(m.on.part) + hole(m.on.at));
    if (m.farOn) words.push(ref(m.farOn.part) + hole(m.farOn.at));
    if (m.drives != null) words.push(m.coupled?'聯軸器帶動':'帶動', ref(m.drives)+hole(m.output));
    lines.push({ text: [...words,...details(m)].join(' '), parts: [m.id, m.on?.part, m.farOn?.part, m.drives].filter(id => id != null) });
  }
  for (const r of relations) {
    if(r.kind==='longAxle'){
      lines.push({text:[ref(r.a),'長軸穿過',ref(r.b)+hole(r.near),ref(r.farPart)+hole(r.far),...details(r),r.hub?'法蘭座':''].filter(Boolean).join(' '),parts:[r.a,r.b,r.farPart]});
      continue;
    }
    const method = r.kind === 'fixed' && r.by === 'axle' ? 'screw' : r.by;
    const verb = (methods[method] ?? '') + verbs[r.kind];
    const empty = r.at && r.at.a == null && r.at.b == null;
    lines.push({ text: [ref(r.a) + hole(r.at?.a), verb, ref(r.b) + (empty ? '(?)' : hole(r.at?.b)), ...details(r)].join(' '), parts: [r.a, r.b] });
  }
  for (const u of unknown) lines.push({ text: '自訂項 ' + (names.get(u.id) ?? '？') + ' ' + quote(u.why), parts: [u.id] });
  const ids = new Map(parts.map(p => [p.name,p.id]));
  for (const n of needs) lines.push({text:needText(n),parts:[n.a,n.b].filter(Boolean).map(a=>ids.get(a))});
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
  const parts = [], motors = [], relations = [], unknown = [], needs = [];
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
      if (first === '需求' && (['舉起','整體'].includes(tokens[0]) ||
          ['和','保持方向','移動'].includes(tokens[1]))) {
        needs.push(readNeed(tokens,take,lookup));
      } else if (first === '自訂項') {
        const missing = tokens[0] === '？';
        const target = take();
        unknown.push({ id:missing ? 'U' + unknown.length : lookup(target), why:take() });
      } else if (kind) {
        tokens.shift();
        if (!name || ids.has(name)) fail('零件名稱空白或重複 ' + name);
        const id = 'P' + (parts.length + 1);
        ids.set(name,id);
        const p = { id, name, kind };
        if (/^[?\d]/.test(tokens[0])) {
          const size = take();
          const count = v => v === '?' ? undefined : /^[1-9]\d*$/.test(v) ? Number(v) : fail('尺寸錯誤 ' + size);
          if (kind === 'plate' && size.split('×').length === 2) [p.cols,p.rows] = size.split('×').map(count);
          else if (kind === 'bar' && size.endsWith('孔')) p.holes = count(size.slice(0,-1));
          else if (['gear','sprocket'].includes(kind) && size.endsWith('齒')) p.teeth = count(size.slice(0,-1));
          else fail('尺寸錯誤 ' + size);
        }
        const options={
          roller:['diameter','length'], wheel:['diameter','wheelWidth'],
          plate:['arms','legs','armWidth','flipped'],bar:['rear'],gear:['module'],
          rack:['length','height','slotLength','slotWidth','offset','margin','opposite'],
          slide:['length','carriage','inset'],custom:['flipped']
        };
        readDetails(p,tokens,at,['angle','width','thickness','lift',...options[kind]||[]]);
        if ([p.arms,p.legs,p.cols].filter(Boolean).length>1) fail('板件外形重複');
        parts.push({ ...p, group });
      } else if (/^M\d+$/.test(first)) {
        if (motors.some(m => m.id === name)) fail('馬達重複 ' + name);
        const power = take();
        const type = power === '舵機' ? 'mg995' : power === '馬達' ? take() : fail('不認得 ' + power);
        const m = { id:name, type:type==='JGA25'?'jga25':type==='蝸輪'?'jgy370':type === 'TT' ? 'tt' : type === '自訂' ? null : type, range:null, on:null, drives:null };
        if (/^-?\d+(?:\.\d+)?~-?\d+(?:\.\d+)?度$/.test(tokens[0])) m.range = take().slice(0,-1).split('~').map(Number);
        if (tokens[0] === '裝在') {
          tokens.shift();
          m.on = { part:lookup(take()), at:position(at()) };
          if (tokens[2] === '聯軸器帶動' && tokens[1]?.startsWith('('))
            m.farOn = { part:lookup(take()), at:position(at()) };
        }
        if (tokens[0] === '聯軸器帶動') m.coupled=true;
        if (m.coupled || tokens[0] === '帶動') {
          tokens.shift();
          m.drives = lookup(take());
          if (tokens[0]?.startsWith('(')) m.output=position(at())??fail('缺少輸出孔位');
        }
        readDetails(m,tokens,at,['turn','front','vertical','follow','reversed']);
        if (m.follow && m.vertical) fail('馬達方向重複');
        motors.push(m);
      } else {
        const a = lookup(name), left = at(), word = take();
        if(word==='長軸穿過'){
          const b=lookup(take()),near=position(at()),farPart=lookup(take()),far=position(at());
          const hub=tokens.at(-1)==='法蘭座';
          if(hub)tokens.pop();
          if(left||![near,far].every(v=>Array.isArray(v)&&v.length===2))fail('長軸需兩片側板的孔位');
          const r={kind:'longAxle',a,b,near,farPart,far,hub};
          readDetails(r,tokens,at,hub?['couplerDiameter','couplerLength','flangePitch']:['couplerDiameter','couplerLength']);
          relations.push(r);
          continue;
        }
        const by = Object.keys(methods).find(k => word.startsWith(methods[k]));
        const action = key(verbs, by ? word.slice(methods[by].length) : word);
        if (!action || (by && !['fixed','pivot'].includes(action))) fail('不認得 ' + word);
        const b = lookup(take()), right = at();
        const r = { kind:action, a, b };
        if (action==='chain') {
          const size=take();
          if (left || right || tokens.length || !/^[1-9]\d*節$/.test(size)) fail('鏈條接兩顆鏈輪，請填正偶數節');
          r.links=Number(size.slice(0,-1));
        }
        if (left || right) r.at = { a:position(left), b:position(right) };
        if (by) r.by = by;
        readDetails(r,tokens,at,['rotation','sets','spacer','along','faces','shift','anchors','pairs','constraints','bracket','fit','peer','bracketAngle']);
        if (r.bracketAngle!==undefined) {
          if (!Number.isInteger(r.bracketAngle)||r.bracketAngle<30||r.bracketAngle>150) fail('夾角須為 30～150 度整數');
          if (!r.bracket || by!=='screw') fail('夾角請搭配螺絲鎖在與角碼');
          if (r.bracketAngle===90) delete r.bracketAngle;
        }
        relations.push(r);
      }
      if (tokens.length) fail('不認得 ' + tokens.join(' '));
    }
    return { ok:true, model:{ parts, motors, relations, unknown, ...(needs.length ? {needs} : {}) } };
  } catch (e) {
    return { ok:false, line, reason:e.message };
  }
}

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { exampleWorks } from '../test/_mech-works.mjs';
import { FUNCTIONS } from '../js/blocks/my-robot.js';
import { describe } from '../js/blocks/mech-lang/read.js';
import { parse } from '../js/blocks/mech-lang/text.js';
import { build } from '../js/blocks/mech-lang/build.js';
import { verify } from '../js/blocks/mech-lang/verify.js';

// 每條邊從兩端各記一次。齒比從所在端看，交換宣告順序不影響結果。
function graph({parts,motors,relations}) {
  const nodes = parts.map(p=>({kind:p.kind, edges:new Map()}));
  const index = new Map(parts.map((p,i)=>[p.id,i]));
  function link(a,b,forward,back=forward) {
    if (a==null || b==null) return;
    for (const [i,j,label] of [[a,b,forward],[b,a,back]]) {
      const edges = nodes[i].edges;
      if (!edges.has(j)) edges.set(j,[]);
      edges.get(j).push(label);
    }
  }
  const gcd = (a,b)=>b ? gcd(b,a%b) : a;
  for (const r of relations) {
    const a = index.get(r.a), b = index.get(r.b);
    const x = parts[a]?.teeth, y = parts[b]?.teeth;
    if (r.kind==='mesh' && x && y) {
      const d = gcd(x,y);
      link(a,b,'mesh:'+x/d+'/'+y/d,'mesh:'+y/d+'/'+x/d);
    } else if (['push','slide'].includes(r.kind)) {
      link(a,b,r.kind+'>',r.kind+'<');
    } else link(a,b,r.kind);
  }
  for (const m of motors) {
    const i = nodes.push({kind:'motor:'+m.type,edges:new Map()})-1;
    link(i,index.get(m.on?.part),'mount');
    link(i,index.get(m.drives),'drive');
  }
  for (const n of nodes) {
    const neighbors = [];
    for (const [j,labels] of n.edges) {
      const edge = labels.sort().join(',');
      n.edges.set(j,edge);
      neighbors.push([edge,nodes[j].kind]);
    }
    n.key = JSON.stringify([n.kind,neighbors.sort()]);
  }
  return nodes;
}

// 鄰居特徵只用來縮小候選，仍要找到保留全部邊的一對一配對。
function sameGraph(a,b) {
  if (a.length!==b.length) return false;
  const choices = a.map(n=>b.filter(m=>n.key===m.key));
  if (choices.some(list=>!list.length)) return false;
  const order = a.map((_,i)=>i).sort((i,j)=>choices[i].length-choices[j].length);
  const pairs = new Map(), used = new Set();
  function match(k) {
    if (k===order.length) return true;
    const i = order[k];
    for (const m of choices[i]) {
      if (used.has(m)) continue;
      const j = b.indexOf(m);
      pairs.set(i,j);
      used.add(m);
      if ([...pairs].every(([u,v])=>a[i].edges.get(u)===m.edges.get(v)) && match(k+1)) return true;
      pairs.delete(i);
      used.delete(m);
    }
    return false;
  }
  return match(0);
}

const roleOf = id=>FUNCTIONS.find(f=>f.modules.includes(id))?.label;   // 沒有歸類的範例一律算同功能，寧可多擋
const known = [...exampleWorks()].map(([name,work])=>({name,role:roleOf(name),nodes:graph(describe(work))}));
const files = (await readdir('library',{withFileTypes:true}))
  .filter(f=>f.isFile() && f.name.endsWith('.mech.txt')).map(f=>f.name).sort();
const lines = ['# 機構範例庫','',
  '由 `node tools/mech-library.mjs` 產生。比對既有 '+known.length+' 個範例與本批已入庫作品。第 1、3、5、6 關須通過，第 2、4 關可未確認，任何一關不通過都不入庫。','',
  '第六關列出需求與量測。行程取樣和力矩估算不能保證實物表現。',''];
const clean = s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('|','&#124;').replace(/\s+/g,' ');
const state = {pass:'通過',fail:'不通過',unknown:'未確認'};
const library = [];
let accepted = 0;
for (const file of files) {
  const meta = {}, errors = [];
  let rows = [], nodes;
  try {
    const source = await readFile('library/'+file,'utf8');
    for (const line of source.split(/\r?\n/)) {
      if (!line.trim()) continue;
      if (!line.trimStart().startsWith('#')) break;
      const field = line.trim().match(/^#\s+(名稱|功能|原理|難度|老師|來源|看到|推測|可調參數)\s+(.+)$/);
      if (field) meta[field[1]] = [meta[field[1]],field[2]].filter(Boolean).join('、');
    }
    for (const key of ['名稱','功能','原理','難度','來源']) if (!meta[key]) errors.push('缺少'+key);
    if (meta.難度 && !/^[123]$/.test(meta.難度)) errors.push('難度須為 1–3');
    if (meta.功能 && !FUNCTIONS.some(f=>f.label===meta.功能)) errors.push('找不到機器人功能 '+meta.功能);
    const parsed = parse(source);
    if (!parsed.ok) throw Error('第 '+parsed.line+' 行：'+parsed.reason);
    const {model} = parsed;
    if (!model.needs?.length) errors.push('缺少需求');
    nodes = graph(model);
    const alike = known.filter(item=>sameGraph(nodes,item.nodes)), duplicate = alike.find(item=>!item.role || item.role===meta.功能);
    if (duplicate) errors.push('結構重複：'+duplicate.name);
    else if (alike.length) meta.同原理 = alike.map(item=>item.name+'（'+item.role+'）').join('、');
    const built = await build(model);
    if (!built.ok) throw Error('無法建造 '+(built.part || '')+'：'+built.reason);
    rows = await verify(built.work,{model,needs:model.needs});
  } catch (e) {
    errors.push(e.message);
  }
  lines.push('## '+clean(meta.名稱 || file),'','[文字檔](../library/'+encodeURIComponent(file)+') · '+clean(meta.老師 || '待老師確認'),'');
  for (const key of ['功能','原理','難度','來源','看到','推測','可調參數','同原理']) {
    if (key==='同原理' && !meta[key]) continue;
    lines.push('- '+key+'　'+clean(meta[key] || '未提供'));
  }
  lines.push('','| 關卡 | 結果 | 說明與量測 |','|---|---|---|');
  for (let i=1;i<=6;i++) {
    const row = rows.find(r=>r.gate===i);
    const status = row?.state || 'unknown';
    if (status!=='pass' && !(status==='unknown' && [2,4].includes(i))) errors.push('第 '+i+' 關'+(state[status] || '異常'));
    lines.push('| '+i+' '+clean(row?.name || '')+' | '+(state[status] || '異常')+' | '+clean(row?.text || '未執行')+' |');
  }
  if (!errors.length) {
    accepted++;
    if (meta.老師 === '可以教') library.push({
      file, name: meta.名稱, fn: FUNCTIONS.find(f=>f.label===meta.功能).id,
      principle: meta.原理, level: Number(meta.難度)
    });
    known.push({name:file,role:meta.功能,nodes});
  }
  lines.push('',errors.length?'**未入庫**　'+clean(errors.join('；')):'**入庫**','');
}
const summary = '入庫 '+accepted+' / '+files.length+'，未入庫 '+(files.length-accepted)+'。';
lines.splice(2,0,summary,'');
await writeFile('docs/MECH-LIBRARY.md',lines.join('\n'));
await writeFile('js/blocks/mech-lang/library-list.js', `// 由 node tools/mech-library.mjs 產生
export const LIBRARY = ${JSON.stringify(library,null,2)};
export const libraryFor = fn => LIBRARY.filter(e => e.fn === fn).sort((a,b) => a.level - b.level);
`);
console.log(summary);
if (accepted!==files.length) process.exitCode = 1;

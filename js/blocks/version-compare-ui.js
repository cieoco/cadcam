import { shell, el, button } from './my-robot-ui.js';
import { assemblyWork } from './assembly-membership.js';
import { solidsAt } from './seat-rule.js';
import { summarizeMachine } from './machine-summary.js';
import { boardInfo } from './electronics.js';
import { factsOf, compareFacts } from './version-compare.js';

const KEY = 'blocks.versions.v1', LIMIT = 5;

function measure(snapshot) {
  const joined = assemblyWork(snapshot.comps, snapshot.modules || [], snapshot);
  const work = { ...snapshot, topo: snapshot, ...joined };
  try {
    // 和開檔一致，主動馬達歸零，其餘保留凍結角。
    const model = solidsAt(work, { ...snapshot.motorAngles, [snapshot.activeMotor || '1']: 0 })?.model;
    const summary = summarizeMachine(model, work.comps, work.fabrication);
    if (summary) {
      summary.materialIds = new Set(model.materialParts.map(p => p.partId));
      const robot = snapshot.robot;
      if (robot?.space?.built) for (const key of Object.keys(robot.space.place || {})) {
        if (!key.startsWith('board-')) continue;
        const board = boardInfo(key.slice(6), robot.electronics);
        if (board?.massG > 0) summary.massG += board.massG;
        else summary.missing.push(board?.name || key);
      }
    }
    return factsOf(summary, summary || !work.comps.length ? work.comps : null);
  } catch (error) {
    console.warn('無法計算整車資料', error);
    return factsOf(null);
  }
}

function comparison(saved, current) {
  const table = el('table');
  table.style.cssText = 'width:100%;table-layout:fixed;overflow-wrap:anywhere;font-size:14px;font-variant-numeric:tabular-nums';
  function line(values, heading = false) {
    const tr = table.insertRow();
    values.forEach((value, i) => {
      const cell = el(heading || !i ? 'th' : 'td', '', value);
      cell.style.cssText = 'padding:6px 2px;border-bottom:1px solid var(--l1);text-align:' + (i ? 'right' : 'left');
      tr.append(cell);
    });
  }
  line(['項目', saved?.name || '未存版本', '現在', '差值'], true);
  const format = (v, lower) => typeof v === 'number' ? (lower ? '至少 ' : '') + Number(v.toFixed(2)) : v;
  for (const { key, label, a, b, delta } of compareFacts(saved?.facts, current)) {
    const weight = key === 'massG';
    const diff = typeof delta === 'number' ? Number(delta.toFixed(2)) : delta;
    line([label, format(a, weight && saved?.facts.atLeast), format(b, weight && current.atLeast),
      diff > 0 ? '+' + diff : String(diff)]);
  }
  return table;
}

export function openVersions(api) {
  if (api.busy()) return api.notify('請先確認或取消接合預覽。');
  api.pause();
  const snapshot = api.snapshot(), current = measure(snapshot);
  const { body, foot, close } = shell('比較版本');
  const status = el('span', 'mr-status');
  status.setAttribute('role', 'status');
  let versions, selected = 0;
  try {
    versions = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(versions) || versions.length > LIMIT || !versions.every(v =>
      typeof v?.name === 'string' && v.facts && Array.isArray(v.snapshot?.comps))) throw Error('版本格式無效');
  } catch {
    body.append(el('p', '', '無法讀取瀏覽器中的版本，為保留原有資料，這次無法儲存。'));
    return;
  }

  function write(next, index, message) {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      status.textContent = '沒有存成功。請檢查瀏覽器儲存權限或剩餘空間。';
      return;
    }
    versions = next;
    selected = index;
    status.textContent = message;
    render();
  }

  const save = button('存成版本', () => {
    if (versions.length >= LIMIT) return;
    let n = 1;
    while (versions.some(v => v.name === '版本 ' + n)) n++;
    write([{ name: '版本 ' + n, snapshot, facts: current }, ...versions], 0, '已存成版本。');
  }, 'mr-go');
  foot.append(status, save);

  function render() {
    const saved = versions[selected];
    save.disabled = versions.length >= LIMIT;
    body.replaceChildren(el('p', '', '只存在這個瀏覽器（' + versions.length + '/5）。' +
      (save.disabled ? '請先刪除一個版本再存。' : '可保存整份作品。')));
    if (saved) {
      const list = el('select');
      list.setAttribute('aria-label', '選擇保存的版本');
      list.style.cssText = 'width:100%;min-height:44px;font-size:16px';
      versions.forEach((v, i) => list.add(new Option(v.name, String(i))));
      list.selectedIndex = selected;
      list.onchange = () => { selected = list.selectedIndex; status.textContent = ''; render(); };
      const actions = el('div');
      actions.style.cssText = 'display:flex;gap:6px;margin:6px 0;flex-wrap:wrap';
      actions.append(button('改名', () => {
        const name = prompt('版本名稱', saved.name)?.trim();
        if (!name || name === saved.name) return;
        if (versions.some(v => v.name === name)) { status.textContent = '已有同名版本。'; return; }
        write(versions.map(v => v === saved ? { ...v, name } : v), selected, '已改名。');
      }), button('刪除', () => {
        if (confirm('確定刪除「' + saved.name + '」？')) write(versions.filter(v => v !== saved), 0, '已刪除。');
      }), button('換回這個版本', () => {
        if (!confirm('換回「' + saved.name + '」會替換現在的作品，之後可按復原。確定換回？')) return;
        try { api.restore(saved.snapshot); close(); }
        catch { status.textContent = '無法換回，請檢查版本資料。'; }
      }));
      body.append(list, actions);
    }
    body.append(el('p', '', '以開檔姿勢比較組立。差值＝現在減去保存版本。'), comparison(saved, current));
    if (current.atLeast || saved?.facts.atLeast) body.append(el('p', '', '「至少」表示有零件缺少重量，差值只比較已知重量。'));
  }
  render();
}

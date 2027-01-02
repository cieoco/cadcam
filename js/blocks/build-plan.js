// Keep the existing synchronous API for callers that need the complete pack.
export {buildPlan,deriveMotorMounts,normalizeSpacers} from './build-plan-core.js';
import {DEFAULT_STOCK_THICKNESS_MM,finitePos,gapPlane} from './build-plan-core.js';
import {jointSpec} from './orthogonal-joint.js';
import {spareModules} from './assembly-roles.js';
import {partLabel} from './part-labels.js';

// ---- 五金規則（L5b）----
// 防鬆螺帽厚度：M3 尼龍防鬆螺帽約 4 mm，螺絲要比關節總厚多出這麼多才鎖得緊。
const NUT_THICKNESS_MM = 4;
// 市售 M3 螺絲標準長度（mm）；估算長度向上取到這些值。
const SCREW_LENGTHS_MM = [6, 8, 10, 12, 16, 20, 25, 30, 35, 40];
// 能用 M3 螺絲穿過的孔徑範圍（mm）：太小穿不過、太大會晃。
const M3_HOLE_RANGE_MM = [2.9, 3.6];
// 關節類型 → 組裝說明用的中文名稱；馬達軸（motor-shaft）鎖在輪轂／舵盤上，不另外配螺絲。
const JOINT_USE_LABEL = { 'guide-pin': '導銷', 'mount-bolt': '對鎖', pivot: '樞軸' };
// 加工孔圖層 → 固定用螺絲：TT 固定孔 M3×30、MG995 耳孔 M3×10 穿透鎖螺帽；
// TT 輪轂 M3×8 鎖進輪轂（不需螺帽）；MG995 舵盤用 M2×6 自攻螺絲。
const LAYER_SCREWS = {
  TT_SCREW:          { spec: 'M3×30',       use: 'TT 馬達固定', nut: true },
  MG995_SCREW:       { spec: 'M3×10',       use: 'MG995 耳孔',  nut: true },
  TT_HUB_SCREW:      { spec: 'M3×8',        use: 'TT 輪轂',     nut: false },
  MG995_HORN_SCREW:  { spec: 'M2×6 自攻',   use: 'MG995 舵盤',  nut: false }
};

const fmtNum = v => String(Number(Number(v).toFixed(3)));
// 平面的顯示名稱：找得到模組就用模組名稱，否則退回平面 id。
const planeLabel = (modules, id) => { const m = (modules || []).find(x => x && x.id === id); return (m && m.name) || id; };

// ---- 五金清單 ----
// 回傳 [{ spec, qty, note }]：M3 螺絲（依關節總厚估長度）、孔圖層對應的固定螺絲、
// 防鬆螺帽（穿透式 M3 螺絲各一顆）、馬達。同規格合併成一列，note 寫用途明細。
// D4：傾斜的轉接座說明，例如「轉接座兩翼夾角 120°（傾斜 30°）」；兩翼夾角＝90°＋傾斜角。
export function bracketAngleText(tiltDeg) {
  const t = Number(tiltDeg) || 0;
  return `轉接座兩翼夾角 ${90 + t}°（傾斜 ${t}°）`;
}

const isBracketJoint = j => !!j && j.jointKind === 'bracket-m3';
// F1：關節上存的角碼名稱與尺寸；舊計畫（沒有這些欄位）退回內建預設規格。
const bracketOf = j => {
  const d = jointSpec('bracket-m3');
  const pick = (v, fallback) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);
  return {
    label: j && j.jointLabel ? j.jointLabel : d.label,
    count: pick(j && j.bracketCount, d.count),
    longLegMm: pick(j && j.longLegMm, d.longLegMm),
    shortLegMm: pick(j && j.shortLegMm, d.shortLegMm)
  };
};
// 直角轉接座的螺絲：穿過「板厚＋轉接座壁厚」再加防鬆螺帽；孔徑固定 3.2，一律是 M3。
export function adapterScrewSpec(joint) {
  if (!joint || joint.kind !== 'adapter') return null;
  // E1：角碼不用螺帽，螺絲穿過板（spanMm 已含角碼 1.2 mm 螺牙厚）後鎖進螺牙；一般板厚 3 mm → M3×6。
  if (joint.printCount) return [...new Set(joint.hardware.filter(h=>h.kind==='screw').map(h=>h.spec))].join('／');
  if (isBracketJoint(joint)) {
    if(joint.physical)return [...new Set(joint.physical.flatMap(b=>b.wings.map(w=>w.screw.spec)))].join('／');
    const need = Number(joint.spanMm);
    return `M3×${SCREW_LENGTHS_MM.find(l => l >= need) || Math.ceil(need)}`;
  }
  const need = Number(joint.spanMm) + NUT_THICKNESS_MM;
  return `M3×${SCREW_LENGTHS_MM.find(l => l >= need) || Math.ceil(need)}`;
}

export function jointScrewSpec(joint) {
  if (!joint || !JOINT_USE_LABEL[joint.kind]) return null;
  const d = Number(joint.holeDiameterMm);
  if (!Number.isFinite(d) || d < M3_HOLE_RANGE_MM[0] || d > M3_HOLE_RANGE_MM[1]) return null;
  const need = Number(joint.spanMm) + NUT_THICKNESS_MM;
  const len = SCREW_LENGTHS_MM.find(l => l >= need) || Math.ceil(need);
  return `M3×${len}`;
}

const USE_ORDER = ['導銷', '對鎖', '樞軸', '轉接座', '角碼', 'TT 馬達固定', 'MG995 耳孔', 'TT 輪轂', 'MG995 舵盤'];

export function hardwareList(plan, { modules = [] } = {}) {
  const joints = (plan && plan.joints) || [];
  const parts = (plan && plan.parts) || [];
  const motors = (plan && plan.motors) || [];
  const screws = new Map();   // spec -> { qty, uses: Map }
  let nuts = 0;
  const addScrew = (spec, use, n, nut) => {
    if (!screws.has(spec)) screws.set(spec, { qty: 0, uses: new Map() });
    const row = screws.get(spec);
    row.qty += n;
    row.uses.set(use, (row.uses.get(use) || 0) + n);
    if (nut) nuts += n;
  };
  const spacerRows = new Map();   // mm -> { qty, belows:Map(key -> {plane, below}) }（只算有螺絲的關節；馬達軸不算）
  const standoffRows = new Map(); // mm -> qty（L7 隔柱：螺絲中間沒有板的地方）
  let adapters = 0;
  const brackets = new Map();   // F1：角碼名稱（含尺寸）→ 片數
  const printCounts = new Map();
  const tiltNotes = [];   // D4：傾斜的轉接座
  joints.forEach(j => {
    if(j.kind==='tab-nut'){addScrew(`M3×${j.settings.screwLengthMm}`, '榫槽鎖固',1,false);return;}
    if (j.kind === 'adapter' && isBracketJoint(j)) {
      // E1：每處兩片角碼、每片一顆 M3×6 穿過木板，宿主與子模組各 2 顆＝4 顆；直接鎖進螺牙，不用螺帽。
      const K = bracketOf(j);
      brackets.set(K.label, (brackets.get(K.label) || 0) + K.count);
      if(j.hardware) j.hardware.filter(h=>h.kind==='screw').forEach(h=>addScrew(h.spec,'角碼',1,false));
      else addScrew(adapterScrewSpec(j), '角碼', 2 * K.count, false);
      return;
    }
    if (j.kind === 'adapter') {
      // 每個轉接座兩翼各 holesPerFlange 顆 M3，都穿透鎖防鬆螺帽。
      adapters += j.printCount || 1;
      if(j.stlName) printCounts.set(j.stlName,(printCounts.get(j.stlName)||0)+(j.printCount||1));
      if(j.printWarning) tiltNotes.push(j.printWarning);
      if (Number(j.tiltDeg)) tiltNotes.push(`${j.id.replace(/^ADP-/, '')}：${bracketAngleText(j.tiltDeg)}`);
      if(j.printCount) j.hardware.filter(h=>h.kind==='screw').forEach(h=>addScrew(h.spec,'轉接座',1,true));
      else addScrew(adapterScrewSpec(j), '轉接座', 2 * (Number(j.holesPerFlange) || 2), true);
      return;
    }
    const spec = jointScrewSpec(j);
    if (!spec) return;
    addScrew(spec, JOINT_USE_LABEL[j.kind], 1, true);
    if (Number(j.standoffMm) > 0) standoffRows.set(j.standoffMm, (standoffRows.get(j.standoffMm) || 0) + 1);
    (j.spacers || []).forEach(g => {
      if (!spacerRows.has(g.mm)) spacerRows.set(g.mm, { qty: 0, belows: new Map() });
      const row = spacerRows.get(g.mm);
      const gp = gapPlane(g);
      row.qty += 1; row.belows.set(`${gp == null ? '' : gp}\u0000${g.below}`, { plane: gp, below: g.below });
    });
  });
  parts.forEach(p => {
    Object.keys(p.holeLayers || {}).forEach(layer => {
      const rule = LAYER_SCREWS[layer];
      if (rule) addScrew(rule.spec, rule.use, p.holeLayers[layer], rule.nut);
    });
  });
  const lenOf = spec => Number((/×(\d+)/.exec(spec) || [])[1]) || 0;
  const specs = [...screws.keys()].sort((a, b) => {
    const ma = a.startsWith('M3') ? 0 : 1, mb = b.startsWith('M3') ? 0 : 1;
    return (ma - mb) || (lenOf(a) - lenOf(b));
  });
  const rows = specs.map(spec => {
    const row = screws.get(spec);
    const note = [...row.uses.entries()]
      .sort((a, b) => USE_ORDER.indexOf(a[0]) - USE_ORDER.indexOf(b[0]))
      .map(([use, n]) => `${use} ${n}`).join('、');
    return { spec, qty: row.qty, note };
  });
  [...spacerRows.entries()].sort((a, b) => a[0] - b[0]).forEach(([mm, row]) => {
    const between = [...row.belows.values()]
      .sort((a, b) => ((a.plane == null ? 0 : 1) - (b.plane == null ? 0 : 1)) || (a.plane === b.plane ? 0 : a.plane < b.plane ? -1 : 1) || (a.below - b.below))
      .map(b => `${b.plane == null ? '' : planeLabel(modules, b.plane) + '平面：'}第 ${b.below - 1}、${b.below} 層之間`).join('；');
    rows.push({ spec: `M3 隔圈 ${fmtNum(mm)} mm`, qty: row.qty, note: `套在螺絲上，墊在${between}` });
  });
  [...standoffRows.entries()].sort((a, b) => a[0] - b[0]).forEach(([mm, qty]) => {
    rows.push({ spec: `M3 隔柱 ${fmtNum(mm)} mm`, qty, note: '對鎖螺絲中間沒有板的地方用隔柱撐住' });
  });
  for(const [name,count] of printCounts) tiltNotes.push(name+' × '+count);
  if (adapters > 0) rows.push({ spec: '3D 列印轉接座', qty: adapters, note: `L 形，STL 另外下載列印${tiltNotes.length ? '；' + tiltNotes.join('；') : ''}` });
  brackets.forEach((qty, label) => rows.push({ spec: label, qty, note: '直角接合，依實際配置數量' }));
  const tabJoints=joints.filter(j=>j.kind==='tab-nut');
  if(tabJoints.length){rows.push({spec:'M3 六角螺母（非防鬆）',qty:tabJoints.length,note:'榫槽試作；對邊與厚度依接頭設定核對實物'});rows.push({spec:'M3 平墊片',qty:tabJoints.length,note:'榫槽螺絲頭下各一片；外徑與厚度依設定核對'});}
  if (nuts > 0) rows.push({ spec: 'M3 防鬆螺帽', qty: nuts, note: '穿透式 M3 螺絲各一顆（鎖進輪轂的 M3×8 不需要）' });
  const ttCount = motors.filter(m => m.type === 'tt').length;
  const servoCount = motors.filter(m => m.type === 'mg995').length;
  const n20Front=parts.reduce((n,p)=>n+(p.holeLayers?.N20_SCREW || 0),0),n20Hub=parts.reduce((n,p)=>n+(p.holeLayers?.N20_HUB_SCREW || 0),0);
  if(n20Front)rows.push({spec:'M1.6 前座固定螺絲（長度待量）',qty:n20Front,note:'依3 mm板厚及實際有效牙深選長度；清孔需另鑽'});
  if(n20Hub)rows.push({spec:'M3 輪轂板上固定螺絲（長度待量）',qty:n20Hub,note:'另購3 mm軸輪轂含側M3止付；止付不等於板上四孔'});
  const n20Count = motors.filter(m => m.type === 'n20').length;
  if(n20Count)rows.push({spec:'N20 減速馬達',qty:n20Count,note:plan.n20Spec?'特定前端雙孔座與3 mm軸輪轂試作；電壓、減速比與實物待核對':'通用模擬；電壓、減速比、固定支架與軸接頭待核對'});
  if (ttCount) rows.push({ spec: 'TT 減速馬達', qty: ttCount, note: '動力來源，裝在機架板背面' });
  if (servoCount) rows.push({ spec: 'MG995 伺服', qty: servoCount, note: '動力來源，從機架板槽穿入' });
  for(const p of plan.axles||[]){
    if(!p.shared)rows.push({spec:p.locked?'M3 穿孔鎖固組':'Ø3 轉軸銷',qty:1,note:p.through
      ? `貫穿三片板與 ${p.through.gap}、${p.gap} mm 隔柱，長度須依板厚實量`
      : `${p.a[0]} ↔ ${p.b[0]}，長度及止擋須依板厚實量`});
    if(!p.locked)rows.push({spec:'Ø3 軸端止擋',qty:2,note:'配合轉軸銷，止擋槽與間隙待實量'});
    if(p.gap)rows.push({spec:p.longSpacer?axleSpacerName(p.gap):`隔柱 Ø6／內孔 Ø3.2 × ${p.gap} mm`,qty:1,note:'穿孔鎖固'});
  }
  for(const p of plan.assemblyPins || [])rows.push({spec:`插銷 Ø${fmtNum(p.diameterMm)} mm`,qty:1,note:`${p.locked?"鎖固":"可轉"}；使用原孔，長度、止擋與配合需實量`});
  return rows.concat(plan?.extraHardware||[]);
}

// ---- 製作包 HTML ----
const escHtml = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const KIND_LABEL = { frame: '機架板', gear: '齒輪', rack: '齒條', member: '桿件／板件', wheel: '外購 TT 輪子（輪廓參考，非胎體加工圖）' };

import {axlePurchases,axleSpacerName} from './axle-set.js';
export function buildPackHtml(plan, { title = '機構作品', cnc, warnings = [], interference = [], suggestions = [], modules = [],comps=[],validation,validationRevision } = {}) {
  const invalid=plan?.diagnostics?.find(d=>['face_fastener_invalid','tab_nut_invalid'].includes(d.code));if(invalid)throw Error(`${invalid.code==='tab_nut_invalid'?'榫槽暫停輸出':'角碼孔暫停輸出'}：${invalid.reason}`);
  const currentReport=validation?.scope==='single_pose'&&['pass','fail','not_supported'].includes(validation.status)&&validationRevision&&['sourceRevision','geometryKey','poseRevision'].every(k=>typeof validation[k]==='string'&&validation[k]===validationRevision[k]);
  const spare = plan && Array.isArray(plan.spare) ? plan.spare : spareModules(modules);   // M5a：還沒接上的機構不在製作包內，提醒一聲
  warnings = [...warnings, ...(plan.omittedGridHoles||[]).map(p=>`${p.partId}：接合避讓，${p.ids.length} 個未使用格孔不加工；原設計點位保留。`), ...(spare.length ? [`還沒接上、不在製作包內：${spare.map(m => m.name).join('、')}`] : []), ...modules.filter(m => m?.mount?.face).map(m => `六面接合 ${m.name || m.id}：${m.mount.face.selection.fastener ? '榫槽鎖固試作：未做雷射切縫補償；材質、五金、工具空間與實物強度待核對。' : m.mount.face.selection.brackets ? `角碼孔依目前板件幾何重新驗證；不合格孔位停止輸出。${currentReport?'目前單一姿態材料結果見下方；全行程與承重仍未驗證。':'跨面干涉與承重仍需驗證。'}` : '擺放姿態已保存；轉接件與配對固定孔尚未確認，不能直接依此製造組立。'}`)];
  const parts = (plan && plan.parts) || [];
  const joints = (plan && plan.joints) || [];
  const motors = (plan && plan.motors) || [];
  if(motors.some(m=>m.type==='n20'))warnings.push(plan.n20Spec?'N20特定前端雙孔座／3 mm軸輪轂試作：M1.6清孔需另鑽，螺絲長度及有效牙深、軸向間隙、承載與實物待核對。':'N20 僅通用模擬：固定支架、軸接頭與配對孔尚未提供；板件中心孔為一般參考孔，不能直接作為 N20 安裝孔。');
  const gaps = (plan && plan.gaps) || [];
  const stock = finitePos(cnc && cnc.stockThicknessMm) ? Number(cnc.stockThicknessMm) : DEFAULT_STOCK_THICKNESS_MM;
  const tool = finitePos(cnc && cnc.toolDiameterMm) ? fmtNum(cnc.toolDiameterMm) : '未設定';
  const e = escHtml;
  const date = new Date().toISOString().slice(0, 10);
  const partsSorted = [...parts].sort((a, b) => (a.layer - b.layer) || (a.name < b.name ? -1 : 1));
  const partRows = partsSorted.map(p => `<tr><td>${p.layer}</td><td>${e(p.name)}.dxf</td><td>${e(KIND_LABEL[p.kind] || p.kind)}</td><td>${fmtNum(p.widthMm || 0)} × ${fmtNum(p.heightMm || 0)} mm</td><td>${fmtNum(p.thicknessMm)} mm</td></tr>`).join('');
  const hw = hardwareList(plan, { modules });
  const hwRows = hw.map(r => `<tr><td>${e(r.spec)}</td><td>${r.qty}</td><td>${e(r.note)}</td></tr>`).join('');
  const attribute=value=>e(value).replace(/\r/g,'&#13;').replace(/\n/g,'&#10;').replace(/\t/g,'&#9;');
  const traceRows=joints.filter(j=>j.physical).flatMap(j=>j.physical.flatMap(b=>b.wings.map(w=>{
    const plate=j.parts[w.role==='host'?0:1],thread=w.box.hole,hole=w.plateHole,screw=w.screw;
    const attrs={'connection-id':b.connectionId,'instance-id':b.id,'wing-id':w.id,'hole-pair-id':hole.holePairId,'part-id':plate,'plate-hole-id':hole.id,'thread-hole-id':thread.id,'screw-id':screw.id,'screw-spec':screw.spec,'plate-diameter-mm':hole.diameterMm,'thread-diameter-mm':thread.diameterMm,'screw-length-mm':screw.lengthMm,'geometry-version':b.geometryVersion};
    return `<tr${Object.entries(attrs).map(([k,v])=>` data-${k}="${attribute(v)}"`).join('')}><td>${e(b.slotId)}／${w.role==='host'?'宿主':'子模組'}翼<br>${e(w.id)}</td><td>${e(plate)}.dxf<br>Ø${fmtNum(hole.diameterMm)} · ${e(hole.id)}</td><td>M3 ${j.printCount?'穿孔':'牙孔'} Ø${fmtNum(thread.diameterMm)}<br>${e(thread.id)}</td><td>${e(screw.spec)} ×1<br>${e(screw.id)}</td></tr>`;
  }))).join('');
  const traceSection=traceRows?`<h2>角碼、板孔與螺絲逐件對照</h2><table id="physicalTrace"><thead><tr><th>角碼／翼 ID</th><th>板件／板孔 ID</th><th>${joints.some(j=>j.printCount)?'角碼孔':'角碼牙孔'} ID</th><th>螺絲規格／ID</th></tr></thead><tbody>${traceRows}</tbody></table>`:'';
  const machineJson=value=>JSON.stringify(value).replace(/</g,'\\u003c');
  const traceData=`<script type="application/json" id="manufacturingTrace">${machineJson({physical:joints.filter(j=>j.physical).map(j=>({connectionId:j.connectionId,parts:j.parts,instances:j.physical})),validation:currentReport?validation:{status:'not_checked',scope:'single_pose',reason:validation?'report_revision_mismatch':'report_missing'}})}</script>`;

  // 組裝步驟依平面分組：主平面照舊；每個直角子模組平面另起一段，標題寫子模組名稱。
  const stepsOfPlane = plane => {
    const planeParts = parts.filter(p => (p.plane || null) === plane);
    const planeJoints = joints.filter(j => j.kind !== 'adapter' && (j.plane || null) === plane);
    const layers = [...new Set(planeParts.map(p => p.layer))].sort((a, b) => a - b);
    return layers.map(n => {
      const here = planeParts.filter(p => p.layer === n);
      const items = [`<li>放上：${here.map(p => e(p.name)).join('、')}。</li>`];
      motors.forEach(m => {
        const plate = here.find(p => p.name === m.plate);
        if (!plate) return;
        items.push(m.type === 'n20' ? `<li>N20 馬達（${e(m.centerId)}）：${plan.n20Spec?'特定前端雙孔座試作，兩顆M1.6長度／牙深待量；輪轂板上四M3與側止付分別核對。':'固定支架、軸接頭與配對孔尚未提供；請依實物補齊，勿直接加工安裝。'}</li>` : m.type === 'mg995'
          ? `<li>安裝 MG995 伺服（${e(m.centerId)}）：從 ${e(plate.name)} 的槽穿入，用 M3 螺絲鎖耳孔。</li>`
          : `<li>安裝 TT 馬達（${e(m.centerId)}）：裝在 ${e(plate.name)} 背面，用 M3×30 螺絲鎖固定孔。</li>`);
      });
      here.forEach(part => {
        const n = part.holeLayers?.MG995_HORN_SCREW || 0;
        if (n) items.push(`<li>把 ${e(part.name)} 鎖到 MG995 舵盤：用 ${n} 顆 M2×6 自攻螺絲，對準舵盤螺絲孔固定。</li>`);
      });
      planeJoints.filter(j => j.layers[1] === n && j.kind !== 'motor-shaft').forEach(j => {
        const spec = jointScrewSpec(j);
        const through = j.parts.map(e).join('、');
        const how = j.kind === 'guide-pin' ? '導銷：不要鎖死，齒條要能滑動。'
          : j.kind === 'mount-bolt' ? '對鎖：鎖緊，把兩片固定在一起。'
          : '樞軸：防鬆螺帽鎖到不晃但可轉動。';
        const passSp = (j.spacers || []).length
          ? `中間在${j.spacers.map(g => `${g.plane != null ? e(planeName(g.plane)) + '平面' : ''}第 ${g.below - 1}、${g.below} 層之間套 ${fmtNum(g.mm)} mm 隔圈`).join('、')}。` : '';
        const layerSet = new Set(planeParts.filter(p => j.parts.includes(p.name)).map(p => p.layer));
        const emptyLayers = [];
        for (let l = j.layers[0] + 1; l < j.layers[1]; l++) if (!layerSet.has(l)) emptyLayers.push(l);
        const passSt = Number(j.standoffMm) > 0 && emptyLayers.length
          ? `中間套 ${fmtNum(j.standoffMm)} mm 隔柱撐住（第 ${emptyLayers[0]}～${emptyLayers[emptyLayers.length - 1]} 層沒有板）。` : '';
        items.push(`<li>${spec ? e(spec) : '螺絲（孔徑不是 M3，請自行選配）'} 穿過 ${through}（關節 ${e(j.id)}，第 ${j.layers[0]}～${j.layers[1]} 層）。${passSp}${passSt}${how}</li>`);
      });
      return `<section class="step"><h3>第 ${n} 層：${here.map(p => e(KIND_LABEL[p.kind] || p.kind)).filter((v, i, a) => a.indexOf(v) === i).join('、')}</h3><ol>${items.join('')}</ol></section>`;
    }).join('');
  };
  const planeIds = [...new Set(parts.map(p => p.plane || null).filter(v => v !== null))];
  const planeName = id => planeLabel(modules, id);
  const steps = stepsOfPlane(null) + planeIds.map(id =>
    `<h3 class="plane">${e(planeName(id))}（${e(id)}，直角面）：由第 0 層往外逐層組裝</h3>${stepsOfPlane(id)}`).join('');
  // 直角組裝：3D 列印 L 形轉接座把兩個平面接成 90°。
  const adapterJoints = joints.filter(j => j.kind === 'adapter');
  const anyPrinted = adapterJoints.some(j => !isBracketJoint(j));
  const anyBracket = adapterJoints.some(isBracketJoint);
  const tabSection = joints.filter(j=>j.kind==='tab-nut').map(j=>`<section><h2>榫槽鎖固（試作）</h2><p>${e(j.parts[1])} 的兩榫插入 ${e(j.parts[0])} 配對槽，肩部貼合。從立板側面放入一般 M3 六角螺母；底板下方放入平墊片與 M3×${e(j.settings.screwLengthMm)} 螺絲並鎖緊。螺母可能掉落，鎖緊前需扶住。</p><p>先試切、量測並檢查裂損；未補償雷射切縫，未驗證承載或工具空間。</p></section>`).join('');
  const angled=adapterJoints.some(j=>j.printCount);
  const orthoSection = adapterJoints.length
    ? `<h2>${angled?'角碼組裝':'直角組裝'}</h2>
<p class="muted">兩個平面各自疊層組好後，用${anyBracket && anyPrinted ? ' M3 帶牙金屬角碼或 3D 列印的轉接座' : anyBracket ? ' M3 帶牙金屬角碼' : ' 3D 列印的轉接座'}${angled?'依各接合的指定角度組裝':'把它們接成 90°'}。</p>
${adapterJoints.map(j => {
    const spec = adapterScrewSpec(j);
    const n = Number(j.holesPerFlange) || 2;
    const [hostName, childName] = j.parts;
    if(j.printCount) return `<section class="step"><h3>${e(hostName)} 與 ${e(childName)} · ${90+j.tiltDeg}°</h3><p>列印 ${e(j.stlName)} × ${j.printCount}，放在子板下面。每翼用一顆 ${e(spec)} 穿過板件與角碼 Ø3.2 孔，從內側鎖 M3 螺帽。</p></section>`;
    if (isBracketJoint(j)) {
      const K = bracketOf(j);
      if(j.physical) {
        const wingSteps=['host','child'].map((role,i)=>{
          const wings=j.physical.flatMap(b=>b.wings).filter(w=>w.role===role),bySpec=new Map();
          wings.forEach(w=>bySpec.set(w.screw.spec,(bySpec.get(w.screw.spec)||0)+1));
          const screws=[...bySpec].map(([spec,n])=>`${n} 顆 ${e(spec)}`).join('、');
          return `<li>${i===0?'宿主':'子模組'} ${e(j.parts[i])}：角碼翼貼板，用 ${screws} 從板材外側穿過 Ø3.2 mm 板孔，鎖入角碼 M3 牙孔，不用螺帽。</li>`;
        }).join('');
        return `<section class="step"><h3>角碼 ${e(j.id)}：${e(hostName)} ⟂ ${e(childName)}</h3><ol><li>準備 ${K.count} 片 ${e(K.label)}，依實際配置槽位對準 ADAPTER_HOLE 孔。</li>${wingSteps}<li>角碼螺牙厚 ${fmtNum(j.thicknessMm)} mm，不要鎖太緊，鎖到貼平即可；確認兩翼貼板後再開始運動測試。</li></ol></section>`;
      }
      return `<section class="step"><h3>角碼 ${e(j.id)}：${e(hostName)} ⟂ ${e(childName)}</h3><ol>
${j.stand ? `<li>子模組底板 ${e(childName)} 立在 ${e(hostName)} 的板面上（${j.stand.face === -1 ? '下面' : '上面'}），正面貼齊邊緣，板子與板面成 90°。</li>\n` : ''}<li>準備 ${K.count} 片 ${e(K.label)}，並排放在接合線上（兩片中心相距 10 mm，對準木板上的 ADAPTER_HOLE 孔）。</li>
<li>長腳（${K.longLegMm} mm）貼在宿主 ${e(hostName)} 上，用 ${K.count} 顆 ${e(spec)} 從木板這一面穿過 3.2 mm 孔，直接鎖進角碼的螺牙，不用螺帽。</li>
<li>短腳（${K.shortLegMm} mm）貼在子模組底板 ${e(childName)} 上，同樣用 ${K.count} 顆 ${e(spec)} 穿過底板鎖進螺牙。</li>
<li>注意：螺牙只有 1.2 mm 厚，不要鎖太緊（轉到貼平就停）。</li>
<li>確認子模組與宿主成 90°（子模組的板面垂直於宿主的板面），再開始轉動測試。</li>
</ol></section>`;
    }
    return `<section class="step"><h3>轉接座 ${e(j.id)}：${e(hostName)} ⟂ ${e(childName)}</h3><ol>
<li>用 3D 印表機印出轉接座（下載 STL），填充約 100%，孔徑 3.2 mm 不縮小；L 形兩翼各 ${n} 個 M3 穿孔。${j.tiltDeg ? e(bracketAngleText(j.tiltDeg)) + '。' : ''}</li>
${j.stand ? `<li>子模組底板 ${e(childName)} 立在 ${e(hostName)} 的板面上（${j.stand.face === -1 ? '下面' : '上面'}），正面貼齊邊緣，板子與板面成 90°。</li>\n` : ''}<li>翼 A 貼在宿主桿 ${e(hostName)} 上，用 ${n} 顆 ${e(spec)} 穿過桿與翼 A，鎖防鬆螺帽。</li>
<li>翼 B 貼在子模組底板 ${e(childName)} 上，用 ${n} 顆 ${e(spec)} 穿過底板與翼 B，鎖防鬆螺帽。</li>
<li>${j.tiltDeg ? `確認子模組與宿主桿的夾角為 ${90 + Number(j.tiltDeg)}°（傾斜 ${j.tiltDeg}°，${j.tiltDeg > 0 ? '往外打開' : '往內合起'}）` : '確認子模組與宿主桿成 90°（子模組的板面垂直於宿主的板面）'}，再開始轉動測試。</li>
</ol></section>`;
  }).join('')}
` : '';
  const motorShafts = joints.filter(j => j.kind === 'motor-shaft');
  const shaftNote = motorShafts.length
    ? `<p class="muted">馬達軸（${motorShafts.map(j => e(j.id)).join('、')}）依輸出孔形使用扁軸直連、輪轂或舵盤，不另配一般樞軸 M3 螺絲；扁軸直連的配合與軸向防脫待實量。</p>` : '';
  const shaftSpacer = motorShafts.filter(j => (j.spacers || []).length)
    .map(j => `<li>馬達軸 ${e(j.id)} 穿過隔圈層：輪轂／舵盤要墊高 ${fmtNum(j.spacers.reduce((s, g) => s + g.mm, 0))} mm，齒輪才會在正確高度。</li>`).join('');
  const gapSection = gaps.length
    ? `<h2>層間隔圈</h2>
<ul>${gaps.map(g => `<li>${g.plane != null ? e(planeName(g.plane)) + '平面：' : ''}第 ${g.below - 1}、${g.below} 層之間留 ${fmtNum(g.mm)} mm（用 M3 隔圈或墊片墊出空間，讓螺絲頭／螺帽不刮到鄰層）</li>`).join('')}${shaftSpacer}</ul>
` : '';
  const warnList = (warnings || []).length
    ? `<ul>${warnings.map(w => `<li>${e(w)}</li>`).join('')}</ul>` : '<p class="muted">目前沒有 CNC 警告。</p>';
  const unsupported=validation?.coverage?.notSupported || [];
  const hardwareOnly=unsupported.every(r=>r.code==='material_representation_not_supported'&&['motors','pins','grounds'].includes(r.kind));
  const materialFindings=validation?.material?.findings || [],planeFindings=validation?.checks?.find(c=>c.code==='in_plane_interference')?.findings || [];
  const label=id=>id.endsWith('/head')?'固定螺絲頭':id.includes('/screw')?'固定螺桿':partLabel(id,comps,modules);
  const materialReport=currentReport?`<p id="materialValidation" data-status="${attribute(validation.status)}">${validation.status==='fail'?`此姿態有干涉：跨面材料 ${materialFindings.length} 處、同平面 ${planeFindings.length} 處，需調整作品。`:validation.status==='not_supported'?(hardwareOnly?'板件未發現穿入；部分五金未檢查。':'部分板件材料或姿態尚未驗證。'):'此姿態：已檢查範圍無干涉。'}</p><p class="muted">已驗角度：${e(Object.entries(validation.motorAngles || {}).map(([id,a])=>`M${id} ${fmtNum(a)}°`).join('、') || `${fmtNum(validation.theta || 0)}°`)}；僅目前單一有效求解姿態，全行程尚未支援。</p>${materialFindings.length?`<h3>跨面材料</h3><ul>${materialFindings.map(f=>`<li>${e(f.partIds.map(label).join(' ↔ '))}</li>`).join('')}</ul>`:''}${planeFindings.length?`<h3>同平面</h3><ul>${planeFindings.map(f=>`<li>${e(f.message || f.reason || '同平面干涉')}</li>`).join('')}</ul>`:''}${unsupported.length?`<details><summary>未檢查項目 ${unsupported.length}</summary><ul>${unsupported.map(r=>`<li>${e(({motors:'馬達機身',pins:'關節銷',grounds:'固定接點'}[r.kind] || '材料')+'：'+(r.sourceIds || [r.partId || r.moduleId || '未具名']).map(id=>partLabel(id,comps,modules)).join('、'))}</li>`).join('')}</ul></details>`:''}`:null;
  const interferenceList = materialReport || ((interference || []).length
    ? `<ul>${interference.map(w => `<li>${e(w.message)}</li>`).join('')}</ul>`
    : modules.some(m => m?.mount?.face) ? '<p id="materialValidation" data-status="not_checked" class="muted">六面接合的跨面材料尚未驗證；沒有目前有效姿態報告。</p>' : '<p class="muted">已依各馬達行程取樣檢查，未發現干涉（仍需實物確認）。</p>');
  const suggestList = (suggestions || []).length
    ? `<ul>${suggestions.map(s => `<li>建議：${e(s.message)}</li>`).join('')}</ul>` : '';

  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(title)} 製作包</title>
<style>
  body { font-family: "Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif; color: #1c1c1e; max-width: 880px; margin: 24px auto; padding: 0 16px; line-height: 1.6; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  h2 { font-size: 18px; margin: 28px 0 8px; border-bottom: 2px solid #1c1c1e; padding-bottom: 4px; }
  h3 { font-size: 15px; margin: 0 0 4px; }
  h3.plane { margin: 16px 0 4px; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { border: 1px solid #aaa; padding: 4px 8px; text-align: left; vertical-align: top; overflow-wrap:anywhere; }
  th { background: #eee; }
  .muted { color: #555; font-size: 14px; }
  .step { break-inside: avoid; border: 1px solid #ccc; border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
  .step ol { margin: 4px 0 0; padding-left: 20px; }
  @media print { body { margin: 0; max-width: none; } h2 { break-after: avoid; } }
</style>
</head>
<body>
<h1>${e(title)} 製作包</h1>
<p class="muted">日期：${date}　板材厚度：${fmtNum(stock)} mm　刀徑：${tool} mm</p>

<h2>板件清單</h2>
<table><thead><tr><th>層</th><th>檔名</th><th>類型</th><th>外形尺寸</th><th>厚度</th></tr></thead><tbody>${partRows}</tbody></table>

<h2>五金清單</h2>
<table><thead><tr><th>規格</th><th>數量</th><th>用途</th></tr></thead><tbody>${hwRows}</tbody></table>
${traceSection}

${gapSection}<h2>組裝步驟</h2>
<p class="muted">由第 0 層（最靠機架）往外逐層組裝。</p>
${steps}
${shaftNote}
${orthoSection}${tabSection}
<h2>CNC 注意事項</h2>
${warnList}

<h2>干涉檢查</h2>
${interferenceList}
${suggestList}

${comps.some(c=>c.axleSet)?'<h2>長軸採購</h2><ul>'+axlePurchases({comps}).map(h=>'<li>'+h.name+' × '+h.qty+'，'+h.note+'</li>').join('')+'</ul>':''}
<h2>尚未驗證</h2>
<ul>
  <li>TT 輪轂與 MG995 舵盤的孔位用的是常見值，需實量後修改。</li>
  <li>${currentReport?'同平面檢查仍採既有近似；跨面材料結果僅涵蓋上述單一姿態。':'干涉檢查為平面近似，仍需實物確認。'}</li>
  <li>螺絲長度為依關節厚度加防鬆螺帽的估算值，需實物驗證。</li>
  <li>MG995 伺服頂面高出底板約 10 mm，舵盤上的齒輪實際高度需實物確認。</li>
</ul>
${traceData}
</body>
</html>
`;
}

/**
 * blocks / example-controller
 *
 * 課堂範例選單、教學卡與 snapshot 載入流程。
 */

import { BLOCK_EXAMPLES, EXAMPLE_GROUPS, getExample, getExampleLesson, loadUnitStarts } from './examples.js';
import { normalizeSnapshot } from './schema.js';
import { isPracticeLesson } from './status-text.js';

export function createExampleController({ applySnapshot, insertModule, notify, closeExamples = () => {}, isMobile, showBuildPanel, onLesson = () => {} }) {
  let activeExampleId = '';
  let pendingDialog = null, names = [];

  // 按需載入一次；找不到編號便回報。
  function requestLoad(id, lazyLoaded = false, onLoaded = null) {
    if (pendingDialog) return false;
    const example = getExample(id) || names.find(e=>e.id===id);
    if (!example) {
      if (lazyLoaded) { notify('找不到範例'); return false; }
      loadUnitStarts(id).then(()=>requestLoad(id,true,onLoaded),()=>notify('範例載入失敗')); return true;
    }
    // 範例含彎桿時，趁使用者看說明先載入彎桿外形，按「載入」後不必再重建一次。
    if (example.snapshot?.comps?.some(c => c?.standardBlank?.kind === 'arms')) import('./arm-blank.js').catch(() => {});
    // Lock immediately so a second tap cannot open a duplicate while loading.
    pendingDialog = true;
    return import('./example-entry.js').then(({offerExample})=>{
      pendingDialog = offerExample({ example, loadExample: !onLoaded ? load : async id => { const ok = await load(id); if (ok) onLoaded(); return ok; }, insertModule: moduleId => { closeExamples(); return insertModule(moduleId); }, onDismiss: () => { pendingDialog = null; } });
      return true;
    }).catch(()=>{pendingDialog=null;notify('範例載入失敗，請重試。');return false;});
  }

  function renderLessonCard(example) {
    const card = document.getElementById('exampleLessonCard');
    if (!card) return;
    // 翻斗使用共用驅動／組立 UI；短教學由學習目錄開啟，不常駐遮住畫布。
    if (example?.id === 'tipping-bucket') { card.dataset.lessonVisible = 'false'; card.style.display = 'none'; return; }
    if (!example) { activeExampleId = ''; card.dataset.lessonVisible = 'false'; if (!card.classList?.contains('workflow-active')) card.style.display = 'none'; return; }
    const lesson = getExampleLesson(example.id);
    const group = EXAMPLE_GROUPS.find(item => item.id === lesson.group);
    card.dataset.lessonVisible = 'true';
    if (Number(example.snapshot?.params?.gripperWorkflow) !== 1) card.style.display = '';
    const fields = {
      exampleLessonTitle: example.title,
      exampleLessonMeta: [lesson.level, group?.label].filter(Boolean).join(' · '),
      exampleLessonUse: lesson.use || example.note || '',
      exampleLessonLearn: lesson.learn || ''
    };
    Object.entries(fields).forEach(([id, value]) => { const element = document.getElementById(id); if (element) element.textContent = value; });
    const tasks = document.getElementById('exampleLessonTasks');
    if (tasks) {
      tasks.textContent = '';
      (lesson.try || []).forEach(task => { const item = document.createElement('li'); item.textContent = task; tasks.appendChild(item); });
    }
  }

  function load(id, tried=false) {
    const example = getExample(id);
    if (!example) return tried?false:loadUnitStarts(id).then(()=>load(id,true),()=>{notify('範例載入失敗');return false;});
    const snapshot = normalizeSnapshot(example.snapshot);
    if (!snapshot) { notify('範例格式不正確'); return false; }
    applySnapshot(snapshot, { source: 'example' });
    activeExampleId = example.id;
    onLesson(example);
    if (Number(snapshot.params?.gripperWorkflow) === 1) {
      const card = document.getElementById('exampleLessonCard');
      if (card) card.dataset.lessonVisible = 'false';
    } else renderLessonCard(example);
    notify('已載入：' + example.title);
    closeExamples();
    if (isMobile()) showBuildPanel();
    return true;
  }

  function snapshotApplied(snapshot, source) {
    if (source === 'undo') return;
    onLesson(null);
    if (Number(snapshot?.params?.gripperWorkflow) === 1) {
      activeExampleId = 'gear-gripper';
      const card = document.getElementById('exampleLessonCard');
      if (card) card.dataset.lessonVisible = 'false';
      return;
    }
    activeExampleId = '';
    renderLessonCard(null);
  }

  // 範例清單（專案 → 作品與範例 → 範例…）：目錄資料只在需要時載入；桌機與手機同一份。
  async function populate() {
    const list = document.getElementById('exampleList');
    if (!list) return;
    names = await (await import('./example-catalog.js')).populateCatalog(list, BLOCK_EXAMPLES, requestLoad);
  }

  function restoreLesson(id) {
    const example = getExample(id);
    activeExampleId = example?.id || '';
    renderLessonCard(example);
    onLesson(example || null);
  }

  const openExamples = async () => {
    document.getElementById('examplesDialog').showModal();
    try { await populate(); } catch { notify('範例目錄載入失敗，可重新開啟。'); }
  };

  const isPractice = id => !!id && isPracticeLesson(getExampleLesson(id));

  return { populate, openExamples, isPractice, load, requestLoad, renderLessonCard, snapshotApplied, restoreLesson, get activeExampleId() { return activeExampleId; } };
}

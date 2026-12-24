/**
 * Pure-JSON example catalog loader (loaded on demand by example-load.js).
 * Adds 0 bytes to 2D startup closure and lets new examples be added via examples/index.json
 * without creating per-example JS modules or regenerating load-graph HTML files.
 */
import { prepareMotorParts, readStoredProject } from './project-envelope.js';
import { normalizeSnapshot, toSnapshot } from './schema.js';
import '../plugins/box-maker/panel-cuts.js'; // registerJsonEntry is synchronous

export function registerJsonEntry(entry, rawSnapshot, examples, lessons) {
  if (!entry?.id || !rawSnapshot) return false;
  if (examples.some(e => e.id === entry.id)) return false;
  const unwrapped = readStoredProject(rawSnapshot);
  const snapshot = normalizeSnapshot(unwrapped);
  if (!snapshot) return false;
  if (entry.title && !snapshot.projectName) snapshot.projectName = entry.title;
  examples.push({
    id: entry.id,
    title: entry.title || entry.id,
    note: entry.note || entry.lesson?.use || '',
    catalog: entry.catalog || 'blocks',
    capability: entry.capability || '可試動',
    ...(entry.task ? { task: entry.task } : {}),
    snapshot: rawSnapshot.kind === 'blocks-envelope' ? toSnapshot(snapshot.comps, snapshot, snapshot.counter, snapshot) : snapshot
  });
  if (entry.lesson) {
    lessons[entry.id] = {
      group: entry.lesson.group || 'challenge',
      level: entry.lesson.level || '積木範例',
      use: entry.lesson.use || entry.note || '',
      learn: entry.lesson.learn || '',
      try: Array.isArray(entry.lesson.try) ? entry.lesson.try : []
    };
  }
  return true;
}

const requestsByRegistry = new WeakMap();
export function loadJsonEntry(entry, examples, lessons) {
  if (!entry?.id || !entry.file || examples.some(e => e.id === entry.id)) return Promise.resolve();
  let requests = requestsByRegistry.get(examples);
  if (!requests) requestsByRegistry.set(examples, requests = new Map());
  if (requests.has(entry.id)) return requests.get(entry.id);
  const pending = (async () => {
    const url = new URL(`../../${entry.file.replace(/^\/+/, '')}`, import.meta.url);
    const response = await fetch(url, {cache:'no-cache'});
    if (!response.ok) throw Error('無法讀取範例檔案');
    const raw = await response.json();
    await prepareMotorParts(raw);
    if (!registerJsonEntry(entry, raw, examples, lessons) && !examples.some(e => e.id === entry.id)) throw Error('範例格式不正確');
  })().finally(() => requests.delete(entry.id));
  requests.set(entry.id, pending);
  return pending;
}

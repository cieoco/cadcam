/**
 * Pure-JSON example catalog loader (lazy-loaded only in browser via unit-start-examples.js).
 * Adds 0 bytes to 2D startup closure and lets new examples be added via examples/index.json
 * without creating per-example JS modules or regenerating load-graph HTML files.
 */
import { prepareMotorParts, readStoredProject } from './project-envelope.js';
import { normalizeSnapshot, toSnapshot } from './schema.js';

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

export async function register(examples, lessons) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  try {
    const indexUrl = new URL('../../examples/index.json', import.meta.url);
    const res = await fetch(indexUrl.href);
    if (!res.ok) return;
    const manifest = await res.json();
    const entries = Array.isArray(manifest?.examples) ? manifest.examples : [];
    await Promise.all(entries.map(async entry => {
      if (!entry?.id || !entry?.file || examples.some(e => e.id === entry.id)) return;
      try {
        const fileUrl = new URL(`../../${entry.file.replace(/^\/+/, '')}`, import.meta.url);
        const fileRes = await fetch(fileUrl.href);
        if (!fileRes.ok) return;
        const raw = await fileRes.json();
        await prepareMotorParts(raw);
        registerJsonEntry(entry, raw, examples, lessons);
      } catch (err) {
        console.warn('json example load skipped:', entry.id, err);
      }
    }));
  } catch (err) {
    console.warn('json examples index skipped:', err);
  }
}

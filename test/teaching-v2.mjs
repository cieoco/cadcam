import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const pages = ['teaching-v2-basics.html', 'teaching-v2-motion.html', 'teaching-v2-projects.html'];
const root = new URL('../', import.meta.url);
const home = readFileSync(new URL('teaching.html', root), 'utf8');
let checked = 0;
for (const page of pages) {
  assert.ok(home.includes(`href="${page}"`), `${page}: 教學首頁入口`);
  const html = readFileSync(new URL(page, root), 'utf8');
  assert.ok(html.includes('teaching.html'), `${page}: 返回首頁`);
  const lessons = [...html.matchAll(/<section\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)];
  assert.ok(lessons.length >= 3, `${page}: 教學章節不足`);
  for (const [, id, content] of lessons) {
    const videoRefs = [...content.matchAll(/src="([^"]+\.mp4)(?:#[^"]*)?"/g)].map(m => m[1]);
    assert.ok(videoRefs.some(v => /desktop/i.test(v)) && videoRefs.some(v => /mobile|phone/i.test(v)), `${page}#${id}: 章節缺少兩種影片`);
    const imageRefs = [...content.matchAll(/<img[^>]+src="([^"]+\.png)"/g)].map(m => m[1]);
    assert.ok(imageRefs.some(v => /desktop/i.test(v)) && imageRefs.some(v => /mobile|phone/i.test(v)), `${page}#${id}: 章節缺少兩種截圖`);
  }
  const refs = [...html.matchAll(/(?:src|href|poster)="([^"]+)"/g)].map(m => m[1]);
  const screenshots = new Set(), videos = new Set();
  for (const ref of refs) {
    if (/^(?:https?:|#|mailto:)/.test(ref)) continue;
    const url = new URL(ref, new URL(page, root));
    assert.ok(existsSync(url), `${page}: 缺少 ${ref}`);
    if (url.pathname.endsWith('.png') && ref.includes('assets/teaching/v2/')) {
      const bytes = readFileSync(url);
      assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      assert.ok(width > 0 && height > 0);
      screenshots.add(width >= 1000 ? 'desktop' : width <= 450 ? 'mobile' : 'other');
    }
    if (url.pathname.endsWith('.mp4') && ref.includes('assets/teaching/v2/')) {
      const bytes = readFileSync(url);
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
      videos.add(ref);
    }
    checked++;
  }
  assert.ok(screenshots.has('desktop') && screenshots.has('mobile'), `${page}: 缺少兩種畫面尺寸`);
  assert.ok([...videos].some(v => /desktop/i.test(v)) && [...videos].some(v => /mobile|phone/i.test(v)), `${page}: 缺少兩種操作影片`);
  for (const [tag] of html.matchAll(/<video\b[^>]*>/gi)) {
    assert.ok(/\bcontrols\b/.test(tag) && !/\bautoplay\b/.test(tag), `${page}: 影片需可主動播放，避免自動播放`);
  }
}
console.log(`新版教學入口、雙裝置圖像／影片及本機連結共 ${checked} 項通過`);

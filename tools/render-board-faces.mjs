// 由送廠檔（Gerber＋鑽孔 ZIP）產生電路板的正、反面圖與板框，給 3D 與電控面板用。板子改版時才需要重跑。
//   node tools/render-board-faces.mjs <板子id>=<Gerber.zip> …      例：drive=DRIVE-Gerber.zip battery-3s=A17-Gerber.zip
// 需要 python3＋gerbonara（pip install gerbonara）、Playwright 與 Chromium。輸出 media/boards/<id>.webp、<id>-back.webp，並列印要貼進 board-face.js 的板框。
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARDS } from '../js/blocks/board-specs.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), PX = 8, out = join(root, 'media/boards');
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const PY = `
import sys,json,warnings,zipfile,tempfile,os;warnings.filterwarnings('ignore')
from gerbonara import LayerStack
d=tempfile.mkdtemp()
for n in (z:=zipfile.ZipFile(sys.argv[1])).namelist():
    b=os.path.basename(n)
    if b: open(os.path.join(d,b),'wb').write(z.read(n))
s=LayerStack.open(d);(x0,y0),(x1,y1)=s.board_bounds()
segs=[[o.x1,o.y1,o.x2,o.y2] + ([o.cx,o.cy,o.clockwise] if hasattr(o,'cx') else []) for o in s.outline.objects if hasattr(o,'x1')]
print(json.dumps({'box':[x0,y0,x1,y1],'segs':segs,'top':str(s.to_pretty_svg(side='top',margin=0)),'back':str(s.to_pretty_svg(side='bottom',margin=0))}))`;
/** 板框線段接成一圈；圓弧每 15° 一點。原點換成板框中心線的左下角，和 board-specs 相同。 */
function outline(segs, ox, oy) {
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01, rest = segs.map(([x1, y1, x2, y2, cx, cy, cw]) => {
    const pts = [[x1, y1]];
    if (cx !== undefined) { const c = [x1 + cx, y1 + cy], r = Math.hypot(cx, cy); let a = Math.atan2(y1 - c[1], x1 - c[0]), b = Math.atan2(y2 - c[1], x2 - c[0]), d = b - a; if (cw) while (d >= 0) d -= 2 * Math.PI; else while (d <= 0) d += 2 * Math.PI; const n = Math.max(1, Math.round(Math.abs(d) / (Math.PI / 12))); for (let k = 1; k < n; k++) pts.push([c[0] + r * Math.cos(a + d * k / n), c[1] + r * Math.sin(a + d * k / n)]); }
    pts.push([x2, y2]); return pts;
  }), ring = rest.shift();
  while (rest.length) { const k = rest.findIndex(s => near(s[0], ring.at(-1)) || near(s.at(-1), ring.at(-1))); if (k < 0) throw Error('板框沒有接成一圈'); const s = rest.splice(k, 1)[0]; ring.push(...(near(s[0], ring.at(-1)) ? s : s.reverse()).slice(1)); }
  if (near(ring[0], ring.at(-1))) ring.pop(); return ring.map(([x, y]) => [x - ox, y - oy].map(v => Math.round(v * 100) / 100));
}
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(), page = await browser.newPage(), rows = [];
for (const arg of process.argv.slice(2)) {
  const [id, zip] = arg.split('='), spec = BOARDS.find(b => b.id === id), d = JSON.parse(execFileSync('python3', ['-I', '-c', PY, zip], { maxBuffer: 1e8 }));
  const xs = d.segs.flatMap(s => [s[0], s[2]]), ys = d.segs.flatMap(s => [s[1], s[3]]), ox = Math.min(...xs), oy = Math.min(...ys), w = Math.max(...xs) - ox, h = Math.max(...ys) - oy;
  if (Math.abs(w - spec.w) > 0.02 || Math.abs(h - spec.h) > 0.02) throw Error(`${id} 送廠檔 ${w.toFixed(2)}×${h.toFixed(2)} 與 board-specs ${spec.w}×${spec.h} 不同`);
  for (const [side, name] of [['top', id], ['back', `${id}-back`]]) {
    const svg = d[side].replace(/^[^<]*<\?xml[^>]*>/, ''), v = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number), mx = (v[2] - w) / 2, my = (v[3] - h) / 2;
    const fixed = svg.replace(/<svg [^>]*?viewBox="[^"]+"[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${v[0] + mx} ${v[1] + my} ${w} ${h}" width="${w * PX}" height="${h * PX}" style="display:block">`);
    await page.setViewportSize({ width: Math.ceil(w * PX), height: Math.ceil(h * PX) }); await page.setContent(`<body style="margin:0;background:transparent">${fixed}</body>`);
    const png = (await page.screenshot({ omitBackground: true })).toString('base64');
    const b64 = await page.evaluate(async s => { const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()), c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); const b = await (await c.convertToBlob({ type: 'image/webp', quality: 0.8 })).arrayBuffer(); let t = ''; for (const x of new Uint8Array(b)) t += String.fromCharCode(x); return btoa(t); }, png);
    const bytes = Buffer.from(b64, 'base64'); writeFileSync(join(out, `${name}.webp`), bytes); console.log(name, (bytes.length / 1024).toFixed(0) + ' KB');
  }
  rows.push(`  '${id}': ${JSON.stringify(outline(d.segs, ox, oy))},`);
}
await browser.close(); console.log(rows.join('\n'));

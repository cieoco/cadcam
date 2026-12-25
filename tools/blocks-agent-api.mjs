/**
 * Blocks 積木核心操作的 Node 入口：實作在 js/blocks/work-builder.js（與瀏覽器共用），這裡只補上檔案存取。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { setFileAccess } from '../js/blocks/work-builder.js';

setFileAccess({
  read: path => readFileSync(resolve(path), 'utf8'),
  readExample: path => readFileSync(new URL('../' + path, import.meta.url), 'utf8'),
  write(path, text) {
    const abs = resolve(path);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text, 'utf8');
    return abs;
  }
});
export * from '../js/blocks/work-builder.js';

import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

const files = await readdir('public', { recursive: true, withFileTypes: true });
const assets = {};
for (const file of files.filter(entry => entry.isFile())) {
  const path = join(file.parentPath, file.name);
  const ext = file.name.slice(file.name.lastIndexOf('.'));
  const route = path === 'public/index.html' ? '/' : '/' + path.slice('public/'.length);
  assets[route] = [mimeTypes[ext], (await readFile(path)).toString('base64')];
}

await mkdir('dist/server', { recursive: true });
const market = (await readFile('public/market.js','utf8')).replace(/^export /gm,'');
const server = market + (await readFile('worker/index.js', 'utf8')).replace("import { syria, requestedFilters } from '../public/market.js';",'');
await writeFile('dist/server/index.js', 'const ASSETS = ' + JSON.stringify(assets) + ';\n' + server);

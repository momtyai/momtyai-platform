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
const finance = (await readFile('server/finance.js','utf8')).replace(/^export /gm,'');
const worker = (await readFile('worker/index.js', 'utf8'))
  .replace(/^import \\{[^}\\n]+\\} from '\\.\\.\\/public\\/market\\.js';\\r?$/m,'')
  .replace(/^import \\{ adminFinancialReconciliation, sellerFinancialStatement \\} from '\\.\\.\\/server\\/finance\\.js';\\r?$/m,'');
const server = new URL('../dist/server/index.js', import.meta.url);
await writeFile(server, 'const ASSETS = ' + JSON.stringify(assets) + ';\\n' + market + finance + worker);
await import(server);

import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { heroSources, heroSizes } from '../public/market.js';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

const files = await readdir('public', { recursive: true, withFileTypes: true });
const assets = {'/video-codec.js':['text/javascript; charset=utf-8',(await readFile('node_modules/mediabunny/dist/bundles/mediabunny.min.mjs')).toString('base64')]};
for (const file of files.filter(entry => entry.isFile())) {
  const path = join(file.parentPath, file.name);
  const ext = file.name.slice(file.name.lastIndexOf('.'));
  const key = relative('public', path).split(sep).join('/');
  const route = key === 'index.html' ? '/' : '/' + key;
  assets[route] = [mimeTypes[ext], (await readFile(path)).toString('base64')];
}

// Generate smaller renditions once per build, never during a buyer request.
for (const width of [480,800]) {
  const image=await sharp('public/assets/hero.webp').resize({width}).webp({quality:82}).toBuffer();
  assets['/assets/hero-'+width+'.webp']=['image/webp',image.toString('base64')];
}
const icon=await sharp('public/assets/mark.png').resize({width:64}).png().toBuffer();
assets['/assets/icon-64.png']=['image/png',icon.toString('base64')];
for (const [route,asset] of Object.entries(assets)) {
  // HTML includes runtime flags. Only static assets can be revalidated by content.
  if (route!=='/') asset.push('W/"'+createHash('sha256').update(asset[1]).digest('hex')+'"');
}

await mkdir('dist/server', { recursive: true });
const deadlines = (await readFile('public/deadlines.js','utf8')).replace(/^export /gm,'');
const market = (await readFile('public/market.js','utf8')).replace(/^export /gm,'');
const tariff = (await readFile('server/tariff.js','utf8')).replace(/^import .*$/gm,'').replace(/^export /gm,'');
const finance = (await readFile('server/finance.js','utf8')).replace(/^export /gm,'');
const deliveryAccounts = (await readFile('server/delivery-accounts.js','utf8')).replace(/^export /gm,'').replace('const transitions=', 'const linkTransitions=');
const worker = (await readFile('worker/index.js', 'utf8'))
  .replace(/^import \{[^}\n]+\} from '\.\.\/server\/(?:delivery-accounts|tariff)\.js';\r?$/gm,'')
  .replace(/^import \{[^}\n]+\} from '\.\.\/public\/(?:market|deadlines)\.js';\r?$/gm,'')
  .replace(/^import \{ adminFinancialReconciliation, sellerFinancialStatement \} from '\.\.\/server\/finance\.js';\r?$/gm,'');
const server = new URL('../dist/server/index.js', import.meta.url);
await writeFile(server, 'const ASSETS = ' + JSON.stringify(assets) + ';\n' + market + tariff + deadlines + finance + deliveryAccounts + worker);
const { default: app } = await import(server);
for (const route of ['/', '/shop', '/seller/signup', '/admin', '/app.js', '/video-codec.js', '/event-services.js', '/seller-price-calculator.js', '/assets/hero.webp', '/assets/icon-64.png', '/assets/hero-480.webp', '/assets/hero-800.webp']) {
  const response = await app.fetch(new Request('https://build.test' + route), {});
  if (!response.ok) throw new Error(`Missing built route ${route} (${response.status})`);
}

// Vercel can bypass the Worker for the static homepage.
const staticHome=await readFile('public/index.html','utf8');
const preload=`imagesrcset="${heroSources}" imagesizes="${heroSizes}"`;
if (!staticHome.includes(preload) || staticHome.indexOf(preload)<staticHome.indexOf('name="viewport"')) {
  throw Error('Static homepage must preload the same responsive image after viewport setup');
}

// Ensure caching never freezes runtime flags or preloads the home image on other pages.
for (const path of ['/', '/shop']) {
  const page=await app.fetch(new Request('https://build.test'+path),{MOMTY_PUBLIC_DEMOS:'0'});
  const html=await page.text();
  if (path==='/' && html.indexOf('imagesrcset=') < html.indexOf('name="viewport"')) throw Error('Viewport must precede image preload');
  if (page.headers.has('etag') || html.includes('imagesrcset=') !== (path==='/')) throw Error('Incorrect HTML caching or preload on '+path);
}
const scriptUrl='https://build.test/app.js';
const script=await app.fetch(new Request(scriptUrl),{});
const etag=script.headers.get('etag');
if (!etag) throw Error('Missing script validator');
for (const [value,expected] of [[etag,304],['W/"outdated"',200]]) {
  const response=await app.fetch(new Request(scriptUrl,{headers:{'If-None-Match':value}}),{});
  if(response.status!==expected) throw Error('Script revalidation failed');
}

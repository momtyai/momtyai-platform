// Optional local benchmark. Requires a built Worker, Playwright and Chromium.
// No production data, accounts or external services are used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync, readdirSync } = require('node:fs');
const { gzipSync } = require('node:zlib');

function emptyCatalog(db) {
  for (const file of readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort()) {
    db.exec(readFileSync('drizzle/' + file, 'utf8'));
  }
  function prepare(sql, args = []) {
    const statement = db.prepare(sql);
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => statement.get(...args),
      all: async () => ({ results: statement.all(...args) })
    };
  }
  return { prepare };
}

async function measure(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (!response.ok()) errors.push(response.status() + ' ' + response.url());
  });
  const session = await page.context().newCDPSession(page);
  await session.send('Network.enable');
  await session.send('Network.emulateNetworkConditions', {
    offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 100000
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  const result = await page.evaluate(async () => {
    const hero = document.querySelector('.hero-media img');
    await hero.decode();
    const resources = performance.getEntriesByType('resource');
    const image = resources.find(entry => entry.name === hero.currentSrc);
    return {
      requests: resources.length,
      resourceBytes: resources.reduce((sum, entry) => sum + entry.encodedBodySize, 0),
      heroBytes: image.encodedBodySize,
      heroResponseEndMs: Math.round(image.responseEnd),
      heroRequests: resources.filter(entry => new URL(entry.name).pathname.startsWith('/assets/hero')).length,
      direction: document.documentElement.dir,
      width: document.documentElement.scrollWidth
    };
  });
  await page.close();
  assert.deepEqual(errors, []);
  assert.equal(result.direction, 'rtl');
  assert.equal(result.width, 390);
  assert.equal(result.heroRequests, 1);
  return result;
}

async function main() {
  const { default: worker } = await import('../dist/server/index.js');
  const db = new DatabaseSync(':memory:');
  const env = { DB: emptyCatalog(db), MOMTY_PUBLIC_DEMOS: '0', MOMTY_REQUIRE_NATIVE_AUTH: '1' };
  const server = http.createServer(async (req, res) => {
    try {
      const response = await worker.fetch(new Request('http://localhost' + req.url, { headers: req.headers }), env);
      const body = Buffer.from(await response.arrayBuffer());
      const headers = Object.fromEntries(response.headers);
      const compress = /javascript|text|json/.test(headers['content-type'] || '');
      if (compress) headers['content-encoding'] = 'gzip';
      res.writeHead(response.status, headers);
      res.end(compress ? gzipSync(body) : body);
    } catch (error) {
      console.error(error);
      res.writeHead(500).end();
    }
  });
  let browser;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
    const runs = [];
    for (let i = 0; i < 5; i++) {
      runs.push(await measure(browser, 'http://127.0.0.1:' + server.address().port + '/'));
    }
    console.table(runs);
    console.log('Median hero response end (ms)', runs.map(r => r.heroResponseEndMs).sort((a,b) => a-b)[2]);
  } finally {
    server.close();
    await browser?.close();
    db.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });

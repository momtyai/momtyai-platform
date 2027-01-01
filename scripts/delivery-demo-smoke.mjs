// Browser-only fictional demo: no production records or carrier calls.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const require=createRequire(process.env.MOMTY_BROWSER_MODULES?resolve(process.env.MOMTY_BROWSER_MODULES,'package.json'):import.meta.url);
const {chromium}=require('playwright-core');
const origin='http://localhost:4173';
const executablePath=process.env.CHROMIUM_PATH||(await (await import(pathToFileURL(require.resolve('@sparticuz/chromium')).href)).default.executablePath());
const pilot=spawn(process.execPath,['scripts/pilot.mjs','--manual-journey-paused'],{stdio:['ignore','pipe','inherit']});
let browser;
try {
  await new Promise((resolve,reject)=>{
    pilot.once('exit',()=>reject(Error('Pilot exited')));
    createInterface({input:pilot.stdout}).on('line',line=>{if(line.startsWith('Momty pilot at '))resolve();});
  });
  browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  let requests=0;
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname.startsWith('/api/')){requests++;return route.abort();}
    return route.continue();
  });
  const goto=path=>page.goto(origin+path+(path.includes('?')?'&':'?')+'delivery-demo=1&lang=en');
  await goto('/admin?tab=delivery');
  const rates=page.locator('[data-form="delivery-rates"]');
  await rates.waitFor();
  await rates.locator('[name="damascus"]').fill('5000');
  await rates.locator('[name="rif"]').fill('8000');
  await rates.getByRole('button',{name:'Save rates'}).click();
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('momty-delivery-demo-v1')||'null')?.rates?.damascus===5000);
  await goto('/bag');
  await page.getByRole('button',{name:'Review delivery and total'}).click();
  const confirmation=page.locator('[data-form="checkout"]');
  await confirmation.waitFor();
  assert.match(await confirmation.textContent(),/Simulation. No money will be charged/);
  await confirmation.getByRole('button',{name:'Confirm test order'}).click();
  await page.waitForURL(url=>url.pathname==='/orders');
  await goto('/seller?tab=orders');
  await page.getByRole('button',{name:'Accept order'}).click();
  await page.getByRole('button',{name:'Ready for pickup'}).click();
  await page.waitForFunction(()=>JSON.parse(sessionStorage.getItem('momty-delivery-demo-v1')||'null')?.orders?.[0]?.status==='ready');
  await goto('/admin?tab=shipments');
  for(const state of ['picked_up','out_for_delivery','delivered']){
    await page.getByRole('button',{name:'Simulate next Joud update'}).click();
    await page.waitForFunction(state=>JSON.parse(sessionStorage.getItem('momty-delivery-demo-v1')||'null')?.orders?.[0]?.status===state,state);
  }
  await goto('/orders');
  await page.getByText('Delivered',{exact:true}).first().waitFor();
  const order=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('momty-delivery-demo-v1')).orders[0]);
  assert.equal(order.delivery,500000);
  assert.equal(order.collected,order.subtotal+order.delivery);
  assert.equal(requests,0,'Demo must never call real application API');
  console.log('PASS browser-only buyer → seller → admin → delivered; test price and zero application API requests');
} finally {await browser?.close();pilot.kill();await once(pilot,'exit').catch(()=>{});}

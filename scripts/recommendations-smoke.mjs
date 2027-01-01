// Local-only Chromium acceptance, English and Arabic, paused and open checkout.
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
const browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
async function run(paused){
  const pilot=spawn(process.execPath,['scripts/pilot.mjs',paused?'--manual-journey-paused':'--manual-journey'],{stdio:['ignore','pipe','inherit']});
  try{
    const ready=new Promise((resolve,reject)=>{
      pilot.once('exit',()=>reject(Error('Local pilot exited before ready')));
      const lines=createInterface({input:pilot.stdout});
      lines.on('line',line=>{if(line.startsWith('buyer '+origin+'/login?'))resolve(line.slice('buyer '.length));});
    });
    const login=await ready;
    const context=await browser.newContext({viewport:{width:paused?360:390,height:844}});
    try{
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(15000);
      const get=async(path)=>{const response=await page.request.get(origin+'/api/'+path);assert.ok(response.ok());return response.json();};
      await page.goto(login,{waitUntil:'domcontentloaded'});
      const verified=page.waitForResponse(r=>r.url().endsWith('/api/auth/verify')&&r.request().method()==='POST');
      await page.getByRole('button',{name:'Confirm sign-in'}).click();
      assert.equal((await verified).status(),200);
      await page.waitForURL(url=>url.pathname!=='/login');
      const identity=await get('me');
      assert.equal(identity.checkoutPaused,paused);assert.equal(identity.email,'buyer@momty.test');
      const saved=await page.request.patch(origin+'/api/account/address',{headers:{origin},data:{address:{name:'QA recipient',governorate:'Damascus',city:'Malki',address:'QA street',phone:'+963000000000'}}});
      assert.equal(saved.status(),200);
      const products=await get('products?view=cards');
      const source=products.find(p=>p.name_en.endsWith('Everyday cotton bandana bib set'));
      const similar=await get('products/'+source.id+'/recommendations');
      assert.equal(similar.length,2);
      assert.ok(similar.some(p=>p.seller!==source.seller));
      assert.ok(similar.every(p=>p.name_en.toLowerCase().includes('bib')));
      const details=await get('products/'+source.id);
      await page.goto(origin+'/product/'+source.id+'?lang='+(paused?'ar':'en'));
      const delivery=page.locator('.product-delivery');
      await delivery.waitFor();
      assert.match(await delivery.locator('.saved-address-summary').textContent(),/مالكي.*QA street/);
      assert.match(await delivery.locator('.product-delivery-title').textContent(),paused?/السعر غير متاح/:/Delivery per shop/);
      const recommendations=page.locator('[data-smart-recommendations]');
      await recommendations.waitFor();
      assert.equal(await recommendations.locator('.card').count(),2);
      assert.match(await recommendations.locator('h2').textContent(),paused?/منتجات مشابهة/:/Similar products/);
      const choices=page.locator('[data-smart-variant]');
      assert.equal(await choices.count(),2);
      const firstId=await page.locator('[data-smart-variant][aria-pressed="true"]').getAttribute('data-smart-variant');
      const target=details.variants.find(v=>v.id!==firstId);
      await page.locator('[data-smart-variant="'+target.id+'"]').click();
      assert.equal(await page.locator('[data-smart-variant][aria-pressed="true"]').getAttribute('data-smart-variant'),target.id);
      assert.match(await page.locator('.stock-line').textContent(),new RegExp(String(target.stock)+'$'));
      assert.equal(await page.locator('[data-form="bag-add"]').count(),paused?0:1);
      if(!paused){
        assert.equal(await page.locator('select[name="variant"]').inputValue(),target.id);
        await page.locator('select[name="variant"]').selectOption(firstId);
        assert.equal(await page.locator('[data-smart-variant][aria-pressed="true"]').getAttribute('data-smart-variant'),firstId);
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      // Different product types in the same category must never fill an empty result.
      const unmatched=products.find(p=>p.name_en.endsWith('First meals bowl and spoon'));
      assert.deepEqual(await get('products/'+unmatched.id+'/recommendations'),[]);
      await page.goto(origin+'/product/'+unmatched.id+'?lang='+(paused?'ar':'en'));
      await page.locator('#product-price').waitFor();
      await page.waitForFunction(()=>!document.querySelector('[data-recommendation-slot]'));
      assert.equal(await page.locator('[data-smart-recommendations]').count(),0);
      assert.ok(await page.locator('[data-complements] .card,[data-discover] .card').count()>0);
      console.log('PASS '+(paused?'Arabic / 360px / checkout paused':'English / 390px / checkout open')+' · related products, cross-shop matches, no empty section, live variant selection');
    }finally{await context.close();}
  }finally{pilot.kill();await once(pilot,'exit').catch(()=>{});}
}
try{await run(false);await run(true);}finally{await browser.close();}

// Browser-only verification against a disposable two-schema local database.
// Local mock identity provider; never contacts real Supabase or Joud.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {postgresDatabase} from '../server/postgres.js';
import {testModeSchema,testModeSeed} from './test-mode-schema.mjs';
import {simulateJoudUpdate} from './joud-demo.mjs';
import worker from '../dist/server/index.js';
const require=createRequire(resolve(process.env.MOMTY_BROWSER_MODULES||'.','package.json'));
const {chromium}=require('playwright-core');
const pg=new PGlite();
let browser,server;
const realFetch=globalThis.fetch;
const ids=Object.fromEntries(['buyer','seller','admin'].map(role=>[role,randomUUID()]));
try {
  for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort())await pg.transaction(tx=>tx.exec(readFileSync('supabase/migrations/'+name,'utf8')));
  for(const [role,id] of Object.entries(ids))await pg.query('INSERT INTO momty.momty_accounts(id,email) VALUES($1,$2)',[id,role+'@momty.test']);
  await pg.transaction(tx=>tx.exec(testModeSchema()));
  await pg.transaction(tx=>tx.exec(testModeSeed(ids)));
  const db=schema=>postgresDatabase(run=>pg.transaction(async tx=>{
    await tx.exec('SET LOCAL search_path = '+schema+', pg_catalog');
    return run({async query(sql,args){const r=await tx.query(sql,args);return {...r,rowCount:r.affectedRows}}});
  }));
  const env={DB:db('momty'),MOMTY_TEST_DB:db('momty_test'),MOMTY_TEST_ROUTING:true,MOMTY_PUBLIC_TEST_CATALOG:true,
    MOMTY_ADDITIONAL_ADMIN_IDS:ids.admin,MOMTY_TEST_SIMULATOR:simulateJoudUpdate,MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PUBLIC_DEMOS:'0',VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'request',
    SUPABASE_URL:'https://mock-auth.momty.test',SUPABASE_PUBLISHABLE_KEY:'mock-test-only'};
  globalThis.fetch=async(url,options)=>{
    const target=new URL(url);
    if(target.origin!=='https://mock-auth.momty.test')throw new Error('External network blocked in fixture');
    if(target.pathname.endsWith('/settings'))return Response.json({mailer_autoconfirm:false,external:{email:true}});
    if(target.pathname.endsWith('/token')){
      const {email,password}=JSON.parse(options.body);
      if(email==='buyer@momty.test'&&password==='fixture-only-password')return Response.json({access_token:'fixture-token'});
      return Response.json({error_code:'invalid_credentials'},{status:400});
    }
    if(target.pathname.endsWith('/user')&&options.headers.Authorization==='Bearer fixture-token')return Response.json({id:ids.buyer,email:'buyer@momty.test',email_confirmed_at:'2027-01-01T00:00:00Z'});
    throw new Error('Unexpected mock identity route');
  };
  server=createServer(async(req,res)=>{
    try{
      if(process.argv.includes('--bundles')&&req.headers['x-fixture-session'])req.headers.cookie=req.headers['x-fixture-session'];
      const parts=[];for await(const chunk of req)parts.push(chunk);
      const request=new Request('http://localhost:'+server.address().port+req.url,{method:req.method,headers:req.headers,...(parts.length?{body:Buffer.concat(parts),duplex:'half'}:{})});
      const response=await worker.fetch(request,env);
      res.statusCode=response.status;
      for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);
      if(response.headers.getSetCookie().length)res.setHeader('Set-Cookie',response.headers.getSetCookie());
      res.end(Buffer.from(await response.arrayBuffer()));
    }catch(error){res.statusCode=500;res.end(String(error));}
  });
  await new Promise(resolve=>server.listen(0,'localhost',resolve));
  const origin='http://localhost:'+server.address().port;
  const executablePath=process.env.CHROMIUM_PATH||(await (await import(pathToFileURL(require.resolve('@sparticuz/chromium')).href)).default.executablePath());
  browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  if(process.argv.includes("--bundles")){
    const {checkBundles}=await import("./bundle-smoke.mjs");
    await checkBundles({browser,origin,pg,ids});
  }else if(process.argv.includes("--multi-shop")){
    const {checkShops}=await import("./multi-shop-smoke.mjs");
    await checkShops({browser,origin,pg});
  }else{
  const context=await browser.newContext({viewport:{width:390,height:844}});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await context.newPage();
  await page.goto(origin+'/product/6ef6ccfb-273a-4375-bad7-9cf7e86dbf09?lang=ar');
  await page.locator('[data-smart-recommendations] .card').first().waitFor();
  assert.equal(await page.locator('[data-smart-recommendations] .card').count(),4);
  await page.locator('.product-delivery-form select').selectOption({label:'مالكي'});
  const total=async (subtotal,fee)=>page.waitForFunction(([items,delivery])=>{
    const format=value=>new Intl.NumberFormat('ar',{style:'currency',currency:'SYP'}).format(value);
    const lines=document.querySelector('.cost-lines');
    return lines?.querySelector('[data-subtotal]').textContent===format(items)
      &&lines.querySelector('[data-tax]').textContent===''
      &&lines.querySelector('[data-delivery]').textContent===format(delivery)
      &&lines.querySelector('[data-total]').textContent===format(items+delivery);
  },[subtotal,fee],{timeout:6000});
  await total(65000,5000);
  await page.locator('#qty').fill('2');
  await total(130000,5000);
  await page.locator('.product-delivery-form select').selectOption({label:'جرمانا'});
  await total(130000,7000);
  await page.locator('[data-form="bag-add"] button').click();
  await page.waitForFunction(()=>document.querySelector('#header [data-bag-count]')?.textContent==='2');
  await page.goto(origin+'/bag?lang=ar');
  await total(130000,7000);
  await page.locator('[data-bag-area]').selectOption({label:'مالكي'});
  await total(130000,5000);
  await page.locator('.bag-quantity').fill('1');
  await page.locator('[data-form="bag-quantity"] button').click();
  await total(65000,5000);
  await page.reload();
  await total(65000,5000);
  await page.locator('[data-bag-area]').selectOption('');
  assert.equal(await page.locator('[data-total]').textContent(),'—');
  await page.locator('[data-remove]').click();
  await page.locator('[data-remove]').waitFor({state:'detached'});
  await page.goto(origin+'/?lang=ar');
  await page.locator('[data-smart-recommendations] .card').first().waitFor({timeout:6000});
  assert.equal(await page.locator('[data-smart-recommendations] .card').count(),4);
  await page.goto(origin+'/shop?lang=ar&department=feeding');
  await page.locator('.card-product').first().waitFor();
  for(const view of [390,1440]){
    await page.setViewportSize({width:view,height:844});
    for(const path of ['/shop?lang=ar','/shop?lang=ar&department=feeding']){
      await page.goto(origin+path);
      await page.locator('.card-product').first().waitFor();
      assert.equal(await page.locator('[data-go-back],.catalog-heading,.catalog-subcategories,.catalog-crumb').count(),0);
      assert.equal(await page.locator('.catalog-results-bar h1').count(),1);
      assert.equal(await page.locator('.catalog-nav .catalog-trigger').count()>0,true);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(process.env.CATALOG_CAPTURE)await page.screenshot({path:process.env.CATALOG_CAPTURE+view+(path.includes('feeding')?'feeding':'all')+'.png'});
    }
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>localStorage.setItem('momty-market-bag',JSON.stringify([{id:'stale-product',quantity:2,price:10}])));
  await page.reload();
  await page.locator('.card-product').first().waitFor();
  assert.equal(await page.locator('#header [data-bag-count]').textContent(),'0');
  assert.equal(await page.locator('.card-product').count(),2);
  await page.locator('.card-product').first().click();
  await page.locator('[data-form="bag-add"]').waitFor();
  assert.equal(await page.locator('h1').count(),1);
  await page.locator('[data-form="bag-add"] button').click();
  await page.waitForFunction(()=>document.querySelector('#header [data-bag-count]')?.textContent==='1');
  await page.goto(origin+'/bag?lang=ar');
  await page.locator('.bag-items .order-line').waitFor();
  assert.equal(await page.locator('.bag-items .order-line').count(),1);
  await page.getByText('سجّل الدخول لإتمام الطلب',{exact:true}).click();
  const login=page.locator('[data-form="password-login"]');
  await login.waitFor();
  await login.locator('input[name=email]').fill('buyer@momty.test');
  await login.locator('input[name=password]').fill('fixture-only-password');
  await login.locator('button').click();
  await page.waitForURL(url=>url.pathname==='/bag');
  await page.locator('[data-form="quote"]').waitFor();
  assert.equal(await page.locator('#header [data-bag-count]').textContent(),'1');
  assert.equal(await page.locator('.bag-items .order-line').count(),1);
  assert.match(await page.locator('.test-mode-banner').textContent(),/مشتري/);
  const url=origin+'/product/6ef6ccfb-273a-4375-bad7-9cf7e86dbf03?lang=ar';
  await page.goto(url);
  const panel=page.locator('.product-delivery');
  await panel.locator('[data-book=new]').waitFor({timeout:5000});
  assert.equal(await panel.locator('select').count(),0);
  async function capture(loc,file){
    if(!process.env.BOOK_CAPTURE)return;
    await loc.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForTimeout(250);
    await loc.screenshot({path:'/mnt/data/Momty-Address-'+file+'.png'});
  }
  await capture(panel,'Add');
  async function add(label,province,city,street){
    await page.locator('[data-book=new]').click();
    const form=page.locator('[data-form=address-add]');
    await form.locator('[name=governorate]').selectOption(province);
    for(const [key,value] of Object.entries({label,name:'مشتري تجريبي',city,address:street,phone:'0999999999'}))await form.locator('[name='+key+']').fill(value);
    await form.locator('button').click();
    await panel.getByText(label,{exact:true}).waitFor({timeout:6000});
  }
  await add('المنزل','Damascus','Malki','شارع المالكي، بناء ١٢');
  await total(32000,5000);
  await capture(panel,'Home');
  await panel.locator('[data-book=open]').click();
  await add('العمل','Rif Dimashq','Jaramana','شارع البلدية، بناء ٨');
  await total(32000,7000);
  await panel.locator('[data-book=open]').click();
  await capture(page.locator('[data-address-book]'),'Select');
  await page.locator('[data-book="select:1"]').click();
  await total(32000,5000);
  await page.reload();
  await total(32000,5000);
  assert.equal(await panel.locator('select').count(),0);
  await page.goto(origin+'/bag?lang=ar');
  await page.locator('.delivery-selected').getByText('المنزل').waitFor({timeout:6000});
  await page.waitForFunction(()=>document.querySelector('[data-bag-costs] [data-delivery]')?.textContent.includes('5,000'),null,{timeout:6500});
  await page.locator('.delivery-selected [data-book=open]').click();
  await page.locator('[data-book="select:1"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-bag-costs] [data-delivery]')?.textContent.includes('7,000'),null,{timeout:6500});
  await page.goto(origin+'/account?lang=ar#delivery-address');


  const profile=page.locator('[data-form=profile-address]');
  await profile.locator('[name=name]').fill('Fixture Buyer');
  await profile.locator('[name=governorate]').selectOption('Damascus');
  await profile.locator('[name=city]').fill('Malki');
  await profile.locator('[name=address]').fill('Fixture Street');
  await profile.locator('[name=phone]').fill('0999999999');
  await profile.locator('[name=notes]').fill('Door B');
  await profile.locator('button').click();
  await page.waitForResponse(r=>r.url().includes('account/address?book=1')&&r.status()===200,{timeout:6500});
  await page.goto(origin+'/product/6ef6ccfb-273a-4375-bad7-9cf7e86dbf09?lang=ar');
  await total(65000,5000);
  await page.locator('.detail-copy .card-rating').click();
  await page.locator('dialog[open] #reviews').waitFor({timeout:6000});
  await page.locator('[data-close-reviews]').click();
  await page.goto(origin+'/bag?lang=ar');
  await page.locator('.delivery-selected').waitFor({timeout:6500});
  await page.waitForFunction(()=>document.querySelector('[data-bag-costs] [data-delivery]')?.textContent.includes('5,000'),null,{timeout:6500});
  assert.equal(await page.locator('[data-form=quote] textarea').inputValue(),'Door B');
  await page.locator('[data-form=quote] button.primary').click();
  await page.locator('[data-form=checkout]').waitFor({timeout:6500});
  console.log('Saved buyer district auto-priced on product, bag and quote');

  // Only the local test buyer has a completed purchase. Publish and replace a real attachment.
  const orderId=randomUUID(),productId='6ef6ccfb-273a-4375-bad7-9cf7e86dbf09';
  await pg.query("INSERT INTO momty_test.orders(id,buyer_id,buyer_email,currency,payment_mode) VALUES($1,$2,'buyer@momty.test','SYP','cod')",[orderId,ids.buyer]);
  await pg.query(`INSERT INTO momty_test.order_items(id,order_id,product_id,seller_id,name_en,name_ar,quantity,unit_price,state,fulfillment)
    SELECT $1,$2,id,seller_id,name_en,name_ar,1,price,'completed','delivered' FROM momty_test.products WHERE id=$3`,[randomUUID(),orderId,productId]);
  await page.goto(origin+'/product/'+productId+'?lang=ar#reviews');
  const review=page.locator('[data-form=product-review]');
  await review.locator('[value="5"]').check();
  await review.locator('[name=comment]').fill('Verified photo');
  await review.locator('[type=file]').setInputFiles('public/assets/sample-bibs.webp');
  await review.locator('button').click();
  await page.waitForFunction(()=>document.querySelector('.reviews-list img')?.naturalWidth>0,null,{timeout:9000});
  await page.locator('[data-close-reviews]').click();
  assert.equal(await page.locator('.detail-copy .rating-stars').innerText(),'★★★★★');
  console.log('Verified purchase review, upload, image and updated stars passed');
  const guest=await browser.newContext();
  await guest.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const other=await guest.newPage();await other.goto(origin+'/shop?lang=en');
  await other.locator('.card-product').first().waitFor();
  assert.equal(await other.locator('#header [data-bag-count]').textContent(),'0');
  assert.equal(await other.locator('.card-product').count(),16);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await other.locator('.card-rating').first().click();
  await other.locator('dialog[open] #reviews').waitFor({timeout:6000});
  await other.setViewportSize({width:390,height:844});
  await other.goto(origin+'/signup?lang=ar');
  for(const name of ['name','governorate','city','address','phone','notes'])await other.locator('[data-form=password-signup] [name='+name+']').waitFor({timeout:6000});
  assert.ok(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS: guest catalog, category, detail, stale cart discarded, guest add, real native sign-in flow with local mock provider, cart retained, checkout, fresh browser cart empty; mobile and desktop.');
  }
}finally{
  globalThis.fetch=realFetch;
  if(browser)await browser.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await pg.close();
}

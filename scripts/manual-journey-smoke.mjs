// Local-only browser acceptance test. Never accepts a remote URL or credentials.
// Start with a disposable PGlite database; native account links are never printed here.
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
const pilot=spawn(process.execPath,['scripts/pilot.mjs','--manual-journey'],{stdio:['ignore','pipe','inherit','ipc']});
let browser;
const date=new Date().toISOString().slice(0,10);
const reference='QA-RECEIPT-1';
const roles=['buyer','buyer-two','seller-a','seller-b','staff'];
const pages=new Map();
const log=s=>console.log('PASS '+s);
async function links(){
  const found=new Map();
  for await(const line of createInterface({input:pilot.stdout})){
    const [role,link]=line.split(' ');
    if(roles.includes(role)&&link?.startsWith(origin+'/login?')) found.set(role,link);
    if(found.size===roles.length)return found;
  }
  throw Error('Local disposable pilot failed to start');
}
async function api(role,path,method='GET',data,expected){
  const res=await pages.get(role).request.fetch(origin+'/api/'+path,{method,data,headers:{origin}});
  assert.ok(expected?res.status()===expected:res.ok(),role+' '+method+' '+path+' '+res.status()+': '+await res.text());
  return res.json();
}
async function go(role,path){
  const page=pages.get(role);
  await page.goto(origin+path,{waitUntil:'domcontentloaded'});
  return page;
}
async function change(page,locator,kind,path){
  const response=page.waitForResponse(r=>r.url()===origin+'/api/'+path&&r.request().method()===kind);
  await locator.click();
  const res=await response;
  if(!res.ok())throw Error(kind+' '+path+' '+res.status()+': '+await res.text());
  // Successful writes can navigate immediately; their persisted result is checked
  // independently through the role's API. Only quote needs its response body.
  return path==='checkout/quote'?res.json():null;
}
async function submit(page,form,kind,path,fields={}){
  await form.waitFor({state:'visible'});
  for(const [key,value] of Object.entries(fields)){
    const node=form.locator('[name="'+key+'"]');
    const tag=await node.evaluate(n=>n.tagName);
    if(tag==='SELECT')await node.selectOption(String(value));
    else if(typeof value==='boolean')await node.setChecked(value);
    else await node.fill(String(value));
  }
  return change(page,form.locator('button[type=submit],button:not([type])').first(),kind,path);
}
async function fit(page){
  // Check viewport after rendering populated content rather than an initial loading shell.
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow on '+new URL(page.url()).pathname);
}
async function findShipment(role,order){
  const shipments=await api(role,'seller/shipments');
  const found=shipments.filter(sh=>sh.order_id===order);
  assert.equal(found.length,1);
  return found[0];
}
async function revise(sh,state){
  const page=await go('staff','/admin?lang=en&tab=shipments&shipment='+sh.id+'&ref='+sh.order_id);
  const form=page.locator('[data-form="shipment-update"][data-id="'+sh.id+'"]');
  await form.locator('..').locator('summary').click();
  await submit(page,form,'PATCH','admin/shipments/'+sh.id,{state,note:'Fictional QA manual movement',tracking:'QA-ONLY-'+sh.id.slice(0,8)});
}
try{
  const login=await links();
  const executablePath=process.env.CHROMIUM_PATH||(await (await import(pathToFileURL(require.resolve('@sparticuz/chromium')).href)).default.executablePath());
  browser=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const role of roles){
    const ctx=await browser.newContext({viewport:{width:role==='staff'?390:360,height:844}});
    // Never fetch external fixture photos or contact anything except the local server.
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(login.get(role),{waitUntil:'domcontentloaded'});
    const verify=page.waitForResponse(r=>r.url().endsWith('/api/auth/verify')&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Confirm sign-in'}).click();
    assert.equal((await verify).status(),200);
    await page.waitForURL(url=>url.pathname!=='/login',{waitUntil:'domcontentloaded'});
    pages.set(role,page);
    const identity=await api(role,'me');
    assert.equal(identity.email,role+'@momty.test');
    assert.equal(identity.admin,role==='staff');
  }
  await api('buyer','admin/readiness','GET',undefined,403);
  await api('seller-a','admin/readiness','GET',undefined,403);
  log('Five distinct native sessions (three roles), staff authorization and separate buyer identity');
  const picks=[];
  for(const role of ['seller-a','seller-b']){
    const {products}=await api(role,'seller/dashboard');
    assert.equal(products.length,5);
    assert.equal((await api(role,'seller/agreements')).filter(a=>a.signed_at).length,1);
    let selected;
    for(const product of products){
      const detail=await api('buyer','products/'+product.id);
      if(detail.variants.length){selected=detail;break;}
    }
    assert.ok(selected);
    const qty=role==='seller-a'?2:1;
    picks.push({role,detail:selected,variant:selected.variants[0],qty});
    const seller=await go(role,'/seller?lang=en&tab=inventory');
    await seller.locator('[data-form="variant"][data-id="'+selected.id+'"]').first().waitFor({state:'attached'});
    await seller.locator('#inventory-'+selected.id+' summary').first().click();
    await fit(seller);
  }
  const admin=await go('staff','/admin?lang=ar&tab=products');
  await admin.locator('.moderation-item').first().waitFor();
  assert.equal(await admin.locator('html').getAttribute('dir'),'rtl');
  await fit(admin);
  log('Two signed and approved shops, ten moderated products, seller inventory and Arabic staff review');
  const readinessPage=await go('staff','/admin?lang=en&tab=readiness');
  await readinessPage.getByRole('heading',{name:'Launch readiness'}).waitFor();
  await readinessPage.getByText('Manual COD configured',{exact:true}).waitFor();
  assert.equal(await readinessPage.getByText('Not verified',{exact:true}).count(),3);
  await fit(readinessPage);
  await go('staff','/admin?lang=ar&tab=readiness');
  await readinessPage.getByRole('heading',{name:'جاهزية الإطلاق'}).waitFor();
  await readinessPage.getByText('الدفع اليدوي عند الاستلام مُعدّ',{exact:true}).waitFor();
  await fit(readinessPage);
  log('Read-only launch readiness is reachable in both languages without asserting provider or financial verification');
  const buyer=pages.get('buyer');
  for(const pick of picks){
    await go('buyer','/product/'+pick.detail.id+'?lang=en');
    const add=buyer.locator('[data-form="bag-add"]');
    await add.waitFor();
    await add.locator('[name=variant]').selectOption(pick.variant.id);
    await add.locator('[name=quantity]').fill(String(pick.qty));
    if(pick.role==='seller-a'){
      const favorite=buyer.locator('[data-favorite="'+pick.detail.id+'"]').first();
      await change(buyer,favorite,'PATCH','favorites/'+pick.detail.id);
      assert.equal((await api('buyer','favorite-ids')).includes(pick.detail.id),true);
    }
    await add.getByRole('button',{name:'Add to bag'}).click();
    await buyer.locator('#bag-added').getByText('Added to your bag.').waitFor();
  }
  await go('buyer','/bag?lang=en');
  await buyer.locator('[data-form=bag-quantity]').first().waitFor();
  assert.equal(await buyer.locator('[data-form=bag-quantity]').count(),2);
  await fit(buyer);
  await buyer.reload({waitUntil:'domcontentloaded'});
  await buyer.locator('[data-form=bag-quantity]').first().waitFor();
  assert.equal(await buyer.locator('[data-form=bag-quantity]').count(),2);
  const quoteForm=buyer.locator('[data-form=quote]');
  await quoteForm.waitFor();
  await quoteForm.locator('[name=governorate]').selectOption('Damascus');
  const city=quoteForm.locator('[name=city]');
  if(await city.evaluate(el=>el.tagName==='SELECT'))await city.selectOption({index:1});
  else await city.fill('Malki');
  const quote=await submit(buyer,quoteForm,'POST','checkout/quote',{name:'Fictional QA buyer',address:'QA only - no actual delivery',phone:'+963000000000'});
  assert.equal(quote.shipments.length,2);
  const subtotal=picks.reduce((sum,p)=>sum+p.qty*p.variant.price,0);
  assert.equal(quote.subtotal,subtotal);
  assert.equal(quote.total,subtotal+quote.delivery);
  const orderForm=buyer.locator('[data-form=checkout]');
  await orderForm.waitFor();
  assert.equal(quote.policies.version,'qa-1');
  await orderForm.locator('[name=acceptedPolicies]').check();
  await submit(buyer,orderForm,'POST','orders');
  await buyer.waitForURL(url=>url.pathname==='/orders',{waitUntil:'domcontentloaded'});
  const rows=await api('buyer','orders');
  assert.equal(rows.length,2);
  const order=rows[0].order_id;
  assert.ok(rows.every(row=>row.order_id===order));
  assert.deepEqual(await api('buyer-two','orders?ref='+order),[]);
  for(const pick of picks){
    const item=await api('buyer','products/'+pick.detail.id);
    assert.equal(item.variants.find(v=>v.id===pick.variant.id).stock,pick.variant.stock-pick.qty);
  }
  log('Buyer favorites, variant bag, reload persistence, exact quote, single two-seller order and reserved stock');
  const shipments=[];
  for(const pick of picks){
    const shipment=await findShipment(pick.role,order);
    shipments.push({...shipment,role:pick.role});
    const other=pick.role==='seller-a'?'seller-b':'seller-a';
    await api(other,'seller/shipments/'+shipment.id+'/events','GET',undefined,404);
    const alerts=await api(pick.role,'notifications?workspace=seller');
    assert.equal(alerts.items.filter(n=>n.kind==='seller_order_new'&&n.target_id===order).length,1);
    for(const state of ['accepted','ready']){
      const seller=await go(pick.role,'/seller?lang=en&tab=orders');
      await change(seller,seller.locator('[data-action="seller/shipments/'+shipment.id+'"][data-state="'+state+'"]'),'PATCH','seller/shipments/'+shipment.id);
    }
    for(const state of ['picked_up','out_for_delivery','delivered'])await revise(shipment,state);
  }
  const delivered=await api('buyer','orders?ref='+order);
  assert.ok(delivered.every(r=>r.shipment_status==='delivered'&&r.shipment_collected===null));
  await go('buyer','/orders?lang=ar&ref='+order);
  await buyer.getByText('تم التسليم · تحصيل المبلغ بانتظار التحقق').first().waitFor();
  await fit(buyer);
  log('Seller isolation, incoming notifications, accept/prepare, staff pickup/delivery, Arabic buyer tracking; cash not inferred');
  for(const sh of shipments){
    const page=await go('staff','/admin?lang=en&tab=shipments&shipment='+sh.id+'&ref='+order);
    const form=page.locator('[data-form="shipment-collection"][data-id="'+sh.id+'"]');
    await submit(page,form,'POST','admin/shipments/'+sh.id+'/collection',{
      amount:(sh.subtotal+sh.delivery)/100,reference:'QA-'+sh.id.slice(0,8),note:'Fictional evidence from QA test only',confirmed:true
    });
  }
  const returning=delivered.find(r=>r.product_id===picks[0].detail.id);
  await go('buyer','/orders?lang=en&ref='+order);
  await submit(buyer,buyer.locator('[data-form="buyer-return"][data-id="'+returning.id+'"]'),'PATCH','orders/'+returning.id,{quantity:1,reason:'Fictional QA wrong size'});
  for(const [state,fields] of [
    ['cod_return_approve',{reason_code:'seller_error'}],
    ['cod_return_received',{fee:2500}],
    ['cod_return_refund',{refund_confirmed:true,restock_quantity:1}]
  ]){
    const page=await go('staff','/admin?lang=en&tab=orders&ref='+order);
    const form=page.locator('[data-form="cod-return"][data-id="'+returning.id+'"]');
    await submit(page,form,'PATCH','admin/orders/'+returning.id,{state,note:'Fictional QA evidence',...fields});
  }
  const after=await api('buyer','orders?ref='+order);
  const returned=after.find(row=>row.id===returning.id);
  assert.equal(returned.refund_amount,picks[0].variant.price);
  assert.equal(returned.return_delivery_fee,250000);
  assert.equal(after.find(row=>row.id!==returning.id).refund_amount,null);
  const restored=await api('buyer','products/'+picks[0].detail.id);
  assert.equal(restored.variants.find(v=>v.id===picks[0].variant.id).stock,picks[0].variant.stock-1);
  log('Explicit cash collection, one-unit return, seller-paid fee, refund evidence and exact single-unit restock');
  for(const [i,sh] of shipments.entries()){
    const page=await go('staff','/admin?lang=en&tab=shipments&shipment='+sh.id+'&ref='+order);
    if(i===0){
      const form=page.locator('[data-form="carrier-cash-receipt"]');
      await form.locator('..').locator('summary').click();
      await submit(page,form,'POST','admin/carrier-receipts',{amount:quote.total/100,reference,received_on:date,confirmed:true});
      await go('staff','/admin?lang=en&tab=shipments&shipment='+sh.id+'&ref='+order);
    }
    const alloc=page.locator('[data-form="carrier-remittance"][data-id="'+sh.id+'"]');
    await submit(page,alloc,'POST','admin/shipments/'+sh.id+'/remittances',{reference,amount:(sh.subtotal+sh.delivery)/100,confirmed:true});
    const totals=(await api(sh.role,'seller/finance')).totals;
    const expectedNet=Math.round(picks[i].variant.price*.9)-(i===0?250000:0);
    assert.equal(totals.sellerNet,expectedNet);
    await go('staff','/admin?lang=en&tab=shipments&shipment='+sh.id+'&ref='+order);
    await submit(page,page.locator('[data-form="seller-payout"][data-id="'+sh.id+'"]'),'POST','admin/shipments/'+sh.id+'/payouts',{
      amount:expectedNet/100,reference:'QA-PAYOUT-'+i,paid_on:date,confirmed:true
    });
    const settled=(await api(sh.role,'seller/finance')).totals;
    assert.equal(settled.balanceAfterPayouts,0);
    const ledger=await api(sh.role,'seller/finance/ledger');
    assert.equal(ledger.entries.reduce((sum,e)=>sum+e.seller_balance_effect,0),0);
    const seller=await go(sh.role,'/seller?lang=ar&tab=finance');
    await seller.locator('#settlement-ledger').waitFor();
    await fit(seller);
  }
  const receipts=await api('staff','admin/carrier-receipts');
  assert.equal(receipts[0].remaining,0);
  const finance=(await api('staff','admin/finance')).totals;
  assert.equal(finance.cashCollected,quote.total);
  assert.equal(finance.cashRemitted,quote.total);
  assert.equal(finance.cashAwaitingRemittance,0);
  assert.equal(finance.balanceAfterPayouts,0);
  const staffFinance=await go('staff','/admin?lang=en&tab=finance');
  await staffFinance.locator('#settlement-ledger').waitFor();
  await fit(staffFinance);
  log('Carrier receipt allocated exactly across shops; two confirmed fictional seller payouts; zero unexplained balances');
  const reviewed=picks[1];
  await go('buyer','/product/'+reviewed.detail.id+'?lang=en');
  const review=buyer.locator('[data-form=product-review]');
  await review.locator('[name=rating][value="5"]').check();
  await submit(buyer,review,'POST','products/'+reviewed.detail.id+'/reviews',{comment:'Fictional QA verified purchase review'});
  log('Verified-purchase product review through buyer UI');
  // Separate cancellation cases must not disturb the completed order or finance.
  for(const accepted of [false,true]){
    const p=picks[1];
    const details=await api('buyer','products/'+p.detail.id);
    const stock=details.variants.find(v=>v.id===p.variant.id).stock;
    const items=[{id:p.detail.id,variant:p.variant.id,quantity:1,price:p.variant.price}];
    const address={name:'Fictional QA buyer',governorate:'Damascus',city:'Malki',address:'QA only - no actual delivery',phone:'+963000000000'};
    const q=await api('buyer','checkout/quote','POST',{address,items});
    const data={id:crypto.randomUUID(),items,address,mode:q.mode,delivery:q.delivery,fees:q.fees,acceptedPolicies:true,policyRevision:q.policies.revision};
    await api('buyer','orders','POST',data);
    await api('buyer','orders','POST',data,200);
    const sh=await findShipment(p.role,data.id);
    if(accepted)await api(p.role,'seller/shipments/'+sh.id,'PATCH',{state:'accepted'});
    await go('buyer','/orders?lang=en&ref='+data.id);
    await change(buyer,buyer.locator('[data-action="shipments/'+sh.id+'"][data-state="'+(accepted?'request_cancellation':'cancelled')+'"]'),'PATCH','shipments/'+sh.id);
    if(accepted)await revise(sh,'cancelled');
    const cancelled=await api('buyer','orders?ref='+data.id);
    assert.equal(cancelled[0].shipment_status,'cancelled');
    const restored=await api('buyer','products/'+p.detail.id);
    assert.equal(restored.variants.find(v=>v.id===p.variant.id).stock,stock);
  }
  log('Direct cancellation before receipt and staff escalation after receipt; checkout replay does not double reserve');
  const applicant=await go('buyer-two','/seller/signup?lang=en');
  const application=applicant.locator('[data-form=register]');
  await application.waitFor();
  await application.locator('[name=departments][value=feeding]').check();
  await submit(applicant,application,'POST','seller/register',{name:'QA third shop',description:'Fictional isolated QA seller application',region:'Damascus',city:'Malki',address:'QA-only fictional pickup address',phone:'+963000000000'});
  await applicant.waitForURL(url=>url.pathname==='/seller',{waitUntil:'domcontentloaded'});
  const shop=(await api('buyer-two','me')).seller;
  assert.equal(shop.state,'pending');
  await api('buyer-two','seller/dashboard','GET',undefined,403);
  const agreementPage=await go('staff','/admin?lang=en&tab=agreements&focus='+shop.id);
  await submit(agreementPage,agreementPage.locator('[data-form=agreement]'),'POST','admin/agreements',{
    seller_id:shop.id,title:'QA agreement only',body:'Fictional test agreement for a disposable QA shop; no real legal commitment.'
  });
  const signed=(await api('buyer-two','seller/agreements'))[0];
  await go('buyer-two','/seller?lang=en&tab=agreements');
  await submit(applicant,applicant.locator('[data-form=sign][data-id="'+signed.id+'"]'),'PATCH','seller/agreements/'+signed.id,{name:'Fictional QA shop signer',consent:true});
  await go('staff','/admin?lang=en&tab=sellers&focus='+shop.id);
  await change(agreementPage,agreementPage.locator('[data-action="admin/sellers/'+shop.id+'"][data-state=approved]'),'PATCH','admin/sellers/'+shop.id);
  assert.equal((await api('buyer-two','me')).seller.state,'approved');
  await go('buyer-two','/seller?lang=en&tab=new');
  const listing=applicant.locator('[data-form=product]');
  await listing.waitFor();
  await listing.locator('[name=upload-0]').setInputFiles('public/assets/sample-bibs.webp');
  await listing.locator('[name=upload-1]').setInputFiles('public/assets/sample-swaddle.webp');
  await submit(applicant,listing,'POST','seller/products',{
    name_en:'QA cotton bib',name_ar:'مريلة قطنية تجريبية',description_en:'Fictional cotton bib for isolated acceptance testing only.',description_ar:'مريلة قطنية افتراضية لاختبار التطبيق المحلي فقط.',category:'feeding',material:'قطن',material_en:'Cotton',size:'٢٠ سم',size_en:'20 cm',care:'غسيل يدوي',care_en:'Hand wash',age_months:6,price:23000,stock:3
  });
  await applicant.waitForURL(url=>url.searchParams.get('tab')==='listings',{waitUntil:'domcontentloaded'});
  const listingId=(await api('buyer-two','seller/dashboard')).products[0].id;
  await api('buyer','products/'+listingId,'GET',undefined,404);
  const moderationPage=await go('staff','/admin?lang=en&tab=products&focus='+listingId);
  await submit(moderationPage,moderationPage.locator('[data-form=reject][data-id="'+listingId+'"]'),'PATCH','admin/products/'+listingId,{note:'QA correction requested: improve product title'});
  await go('buyer-two','/seller?lang=en&tab=listings&edit='+listingId);
  await submit(applicant,applicant.locator('[data-form=product][data-id="'+listingId+'"]'),'PATCH','seller/products/'+listingId,{name_en:'QA cotton feeding bib'});
  await applicant.waitForURL(url=>!url.searchParams.has('edit'),{waitUntil:'domcontentloaded'});
  await go('staff','/admin?lang=en&tab=products&focus='+listingId);
  await change(moderationPage,moderationPage.locator('[data-action="admin/products/'+listingId+'"][data-state=approve]'),'PATCH','admin/products/'+listingId);
  assert.equal((await api('buyer','products/'+listingId)).name_en,'QA cotton feeding bib');
  await go('buyer','/product/'+listingId+'?lang=ar');
  await buyer.locator('[data-form=bag-add]').waitFor();
  await fit(buyer);
  log('Seller application form, signed agreement, staff approval, real local photo upload, rejection, correction and public product approval');
  const accountPage=await go('buyer-two','/account?lang=ar');
  const logout=accountPage.locator('[data-form=logout-all]');
  await logout.waitFor();await logout.locator('[name=confirmed]').check();
  await submit(accountPage,logout,'POST','auth/logout-all');
  await accountPage.waitForURL(url=>url.pathname==='/login',{waitUntil:'domcontentloaded'});
  assert.equal((await api('buyer-two','me')).signedIn,false);
  assert.equal((await api('buyer','me')).signedIn,true);
  assert.equal((await api('staff','me')).admin,true);
  log('Arabic account security: all-device logout revoked only the selected native account');
  const snapshotResult=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Local backup rehearsal timed out')),45000);
    const receive=result=>{if(result?.kind==='backup-result'){clearTimeout(timeout);pilot.off('message',receive);resolve(result);}};
    pilot.on('message',receive);
  });
  pilot.send({kind:'verify-backup'});
  const backup=await snapshotResult;
  assert.equal(backup.ok,true,backup.error);
  assert.ok(backup.tables>=29&&backup.rows>0);
  log('Disposable PostgreSQL snapshot restored and all '+backup.tables+' table checksums matched ('+backup.rows+' fixture rows)');
  console.log('MANUAL JOURNEY PASSED '+JSON.stringify({order,shipments:shipments.length,subtotalSyp:subtotal/100,deliverySyp:quote.delivery/100,collectedSyp:quote.total/100,refundSyp:returned.refund_amount/100,returnFeeSyp:returned.return_delivery_fee/100,commissionSyp:finance.commission/100,payoutSyp:finance.sellerPayouts/100,balanceAfterPayoutsSyp:finance.balanceAfterPayouts/100}));
}finally{
  await browser?.close();
  pilot.kill();
  if(pilot.exitCode===null)await once(pilot,'exit');
}

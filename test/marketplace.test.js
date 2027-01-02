const verifiedReviewVideo='AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAAIZnJlZQAAACFtZGF0AAAAFWWIhAAV//73ye/AputbW7W/YAEA+QAAAxRtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAB1MAABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACP3RyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAB1MAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAIAAAACAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAdTAAAAAAAAEAAAAAAbdtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAAeAAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAFibWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABInN0YmwAAAC+c3RzZAAAAAAAAAABAAAArmF2YzEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAIAAgAEgAAABIAAAAAAAAAAEUTGF2YzYzLjEuMTAyIGxpYngyNjQAAAAAAAAAAAAAAAAY//8AAAA0YXZjQwFkAAr/4QAXZ2QACqzZSWwEQAAAB4AAAAMAg8SJZYABAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAAAYAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAEAB4AAAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAABAAAAAQAAABRzdHN6AAAAAAAAABkAAAABAAAAFHN0Y28AAAAAAAAAAQAAADAAAABhdWR0YQAAAFltZXRhAAAAAAAAACFoZGxyAAAAAAAAAABtZGlyYXBwbAAAAAAAAAAAAAAAACxpbHN0AAAAJKl0b28AAAAcZGF0YQAAAAEAAAAATGF2ZjYzLjEuMTAy';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import worker from '../worker/index.js';
import { postgresDatabase } from '../server/postgres.js';
import { simulateJoudUpdate } from '../scripts/joud-demo.mjs';
import { seedPilotCatalog,rehearsePilotJourney,pilotSettings } from '../scripts/pilot-catalog.mjs';

const origin = 'https://momty.test';
const admin = ['admin','admin@momty.test'];
const seller = ['seller','seller@momty.test'];
const other = ['other','other@momty.test'];
const buyer = ['buyer','buyer@momty.test'];
const address={governorate:'Damascus',city:'Damascus',address:'Test street, Building 1',phone:'+963999000123'};
const checkoutData=items=>({id:crypto.randomUUID(),items,address,delivery:0,mode:'request'});

const engines = [];
afterEach(async () => {
  for (const close of engines.splice(0)) await close();
});

async function postgresFixture() {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  engines.push(() => pg.close());
  for (const name of readdirSync('supabase/migrations').filter(name=>name.endsWith('.sql')).sort()) {
    await pg.transaction(tx => tx.exec(readFileSync('supabase/migrations/'+name,'utf8')));
  }
  return postgresDatabase(run => pg.transaction(async tx => {
    await tx.exec('SET LOCAL search_path = momty, pg_catalog');
    return run({
      async query(sql, args) {
        const result = await tx.query(sql, args);
        return {...result, rowCount: result.affectedRows};
      }
    });
  }));
}

function sqliteFixture() {
  const sqlite = new DatabaseSync(':memory:');
  engines.push(() => sqlite.close());
  for (const name of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
  }
  function prepare(sql, params = []) {
    const statement = sqlite.prepare(sql);
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => statement.get(...params) || null,
      all: async () => ({ results: statement.all(...params) }),
      run: () => ({ meta: statement.run(...params) })
    };
  }
  async function batch(statements) {
    sqlite.exec('BEGIN');
    try {
      const results=statements.map(statement=>statement.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }
  return {prepare, batch};
}

// Fixture-only commercial approval; never used by the hosted worker.
const testPolicies={MOMTY_LIVE_CHECKOUT_APPROVED:'1',MOMTY_POLICY_VERSION:'qa-1',
  MOMTY_TERMS_URL:'https://momty.test/qa-terms',MOMTY_PRIVACY_URL:'https://momty.test/qa-privacy',
  MOMTY_SUPPORT_EMAIL:'qa-support@momty.test'};
const testPolicyRevision=JSON.stringify([testPolicies.MOMTY_POLICY_VERSION,testPolicies.MOMTY_TERMS_URL,testPolicies.MOMTY_PRIVACY_URL]);
async function setup(options = {}) {
  const postgres = process.argv.includes('--postgres');
  const db = postgres ? await postgresFixture() : sqliteFixture();
  await options.seed?.(db);
  const env = { DB:db,MOMTY_ADMIN_EMAIL:admin[1], ...testPolicies, ...options.env };
  options.captureEnv?.(env);
  return async (path, method='GET', user, body, requestOrigin=origin, session) => {
    const headers = { origin:requestOrigin };
    if (session) headers.cookie = session;
    if (user) {
      headers['oai-authenticated-user-id'] = user[0];
      headers['oai-authenticated-user-email'] = user[1];
    }
    if(path==='orders'&&method==='POST'&&body&&env.VERCEL_ENV==='production'&&!options.explicitConsent&&body.acceptedPolicies===undefined)
      body={...body,acceptedPolicies:true,policyRevision:testPolicyRevision};
    if (body) headers['content-type'] = 'application/json';
    const response = await worker.fetch(new Request(origin + '/api/' + path, {
      method, headers, body:body ? JSON.stringify(body) : undefined
    }),env);
    const payload=response.headers.get('content-type')?.match(/^(image|video)\//)
      ? Buffer.from(await response.arrayBuffer()) : await response.json();
    return [response.status,payload, ...(session || options.headers ? [response.headers] : [])];
  };
}

const product = {
  name_en:'Baby bib',name_ar:'مريلة طفل',
  description_en:'Cotton baby feeding bib',description_ar:'مريلة قطنية لإطعام الطفل',
  photo:'https://example.com/bib.webp',
  photos:['https://example.com/bib.webp','https://example.com/bib-side.webp','https://example.com/bib-back.webp'],
  material:'Cotton',material_en:'Cotton',size:'One size',care:'Machine wash cold',age_months:6,category:'feeding',price:19500,stock:2
};

test('support shows only valid public contacts and matches staff readiness',async()=>{
  const request=await setup({env:{MOMTY_SUPPORT_EMAIL:' help@example.org ',MOMTY_SUPPORT_WHATSAPP:'+963911111111'}});
  const contact={email:'help@example.org',whatsapp:'+963911111111'};
  assert.deepEqual(await request('support'),[200,contact]);
  assert.deepEqual((await request('admin/readiness','GET',admin))[1].support,contact);
  const invalid=await setup({env:{MOMTY_SUPPORT_EMAIL:'x@y.org?bcc=evil',MOMTY_SUPPORT_WHATSAPP:'javascript:1'}});
  assert.deepEqual(await invalid('support'),[200,{email:null,whatsapp:null}]);
});

test('production checkout stays closed without explicitly published manual rates',async()=>{
  for (const mode of ['request','cod']) {
    const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:mode}});
    assert.equal((await request('me'))[1].checkoutPaused,true);
    assert.equal((await request('me','GET',buyer))[1].checkoutPaused,true);
    const data=checkoutData([{id:crypto.randomUUID(),price:100,quantity:1}]);
    for (const path of ['checkout/quote','orders']) {
      assert.deepEqual(await request(path,'POST',buyer,data),[409,{error:'checkout_paused'}]);
    }
  }
});

async function signSellerAgreement(request,account) {
  const [issued,agreement]=await request('admin/agreements','POST',admin,{
    seller_id:account[0],title:'Momty seller agreement',body:'The seller agrees to follow Momty marketplace rules and operating requirements.'
  });
  assert.equal(issued,201);
  const [,issuedAgreements]=await request('seller/agreements','GET',account);
  const agreementRecord=issuedAgreements.find(item=>item.title==='Momty seller agreement');
  assert.ok(agreementRecord);
  const [signed]=await request('seller/agreements/'+agreementRecord.id,'PATCH',account,{name:account[0]+' Test Seller',consent:true});
  assert.equal(signed,200);
  return agreement;
}
async function approveSeller(request,account) {
  await signSellerAgreement(request,account);
  return request('admin/sellers/'+account[0],'PATCH',admin,{state:'approved'});
}

test('seller approval and operations require a signed agreement',async()=>{
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Agreement gate shop'});
  assert.deepEqual(await request('admin/sellers/seller','PATCH',admin,{state:'approved'}),[409,{error:'agreement_required'}]);
  assert.equal((await request('seller/dashboard','GET',seller))[0],403);
  await signSellerAgreement(request,seller);
  assert.equal((await request('admin/sellers/seller','PATCH',admin,{state:'approved'}))[0],200);
  assert.equal((await request('seller/dashboard','GET',seller))[0],200);
});

test('incomplete legacy listings stay private and cannot be purchased',async()=>{
  const request=await setup({seed:async db=>{
    await db.prepare("INSERT INTO sellers(id,email,name,state) VALUES('legacy','legacy@momty.test','Legacy shop','approved')").run();
    await db.prepare(`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,currency,facts)
      VALUES('legacy-product','legacy','Legacy item','منتج قديم','Legacy item','منتج قديم','feeding','https://example.com/legacy.webp',10000,2,'active','approved','SYP','{}')`).run();
  }});
  assert.deepEqual(await request('products'),[200,[]]);
  assert.equal((await request('products/legacy-product'))[0],404);
  const [checkoutStatus]=await request('orders','POST',buyer,checkoutData([{id:'legacy-product',quantity:1,price:10000}]));
  assert.notEqual(checkoutStatus,201);
  assert.deepEqual(await request('orders','GET',buyer),[200,[]]);
});

test('product approval rejects missing listing facts and restores visibility only after correction',async()=>{
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Facts gate shop'});
  assert.equal((await approveSeller(request,seller))[0],200);
  const incomplete={...product,material:'',size:'',care:'',age_months:''};
  const [created,{id}]=await request('seller/products','POST',seller,incomplete);
  assert.equal(created,201);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],409);
  assert.equal((await request('products/'+id))[0],404);
  const edit={...product,revision:1,expected_stock:2,expected_price:19500};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,edit))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:2}))[0],200);
  assert.equal((await request('products/'+id))[0],200);
});

test('admin tabs fetch only the data needed by the selected workspace',async()=>{
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Admin tab shop'});
  assert.equal((await approveSeller(request,seller))[0],200);
  await request('seller/products','POST',seller,product);
  const [productStatus,productTab]=await request('admin?tab=products','GET',admin);
  assert.equal(productStatus,200);
  assert.equal(productTab.products.length,1);
  assert.deepEqual(productTab.orders,[]);
  assert.equal(productTab.totals,null);
  const [overviewStatus,overview]=await request('admin?tab=overview','GET',admin);
  assert.equal(overviewStatus,200);
  assert.equal(overview.totals.pending_products,1);
  assert.deepEqual(overview.products,[]);
});

test('seller approval, scoping, moderation and buyer order lifecycle', async () => {
  const request = await setup();
  assert.deepEqual(await request('me'),[200,{signedIn:false}]);
  assert.deepEqual(await request('products/retired-demo-product'), [404, {error:'not_found'}]);
  assert.equal((await request('admin','GET',buyer))[0],403);
  assert.equal((await request('seller/register','POST',seller,{name:'Test store'},'https://foreign.test'))[0],403);
  assert.equal((await request('seller/register','POST',seller,{name:'Test store'}))[0],201);
  assert.equal((await request('seller/products','POST',seller,product))[0],403);
  const [,profile] = await request('me','GET',seller);
  const shopSlug = profile.seller.shop_slug;
  assert.match(shopSlug,/^[a-f0-9]{32}$/);
  assert.deepEqual(await request('stores'), [200,[]]);
  assert.equal((await request('stores/' + shopSlug))[0],404);
  for (const id of [seller[0],other[0]]) {
    if (id === 'other') await request('seller/register','POST',other,{name:'Other store'});
    assert.equal((await approveSeller(request,id==='other'?other:seller))[0],200);
  }
  const [created,{id}] = await request('seller/products','POST',seller,product);
  assert.equal(created,201);
  assert.deepEqual(await request('products'),[200,[]]);
  const [,shops] = await request('stores');
  assert.deepEqual(shops.find(shop => shop.slug === shopSlug), {slug:shopSlug,name:'Test store',banner:'',logo:''});
  assert.deepEqual((await request('stores/' + shopSlug))[1].products, []);
  assert.equal((await request('seller/products/' + id,'PATCH',other,{state:'submit',revision:1}))[0],409);
  assert.deepEqual(await request('products'),[200,[]]);
  assert.equal((await request('admin/products/' + id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  const [,publicProduct] = await request('products/' + id);
  assert.equal(publicProduct.stock,2);
  assert.equal(publicProduct.shop_slug,shopSlug);
  const {variants,...storeProduct}=publicProduct;
  assert.deepEqual((await request('stores/' + shopSlug))[1].products,[storeProduct]);
  const checkout = checkoutData([{id,quantity:2,price:19500}]);
  assert.equal((await request('orders','POST',buyer,checkout))[0],201);
  assert.equal((await request('orders','POST',buyer,checkout))[0],200);
  assert.equal((await request('orders','POST',other,{...checkout,id:crypto.randomUUID()}))[0],409);
  assert.equal((await request('products/' + id))[1].stock,0);
  assert.equal((await request('seller/products/' + id,'PATCH',seller,{...product,revision:1,expected_stock:2,expected_price:19500}))[0],409);
  const [,dashboard] = await request('seller/dashboard','GET',seller);
  const item = dashboard.orders[0];
  assert.equal(item.buyer_email,buyer[1]);
  assert.equal((await request('seller/dashboard','GET',other))[1].orders.length,0);
  assert.equal((await request('orders/'+item.id,'PATCH',buyer,{action:'request_cancellation'}))[0],409);
  assert.equal((await request('seller/orders/'+item.id,'PATCH',seller,{state:'accepted'}))[0],200);
  assert.equal((await request('orders/'+item.id,'PATCH',buyer,{action:'cancel'}))[0],409);
  assert.equal((await request('orders/'+item.id,'PATCH',other,{action:'request_cancellation'}))[0],409);
  for (let attempt=0;attempt<2;attempt++) {
    assert.equal((await request('orders/'+item.id,'PATCH',buyer,{action:'request_cancellation'}))[0],200);
  }
  assert.ok((await request('orders','GET',buyer))[1][0].cancellation_requested);
  const [,staffDashboard]=await request('admin','GET',admin);
  assert.ok(staffDashboard.orders.find(order=>order.id===item.id).cancellation_requested);
  assert.equal(staffDashboard.audit.filter(entry=>entry.kind==='cancellation_support'&&entry.target===item.id).length,1);
  const reference=checkout.id.slice(0,8);
  const [,history]=await request('admin/order-history?ref='+reference,'GET',admin);
  assert.equal(history.items[0].order_id,checkout.id);
  assert.equal(history.items[0].buyer_email,buyer[1]);
  assert.equal(history.items[0].photo,product.photo);
  assert.ok(history.events.some(event=>event.kind==='cancellation_support'));
  assert.equal((await request('admin/order-history?ref='+reference,'GET',buyer))[0],403);
  assert.equal((await request('seller/order-history?ref='+reference,'GET',other))[1].items.length,0);
  const date=history.items[0].created_at.slice(0,10);
  const [,ledger]=await request('seller/order-history?state=preparing&from='+date+'&to='+date,'GET',seller);
  assert.equal(ledger.items[0].order_id,checkout.id);
  assert.deepEqual(ledger.events,[]);
  assert.equal((await request('seller/order-history?from=2026-02-30','GET',seller))[0],400);
  assert.equal((await request('admin/orders/'+item.id,'PATCH',seller,{state:'approve_cancellation'}))[0],403);
  for (const expected of [200,409]) {
    assert.equal((await request('admin/orders/'+item.id,'PATCH',admin,{state:'approve_cancellation'}))[0],expected);
  }
  assert.equal((await request('seller/orders/' + item.id,'PATCH',seller,{state:'declined'}))[0],409);
  assert.equal((await request('products/' + id))[1].stock,2);
  assert.equal((await request('orders','GET',buyer))[1][0].state,'declined');
  const unaccepted={...checkout,id:crypto.randomUUID()};
  assert.equal((await request('orders','POST',buyer,unaccepted))[0],201);
  const [,buyerOrders]=await request('orders','GET',buyer);
  const waiting=buyerOrders.find(order=>order.order_id===unaccepted.id);
  assert.equal((await request('orders/'+waiting.id,'PATCH',buyer,{action:'cancel'}))[0],200);
  assert.equal((await request('products/'+id))[1].stock,2);
  assert.equal((await request('admin/products/' + id,'PATCH',admin,{state:'hidden'}))[0],200);
  assert.equal((await request('products/' + id))[0],404);
  assert.equal((await request('seller/products/' + id,'PATCH',seller,{state:'submit',revision:1}))[0],409);
  assert.equal((await request('admin/sellers/' + seller[0],'PATCH',admin,{state:'suspended'}))[0],200);
  assert.equal((await request('stores/' + shopSlug))[0],404);
  assert.equal((await request('stores'))[1].some(shop => shop.slug === shopSlug),false);
});

test('the whole multi-product request rolls back when later stock is unavailable', async () => {
  const request = await setup();
  await request('seller/register','POST',seller,{name:'Test store'});
  assert.equal((await approveSeller(request,seller))[0],200);
  const [,first] = await request('seller/products','POST',seller,product);
  const [,second] = await request('seller/products','POST',seller,{...product,stock:0});
  for (const item of [first,second]) {
    await request('admin/products/' + item.id,'PATCH',admin,{state:'approve',revision:1});
  }
  const id = crypto.randomUUID();
  const items = [first,second].map(item => ({id:item.id,quantity:1,price:product.price}));
  assert.equal((await request('orders','POST',buyer,{...checkoutData(items),id}))[0],409);
  assert.equal((await request('products/' + first.id))[1].stock,2);
  assert.deepEqual(await request('orders','GET',buyer),[200,[]]);
});

test('agreements, listing moderation, inventory, favorites and commission enforce roles', async () => {
  const request = await setup();
  await request('seller/register','POST',seller,{name:'Test store'});
  await request('seller/register','POST',other,{name:'Other store'});
  const document = {seller_id:seller[0],title:'Seller pilot terms',body:'These terms apply to the Momty pilot.'};
  assert.equal((await request('admin/agreements','POST',buyer,document))[0],403);
  assert.equal((await request('admin/agreements','POST',admin,document))[0],201);
  assert.equal((await request('admin/sellers/seller','PATCH',admin,{state:'approved'}))[0],409);
  const [agreement] = (await request('seller/agreements','GET',seller))[1];
  const signature = {name:'Pilot Seller',consent:true};
  assert.equal((await request('seller/agreements/'+agreement.id,'PATCH',other,signature))[0],409);
  assert.equal((await request('seller/agreements/'+agreement.id,'PATCH',seller,signature))[0],200);
  assert.equal((await request('seller/agreements/'+agreement.id,'PATCH',seller,signature))[0],409);
  assert.equal((await request('admin/sellers/seller','PATCH',admin,{state:'approved'}))[0],200);
  const {id} = (await request('seller/products','POST',seller,product))[1];
  assert.equal((await request('seller/products/'+id,'PATCH',seller,{state:'active',revision:1}))[0],400);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'reject',note:'Update photo.',revision:1}))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('seller/products/'+id,'PATCH',seller,{state:'submit',revision:1}))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],409);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:2}))[0],200);
  const inventory = {inventory:true,revision:2,expected_stock:2,expected_price:19500,stock:5,price:20000};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,inventory))[0],200);
  assert.equal((await request('seller/products/'+id,'PATCH',seller,inventory))[0],409);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:2}))[0],409);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:3}))[0],200);
  assert.equal((await request('products/'+id))[1].stock,5);
  assert.equal((await request('favorites/'+id,'PATCH',buyer,{saved:true}))[0],200);
  assert.equal((await request('favorites','GET',buyer))[1][0].id,id);
  assert.deepEqual((await request('favorites','GET',other))[1],[]);
  assert.equal((await request('admin/commission','PATCH',admin,{bps:750}))[0],200);
  await request('orders','POST',buyer,checkoutData([{id,quantity:2,price:20000}]));
  await request('admin/commission','PATCH',admin,{bps:1200});
  const [order] = (await request('seller/dashboard','GET',seller))[1].orders;
  assert.equal(order.commission_bps,750);
  for (const state of ['accepted','shipped','completed']) {
    assert.equal((await request('seller/orders/'+order.id,'PATCH',seller,{state,tracking:'DAM-100'}))[0],200);
  }
  const dashboard = (await request('admin','GET',admin))[1];
  assert.equal(dashboard.totals.orders,1);
  assert.equal(dashboard.totals.completed,1);
  assert.equal(dashboard.totals.commission,3000);
  assert.equal(dashboard.agreements[0].signed_name,'Pilot Seller');
});

test('listing photos and color changes require approval for the exact revision', async () => {
  const request = await setup();
  await request('seller/register','POST',seller,{name:'Color store'});
  assert.equal((await approveSeller(request,seller))[0],200);
  for (const photos of [[],product.photos.slice(0,1),[product.photos[0],product.photos[0]],Array.from({length:6},(_,i)=>'https://example.com/photo-'+i+'.webp')]) {
    assert.deepEqual(await request('seller/products','POST',seller,{...product,photos}),[400,{error:'listing_photo_count'}]);
  }
  assert.equal((await request('seller/products','POST',seller,{...product,photos:[...product.photos.slice(0,2),'http://example.com/not-https.webp']}))[0],400);
  const color={label:'Blue',price:20000,stock:3};
  const twoPhotos=product.photos.slice(0,2);
  const [created,{id}]=await request('seller/products','POST',seller,{...product,photos:twoPhotos,variants:[color]});
  assert.equal(created,201);
  const review=await request('admin','GET',admin);
  assert.equal(review[1].products[0].review_state,'pending');
  assert.equal(review[1].variants[0].label,'Blue');
  assert.equal(review[1].products[0].available_stock,3);
  assert.equal(review[1].products[0].available_price,20000);
  const dashboard=(await request('seller/dashboard','GET',seller))[1];
  assert.equal(dashboard.products[0].available_stock,3);
  const variant=review[1].variants[0].id;
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.deepEqual(JSON.parse((await request('products/'+id))[1].facts).photos,twoPhotos);
  assert.equal(JSON.parse((await request('products/'+id))[1].facts).material_en,'Cotton');
  const [card]=(await request('products?view=cards&stock=1'))[1];
  assert.equal(card.photo,product.photos[0]);
  assert.equal(card.facts,undefined);
  assert.equal(card.price,20000);
  const revision1={revision:1,expected_stock:3,expected_price:20000};
  assert.equal((await request('seller/products/'+id+'/variants/'+variant,'PATCH',seller,{...color,...revision1,expected_stock:4}))[0],409);
  assert.equal((await request('products/'+id))[0],200);
  assert.equal((await request('seller/products/'+id+'/variants','POST',seller,{...color,label:'blue',revision:1}))[0],409);
  assert.equal((await request('products/'+id))[0],200);
  assert.equal((await request('seller/products/'+id+'/variants/'+variant,'PATCH',seller,{...color,...revision1,label:'Navy',stock:4}))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],409);
  const edited={...product,photos:twoPhotos,revision:2,expected_stock:2,expected_price:19500,name_en:'Updated baby bib'};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,edited))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:2}))[0],409);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'reject',note:'Blurred detail photo',revision:3}))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('seller/products/'+id,'PATCH',seller,{state:'submit',revision:3}))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:4}))[0],200);
  const [,published]=await request('products/'+id);
  assert.equal(published.name_en,'Updated baby bib');
  assert.deepEqual(published.variants,[{id:variant,label:'Navy',stock:4,price:20000}]);
});

test('purchased sizes, colors and photos survive listing changes and follow order permissions',async()=>{
  let database;
  const request=await setup({headers:true,seed:db=>{database=db;}});
  const coverBytes=readFileSync('public/assets/mark.png');
  const image=readFileSync('public/assets/sample-bibs.webp');
  const cover='data:image/png;base64,'+coverBytes.toString('base64');
  const optionPhoto='data:image/webp;base64,'+image.toString('base64');
  await request('seller/register','POST',seller,{name:'Snapshot store'});
  assert.equal((await approveSeller(request,seller))[0],200);
  for (const invalid of [cover.slice(0, 2000), cover.replace('image/png','image/jpeg'), 'data:image/png;base64,YnJva2Vu']) {
    const [status, body] = await request('seller/products','POST',seller,{...product,photos:[invalid,...product.photos.slice(1)]});
    assert.equal(status,400);
    assert.equal(body.error,'photo_invalid');
  }
  const attributes={size_ar:'٦ أشهر',size_en:'6 months',color_ar:'أزرق',color_en:'Blue'};
  const originalLabel='٦ أشهر · أزرق | 6 months · Blue';
  const variants=[{attributes,price:20000,stock:3}];
  assert.equal((await request('seller/products','POST',seller,{...product,variants:[{...variants[0],attributes:{size_en:' '}}]}))[0],400);
  assert.equal((await request('seller/products','POST',seller,{...product,variants:[...variants,...variants]}))[0],400);
  const [created,{id}]=await request('seller/products','POST',seller,{...product,photos:[cover,optionPhoto,product.photos[2]],variants});
  assert.equal(created,201);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  const [,listed]=await request('products/'+id);
  const [{id:variant}]=listed.variants;
  assert.equal(listed.variants[0].label,originalLabel);
  assert.deepEqual(JSON.parse(listed.variants[0].attributes),attributes);
  const publicPhotoPath='products/'+id+'/photo?variant='+variant;
  assert.deepEqual((await request(publicPhotoPath))[1],coverBytes);
  const optionPath='seller/products/'+id+'/variants/'+variant;
  const option={...variants[0],revision:1,expected_stock:3,expected_price:20000};
  assert.equal((await request(optionPath,'PATCH',seller,{...option,photo_index:3}))[0],400);
  assert.equal((await request(optionPath,'PATCH',other,{...option,photo_index:1}))[0],403);
  await request('seller/register','POST',other,{name:'Other snapshot store'});
  assert.equal((await approveSeller(request,other))[0],200);
  assert.equal((await request(optionPath,'PATCH',other,{...option,photo_index:1}))[0],409);
  assert.equal((await request(optionPath,'PATCH',seller,{...option,photo_index:1}))[0],200);
  assert.equal((await request(publicPhotoPath))[0],404);
  assert.equal((await request('products/'+id))[0],404);
  const [,pending]=await request('admin?tab=products','GET',admin);
  assert.equal(pending.variants.find(v=>v.id===variant).photo_index,1);
  assert.deepEqual(JSON.parse(pending.variants.find(v=>v.id===variant).attributes),attributes);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],409);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:2}))[0],200);
  assert.deepEqual((await request(publicPhotoPath))[1],image);

  const reordered={...product,photos:[cover,product.photos[2],optionPhoto],revision:2,expected_stock:2,expected_price:19500};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,reordered))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:3}))[0],200);
  assert.equal((await request('products/'+id))[1].variants[0].photo_index,2);
  const legacyStockEdit={...option,revision:3,stock:3,label:originalLabel};
  delete legacyStockEdit.attributes;
  assert.equal((await request(optionPath,'PATCH',seller,{...legacyStockEdit,label:'Freeform changed label'}))[0],400);
  assert.equal((await request(optionPath,'PATCH',seller,legacyStockEdit))[0],200);
  assert.equal((await request('products/'+id))[1].variants[0].photo_index,2);
  assert.deepEqual((await request(publicPhotoPath))[1],image);

  const order=checkoutData([{id,variant,quantity:1,price:20000}]);
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  const [,purchased]=await request('orders?ref='+order.id,'GET',buyer);
  const [item]=purchased;
  assert.deepEqual(JSON.parse(item.variant_attributes),attributes);
  const photoPath='order-items/'+item.id+'/photo';
  assert.equal(item.photo,null);
  assert.equal(item.has_inline_photo,1);
  assert.equal(Object.hasOwn(item,'purchased_photo'),false);
  const edit={...product,revision:3,expected_stock:2,expected_price:19500,name_en:'New bib',name_ar:'مريلة جديدة'};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,edit))[0],200);
  assert.equal((await request('seller/products/'+id+'/variants/'+variant,'PATCH',seller,{
    revision:4,expected_stock:2,expected_price:20000,attributes:{size_en:'12 months',color_ar:'أحمر',color_en:'Red'},price:25000,stock:2
  }))[0],200);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:5}))[0],200);
  const [,updatedListing]=await request('products/'+id);
  assert.equal(updatedListing.photo,product.photo);
  assert.equal(updatedListing.variants[0].photo_index,undefined);
  assert.equal(updatedListing.variants[0].label,'12 months · أحمر | 12 months · Red');
  for (const [path,role] of [['orders?ref='+order.id,buyer],['seller/order-history?ref='+order.id,seller],['admin/order-history?ref='+order.id,admin]]) {
    const [status,data]=await request(path,'GET',role);
    assert.equal(status,200);
    const [row]=data.items||data;
    assert.deepEqual([row.name_en,row.name_ar,row.variant_label,row.unit_price,row.has_inline_photo],
      [product.name_en,product.name_ar,originalLabel,20000,1]);
    assert.deepEqual(JSON.parse(row.variant_attributes),attributes);
    const [imageStatus,bytes,headers]=await request(photoPath,'GET',role);
    assert.equal(imageStatus,200);
    assert.equal(headers.get('content-type'),'image/webp');
    assert.equal(headers.get('cache-control'),'private, no-store');
    assert.deepEqual(bytes,image);
  }
  assert.equal((await request(photoPath,'GET',other))[0],404);
  assert.equal((await request(photoPath))[0],401);
  assert.equal((await request('orders','POST',buyer,order))[0],200);
  await assert.rejects(async()=>database.prepare('UPDATE order_items SET purchased_photo=? WHERE id=?')
    .bind(product.photo,item.id).run(),/purchased_item_snapshot_immutable/);
  await assert.rejects(async()=>database.prepare('UPDATE order_items SET variant_attributes=? WHERE id=?')
    .bind(null,item.id).run(),/purchased_item_snapshot_immutable/);

  const legacyOrder=crypto.randomUUID(), legacyItem=crypto.randomUUID();
  await database.batch([
    database.prepare("INSERT INTO orders(id,buyer_id,buyer_email,currency) VALUES(?,?,?,'SYP')").bind(legacyOrder,...buyer),
    database.prepare(`INSERT INTO order_items(id,order_id,product_id,seller_id,name_en,name_ar,quantity,unit_price,variant_id,variant_label)
      VALUES(?,?,?,?,?,?,1,25000,?,'Red')`).bind(legacyItem,legacyOrder,id,seller[0],edit.name_en,edit.name_ar,variant)
  ]);
  const [,legacy]=await request('orders?ref='+legacyOrder,'GET',buyer);
  assert.equal(legacy[0].variant_attributes,null);
  assert.equal(legacy[0].variant_label,'Red');
  assert.equal(legacy[0].photo,null);
  assert.equal(legacy[0].has_inline_photo,0);
});

test('staff can reject and approve the exact seller submission and the seller can correct it', async () => {
  const request = await setup();
  const path = 'admin/sellers/'+seller[0];
  const note = 'يرجى إضافة موقع المتجر في دمشق';
  const decision = {state:'rejected',revision:1,note};
  const corrected = {name:'Damascus baby shop',description:'Baby supplies in Damascus',revision:1};
  assert.equal((await request('seller/register','POST',seller,{name:'Baby shop',description:'Baby supplies'}))[0],201);
  const [,original] = await request('me','GET',seller);
  assert.equal((await request(path,'PATCH',other,decision))[0],403);
  assert.equal((await request(path,'PATCH',admin,{...decision,note:' '}))[0],400);
  assert.equal((await request(path,'PATCH',admin,decision))[0],200);
  assert.equal((await request(path,'PATCH',admin,decision))[0],409);
  assert.equal((await request(path,'PATCH',admin,{state:'approved',revision:1}))[0],409);
  assert.equal((await request('me','GET',seller))[1].seller.application_rejection_note,note);
  assert.equal((await request('me','GET',other))[1].seller,null);
  assert.equal((await request('admin','GET',admin))[1].totals.pending_sellers,0);
  assert.equal((await request('seller/products','POST',seller,product))[0],403);
  assert.equal((await request('seller/application','PATCH',other,corrected))[0],409);
  assert.equal((await request('seller/application','PATCH',seller,corrected))[0],200);
  assert.equal((await request('seller/application','PATCH',seller,corrected))[0],409);
  const [,updated] = await request('me','GET',seller);
  assert.equal(updated.seller.description,corrected.description);
  assert.equal(updated.seller.shop_slug,original.seller.shop_slug);
  assert.equal(updated.seller.application_revision,2);
  assert.equal(updated.seller.application_rejection_note,null);
  assert.equal((await request('admin','GET',admin))[1].totals.pending_sellers,1);
  await signSellerAgreement(request,seller);
  assert.equal((await request(path,'PATCH',admin,{state:'approved',revision:1}))[0],409);
  assert.equal((await request(path,'PATCH',admin,decision))[0],409);
  assert.equal((await request(path,'PATCH',admin,{state:'approved',revision:2}))[0],200);
  const [created,listing] = await request('seller/products','POST',seller,product);
  assert.equal(created,201);
  assert.equal((await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.equal((await request('stores/'+updated.seller.shop_slug))[1].products[0].id,listing.id);
  const [,adminData] = await request('admin','GET',admin);
  const history = adminData.audit.filter(event=>event.kind==='seller' && event.target===seller[0]);
  assert.equal(history.length,3);
  for (const [state,actor,reason] of [['rejected',admin[1],note],['resubmitted',seller[1],''],['approved',admin[1],'']]) {
    const event = history.find(row=>row.decision===state);
    assert.equal(event.actor,actor);
    assert.equal(event.note,reason);
    assert.ok(event.created_at);
  }
  const [,sellerFeed] = await request('notifications?workspace=seller','GET',seller);
  assert.equal(sellerFeed.items.filter(item=>item.kind==='seller_store_rejected').length,1);
  const [,staffFeed] = await request('notifications?workspace=admin','GET',admin);
  assert.equal(staffFeed.items.filter(item=>item.kind==='admin_store_resubmitted').length,1);
});

test('product search and verified reviews work across the buyer journey', async () => {
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Omar Baby Store'});
  assert.equal((await approveSeller(request,seller))[0],200);
  const [,listing]=await request('seller/products','POST',seller,product);
  const path='products/'+listing.id;
  const search=q=>'products?q='+encodeURIComponent(q);
  const review={rating:5,comment:'ممتازة للاستعمال اليومي'};
  assert.deepEqual((await request(search('cotton bib')))[1],[]);
  await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
  for (const query of ['Cotton bib','مَرْيَلَة','Omar']) assert.equal((await request(search(query)))[1][0].id,listing.id);
  assert.deepEqual((await request(search('cotton bib')+'&category=bath'))[1],[]);
  assert.deepEqual((await request(search('%_')))[1],[]);
  assert.deepEqual((await request('favorite-ids','GET',buyer))[1],[]);
  await request('favorites/'+listing.id,'PATCH',buyer,{saved:true});
  assert.deepEqual((await request('favorite-ids','GET',buyer))[1],[listing.id]);
  assert.deepEqual((await request('favorite-ids','GET',other))[1],[]);
  assert.equal((await request(path+'/reviews','POST',buyer,review))[0],403);
  const order=checkoutData([{id:listing.id,quantity:1,price:product.price}]);
  assert.equal((await request('checkout/quote','POST',buyer,order))[0],200);
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  assert.equal((await request(path+'/reviews','POST',buyer,review))[0],403);
  const [,orders]=await request('orders','GET',buyer);
  for (const state of ['accepted','shipped','completed']) {
    assert.equal((await request('seller/orders/'+orders[0].id,'PATCH',seller,{state,tracking:'DAM-120'}))[0],200);
  }
  assert.equal((await request(path+'/reviews','GET',buyer))[1].eligible,true);
  assert.equal((await request(path+'/reviews','POST',other,review))[0],403);
  assert.equal((await request(path+'/reviews','POST',buyer,{rating:6}))[0],400);
  assert.equal((await request(path+'/reviews','POST',buyer,review))[0],200);
  assert.equal((await request(search('bib')))[1][0].rating_total,5);
  const publicReview=(await request(path+'/reviews'))[1].reviews[0];
  assert.deepEqual(Object.keys(publicReview).sort(),['comment','rating','updated_at']);
  assert.equal(publicReview.comment,review.comment);
  assert.equal((await request(path+'/reviews','POST',buyer,{rating:4}))[0],200);
  assert.equal((await request(path))[1].review_count,1);
  assert.equal((await request(path))[1].rating_total,4);
  assert.deepEqual((await request(path+'/reviews','GET',buyer))[1].own,{rating:4,comment:''});
  const media={type:'image',content:'data:image/webp;base64,'+readFileSync('public/assets/sample-bibs.webp').toString('base64')};
  assert.equal((await request(path+'/reviews','POST',other,{...review,media}))[0],403);
  assert.equal((await request(path+'/reviews','POST',buyer,{...review,media:{type:'image',content:'https://example.com'}}))[0],400);
  assert.equal((await request(path+'/reviews','POST',buyer,{...review,media}))[0],200);
  const photo=(await request(path+'/reviews'))[1].reviews[0].media;
  assert.equal(photo.type,'image/webp');
  assert.equal((await request(photo.url.slice(5)))[0],200);
  assert.equal((await request(path+'/reviews','POST',buyer,{...review,media:{type:'video/mp4',content:verifiedReviewVideo}}))[0],200);
  const clip=(await request(path+'/reviews'))[1].reviews[0].media;
  assert.equal((await request(photo.url.slice(5)))[0],404);
  assert.deepEqual((await request(clip.url.slice(5)))[1],Buffer.from(verifiedReviewVideo,'base64'));
  assert.equal((await request(path+'/reviews','POST',buyer,review))[0],200);
  assert.equal((await request(clip.url.slice(5)))[0],200);
  assert.equal((await request(path+'/reviews','POST',buyer,{...review,media:null}))[0],200);
  assert.equal((await request(clip.url.slice(5)))[0],404);
  await request('admin/products/'+listing.id,'PATCH',admin,{state:'hidden'});
  assert.equal((await request(path+'/reviews'))[0],404);
});

test('catalog applies age, SYP budget and variant stock before limiting the results', async () => {
  const request = await setup({seed:async db => {
    await db.prepare("INSERT INTO sellers(id,email,name,state) VALUES('catalog','catalog@momty.test','Catalog shop','approved')").run();
    await db.prepare(`INSERT INTO seller_agreements(id,seller_id,title,body,issued_by,signed_name,signed_email,signed_at)
      VALUES('catalog-agreement','catalog','Catalog agreement','Signed catalog fixture','admin','Catalog Seller','catalog@momty.test',CURRENT_TIMESTAMP)`).run();
    const insert = db.prepare(`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,
      price,stock,state,review_state,currency,facts,created_at)
      VALUES(?,'catalog','Cotton bib','مريلة قطنية','Cotton bib','مريلة قطنية','feeding',?,19500,3,?,'approved',?,?,?)`);
    const listing = (id,facts,createdAt,currency='SYP',state='active') => insert.bind(id,product.photo,state,currency,facts,createdAt);
    const recent = '2026-12-22 12:00:00';
    const validFacts = age => JSON.stringify({age_months:age,material:'Cotton',size:'One size',care:'Machine wash cold',photos:product.photos});
    const sixMonths = validFacts(6);
    await db.batch([
      ...Array.from({length:121},(_,index)=>listing('new-'+index,validFacts(12),recent)),
      listing('older',sixMonths,'2026-12-21 12:00:00'),
      listing('sold-out',sixMonths,recent),
      listing('over-budget',sixMonths,recent),
      listing('legacy-currency',sixMonths,recent,'TRY'),
      listing('hidden',sixMonths,recent,'SYP','hidden'),
      listing('bad-facts','{',recent),
      listing('newborn',validFacts(0),recent)
    ]);
    const variant = db.prepare("INSERT INTO product_variants(id,product_id,label,price,stock) VALUES(?,?,'Blue',?,?)");
    await db.batch([
      variant.bind('v1','older',12000,2),
      variant.bind('v2','sold-out',12000,0),
      variant.bind('v3','over-budget',21000,2),
      db.prepare("UPDATE products SET category='bath' WHERE id IN ('new-99','hidden')")
    ]);
  }});
  const [,unfiltered] = await request('products');
  assert.equal(unfiltered.length,120);
  assert.ok(unfiltered.every(item=>item.id!=='older'));
  const [,home] = await request('products?view=cards&feed=home');
  assert.deepEqual(home.map(p=>p.id),unfiltered.slice(0,8).map(p=>p.id));
  assert.ok(home.every(p=>!('facts' in p)));
  const [,related] = await request('products?view=cards&feed=related&prefer=bath&exclude='+home[0].id);
  assert.equal(related.length,4);
  assert.ok(related.every(p=>p.category===home[0].category && p.stock>0 && p.currency==='SYP' && p.id!==home[0].id && p.id!=='hidden'));
  assert.deepEqual((await request('products?view=cards&feed=home&age=6&max=120&stock=1'))[1].map(p=>p.id),['older']);
  assert.equal((await request('products?view=cards'))[1].length,120);
  const [status,filtered] = await request('products?category=feeding&age=6&max=120&stock=1');
  assert.equal(status,200);
  assert.deepEqual(filtered.map(({id,price,stock})=>({id,price,stock})),[{id:'older',price:12000,stock:2}]);
  const q = encodeURIComponent('مريلة ٦ شهور أقل من ١٢٠ متوفرة');
  assert.deepEqual((await request('products?q='+q))[1].map(item=>item.id),['older']);
  assert.deepEqual((await request('products?age=0'))[1].map(item=>item.id),['newborn']);
  assert.deepEqual((await request('products?age=6&max=0&stock=1'))[1],[]);
});

test('notifications are transactional, role-scoped, and independently marked read', async () => {
  const request=await setup();
  const feed=async account=>(await request('notifications','GET',account))[1];
  const secondStaff=['second-staff',admin[1]];
  assert.equal((await request('notifications'))[0],401);
  await request('seller/register','POST',seller,{name:'Notification test shop'});
  const [shopNotice]=(await feed(admin)).items;
  assert.equal(shopNotice.kind,'admin_store_review');
  assert.equal(shopNotice.target_id,seller[0]);
  await request('notifications','PATCH',buyer,{id:shopNotice.id});
  assert.equal((await feed(admin)).unread,1);
  await request('notifications','PATCH',admin,{id:shopNotice.id});
  assert.equal((await feed(admin)).unread,0);
  assert.equal((await feed(secondStaff)).unread,1);
  assert.equal((await approveSeller(request,seller))[0],200);
  assert.ok((await feed(seller)).items.some(item=>item.kind==='seller_store_approved'));
  const [,first]=await request('seller/products','POST',seller,product);
  const [,second]=await request('seller/products','POST',seller,{...product,name_en:'Second product'});
  for (const listing of [first,second]) {
    assert.ok((await feed(admin)).items.some(item=>item.kind==='admin_product_review'&&item.target_id===listing.id));
    await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
  }
  const order=checkoutData([first,second].map(({id})=>({id,quantity:1,price:product.price})));
  const wrongOrder=checkoutData([{id:first.id,quantity:3,price:product.price}]);
  assert.equal((await request('orders','POST',buyer,wrongOrder))[0],409);
  assert.equal((await feed(buyer)).items.length,0);
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  assert.equal((await feed(seller)).items.filter(item=>item.kind==='seller_order_new').length,1);
  assert.equal((await feed(admin)).items.filter(item=>item.kind==='admin_order_new').length,1);
  assert.deepEqual((await feed(other)).items,[]);
  const [,orderItems]=await request('orders?ref='+order.id,'GET',buyer);
  assert.equal(orderItems.length,2);
  assert.deepEqual((await request('orders?ref='+order.id,'GET',other))[1],[]);
  const item=orderItems[0];
  await request('seller/orders/'+item.id,'PATCH',seller,{state:'accepted'});
  await request('orders/'+item.id,'PATCH',buyer,{action:'request_cancellation'});
  await request('orders/'+item.id,'PATCH',buyer,{action:'request_cancellation'});
  assert.equal((await feed(admin)).items.filter(n=>n.kind==='admin_cancellation_requested').length,1);
  assert.ok((await feed(buyer)).items.some(n=>n.kind==='buyer_order_preparing'&&n.target_id===order.id));
  await request('admin/orders/'+item.id,'PATCH',admin,{state:'approve_cancellation'});
  assert.ok((await feed(buyer)).items.some(n=>n.kind==='buyer_order_cancelled'));
  await request('notifications','PATCH',other,{all:true});
  assert.ok((await feed(seller)).unread>0);
  await request('notifications','PATCH',seller,{all:true});
  assert.equal((await request('notifications?count=1','GET',seller))[1].unread,0);
  assert.ok((await feed(buyer)).unread>0);
  const scoped=async (account,area)=>(await request('notifications?workspace='+area,'GET',account))[1];
  assert.ok((await scoped(admin,'admin')).items.every(n=>n.kind.startsWith('admin_')));
  assert.ok((await scoped(seller,'seller')).items.every(n=>n.kind.startsWith('seller_')));
  assert.ok((await scoped(buyer,'buyer')).items.every(n=>n.kind.startsWith('buyer_')));
  assert.equal((await request('notifications?workspace=admin','GET',buyer))[0],403);
  const staffOrder=checkoutData([{id:first.id,quantity:1,price:product.price}]);
  assert.equal((await request('orders','POST',admin,staffOrder))[0],201);
  assert.equal((await scoped(admin,'buyer')).unread,1);
  await request('notifications?workspace=admin','PATCH',admin,{all:true});
  assert.equal((await scoped(admin,'admin')).unread,0);
  assert.equal((await scoped(admin,'buyer')).unread,1);
});

test('Momty verified email session is single-use and revocable', async () => {
  const token = 'a'.repeat(43);
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64url');
  const request = await setup({
    env:{MOMTY_EMAIL_API_KEY:'fixture',MOMTY_EMAIL_FROM:'fixture@momty.test',MOMTY_REQUIRE_NATIVE_AUTH:'1'},
    headers:true,
    seed(db) {
      return db.prepare('INSERT INTO momty_email_links(token,email,destination,expires) VALUES(?,?,?,?)')
        .bind(hash,admin[1],'/admin',Math.floor(Date.now()/1000)+300).run();
    }
  });
  assert.equal((await request('admin','GET',admin))[0],401);
  const [status,response,headers] = await request('auth/verify','POST',null,{token});
  assert.equal(status,200);
  assert.equal(response.next,'/admin');
  const header = headers.get('set-cookie');
  assert.match(header,/HttpOnly; Secure; SameSite=Lax/);
  const session = header.split(';')[0];
  assert.equal((await request('admin','GET',null,undefined,origin,session))[0],200);
  assert.equal((await request('auth/verify','POST',null,{token}))[0],400);
  await request('auth/logout','POST',null,{},origin,session);
  assert.equal((await request('admin','GET',null,undefined,origin,session))[0],401);
});

test('Syria pilot completes a two-seller order, preserves variant stock and reconciles a return',async()=>{
  let runtime;
  const request=await setup({captureEnv:value=>{runtime=value},env:{MOMTY_CHECKOUT_MODE:'test',MOMTY_PILOT_SHIPPING_SYP:'500',MOMTY_PILOT_GOVERNORATE:'Damascus'}});
  const listingIds=[];
  for (const account of [seller,other]) {
    assert.equal((await request('seller/register','POST',account,{name:account[0]+' pilot shop'}))[0],201);
    assert.equal((await approveSeller(request,account))[0],200);
    const [status,listing]=await request('seller/products','POST',account,{...product,stock:0,age_months:'6',material:'cotton',variants:[
      {label:'Sage, 6 months',stock:3,price:25000},{label:'Sold out',stock:0,price:1000}
    ]});
    assert.equal(status,201);
    listingIds.push(listing.id);
    assert.equal((await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  }
  const products=await Promise.all(listingIds.map(async id=>(await request('products/'+id))[1]));
  assert.equal(products[0].currency,'SYP');
  assert.equal(products[0].price,25000);
  const items=products.map(item=>({id:item.id,variant:item.variants[0].id,quantity:1,price:25000}));
  await request('admin/commission','PATCH',admin,{bps:1000});
  const [quoted,quote]=await request('checkout/quote','POST',buyer,{address,items});
  assert.equal(quoted,200);
  assert.deepEqual(quote,{mode:'test',subtotal:50000,delivery:100000,total:150000,currency:'SYP',
    shipments:[{seller:'seller pilot shop',delivery:50000},{seller:'other pilot shop',delivery:50000}]});
  assert.deepEqual(await request('checkout/quote','POST',buyer,{address:{...address,governorate:'Aleppo'},items}),
    [409,{error:'outside_delivery_area'}]);
  const data={id:crypto.randomUUID(),address,items,delivery:quote.delivery,mode:'test'};
  assert.equal((await request('orders','POST',buyer,data))[0],201);
  assert.equal((await request('orders','POST',buyer,data))[0],200);
  assert.deepEqual(await request('orders','POST',buyer,{...data,address:{...address,address:'Different street, Building 2'}}),
    [409,{error:'checkout_conflict'}]);
  const [a]=(await request('seller/dashboard','GET',seller))[1].orders;
  const [b]=(await request('seller/dashboard','GET',other))[1].orders;
  assert.notEqual(a.id,b.id);
  assert.equal(JSON.parse(a.shipping_address).governorate,'Damascus');
  assert.equal((await request('seller/orders/'+a.id,'PATCH',other,{state:'accepted'}))[0],409);
  assert.equal((await request('orders/'+b.id,'PATCH',other,{action:'cancel'}))[0],409);
  for (const [line,merchant] of [[a,seller],[b,other]]) {
    for (const state of ['accepted','shipped']) {
      assert.equal((await request('seller/orders/'+line.id,'PATCH',merchant,{state,tracking:'SY-PILOT-001'}))[0],200);
    }
  }
  assert.equal((await request('orders/'+a.id,'PATCH',buyer,{action:'request_cancellation'}))[0],200);
  assert.equal((await request('admin/orders/'+a.id,'PATCH',admin,{state:'approve_cancellation'}))[0],409);
  const move=(line,state,actor=admin)=>request('admin/orders/'+line.id,'PATCH',actor,{state,note:'Pilot delivery simulation'});
  assert.equal((await move(b,'failed',buyer))[0],403);
  assert.equal((await move(b,'failed'))[0],200);
  assert.equal((await move(b,'failed'))[0],409);
  assert.equal((await move(b,'retry'))[0],200);
  assert.equal((await request('seller/orders/'+b.id,'PATCH',other,{state:'shipped',tracking:'SY-PILOT-002'}))[0],200);
  for (const [line,merchant] of [[a,seller],[b,other]]) {
    assert.equal((await request('seller/orders/'+line.id,'PATCH',merchant,{state:'completed'}))[0],200);
  }
  assert.equal((await request('admin','GET',admin))[1].totals.commission,5000);
  const history=(await request('orders','GET',buyer))[1];
  assert.equal(history.find(item=>item.id===a.id).tracking,'SY-PILOT-001');
  assert.equal(history.find(item=>item.id===b.id).fulfillment,'delivered');
  assert.equal((await request('orders/'+a.id,'PATCH',buyer,{action:'return'}))[0],200);
  assert.equal((await request('seller/orders/'+a.id,'PATCH',seller,{state:'return_approved'}))[0],409);
  const refund={state:'refund',restock:true,note:'Inspected and returned to sellable stock'};
  assert.equal((await request('admin/orders/'+a.id,'PATCH',admin,refund))[0],200);
  assert.equal((await request('admin/orders/'+a.id,'PATCH',admin,refund))[0],409);
  const [inventoryA,inventoryB]=await Promise.all(listingIds.map(async id=>(await request('products/'+id))[1].variants[0].stock));
  assert.deepEqual([inventoryA,inventoryB],[3,2]);
  const refundHistory=(await request('orders','GET',buyer))[1];
  const returned=refundHistory.find(item=>item.id===a.id);
  assert.equal(returned.refund_amount,25000);
  assert.ok(returned.refund_recorded_at);
  assert.equal(Object.hasOwn(returned,'operation_actor'),false);
  assert.equal(refundHistory.find(item=>item.id===b.id).refund_amount,null);
  const dashboard=(await request('admin','GET',admin))[1];
  assert.equal(dashboard.totals.commission,2500);
  assert.equal(dashboard.audit.filter(entry=>entry.target===a.id&&entry.decision==='return_approved').length,1);
  assert.equal(dashboard.audit.some(entry=>entry.actor===admin[1]&&entry.decision==='approved'),true);

  const financeA=(await request('seller/finance','GET',seller))[1];
  assert.deepEqual(financeA.totals,{gross:25000,refunds:25000,commission:0,sellerNet:0,sellerPayouts:0,balanceAfterPayouts:0,returnDeliveryFees:0,buyerReturnFees:0,deliveryFees:50000,cashCollected:0,cashRemitted:0,cashAwaitingRemittance:0,expectedCash:0,cashShortfall:0,completedItems:1,pendingOrderItems:0,testItems:1,codItems:0,requestOnlyItems:0,unconfirmedCollections:0});
  assert.equal(financeA.items.length,1);
  const financeB=(await request('seller/finance','GET',other))[1];
  assert.equal(financeB.totals.gross,25000);
  assert.equal(financeB.totals.commission,2500);
  assert.equal(financeB.totals.sellerNet,22500);
  assert.equal(financeB.items.length,1);
  assert.equal((await request('seller/finance','GET',buyer))[0],403);
  const reconciliation=(await request('admin/finance','GET',admin))[1];
  assert.equal(reconciliation.sellers.length,2);
  assert.equal(reconciliation.totals.gross,50000);
  assert.equal(reconciliation.totals.refunds,25000);
  assert.equal(reconciliation.totals.commission,2500);
  assert.equal(reconciliation.totals.sellerNet,22500);
  assert.equal((await request('admin/finance','GET',buyer))[0],403);

  const [ledgerStatus,simulatedLedger]=await request('seller/finance/ledger','GET',seller);
  assert.equal(ledgerStatus,200);
  assert.equal(simulatedLedger.entries.length,4);
  assert.ok(simulatedLedger.entries.every(entry=>entry.payment_mode==='test'));
  assert.equal(simulatedLedger.entries.reduce((sum,entry)=>sum+entry.seller_balance_effect,0),0);
  const event=dashboard.audit.find(row=>row.target===a.id&&row.decision==='return_approved');
  assert.ok(event.shop_name&&event.name_ar&&event.order_id);
  runtime.VERCEL_ENV='production';
  assert.equal((await request('admin/finance','GET',admin))[1].totals.gross,0);
  assert.equal((await request('seller/finance','GET',seller))[1].items.length,0);
  assert.deepEqual((await request('seller/finance/ledger','GET',seller))[1].entries,[]);
  assert.deepEqual((await request('admin/finance/ledger','GET',admin))[1].entries,[]);
  assert.equal((await request('admin','GET',admin))[1].totals.commission,0);
  delete runtime.VERCEL_ENV;
  const lastStock=[{...items[1],quantity:2}];
  const results=await Promise.all([
    request('orders','POST',buyer,{...data,id:crypto.randomUUID(),items:lastStock,delivery:50000}),
    request('orders','POST',['buyer-two','buyer-two@momty.test'],{...data,id:crypto.randomUUID(),items:lastStock,delivery:50000})
  ]);
  assert.deepEqual(results.map(([code])=>code).sort(),[201,409]);
  assert.equal((await request('products/'+listingIds[1]))[1].stock,0);
});

test('web registration needs no delivery address and leaves address access gated until verified login', async t => {
  const credentials={email:buyer[1],password:'test-password-123',next:'/account'};
  const request=await setup({headers:true,env:{MOMTY_REQUIRE_NATIVE_AUTH:'1',SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'publishable-for-test'}});
  let registered=false;
  t.mock.method(globalThis,'fetch',async(input,opts)=>{
    const path=new URL(input).pathname;
    if(path.endsWith('/settings'))return Response.json({external:{email:true},mailer_autoconfirm:false});
    if(path.endsWith('/signup')){
      assert.deepEqual(JSON.parse(opts.body),{email:credentials.email,password:credentials.password});
      registered=true;
      return Response.json({user:{email:credentials.email}});
    }
    if(path.endsWith('/token'))return Response.json({access_token:'mock-access-token'});
    if(path.endsWith('/user'))return Response.json({email:credentials.email,email_confirmed_at:'2026-12-18T00:00:00Z',is_anonymous:false});
    throw new Error('Unexpected authentication call');
  });
  const [status,,headers]=await request('auth/password/signup','POST',null,credentials);
  assert.equal(status,200);
  assert.ok(registered);
  assert.equal(headers.has('set-cookie'),false);
  assert.equal((await request('account/address','GET'))[0],401);
  const [login,body,session]=await request('auth/password/login','POST',null,credentials);
  assert.equal(login,200);
  assert.equal(body.next,'/account');
  const [addressStatus,result]=await request('account/address','GET',null,null,origin,session.get('set-cookie').split(';')[0]);
  assert.equal(addressStatus,200);
  assert.equal(result.address,null);
});

test('Supabase password registration requires verified email and issues only a server session', async () => {
  const previous = globalThis.fetch;
  let confirmed = false, autoConfirm = false, resetPassword=false;
  let metadata;
  const profile={name:'Buyer Name',city:'Malki',address:'Sample street',governorate:'Damascus',phone:'0999999999',notes:'Second floor'};
  const calls=[];
  globalThis.fetch=async (input,opts)=>{
    const url=new URL(input);
    calls.push(url.pathname);
    assert.equal(url.origin,'https://auth.example.test');
    assert.equal(opts.headers.apikey,'publishable-for-test');
    if(url.pathname.endsWith('/settings'))return Response.json({external:{email:true},mailer_autoconfirm:autoConfirm});
    if(url.pathname.endsWith('/signup')){metadata=JSON.parse(opts.body).data;assert.ok(metadata.delivery_key);assert.ok(!opts.body.includes(profile.phone));return Response.json({user:{email:buyer[1]}});}

    if(url.pathname.endsWith('/recover'))return Response.json({});
    if(url.pathname.endsWith('/token'))return confirmed?Response.json({access_token:'mock-access-token'}):Response.json({error_code:'email_not_confirmed'},{status:400});
    if(url.pathname.endsWith('/user')){
      if(opts.method==='PUT'){assert.equal(JSON.parse(opts.body).password,'new-qa-password');resetPassword=true;}
      return Response.json({user_metadata:metadata,email:buyer[1],email_confirmed_at:'2026-12-18T00:00:00Z',is_anonymous:false});
    }
    throw new Error('Unexpected authentication call');
  };
  try {
    const request=await setup({headers:true,env:{MOMTY_REQUIRE_NATIVE_AUTH:'1',SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'publishable-for-test'}});
    const credentials={email:buyer[1],password:'test-password-123',next:'/orders'};
    const [signupStatus,,signupHeaders]=await request('auth/password/signup','POST',null,{...credentials,address:profile});
    assert.equal(signupStatus,200);
    assert.equal(signupHeaders.has('set-cookie'),false);
    assert.equal((await request('auth/password/login','POST',null,credentials))[0],403);
    confirmed=true;
    const [loginStatus,body,headers]=await request('auth/password/login','POST',null,credentials);
    assert.equal(loginStatus,200);
    assert.equal(body.next,'/orders');
    const session=headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await request('account/address','GET',null,null,origin,session))[1].address,{...profile,city:'مالكي'});
    assert.match(headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
    assert.equal((await request('me','GET',null,null,origin,session))[1].email,buyer[1]);
    assert.equal((await request('admin','GET',null,null,origin,session))[0],403);
    assert.equal((await request('auth/password/login','POST',null,credentials,'https://foreign.test'))[0],403);
    assert.equal((await request('auth/password/recover','POST',null,{email:buyer[1]}))[0],200);
    assert.equal((await request('auth/password/reset','POST',null,{token:'mock-recovery-token',password:'new-qa-password'}))[0],200);
    assert.equal(resetPassword,true);
    assert.equal((await request('me','GET',null,null,origin,session))[1].signedIn,false);
    autoConfirm=true;
    assert.equal((await request('auth/password/login','POST',null,credentials))[0],503);
    assert.ok(calls.includes('/auth/v1/user'));
  } finally {globalThis.fetch=previous;}
});

test('cash-on-delivery checkout, scoped shipment timelines and independent delivery', async () => {
  const recipient={...address,name:'Momty Test Buyer'};
  let runtime;
  const request = await setup({captureEnv:env=>{runtime=env;},env:{
    MOMTY_CHECKOUT_MODE:'cod',
    MOMTY_DEMO_CARRIER:simulateJoudUpdate
  }});
  const items = [];
  for (const account of [seller,other]) {
    assert.equal((await request('seller/register','POST',account,{name:account[0]+' COD shop'}))[0],201);
    assert.equal((await approveSeller(request,account))[0],200);
    for (let i=0; i<(account===seller?2:1); i++) {
      const [created,{id}]=await request('seller/products','POST',account,{...product,stock:3});
      assert.equal(created,201);
      assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
      items.push({id,quantity:items.length===0?3:1,price:product.price});
    }
  }
  assert.equal((await request('admin/readiness','GET',buyer))[0],403);
  const [,readiness]=await request('admin/readiness','GET',admin);
  assert.equal(readiness.counts.signed_sellers,2);
  assert.equal(readiness.counts.buyable_products,3);
  assert.equal(readiness.counts.buyable_sellers,2);
  assert.equal(readiness.liveCarrierVerified,false);
  const schedule={open:'09:00',close:'18:00',off:[5],holidays:[],acceptHours:2,prepareHours:8};
  assert.equal((await request('admin/schedule','PATCH',seller,schedule))[0],403);
  assert.equal((await request('admin/schedule','PATCH',admin,schedule))[0],200);
  assert.equal((await request('admin/schedule','GET',admin))[1].active,undefined);
  assert.equal((await request('admin/schedule','PATCH',admin,{...schedule,active:true}))[0],200);
  assert.equal(readiness.carrierMode,'simulation');
  assert.deepEqual(readiness.rates,{damascus:null,rif:null});
  assert.equal(readiness.commissionConfigured,false);
  assert.equal((await request('admin/commission','PATCH',admin,{bps:0}))[0],200);
  assert.equal((await request('admin/readiness','GET',admin))[1].commissionConfigured,true);
  assert.equal((await request('admin/commission','PATCH',admin,{bps:1000}))[0],200);
  const ratesPath='admin/delivery-rates';
  assert.deepEqual(await request(ratesPath,'GET',admin),[200,{damascus:null,rif:null}]);
  assert.deepEqual(await request(ratesPath,'PATCH',seller,{damascus:500,rif:700}),[403,{error:'forbidden'}]);
  assert.deepEqual(await request('checkout/quote','POST',buyer,{address:recipient,items}),[409,{error:'delivery_quote_unavailable'}]);
  assert.equal((await request(ratesPath,'PATCH',admin,{damascus:500,rif:700}))[0],200);
  const uncovered={...recipient,governorate:'Aleppo'};
  assert.deepEqual(await request('checkout/quote','POST',buyer,{address:uncovered,items}),[409,{error:'outside_delivery_area'}]);
  const rif={...recipient,governorate:'Rif Dimashq',city:'Any town in Rif Dimashq'};
  assert.equal((await request('checkout/quote','POST',buyer,{address:rif,items}))[1].delivery,140000);
  const [quoted,quote] = await request('checkout/quote','POST',buyer,{address:recipient,items});
  assert.equal(quoted,200);
  assert.deepEqual(quote,{
    mode:'cod',currency:'SYP',subtotal:97500,delivery:100000,total:197500,
    shipments:[{seller:'seller COD shop',delivery:50000},{seller:'other COD shop',delivery:50000}],
    fees:[['other',50000],['seller',50000]]
  });
  const order = {...checkoutData(items),address:recipient,mode:quote.mode,delivery:quote.delivery,fees:quote.fees};
  assert.deepEqual(await request('orders','POST',buyer,{...order,address:uncovered}),
    [409,{error:'outside_delivery_area'}]);
  assert.deepEqual(await request('orders','POST',buyer,{...order,fees:[['other',60000],['seller',40000]]}),
    [409,{error:'quote_changed'}]);
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  assert.equal((await request('orders','POST',buyer,order))[0],200);
  const [,lines] = await request('orders','GET',buyer);
  assert.equal(lines.length,3);
  assert.ok(lines.every(line=>line.order_id===order.id&&line.payment_mode==='cod'));
  assert.deepEqual(lines.map(line=>line.delivery_fee).sort((a,b)=>a-b),[0,50000,50000]);
  const [,sellerShipments]=await request('seller/shipments','GET',seller);
  assert.equal(sellerShipments[0].windows.reduce((n,[a,b])=>n+b-a,0),7200000);
  const [shipment]=sellerShipments;
  assert.equal(sellerShipments.length,1);
  assert.equal(shipment.status,'pending');
  assert.equal(shipment.subtotal,78000);
  const staffPath='admin/shipments/'+shipment.id;
  const sellerPath='seller/shipments/'+shipment.id;
  const receiptPath=staffPath+'/remittances';
  const receipt={reference:'BANK-LOCAL-1',amount:60000,confirmed:true};
  const registerReceipt=(reference,amount)=>request('admin/carrier-receipts','POST',admin,{reference,amount,received_on:'2026-01-01',confirmed:true});
  assert.equal((await registerReceipt(receipt.reference,128001))[0],201);
  assert.equal((await registerReceipt('Before collection',1))[0],201);
  assert.equal((await request(receiptPath,'POST',admin,receipt))[0],409);
  assert.equal((await request(sellerPath,'PATCH',other,{state:'ready'}))[0],404);
  assert.equal((await request(sellerPath,'PATCH',seller,{state:'delivered'}))[0],403);
  assert.equal((await request(staffPath,'PATCH',buyer,{state:'picked_up',note:'No access'}))[0],403);
  const buyerPath='shipments/'+shipment.id;
  const timeline=async (path,account,states)=>{
    const [status,events]=await request(path+'/events','GET',account);
    assert.equal(status,200);
    assert.deepEqual(events.map(event=>event.status),states);
    for (const event of events) {
      assert.deepEqual(Object.keys(event).sort(),['created_at','status']);
      assert.ok(Number.isFinite(Date.parse(event.created_at)));
    }
  };
  assert.equal((await request(buyerPath+'/events'))[0],401);
  assert.equal((await request(buyerPath+'/events','GET',other))[0],404);
  assert.equal((await request(sellerPath+'/events','GET',other))[0],404);
  assert.equal((await request(sellerPath+'/events','GET',buyer))[0],403);
  assert.equal((await request('shipments/'+crypto.randomUUID()+'/events','GET',buyer))[0],404);
  await timeline(buyerPath,buyer,['pending']);
  await timeline(sellerPath,seller,['pending']);
  const [,notices]=await request('notifications?workspace=seller','GET',seller);
  assert.equal(notices.items.filter(item=>item.kind==='seller_order_new'&&item.target_id===order.id).length,1);
  assert.equal((await request(sellerPath,'PATCH',seller,{state:'ready'}))[0],409);
  assert.equal((await request(sellerPath,'PATCH',seller,{state:'accepted'}))[0],200);
  const [acceptedShipment]=(await request('seller/shipments','GET',seller))[1];
  assert.equal(acceptedShipment.windows.reduce((n,[a,b])=>n+b-a,0),28800000);
  const [,accepted]=await request('orders','GET',buyer);
  assert.equal(accepted.find(line=>line.shipment_id===shipment.id).shipment_status,'accepted');
  assert.equal((await request(buyerPath,'PATCH',buyer,{state:'cancelled'}))[0],403);
  assert.equal((await request(buyerPath,'PATCH',buyer,{state:'request_cancellation'}))[0],200);
  assert.equal((await request(buyerPath,'PATCH',buyer,{state:'request_cancellation'}))[0],200);
  assert.equal((await request(sellerPath,'PATCH',seller,{state:'ready'}))[0],409);
  const [,queue]=await request('admin/shipments?cancellation=1','GET',admin);
  assert.equal(queue.shipments[0].id,shipment.id);
  const [,staffNotes]=await request('notifications?workspace=admin','GET',admin);
  assert.equal(staffNotes.items.filter(item=>item.kind==='admin_shipment_cancellation').length,1);
  const [,shipmentItems]=await request(staffPath+'/items','GET',admin);
  assert.equal(shipmentItems.length,2);
  assert.ok(shipmentItems.every(item=>item.photo===product.photo && item.has_inline_photo===0));
  assert.equal((await request(staffPath+'/items','GET',buyer))[0],403);
  assert.equal((await request(staffPath,'PATCH',admin,{state:'dismiss_cancellation',note:'Buyer confirmed they want delivery'}))[0],200);
  assert.equal((await request(sellerPath,'PATCH',seller,{state:'ready'}))[0],200);
  const [,ready]=await request('seller/shipments','GET',seller);
  assert.match(ready[0].carrier_id,/^JOUD-DEMO-/);
  for (const status of ['picked_up','out_for_delivery','delivered']) {
    assert.equal((await request(staffPath,'PATCH',admin,{state:'demo'}))[0],200);
    const [,adminShipments]=await request('admin/shipments?status='+status,'GET',admin);
    const [updated]=adminShipments.shipments;
    assert.equal(adminShipments.shipments.length,1);
    assert.equal(updated.id,shipment.id);
    assert.match(updated.carrier_id,/^JOUD-DEMO-/);
    assert.equal(updated.collected,status==='delivered'?128000:null);
  }
  assert.equal((await request(staffPath,'PATCH',admin,{state:'demo'}))[0],409);
  const [,events]=await request(staffPath+'/events','GET',admin);
  const firstTimeline=['pending','accepted','cancellation_requested','cancellation_dismissed','ready','picked_up','out_for_delivery','delivered'];
  assert.deepEqual(events.map(event=>event.status),firstTimeline);
  assert.equal(events.find(event=>event.status==='cancellation_dismissed').note,'Buyer confirmed they want delivery');
  await timeline(buyerPath,buyer,firstTimeline);
  await timeline(sellerPath,seller,firstTimeline);
  assert.equal((await request(ratesPath,'PATCH',admin,{damascus:800,rif:null}))[0],200);
  const [,after]=await request('orders','GET',buyer);
  assert.deepEqual(after.filter(line=>line.shipment_id===shipment.id).map(line=>line.shipment_status),['delivered','delivered']);
  const unshipped=after.find(line=>line.shipment_status==='pending');
  assert.equal(unshipped.delivery_fee,50000);
  const otherPath='seller/shipments/'+unshipped.shipment_id;
  const otherStaff='admin/shipments/'+unshipped.shipment_id;
  const otherBuyer='shipments/'+unshipped.shipment_id;
  await timeline(otherBuyer,buyer,['pending']);
  assert.equal((await request(otherPath+'/events','GET',seller))[0],404);
  assert.equal((await request(otherPath,'PATCH',other,{state:'accepted'}))[0],200);
  assert.equal((await request(otherPath,'PATCH',other,{state:'ready'}))[0],200);
  assert.equal((await request(otherStaff,'PATCH',admin,{state:'picked_up',note:'Courier collected',tracking:'MANUAL-1'}))[0],200);
  assert.equal((await request(otherStaff,'PATCH',admin,{state:'delivery_failed',note:'Customer unavailable'}))[0],200);
  const failedTimeline=['pending','accepted','ready','picked_up','delivery_failed'];
  await timeline(otherBuyer,buyer,failedTimeline);
  await timeline(buyerPath,buyer,firstTimeline);
  assert.equal((await request(otherStaff,'PATCH',admin,{state:'out_for_delivery',note:'Delivery retried'}))[0],200);
  // Delivery is physical evidence only; never infer COD from delivery.
  assert.deepEqual(await request(otherStaff,'PATCH',admin,{state:'delivered',note:'Courier confirmed delivery',collected:69500}),[400,{error:'collection_separate'}]);
  assert.equal((await request(otherStaff,'PATCH',admin,{state:'delivered',note:'Courier confirmed delivery'}))[0],200);
  const waiting=(await request('orders?ref='+order.id,'GET',buyer))[1].find(line=>line.shipment_id===unshipped.shipment_id);
  assert.equal(waiting.shipment_status,'delivered');
  assert.equal(waiting.shipment_collected,null);
  const waitingFinance=(await request('seller/finance','GET',other))[1].totals;
  assert.equal(waitingFinance.unconfirmedCollections,1);
  assert.equal(waitingFinance.gross,0);
  assert.equal(waitingFinance.cashCollected,0);
  assert.equal(waitingFinance.sellerNet,0);
  assert.equal(waitingFinance.expectedCash,69500);
  assert.equal((await request('seller/finance/ledger','GET',other))[1].entries.length,0);
  assert.deepEqual(await request(otherStaff+'/remittances','POST',admin,{reference:'Before collection',amount:1,confirmed:true}),[409,{error:'carrier_remittance_outside_collection'}]);
  assert.deepEqual(await request(otherStaff+'/payouts','POST',admin,{reference:'Before collection',amount:1,paid_on:'2026-01-01',confirmed:true}),[409,{error:'payout_outside_remittance'}]);
  const cashEvidence={amount:69500,reference:'Synthetic statement 1',note:'Actual collection independently verified',confirmed:true};
  const collectPath=otherStaff+'/collection';
  assert.equal((await request(collectPath,'POST',buyer,cashEvidence))[0],403);
  assert.equal((await request(collectPath,'POST',admin,{...cashEvidence,confirmed:false}))[0],400);
  assert.equal((await request(collectPath,'POST',admin,{...cashEvidence,amount:69501}))[0],409);
  const confirmations=await Promise.all([cashEvidence,cashEvidence].map(data=>request(collectPath,'POST',admin,data)));
  assert.deepEqual(confirmations.map(r=>r[0]).sort(),[200,201]);
  assert.equal((await request(collectPath,'POST',admin,cashEvidence))[0],200);
  assert.deepEqual(await request(collectPath,'POST',admin,{...cashEvidence,amount:69000}),[409,{error:'collection_conflict'}]);
  assert.deepEqual(await request(collectPath,'POST',admin,{...cashEvidence,reference:'Other statement'}),[409,{error:'collection_conflict'}]);
  const evidence=(await request(collectPath,'GET',admin))[1].evidence;
  assert.equal(evidence.amount,69500);assert.equal(evidence.reference,cashEvidence.reference);assert.equal(evidence.recorded_by,admin[1]);
  const afterEvidence=(await request('seller/finance','GET',other))[1].totals;
  assert.equal(afterEvidence.cashCollected,69500);assert.equal(afterEvidence.gross,19500);assert.equal(afterEvidence.unconfirmedCollections,0);
  const confirmedLedger=(await request('seller/finance/ledger','GET',other))[1].entries;
  assert.equal(confirmedLedger.filter(row=>row.kind==='carrier_collection').length,1);
  assert.equal(confirmedLedger.find(row=>row.kind==='carrier_collection').amount,69500);
  assert.equal((await request('admin?tab=audit','GET',admin))[1].audit.filter(a=>a.kind==='shipment_collection'&&a.target===unshipped.shipment_id).length,1);
  const secondTimeline=[...failedTimeline,'out_for_delivery','delivered'];
  await timeline(otherBuyer,buyer,secondTimeline);
  await timeline(otherPath,other,secondTimeline);
  const [,delivered]=await request('orders?ref='+order.id,'GET',buyer);
  assert.ok(delivered.every(line=>line.shipment_status==='delivered'));
  assert.equal(delivered.find(line=>line.shipment_id===shipment.id).shipment_collected,128000);
  assert.equal(delivered.find(line=>line.shipment_id===unshipped.shipment_id).shipment_collected,69500);

  // Two of three units are returned; only the inspected sellable unit is restocked.
  const returnedItem=delivered.find(line=>line.product_id===items[0].id);
  const returnPath='orders/'+returnedItem.id;
  const returnAdmin='admin/orders/'+returnedItem.id;
  const transportPath=returnAdmin+'/return-transport';
  const returnTimelinePath='order-items/'+returnedItem.id+'/return-transport';
  const arrangement={state:'pickup_scheduled',tracking:'LOCAL-RETURN-1',revision:0,note:'Staff-only carrier evidence'};
  const move=(state,revision,extra={})=>request(transportPath,'POST',admin,{state,revision,note:'Verified return movement',...extra});
  const reason='Wrong size received';
  const note='Carrier and seller receipt verified';
  assert.equal((await request(returnPath,'PATCH',other,{action:'return',reason}))[0],409);
  assert.equal((await request(returnPath,'PATCH',buyer,{action:'return'}))[0],400);
  assert.equal((await request(returnPath,'PATCH',buyer,{action:'return',reason,quantity:4}))[0],400);
  assert.equal((await request(returnPath,'PATCH',buyer,{action:'return',reason,quantity:0}))[0],400);
  const submissions=await Promise.all([2,2].map(quantity=>request(returnPath,'PATCH',buyer,{action:'return',reason,quantity})));
  assert.deepEqual(submissions.map(([status])=>status).sort(),[200,409]);
  assert.equal((await request(returnPath,'PATCH',buyer,{action:'return',reason}))[0],409);
  assert.equal((await request('seller/orders/'+returnedItem.id,'PATCH',seller,{state:'return_approved'}))[0],409);
  assert.equal((await request(returnAdmin,'PATCH',seller,{state:'cod_return_approve',reason_code:'seller_error',note}))[0],403);
  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_received',fee:100,note}))[0],409);
  assert.equal((await request(transportPath,'POST',seller,arrangement))[0],403);
  assert.equal((await request(transportPath,'POST',admin,arrangement, 'https://foreign.test'))[0],403);
  assert.equal((await request(transportPath,'POST',admin,arrangement))[0],409);
  assert.equal((await request(returnTimelinePath))[0],401);
  assert.equal((await request(returnTimelinePath,'GET',other))[0],404);
  const refund={state:'cod_return_refund',note,refund_confirmed:true,restock_quantity:1,net_refund:39000};
  assert.equal((await request(returnAdmin,'PATCH',admin,refund))[0],409);
  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_approve',reason_code:'seller_error',note}))[0],200);
  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_reject',note}))[0],409);
  const [,pickupLines]=await request('orders?ref='+order.id,'GET',buyer);
  assert.equal(pickupLines.find(line=>line.id===returnedItem.id).return_progress,'pickup_approved');
  assert.equal(pickupLines.find(line=>line.id===returnedItem.id).return_reason,reason);
  assert.deepEqual(await request(returnTimelinePath,'GET',buyer),[200,[]]);
  assert.equal((await move('picked_up',0))[0],409);
  assert.equal((await move('pickup_scheduled',0))[0],400);
  const arrangements=await Promise.all([arrangement,arrangement].map(body=>request(transportPath,'POST',admin,body)));
  assert.deepEqual(arrangements.map(([status])=>status).sort(),[200,409]);
  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_received',fee:100,note}))[0],409);
  assert.equal((await move('pickup_failed',1))[0],200);
  assert.equal((await move('picked_up',2))[0],409);
  const [,failedItems]=await request('orders?ref='+order.id,'GET',buyer);
  const failedReturn=failedItems.find(line=>line.id===returnedItem.id);
  assert.equal(failedReturn.return_progress,'pickup_failed');
  assert.equal(failedReturn.return_tracking,'LOCAL-RETURN-1');
  assert.equal(failedReturn.return_delivery_fee,null);
  assert.equal((await request('products/'+returnedItem.product_id))[1].stock,0);
  assert.equal((await move('pickup_scheduled',2,{tracking:'LOCAL-RETURN-2'}))[0],200);
  assert.equal((await move('picked_up',3))[0],200);
  assert.equal((await move('in_transit',4))[0],200);
  const scopedHistory=await request(returnTimelinePath,'GET',buyer);
  assert.equal(scopedHistory[0],200);
  assert.deepEqual(scopedHistory[1].map(({status,tracking})=>[status,tracking]),[
    ['pickup_scheduled','LOCAL-RETURN-1'],['pickup_failed','LOCAL-RETURN-1'],
    ['pickup_scheduled','LOCAL-RETURN-2'],['picked_up','LOCAL-RETURN-2'],['in_transit','LOCAL-RETURN-2']
  ]);
  assert.deepEqual(await request(returnTimelinePath,'GET',seller),scopedHistory);
  assert.deepEqual(await request(returnTimelinePath,'GET',admin),scopedHistory);
  assert.ok(scopedHistory[1].every(event=>Object.keys(event).sort().join(',')==='created_at,status,tracking'));
  const [,staffAudit]=await request('admin?tab=audit','GET',admin);
  assert.equal(staffAudit.audit.filter(event=>event.kind==='cod_return_transport'&&event.target===returnedItem.id).length,5);

  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_received',fee:100,note}))[0],200);
  assert.equal((await request(returnAdmin,'PATCH',admin,{state:'cod_return_received',fee:100,note}))[0],409);
  assert.equal((await request(returnAdmin,'PATCH',admin,{...refund,refund_confirmed:false}))[0],400);
  assert.equal((await request(returnAdmin,'PATCH',admin,{...refund,restock_quantity:3}))[0],409);
  assert.equal((await request('products/'+returnedItem.product_id))[1].stock,0);
  const refunds=await Promise.all([refund,refund].map(body=>request(returnAdmin,'PATCH',admin,body)));
  assert.deepEqual(refunds.map(([status])=>status).sort(),[200,409]);
  assert.equal((await request(returnAdmin,'PATCH',admin,refund))[0],409);
  const [,returnLines]=await request('orders?ref='+order.id,'GET',buyer);
  const returned=returnLines.find(line=>line.id===returnedItem.id);
  assert.equal(returned.return_progress,'approved');
  assert.equal(returned.return_tracking,'LOCAL-RETURN-2');
  assert.equal((await move('in_transit',5))[0],409);
  assert.equal(returned.quantity,3);
  assert.equal(returned.return_quantity,2);
  assert.equal(returned.return_restock_quantity,1);
  assert.equal(returned.refund_amount,39000);
  assert.equal(returned.return_delivery_fee,10000);
  assert.equal(returned.return_reason,reason);
  assert.ok(returnLines.filter(line=>line.id!==returned.id).every(line=>line.return_state===null&&line.shipment_status==='delivered'));
  assert.equal((await request('products/'+returnedItem.product_id))[1].stock,1);
  const [,sellerFinance]=await request('seller/finance','GET',seller);
  assert.equal(sellerFinance.totals.returnDeliveryFees,10000);
  assert.equal(sellerFinance.totals.refunds,39000);
  assert.equal(sellerFinance.totals.sellerNet,25100);
  assert.equal(sellerFinance.totals.commission,3900);
  assert.equal(sellerFinance.items.find(item=>item.id===returned.id).commission_amount,1950);
  const [,reconciliation]=await request('admin/finance','GET',admin);
  assert.equal(reconciliation.totals.sellerNet,42650);
  assert.equal(reconciliation.totals.commission,5850);
  const [,otherFinance]=await request('seller/finance','GET',other);
  assert.equal(otherFinance.totals.refunds,0);
  assert.equal(otherFinance.totals.returnDeliveryFees,0);
  assert.equal(otherFinance.totals.sellerNet,17550);

  const getLedger=async(role,account,query='')=>{
    const [status,ledger]=await request(role+'/finance/ledger'+query,'GET',account);
    assert.equal(status,200);
    return ledger;
  };
  const ledgerA=await getLedger('seller',seller);
  const ledgerB=await getLedger('seller',other);
  const staffLedger=await getLedger('admin',admin);
  assert.equal((await request('seller/finance/ledger','GET',buyer))[0],403);
  assert.equal((await request('admin/finance/ledger','GET',seller))[0],403);
  assert.equal((await request('seller/finance/ledger'))[0],401);
  assert.equal((await request('admin/finance/ledger?page=0','GET',admin))[0],400);
  assert.deepEqual(await getLedger('admin',admin,'?page=2'),{entries:[],page:2,hasNext:false});
  assert.equal(ledgerA.hasNext,false);
  assert.equal(new Set(staffLedger.entries.map(entry=>entry.id)).size,staffLedger.entries.length);
  assert.deepEqual(staffLedger.entries.filter(entry=>entry.seller_id===seller[0]),ledgerA.entries);
  assert.deepEqual(staffLedger.entries.filter(entry=>entry.seller_id===other[0]),ledgerB.entries);
  assert.ok(staffLedger.entries.every(entry=>entry.order_id===order.id&&Number.isFinite(Date.parse(entry.recorded_at))));
  assert.equal(ledgerA.entries.reduce((sum,entry)=>sum+entry.seller_balance_effect,0),sellerFinance.totals.sellerNet);
  assert.equal(ledgerB.entries.reduce((sum,entry)=>sum+entry.seller_balance_effect,0),otherFinance.totals.sellerNet);
  assert.deepEqual(Object.fromEntries(ledgerA.entries.filter(entry=>entry.item_id===returnedItem.id)
    .map(entry=>[entry.kind,entry.amount])),{sale:58500,commission:-5850,refund:-39000,commission_reversal:3900,seller_return_fee:-10000});
  const collection=ledgerA.entries.find(entry=>entry.kind==='carrier_collection');
  assert.equal(collection.amount,128000);
  assert.equal(collection.shipment_id,shipment.id);
  assert.equal(collection.seller_balance_effect,0);
  assert.deepEqual((await getLedger('seller',seller)).entries,ledgerA.entries);


  const changedMind=delivered.find(line=>line.shipment_id===unshipped.shipment_id);
  const adminPath='admin/orders/'+changedMind.id;
  assert.equal((await request('orders/'+changedMind.id,'PATCH',buyer,{action:'return',reason:'Changed my mind'}))[0],200);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'cod_return_approve',note}))[0],400);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'cod_return_approve',reason_code:'change_of_mind',note}))[0],200);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'cod_return_received',fee:30,note}))[0],200);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'cod_return_received',fee:30,note}))[0],409);
  const missingAmount={...refund,restock_quantity:0};
  delete missingAmount.net_refund;
  assert.equal((await request(adminPath,'PATCH',admin,missingAmount))[0],409);
  assert.equal((await request(adminPath,'PATCH',admin,{...refund,restock_quantity:0,net_refund:16500}))[0],409);
  assert.equal((await request(adminPath,'PATCH',admin,{...refund,restock_quantity:0,net_refund:19500}))[0],200);
  assert.equal((await request(adminPath,'PATCH',admin,{...refund,restock_quantity:0,net_refund:19500}))[0],409);
  const afterChange=(await request('seller/finance','GET',other))[1].totals;
  assert.equal(afterChange.buyerReturnFees,0);
  assert.equal(afterChange.sellerNet,-3000);
  assert.equal(afterChange.returnDeliveryFees,3000);
  assert.equal(afterChange.refunds,19500);
  const changeLedger=(await getLedger('seller',other)).entries;
  const sellerFee=changeLedger.find(entry=>entry.kind==='seller_return_fee');
  assert.equal(sellerFee.amount,-3000);
  assert.equal(sellerFee.seller_balance_effect,-3000);
  assert.ok(!changeLedger.some(entry=>entry.kind==='buyer_return_fee'));
  assert.equal(changeLedger.reduce((sum,entry)=>sum+entry.seller_balance_effect,0),afterChange.sellerNet);
  assert.deepEqual((await request('seller/finance','GET',seller))[1].totals,sellerFinance.totals);
  // Reconstruct an already recorded historical buyer-paid approval in this disposable fixture.
  // Changing the policy must not reinterpret the fee payer on old ledger entries.
  const decisionId='return-decision:'+changedMind.id;
  assert.equal((await runtime.DB.prepare('SELECT decision FROM marketplace_audit WHERE id=?').bind(decisionId).first()).decision,'pickup_seller_paid_change_of_mind');
  await runtime.DB.prepare('UPDATE marketplace_audit SET decision=? WHERE id=?').bind('pickup_change_of_mind',decisionId).run();
  const legacy=(await request('seller/finance','GET',other))[1].totals;
  assert.equal(legacy.buyerReturnFees,3000);
  assert.equal(legacy.returnDeliveryFees,0);
  assert.equal(legacy.sellerNet,0);
  assert.equal(legacy.refunds-legacy.buyerReturnFees,16500);
  const legacyLedger=(await getLedger('seller',other)).entries;
  assert.equal(legacyLedger.find(entry=>entry.kind==='buyer_return_fee').seller_balance_effect,0);
  assert.ok(!legacyLedger.some(entry=>entry.kind==='seller_return_fee'));
  await runtime.DB.prepare('UPDATE marketplace_audit SET decision=? WHERE id=?').bind('pickup_seller_paid_change_of_mind',decisionId).run();

  assert.equal((await request(receiptPath,'POST',seller,receipt))[0],403);
  assert.equal((await request(receiptPath,'GET',seller))[0],403);
  assert.equal((await request(receiptPath,'PATCH',admin,receipt))[0],405);
  assert.equal((await request(receiptPath,'POST',admin,receipt,'https://foreign.test'))[0],403);
  assert.equal((await request(receiptPath,'POST',admin,{...receipt,confirmed:false}))[0],400);
  assert.equal((await request(receiptPath,'POST',admin,{...receipt,amount:128001}))[0],409);
  assert.equal((await request(receiptPath,'POST',admin,receipt))[0],201);
  assert.equal((await request(receiptPath,'POST',admin,receipt))[0],200);
  assert.equal((await request(receiptPath,'POST',admin,{...receipt,amount:60001}))[0],409);
  const [,partialFinance]=await request('seller/finance','GET',seller);
  assert.equal(partialFinance.totals.cashRemitted,60000);
  assert.equal(partialFinance.totals.cashAwaitingRemittance,68000);
  assert.equal(partialFinance.totals.sellerNet,sellerFinance.totals.sellerNet);
  for(const reference of ['BANK-LOCAL-2','BANK-LOCAL-3'])assert.equal((await registerReceipt(reference,50000))[0],201);
  assert.equal((await registerReceipt('BANK-LOCAL-4',18000))[0],201);
  const race=await Promise.all(['BANK-LOCAL-2','BANK-LOCAL-3'].map(reference=>
    request(receiptPath,'POST',admin,{reference,amount:50000,confirmed:true})));
  assert.deepEqual(race.map(([status])=>status).sort(),[201,409]);
  assert.equal((await request(receiptPath,'POST',admin,{reference:'BANK-LOCAL-4',amount:18000,confirmed:true}))[0],201);
  assert.equal((await request(receiptPath,'POST',admin,receipt))[0],200);
  const [,receipts]=await request(receiptPath,'GET',admin);
  assert.equal(receipts.length,3);
  assert.equal(receipts.reduce((sum,row)=>sum+row.amount,0),128000);
  assert.ok(receipts.every(row=>row.recorded_by===admin[1]));
  await assert.rejects(async()=>runtime.DB.prepare('UPDATE carrier_remittances SET amount=1 WHERE shipment_id=?').bind(shipment.id).run(),/carrier_remittance_immutable/);
  await assert.rejects(async()=>runtime.DB.prepare('DELETE FROM carrier_remittances WHERE shipment_id=?').bind(shipment.id).run(),/carrier_remittance_immutable/);
  await assert.rejects(async()=>runtime.DB.prepare('UPDATE carrier_cash_receipts SET amount=1 WHERE reference=?').bind(receipt.reference).run(),/carrier_receipt_immutable|check constraint/);
  await assert.rejects(async()=>runtime.DB.prepare('DELETE FROM carrier_cash_receipts WHERE reference=?').bind(receipt.reference).run(),/carrier_receipt_immutable/);
  await assert.rejects(async()=>runtime.DB.prepare('UPDATE carrier_cash_receipts SET allocated=0 WHERE reference=?').bind(receipt.reference).run(),/carrier_receipt_balance_invalid/);
  const [,remittedFinance]=await request('seller/finance','GET',seller);
  const [,remittedAdmin]=await request('admin/finance','GET',admin);
  assert.equal(remittedFinance.totals.cashRemitted,128000);
  assert.equal(remittedFinance.totals.cashAwaitingRemittance,0);
  assert.equal(remittedAdmin.totals.cashRemitted,128000);
  assert.equal(remittedAdmin.totals.cashAwaitingRemittance,69500);
  const remittedLedger=(await getLedger('seller',seller)).entries.filter(entry=>entry.kind==='carrier_remittance');
  const remittedAdminLedger=(await getLedger('admin',admin)).entries.filter(entry=>entry.kind==='carrier_remittance');
  assert.deepEqual(remittedLedger,remittedAdminLedger);
  assert.equal(remittedLedger.length,3);
  assert.ok(remittedLedger.every(entry=>entry.shipment_id===shipment.id&&entry.seller_balance_effect===0&&!('reference' in entry)));
  assert.ok(!(await getLedger('seller',other)).entries.some(entry=>entry.kind==='carrier_remittance'));

  const payoutPath=staffPath+'/payouts';
  const payout={reference:'PAYOUT-LOCAL-1',amount:15000,paid_on:'2026-01-12',confirmed:true};
  assert.equal((await request(payoutPath,'POST',seller,payout))[0],403);
  assert.equal((await request(payoutPath,'GET',other))[0],403);
  assert.equal((await request(payoutPath,'POST',admin,payout,'https://foreign.test'))[0],403);
  assert.equal((await request(payoutPath,'PATCH',admin,payout))[0],405);
  for (const extra of [{confirmed:false},{paid_on:'9999-01-01'},{paid_on:'2026-02-30'}]) {
    assert.equal((await request(payoutPath,'POST',admin,{...payout,...extra}))[0],400);
  }
  assert.equal((await request(otherStaff+'/payouts','POST',admin,payout))[0],409);
  assert.equal((await request(payoutPath,'POST',admin,{...payout,amount:128001}))[0],409);
  const payoutsAtOnce=await Promise.all([payout,payout].map(body=>request(payoutPath,'POST',admin,body)));
  assert.deepEqual(payoutsAtOnce.map(([status])=>status).sort(),[200,201]);
  assert.equal((await request(payoutPath,'POST',admin,{...payout,amount:15001}))[0],409);
  assert.equal((await request(payoutPath,'POST',admin,{...payout,paid_on:'2026-01-13'}))[0],409);
  const [,payouts]=await request(payoutPath,'GET',admin);
  assert.equal(payouts.length,1);
  assert.equal(payouts[0].paid_on,payout.paid_on);
  assert.equal(payouts[0].recorded_by,admin[1]);
  await assert.rejects(async()=>runtime.DB.prepare('UPDATE seller_payout_receipts SET amount=1 WHERE shipment_id=?').bind(shipment.id).run(),/payout_receipt_immutable/);
  await assert.rejects(async()=>runtime.DB.prepare('DELETE FROM seller_payout_receipts WHERE shipment_id=?').bind(shipment.id).run(),/payout_receipt_immutable/);

  const [,settledSeller]=await request('seller/finance','GET',seller);
  const [,settledOther]=await request('seller/finance','GET',other);
  const [,settledAdmin]=await request('admin/finance','GET',admin);
  assert.equal(settledSeller.totals.sellerPayouts,15000);
  assert.equal(settledSeller.totals.sellerNet,25100);
  assert.equal(settledSeller.totals.balanceAfterPayouts,10100);
  assert.equal(settledOther.totals.sellerPayouts,0);
  assert.equal(settledOther.totals.balanceAfterPayouts,-3000);
  assert.equal(settledAdmin.totals.balanceAfterPayouts,7100);
  const payoutLedger=(await getLedger('seller',seller)).entries;
  const posted=payoutLedger.find(entry=>entry.kind==='seller_payout');
  assert.equal(posted.amount,-15000);
  assert.equal(posted.seller_balance_effect,-15000);
  assert.equal(posted.paid_on,payout.paid_on);
  assert.equal(posted.shipment_id,shipment.id);
  assert.ok(!('reference' in posted)&&!('recorded_by' in posted));
  assert.equal(payoutLedger.reduce((sum,entry)=>sum+entry.seller_balance_effect,0),settledSeller.totals.balanceAfterPayouts);
  assert.deepEqual((await getLedger('admin',admin)).entries.find(entry=>entry.kind==='seller_payout'),posted);
  assert.ok(!(await getLedger('seller',other)).entries.some(entry=>entry.kind==='seller_payout'));



  const rejected=delivered.find(line=>line.shipment_id===shipment.id&&line.id!==returnedItem.id);
  const rejectedPath='admin/orders/'+rejected.id;
  assert.equal((await request('orders/'+rejected.id,'PATCH',buyer,{action:'return',reason:'Outside return policy'}))[0],200);
  assert.equal((await request(rejectedPath,'PATCH',admin,{state:'cod_return_reject',note:'Return is not eligible'}))[0],200);
  assert.equal((await request(rejectedPath+'/return-transport','POST',admin,arrangement))[0],409);
  assert.deepEqual(await request('order-items/'+rejected.id+'/return-transport','GET',buyer),[200,[]]);

  const returnOrder={...checkoutData([items.at(-1)]),address:recipient,mode:'cod',delivery:80000,fees:[['other',80000]]};
  assert.equal((await request('orders','POST',buyer,returnOrder))[0],201);
  const [returnLine]=(await request('orders?ref='+returnOrder.id,'GET',buyer))[1];
  const returnSeller='seller/shipments/'+returnLine.shipment_id;
  const returnStaff='admin/shipments/'+returnLine.shipment_id;
  assert.equal((await request(returnSeller,'PATCH',other,{state:'accepted'}))[0],200);
  assert.equal((await request(returnSeller,'PATCH',other,{state:'ready'}))[0],200);
  assert.equal((await request(returnStaff,'PATCH',admin,{state:'picked_up',note:'Courier collected'}))[0],200);
  assert.equal((await request(returnStaff,'PATCH',admin,{state:'delivery_failed',note:'Customer unavailable'}))[0],200);
  assert.equal((await request(returnStaff,'PATCH',admin,{state:'returned',note:'Returned to shop'}))[0],200);
  assert.equal((await request(returnStaff,'PATCH',admin,{state:'returned',note:'Duplicate return'}))[0],409);
  await timeline('shipments/'+returnLine.shipment_id,buyer,[...failedTimeline,'returned']);
  assert.equal((await request('products/'+unshipped.product_id))[1].stock,2);
});



test('fictional pre-launch catalog: ten moderated listings, two signed sellers, two COD shipments and one return',async()=>{
  const request=await setup({env:{MOMTY_CHECKOUT_MODE:'cod',MOMTY_DEMO_CARRIER:simulateJoudUpdate}});
  const accounts={'seller-a':seller,'seller-b':other,staff:admin,buyer};
  const call=async(role,path,method,body)=>{
    const [status,result]=await request(path,method,accounts[role],body);
    assert.ok(status>=200&&status<300,role+' '+method+' '+path+': '+status+' '+JSON.stringify(result));
    return result;
  };
  const listings=await seedPilotCatalog(call);
  assert.equal(listings.length,10);
  const readiness=await call('staff','admin/readiness','GET');
  assert.equal(readiness.counts.signed_sellers,2);
  assert.equal(readiness.counts.buyable_sellers,2);
  assert.equal(readiness.counts.buyable_products,10);
  assert.equal(readiness.commissionBps,pilotSettings.commissionBps);
  assert.equal((await request('admin/readiness','GET',buyer))[0],403);
  const catalog=(await request('products','GET'))[1];
  assert.equal(catalog.length,10);
  assert.equal(catalog.filter(p=>p.name_en.startsWith('PILOT')).length,10);
  assert.equal(catalog.filter(p=>p.name_ar.startsWith('تجريبي')).length,10);
  assert.equal((await call('seller-a','seller/dashboard','GET')).products.length,5);
  assert.equal((await call('seller-b','seller/dashboard','GET')).products.length,5);
  assert.equal((await call('seller-a','seller/agreements','GET')).filter(a=>a.signed_at).length,1);
  assert.equal((await call('seller-b','seller/agreements','GET')).filter(a=>a.signed_at).length,1);
  const rehearsal=await rehearsePilotJourney(call,listings,()=>crypto.randomUUID());
  assert.equal(rehearsal.shipments,2);
  assert.equal(rehearsal.mode,'simulation');
  assert.equal(rehearsal.returnFee,pilotSettings.returnFee*100);
  assert.equal((await request('seller/finance','GET',buyer))[0],403);
  assert.equal((await call('staff','admin/readiness','GET')).counts.buyable_products,10);
  // The same independently confirmed receipt can fund multiple shipments, but never exceed its actual total.
  const shipmentA=(await call('seller-a','seller/shipments','GET'))[0];
  const shipmentB=(await call('seller-b','seller/shipments','GET'))[0];
  const aPath='admin/shipments/'+shipmentA.id+'/remittances', bPath='admin/shipments/'+shipmentB.id+'/remittances';
  const register={reference:'PILOT-R-01',amount:100000,received_on:'2026-12-01',confirmed:true};
  const allocate=(path,reference,amount)=>request(path,'POST',admin,{reference,amount,confirmed:true});
  assert.deepEqual(await allocate(aPath,register.reference,60000),[409,{error:'carrier_receipt_required'}]);
  assert.equal((await request('admin/carrier-receipts','GET',seller))[0],403);
  assert.equal((await request('admin/carrier-receipts','POST',seller,register))[0],403);
  assert.equal((await request('admin/carrier-receipts','POST',admin,{...register,confirmed:false}))[0],400);
  assert.equal((await request('admin/carrier-receipts','POST',admin,{...register,received_on:'2026-02-30'}))[0],400);
  const registered=await request('admin/carrier-receipts','POST',admin,register);
  assert.equal(registered[0],201);assert.equal(registered[1].receipt.remaining,100000);
  assert.equal((await request('admin/carrier-receipts','POST',admin,register))[0],200);
  assert.deepEqual(await request('admin/carrier-receipts','POST',admin,{...register,amount:100001}),[409,{error:'carrier_receipt_conflict'}]);
  assert.deepEqual(await request('admin/carrier-receipts','POST',admin,{...register,received_on:'2026-12-02'}),[409,{error:'carrier_receipt_conflict'}]);
  assert.equal((await allocate(aPath,register.reference,60000))[0],201);
  assert.deepEqual(await allocate(bPath,register.reference,50000),[409,{error:'carrier_receipt_exhausted'}]);
  assert.equal((await allocate(bPath,register.reference,40000))[0],201);
  assert.equal((await allocate(aPath,register.reference,60000))[0],200);
  assert.equal((await allocate(bPath,register.reference,40000))[0],200);
  let balances=(await call('staff','admin/carrier-receipts','GET'));
  assert.equal(balances[0].amount,100000);assert.equal(balances[0].allocated,100000);assert.equal(balances[0].remaining,0);
  assert.equal((await call('staff',aPath,'GET')).reduce((sum,row)=>sum+row.amount,0),60000);
  assert.equal((await call('staff',bPath,'GET')).reduce((sum,row)=>sum+row.amount,0),40000);
  // Race different shipments for a second receipt, then allocate the exact remaining balance to the loser.
  const raceReceipt={...register,reference:'PILOT-R-02'};
  assert.equal((await request('admin/carrier-receipts','POST',admin,raceReceipt))[0],201);
  const competition=await Promise.all([aPath,bPath].map(path=>allocate(path,raceReceipt.reference,60000)));
  assert.deepEqual(competition.map(row=>row[0]).sort(),[201,409]);
  const loser=competition[0][0]===409?aPath:bPath;
  assert.equal((await allocate(loser,raceReceipt.reference,40000))[0],201);
  balances=(await call('staff','admin/carrier-receipts','GET'));
  assert.ok(balances.every(row=>row.allocated===row.amount&&row.remaining===0));
});

test('shop privacy, signature notices, campaign inventory and historical order prices',async()=>{
  const request=await setup();
  const contact={governorate:'Damascus',city:'Damascus',address:'Private address 57',phone:'0991111111'};
  const details={name:'Tiny',description:'Children clothing',categories:['clothing','feeding'],contact};
  assert.equal((await request('seller/register','POST',seller,details))[0],201);
  assert.equal((await approveSeller(request,seller))[0],200);
  const staff=await request('notifications?workspace=admin','GET',admin);
  assert.ok(staff[1].items.some(n=>n.kind==='admin_agreement_signed'));
  const profile=(await request('me','GET',seller))[1].seller;
  assert.equal(JSON.parse(profile.seller_contact).phone,contact.phone);
  for(const path of ['stores','stores/'+profile.shop_slug]) assert.doesNotMatch(JSON.stringify((await request(path))[1]),/0991111111|Private address/);
  const [,item]=await request('seller/products','POST',seller,{...product,category:'clothing'});
  const id=item.id, path='seller/products/'+id;
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  const change=(state,revision=1)=>request(path,'PATCH',seller,{state,revision});
  assert.equal((await change('pause'))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await change('resume'))[0],200);
  assert.equal((await request('admin/commission','PATCH',admin,{bps:1500}))[0],200);
  const event={title:'Winter test',start:Date.now()-60000,end:Date.now()+3600000,discount:1000,commission:900};
  assert.equal((await request('admin/campaigns','POST',seller,event))[0],403);
  const [code,campaign]=await request('admin/campaigns','POST',admin,event);
  assert.equal(code,201);
  assert.equal((await request('admin/campaigns','POST',admin,event))[0],409);
  assert.ok((await request('notifications?workspace=seller','GET',seller))[1].items.some(n=>n.kind==='seller_campaign_open'));
  const offer=price=>request('seller/campaigns','POST',seller,{id:campaign.id,product:id,revision:1,prices:[{option:'',price}]});
  assert.equal((await offer(19499))[0],400);
  assert.equal((await offer(15000))[0],200);
  await request('seller/register','POST',other,{name:'No access to fixture campaign products'});
  await approveSeller(request,other);
  for(const [role,endpoint] of [[seller,'seller/campaigns'],[admin,'admin/campaigns']]){
    const entries=(await request(endpoint,'GET',role))[1].prices;
    assert.equal(entries.find(row=>row.product_id===id).photo,product.photo);
    assert.equal(Object.hasOwn(entries.find(row=>row.product_id===id),'facts'),false);
  }
  assert.equal((await request('seller/campaigns','GET',other))[1].prices.length,0);
  assert.equal((await request('admin/campaigns','GET',other))[0],403);
  assert.equal((await request('products/'+id))[1].price,15000);
  const order=price=>request('orders','POST',buyer,checkoutData([{id,quantity:1,price}]));
  assert.equal((await order(19500))[0],409);
  assert.equal((await order(15000))[0],201);
  assert.equal((await request('products/'+id))[1].stock,1);
  assert.equal((await request('admin/campaigns','PATCH',admin,{id:campaign.id}))[0],200);
  assert.equal((await request('products/'+id))[1].price,19500);
  const [saved]=(await request('orders','GET',buyer))[1];
  assert.equal(saved.unit_price,15000);
  assert.equal(saved.commission_bps,900);
  assert.equal((await change('archive'))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await change('restore',2))[0],200);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('orders','GET',buyer))[1].length,1);
});

test('pending product edits invalidate approval, stock-only changes retain approval and active variant offers',async()=>{
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Family Shop'});
  await approveSeller(request,seller);
  const variant={label:'S | Small',price:20000,stock:2};
  const [,created]=await request('seller/products','POST',seller,{...product,variants:[variant]});
  const id=created.id;
  const adminPath='admin/products/'+id;
  const edit={...product,name_en:'Edited listing',revision:1,expected_price:product.price,expected_stock:product.stock};
  assert.equal((await request('seller/products/'+id,'PATCH',seller,edit))[0],200);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'approve',revision:1}))[0],409);
  assert.equal((await request(adminPath,'PATCH',admin,{state:'approve',revision:2}))[0],200);
  const read=async()=> (await request('products/'+id))[1];
  const key=(await read()).variants[0].id;
  const path='seller/products/'+id+'/variants/'+key;
  await request('admin/commission','PATCH',admin,{bps:1200});
  const [,c]=await request('admin/campaigns','POST',admin,{title:'Campaign',start:Date.now()-60000,end:Date.now()+3600000,commission:800,discount:1000});
  const offer={revision:2,id:c.id,product:id,prices:[{option:key,price:17000}]};
  assert.equal((await request('seller/campaigns','POST',seller,offer))[0],200);
  const stock=(before,after)=>request(path,'PATCH',seller,{...variant,revision:2,expected_price:20000,expected_stock:before,stock:after});
  assert.equal((await stock(2,0))[0],200);
  assert.equal((await read()).stock,0);
  assert.ok((await request('notifications?workspace=seller','GET',seller))[1].items.some(n=>n.kind==='seller_product_empty'));
  assert.equal((await stock(0,4))[0],200);
  assert.equal((await read()).variants[0].price,17000);
  assert.equal((await request('orders','POST',buyer,checkoutData([{id,variant:key,quantity:1,price:17000}])))[0],201);
  assert.equal((await read()).stock,3);
});

test('paused checkout hides unconfirmed prices and internal references; isolated quotes retain routing',async(t)=>{
  let runtime;
  const request=await setup({captureEnv:env=>{runtime=env;},env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'request'}});
  const all=[];
  for(const account of [seller,other]) {
    const contact={...address,city:account===seller?'مشروع دمر':'مالكي'};
    assert.equal((await request('seller/register','POST',account,{name:account[0]+' shop',contact,categories:['feeding']}))[0],201);
    assert.equal((await approveSeller(request,account))[0],200);
    for(let i=0;i<(account===seller?2:1);i++){
      const [created,{id}]=await request('seller/products','POST',account,{...product,stock:3});
      assert.equal(created,201);
      assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
      all.push({id,quantity:1,price:product.price});
    }
  }
  const clock=t.mock.method(Date,'now',()=>Date.parse('2026-12-27T14:00:00Z'));
  const path='checkout/delivery-estimate';
  const estimate=(destination,items=all)=>request(path,'POST',buyer,{destination,items});
  assert.equal((await request(path,'POST',undefined,{destination:{governorate:'Damascus',area:'Malki'},items:all}))[0],401);
  const productEstimate=(item,governorate='Damascus',area='مالكي',overrides={})=>request('products/'+item.id+'/delivery-estimate?'+new URLSearchParams({governorate,area,quantity:item.quantity,price:item.price,...overrides}));
  const productQuote=(await productEstimate(all[0]))[1];
  assert.deepEqual(productQuote,{delivery:null,reason:'currency_unit_unconfirmed',tariffStatus:'current',checkoutAvailable:false});
  assert.equal((await productEstimate(all[0],'Rif Dimashq','جرمانا'))[1].workbookRate,undefined);
  assert.equal((await productEstimate(all[0],'Rif Dimashq','التل'))[1].workbookRate,undefined);
  assert.deepEqual((await productEstimate(all[0],'Damascus','Unknown area'))[1].workbookRate,undefined);
  assert.equal((await productEstimate(all[0],'Damascus','مالكي',{price:1}))[0],409);
  assert.equal((await productEstimate(all[0],'Damascus','مالكي',{quantity:21}))[0],400);
  assert.equal((await productEstimate(all[0],'Damascus','مالكي',{variant:crypto.randomUUID()}))[0],409);
  assert.equal(Object.keys(productQuote).some(k=>['quoteId','sender_id','routes','seller_contact','total'].includes(k)),false);
  const paused=(await estimate({governorate:'Damascus',area:'مالكي'}))[1];
  assert.equal(paused.delivery,null);
  assert.equal(paused.total,null);
  assert.ok(paused.shipments.every(row=>row.delivery===null && row.reason==='currency_unit_unconfirmed'));
  assert.doesNotMatch(JSON.stringify(paused),/DJ-Q|MOMTY-XLS|momty\.xls|validityCapSource/);
  // Continue checking the isolated fixture's raw route calculations.
  runtime.VERCEL_ENV='preview';
  const [code,quote]=await estimate({governorate:'Damascus',area:'مالكي'});
  assert.equal(code,200);
  assert.equal(quote.subtotal,3*product.price);
  assert.equal(quote.delivery,5000000);
  assert.equal(quote.total,5000000+3*product.price);
  assert.deepEqual(quote.shipments.map(v=>v.delivery),[2500000,2500000]);
  assert.equal(quote.checkoutAvailable,false);
  assert.deepEqual(Object.keys(quote.tariff).sort(),['expiresAt','status']);
  assert.equal((await estimate({governorate:'Rif Dimashq',area:'Jaramana'}))[1].delivery,8000000);
  assert.equal((await estimate({governorate:'Rif Dimashq',area:'التل'}))[1].delivery,10000000);
  assert.equal((await estimate({governorate:'Damascus',area:'زاهرة جديدة'}))[1].delivery,5000000);
  assert.equal((await estimate({governorate:'Rif Dimashq',area:'مساكن الحرس'}))[1].delivery,8000000);
  assert.equal((await estimate({governorate:'Rif Dimashq',area:'دوما'}))[1].delivery,10000000);
  assert.equal((await estimate({governorate:'Damascus',area:'زاهرة'}))[1].delivery,null);
  assert.equal((await estimate({governorate:'Rif Dimashq',area:'جمرايا'}))[1].delivery,null);
  const unknown=(await estimate({governorate:'Rif Dimashq',area:'Unknown place'}))[1];
  assert.equal(unknown.total,null);
  assert.ok(unknown.shipments.every(v=>v.delivery===null&&v.reason==='destination_unconfirmed'));
  // Changing a real pickup origin must immediately invalidate the estimate.
  assert.equal((await request('seller/shop','PATCH',other,{name:'other shop',description:'Test description',contact:{...address,governorate:'Rif Dimashq',city:'جرمانا'},categories:['feeding']}))[0],200);
  const mixed=(await estimate({governorate:'Damascus',area:'مالكي'}))[1];
  assert.equal(mixed.total,null);
  assert.deepEqual(mixed.shipments.map(v=>v.delivery),[2500000,null]);
  assert.equal(mixed.shipments[1].reason,'origin_unconfirmed');
  const publicMixed=(await productEstimate(all[2]))[1];
  assert.equal(publicMixed.workbookRate,undefined);assert.equal(publicMixed.reason,'origin_unconfirmed');

  assert.equal((await estimate({governorate:'Damascus',area:'مالكي'},[{...all[0],price:1}]))[0],409);
  runtime.VERCEL_ENV='production';
  assert.equal((await request('admin/readiness','GET',admin))[1].carrierApiValidation,'unverified');
  assert.equal((await request('admin/readiness','GET',admin))[1].liveDeliveryStatus,'pending');
  assert.equal((await request('admin/readiness','GET',admin))[1].liveCarrierVerified,false);
  assert.deepEqual(await request('checkout/quote','POST',buyer,{address:{...address,name:'Test buyer'},items:all}),[409,{error:'checkout_paused'}]);
  assert.deepEqual(await request('orders','POST',buyer,checkoutData(all)),[409,{error:'checkout_paused'}]);
  assert.deepEqual(await request('orders','GET',buyer),[200,[]]);
  clock.mock.mockImplementation(()=>Date.parse('2026-12-30T21:00:00Z'));
  const expired=(await estimate({governorate:'Damascus',area:'مالكي'}))[1];
  assert.equal(expired.tariff.status,'expired');
  assert.equal(expired.total,null);
  assert.ok(expired.shipments.every(v=>v.delivery===null&&v.reason==='expired'));
  const expiredProduct=(await productEstimate(all[0]))[1];
  assert.equal(expiredProduct.delivery,null);assert.equal(expiredProduct.workbookRate,undefined);assert.equal(expiredProduct.reason,'expired');
  assert.equal((await request('admin/products/'+all[1].id,'PATCH',admin,{state:'hidden'}))[0],200);
  assert.equal((await productEstimate(all[1]))[0],409);
});

test('saved delivery address is opt-in, account-owned, canonical and removable; no order is created',async(t)=>{
  const request=await setup({
    env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'},
    seed:async(db)=>{
      for (const [id,email] of [buyer,other,admin]) {
        await db.prepare('INSERT INTO momty_accounts(id,email) VALUES(?,?)').bind(id,email).run();
      }
    }
  });
  const path='account/address';
  const details={name:'Fixture Recipient',governorate:'Damascus',city:'Malki',address:'QA example street',phone:'+963000000000'};
  const canonical={...details,city:'مالكي'};
  assert.equal((await request(path))[0],401);
  assert.deepEqual(await request(path,'GET',buyer),[200,{address:null}]);
  assert.deepEqual(await request(path,'PATCH',buyer,{address:{...details,name:''}}),[400,{error:'invalid_fields'}]);
  assert.deepEqual(await request(path,'PATCH',seller,{address:details}),[403,{error:'forbidden'}]);
  assert.equal((await request(path,'PATCH',buyer,{address:details},'https://evil.test'))[0],403);
  assert.deepEqual(await request(path,'PATCH',buyer,{address:details,buyer_id:other[0]}),[200,{address:canonical}]);
  assert.deepEqual(await request(path,'GET',buyer),[200,{address:canonical}]);
  assert.deepEqual(await request(path+'?buyer_id=buyer','GET',other),[200,{address:null}]);
  assert.deepEqual(await request(path+'?buyer_id=buyer','GET',admin),[200,{address:null}]);
  assert.equal(Object.hasOwn((await request('me','GET',buyer))[1],'address'),false);
  assert.deepEqual(await request(path,'PATCH',other,{address:{...details,city:'Unlisted district',governorate:'Rif Dimashq'}}),[200,{address:{...details,city:'Unlisted district',governorate:'Rif Dimashq'}}]);
  assert.deepEqual(await request(path,'GET',buyer),[200,{address:canonical}]);
  const changed={...canonical,city:'جرمانا',governorate:'Rif Dimashq'};
  assert.deepEqual(await request(path,'PATCH',buyer,{address:{...details,city:'Jaramana',governorate:'Rif Dimashq'}}),[200,{address:changed}]);
  assert.deepEqual(await request(path,'PATCH',buyer,{address:null}),[200,{address:null}]);
  assert.deepEqual(await request(path,'GET',buyer),[200,{address:null}]);
  assert.equal((await request(path,'GET',other))[1].address.city,'Unlisted district');
  assert.deepEqual(await request('orders','GET',buyer),[200,[]]);
  assert.deepEqual(await request('orders','POST',buyer,checkoutData([{id:crypto.randomUUID(),price:100,quantity:1}])),[409,{error:'checkout_paused'}]);
});

test('delivery account lifecycle is scoped, audited, fail-closed and never enables dispatch',async()=>{
  let runtime;
  const request=await setup({captureEnv:env=>{runtime=env;},env:{VERCEL_ENV:'production'}});
  const path='admin/delivery-accounts/seller', otherPath='admin/delivery-accounts/other';
  const change=(path,user,state,revision,extra={})=>request(path,'PATCH',user,{state,revision,note:'Synthetic verification only',confirmed:true,...(state==='verified'?{provider_pickup_active:true,provider_reference:'Fixture acceptance 1'}:{}),...extra});
  await request('seller/register','POST',seller,{name:'Delivery shop',contact:{...address,city:'Malki'},categories:['feeding']});
  await request('seller/register','POST',other,{name:'Other shop',contact:{...address,city:'Mashrou Dummar'},categories:['feeding']});
  assert.equal((await request('admin/delivery-accounts','GET',buyer))[0],403);
  assert.equal((await change(path,seller,'pending_verification',0))[0],403);
  assert.deepEqual(await change(path,admin,'pending_verification',0),[409,{error:'delivery_account_ineligible'}]);
  assert.equal((await approveSeller(request,seller))[0],200);
  assert.equal((await approveSeller(request,other))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'pending_setup');
  assert.equal((await change(path,admin,'operational_approved',0))[0],409);
  assert.equal((await change(path,admin,'pending_verification',0,{confirmed:false}))[0],400);
  assert.equal((await change(path,admin,'pending_verification',0))[0],200);
  assert.equal((await change(path,admin,'pending_verification',0))[0],409);
  assert.equal((await change(path,admin,'verified',1,{sender_id:'not-a-sender'}))[0],400);
  assert.deepEqual(await change(path,admin,'verified',1,{sender_id:'987654321',provider_pickup_active:false}),[400,{error:'pickup_activation_required'}]);
  assert.equal((await change(path,admin,'operational_approved',1))[0],409);
  assert.equal((await change(path,admin,'verified',1,{sender_id:'987654321'}))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.pickup_active,true);
  assert.equal((await change(otherPath,admin,'pending_verification',0))[0],200);
  assert.deepEqual(await change(otherPath,admin,'verified',1,{sender_id:'987654321'}),[409,{error:'delivery_account_duplicate'}]);
  const [approved,approvedData]=await change(path,admin,'operational_approved',2);
  assert.equal(approved,200);assert.equal(approvedData.dispatch_enabled,false);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'operational_approved');
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.sender_id,undefined);
  assert.equal((await request('me','GET',other))[1].seller.delivery_account.state,'pending_verification');
  assert.equal((await request('me','GET',buyer))[1].checkoutPaused,true);
  assert.equal((await request('admin/readiness','GET',admin))[1].liveCarrierVerified,false);
  assert.equal((await request('seller/shop','PATCH',seller,{name:'Delivery shop revised',description:'Updated'}))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'pending_verification');
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.pickup_active,false);
  assert.equal((await request('seller/shop','PATCH',seller,{name:'Delivery shop',description:'Updated'}))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'pending_verification');
  assert.equal((await change(path,admin,'verified',3,{sender_id:'987654321'}))[0],200);
  assert.equal((await change(path,admin,'operational_approved',4))[0],200);
  assert.equal((await request('admin/sellers/seller','PATCH',admin,{state:'suspended'}))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'unlinked');
  assert.equal((await request('admin/sellers/seller','PATCH',admin,{state:'approved'}))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.delivery_account.state,'pending_verification');
  const audit=(await request('admin?tab=audit','GET',admin))[1].audit;
  assert.equal(audit.filter(x=>x.kind==='seller_delivery_account'&&x.target==='seller').length,5);
  assert.equal((await request('admin/delivery-accounts','GET',admin))[1].accounts.find(x=>x.id==='seller').state,'pending_verification');
  // Old sender-only records do not imply Joud pickup activation.
  await runtime.DB.prepare("UPDATE seller_delivery_links SET state='verified',sender_id='987654322' WHERE seller_id='other'").run();
  const old=(await request('me','GET',other))[1].seller.delivery_account;
  assert.equal(old.pickup_active,false);assert.equal(old.state,'pending_verification');
  assert.equal((await change(otherPath,admin,'operational_approved',1))[0],409);
  assert.equal((await request('seller/shop','PATCH',other,{name:'Other shop',description:'Fixture',contact:{...address,city:'Mashrou Dummar',pickup:'Different unstructured building'},categories:['feeding']}))[0],200);
  assert.deepEqual(await change(otherPath,admin,'verified',1,{sender_id:'987654322'}),[409,{error:'pickup_address_unverified'}]);
  assert.equal((await request('seller/shop','PATCH',other,{name:'Other shop',description:'Fixture',contact:{...address,city:'Mashrou Dummar'},categories:['feeding']}))[0],200);
  assert.equal((await change(otherPath,admin,'verified',1,{sender_id:'987654322',provider_reference:''}))[0],400);
  assert.equal((await change(otherPath,admin,'verified',1,{sender_id:'987654322'}))[0],200);
  assert.equal((await request('me','GET',other))[1].seller.delivery_account.pickup_active,true);
  const proof=await runtime.DB.prepare("SELECT note FROM marketplace_audit WHERE id=?").bind('seller-delivery-pickup:other:2').first();
  assert.equal(JSON.parse(proof.note).providerPickupActive,true);
  assert.equal(JSON.parse(proof.note).senderId,'987654322');
});

test('versioned Joud quote is identical for bag and confirmation, binding exact seller pickup, destination, fees and expiry',async(t)=>{
  let runtime;
  const request=await setup({captureEnv:env=>{runtime=env;},env:{MOMTY_CHECKOUT_MODE:'cod'},seed:async(db)=>{
    await db.prepare('INSERT INTO momty_accounts(id,email) VALUES(?,?)').bind(buyer[0],buyer[1]).run();
  }});
  const clock=t.mock.method(Date,'now',()=>Date.parse('2026-12-27T14:00:00Z'));
  const buyerAddress={...address,name:'Synthetic buyer',city:'Malki'};
  const items=[];
  for(const account of [seller,other]){
    const contact={...address,city:account===seller?'Mashrou Dummar':'Malki'};
    assert.equal((await request('seller/register','POST',account,{name:account[0]+' shop',contact,categories:['feeding']}))[0],201);
    assert.equal((await approveSeller(request,account))[0],200);
    for(let n=0;n<(account===seller?2:1);n++){
      const [created,{id}]=await request('seller/products','POST',account,{...product,stock:5});
      assert.equal(created,201);
      assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
      items.push({id,quantity:1,price:product.price});
    }
  }
  const quotePath='checkout/quote';
  const estimate=async(address)=>(await request('checkout/delivery-estimate','POST',buyer,{items,destination:{governorate:address.governorate,area:address.city}}))[1];
  const review=address=>request(quotePath,'POST',buyer,{items,address});
  const change=(id,state,revision,extra={})=>request('admin/delivery-accounts/'+id,'PATCH',admin,{state,revision,confirmed:true,note:'Synthetic pickup verification',...(state==='verified'?{provider_pickup_active:true,provider_reference:'Joud fixture confirmation'}:{}),...extra});
  const indicative=await estimate(buyerAddress);
  assert.equal(indicative.delivery,5000000);
  assert.equal(indicative.verified,false);assert.equal(indicative.quoteId,null);
  assert.ok(indicative.shipments.every(s=>s.reason==='pickup_verification_pending'));
  // Flat governorate rates never substitute for a verified Joud quote.
  assert.equal((await request('admin/delivery-rates','PATCH',admin,{damascus:1,rif:1}))[0],200);
  assert.deepEqual(await review(buyerAddress),[409,{error:'delivery_quote_unavailable'}]);
  for(const [id,sender] of [['seller','9870001'],['other','9870002']]){
    assert.equal((await change(id,'pending_verification',0))[0],200);
    assert.equal((await change(id,'verified',1,{sender_id:sender}))[0],200);
    assert.equal((await estimate(buyerAddress)).verified,false);
    assert.equal((await review(buyerAddress))[0],409);
    assert.equal((await change(id,'operational_approved',2))[0],200);
  }
  assert.equal((await request('account/address','PATCH',buyer,{address:buyerAddress}))[0],200);
  const saved=(await request('account/address','GET',buyer))[1].address;
  assert.equal(saved.city,'مالكي');
  const exact=await estimate(saved);
  const [reviewed,quote]=await review(saved);
  assert.equal(reviewed,200);assert.ok(exact.verified);assert.ok(exact.quoteId);
  assert.equal(exact.quoteId,quote.quoteId);
  assert.deepEqual(exact.shipments.map(s=>[s.seller,s.delivery]),quote.shipments.map(s=>[s.seller,s.delivery]));
  assert.equal(quote.delivery,5000000);assert.equal(exact.total,quote.total);
  assert.deepEqual(Object.keys(quote.tariff).sort(),['expiresAt','status']);assert.equal(quote.tariff.expiresAt,'2026-12-30T21:00:00.000Z');
  const override={...saved,governorate:'Rif Dimashq',city:'Jaramana'};
  const alternate=await estimate(override);
  const [,alternateQuote]=await review(override);
  assert.equal(alternate.delivery,8000000);assert.equal(alternate.quoteId,alternateQuote.quoteId);
  assert.notEqual(alternate.quoteId,quote.quoteId);
  assert.deepEqual((await request('account/address','GET',buyer))[1].address,saved);
  assert.deepEqual(await review({...saved,city:'Damascus'}),[409,{error:'delivery_quote_unavailable'}]);
  assert.deepEqual(await review({...saved,governorate:'Rif Dimashq',city:'Unknown district'}),[409,{error:'delivery_quote_unavailable'}]);
  const order={id:crypto.randomUUID(),items,address:override,mode:'cod',delivery:alternateQuote.delivery,fees:alternateQuote.fees,quoteId:alternateQuote.quoteId};
  assert.deepEqual(await request('orders','POST',buyer,{...order,quoteId:quote.quoteId}),[409,{error:'quote_changed'}]);
  assert.deepEqual(await request('orders','POST',buyer,{...order,fees:[['other',3000000],['seller',5000000]]}),[409,{error:'quote_changed'}]);
  assert.deepEqual(await request('orders','POST',buyer,{...order,address:{...override,city:'Zamalka'}}),[409,{error:'quote_changed'}]);
  // Simulate pickup changing after validation but before the DB transaction.
  // The new shipment INSERT must no-match and its required event FK must roll
  // back the whole order (both shops), not store an obsolete tariff.
  const db=runtime.DB;
  const originalContact=(await db.prepare('SELECT seller_contact FROM sellers WHERE id=?').bind('seller').first()).seller_contact;
  const originalBatch=db.batch.bind(db);
  db.batch=async statements=>{
    db.batch=originalBatch;
    await db.prepare('UPDATE sellers SET seller_contact=? WHERE id=?').bind(JSON.stringify({...address,city:'Malki'}),'seller').run();
    return originalBatch(statements);
  };
  assert.deepEqual(await request('orders','POST',buyer,order),[409,{error:'quote_changed'}]);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM orders').first()).n,0);
  await db.prepare('UPDATE sellers SET seller_contact=? WHERE id=?').bind(originalContact,'seller').run();
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  const stored=(await db.prepare('SELECT shipping_address FROM orders WHERE id=?').bind(order.id).first()).shipping_address;
  assert.equal(JSON.parse(stored).city,'جرمانا');
  const shipments=(await db.prepare('SELECT id,seller_id,delivery FROM shipments WHERE order_id=? ORDER BY seller_id').bind(order.id).all()).results;
  assert.equal(shipments.length,2);assert.ok(shipments.every(s=>s.delivery===4000000));
  for(const shipment of shipments){
    const audit=await db.prepare("SELECT note FROM marketplace_audit WHERE id=? AND kind='shipment_tariff'").bind('shipment-tariff:'+shipment.id).first();
    const proof=JSON.parse(audit.note);
    assert.equal(proof.delivery,shipment.delivery);assert.equal(proof.quoteId,alternateQuote.quoteId);
    assert.equal(proof.tariff.reference,'DJ-Q-2026-002');assert.equal(proof.tariff.version,'MOMTY-XLS-2026-12-27-feb03fa13a89');assert.equal(proof.destination.area,'جرمانا');
    assert.equal(proof.origin.governorate,'Damascus');assert.equal(proof.linkRevision,3);
  }
  assert.equal((await request('orders','POST',buyer,order))[0],200);
  const fresh={...order,id:crypto.randomUUID()};
  assert.equal((await request('seller/shop','PATCH',seller,{name:'seller shop',description:'Changed pickup',contact:{...address,city:'Malki'},categories:['feeding']}))[0],200);
  assert.equal((await estimate(override)).verified,false);
  assert.deepEqual(await request('orders','POST',buyer,fresh),[409,{error:'delivery_quote_unavailable'}]);
  assert.equal((await change('seller','verified',3,{sender_id:'9870001'}))[0],200);
  assert.deepEqual(await review(override),[409,{error:'delivery_quote_unavailable'}]);
  assert.equal((await change('seller','operational_approved',4))[0],200);
  const [,requote]=await review(override);
  assert.notEqual(requote.quoteId,alternateQuote.quoteId);
  assert.deepEqual(await request('orders','POST',buyer,fresh),[409,{error:'quote_changed'}]);
  const storedFees=(await db.prepare('SELECT delivery FROM shipments WHERE order_id=?').bind(order.id).all()).results;
  assert.deepEqual(storedFees.map(s=>s.delivery),[4000000,4000000]);
  // Expiry fails closed at the exact validity boundary. Replay of already accepted
  // order is just an idempotent read and must not create another shipment.
  clock.mock.mockImplementation(()=>Date.parse('2026-12-30T21:00:00Z'));
  const expired=await estimate(override);assert.equal(expired.delivery,null);assert.equal(expired.quoteId,null);
  assert.deepEqual(await request('orders','POST',buyer,{...fresh,quoteId:requote.quoteId}),[409,{error:'delivery_quote_unavailable'}]);
  assert.equal((await request('orders','POST',buyer,order))[0],200);
  const count=await db.prepare('SELECT COUNT(*) AS n FROM orders').first();assert.equal(count.n,1);
});

test('retired Cosmetics and event services cannot enter the active product taxonomy; legacy records preserved',async()=>{
  let db;
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'},captureEnv:env=>{db=env.DB}});
  const details={name:'Fixture baby shop',description:'Synthetic test shop',contact:address,categories:['newborn','maternity']};
  assert.equal((await request('seller/register','POST',seller,{...details,categories:['cosmetics']}))[0],400);
  assert.equal((await request('seller/register','POST',seller,{...details,categories:['gender-reveal']}))[0],400);
  assert.equal((await request('seller/register','POST',seller,details))[0],201);
  assert.equal((await approveSeller(request,seller))[0],200);
  assert.equal((await request('me','GET',seller))[1].seller.shop_categories,'newborn,maternity');
  for(const category of ['cosmetics','gender-reveal','baby-shower','newborn-welcome','first-birthday','aqiqah','other']){
    assert.equal((await request('seller/products','POST',seller,{...product,category}))[0],400);
    assert.deepEqual((await request('products?category='+category))[1],[]);
  }
  const [created,listing]=await request('seller/products','POST',seller,{...product,category:'maternity',name_en:'Fixture maternity product',name_ar:'منتج للأم اختباري'});
  assert.equal(created,201);
  assert.equal((await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.equal((await request('products?category=maternity&view=cards'))[1][0].category,'maternity');
  // Prove historical rows persist unchanged, but cannot re-enter the active product catalog.
  const legacyId=crypto.randomUUID();
  await db.prepare("UPDATE catalog_categories SET active=1 WHERE key='cosmetics'").run();
  await db.prepare(`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,currency,facts)
      SELECT ?,seller_id,'Legacy fixture','تاريخي اختباري',description_en,description_ar,'cosmetics',photo,price,stock,'active','approved',currency,facts FROM products WHERE id=?`).bind(legacyId,listing.id).run();
  await db.prepare("UPDATE catalog_categories SET active=0 WHERE key='cosmetics'").run();
  assert.equal((await db.prepare('SELECT category,state FROM products WHERE id=?').bind(legacyId).first()).category,'cosmetics');
  assert.equal((await request('products/'+legacyId))[0],404);
  assert.deepEqual((await request('products?category=cosmetics'))[1],[]);
  assert.deepEqual((await request('products'))[1].map(item=>item.id),[listing.id]);
  assert.equal((await request('seller/dashboard','GET',seller))[1].products.some(item=>item.id===legacyId),true);
  const pendingId=crypto.randomUUID();
  await db.prepare("UPDATE catalog_categories SET active=1 WHERE key='cosmetics'").run();
  await db.prepare(`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,review_revision,currency,facts)
      SELECT ?,seller_id,'Legacy pending','تاريخي غير منشور',description_en,description_ar,'cosmetics',photo,price,stock,'draft','pending',1,currency,facts FROM products WHERE id=?`).bind(pendingId,listing.id).run();
  await db.prepare("UPDATE catalog_categories SET active=0 WHERE key='cosmetics'").run();
  assert.deepEqual(await request('admin/products/'+pendingId,'PATCH',admin,{state:'approve',revision:1}),[409,{error:'listing_category_retired'}]);
  assert.equal((await db.prepare('SELECT review_state FROM products WHERE id=?').bind(pendingId).first()).review_state,'pending');
  assert.deepEqual((await request('products?category=gender-reveal'))[1],[]);
  assert.equal((await request('orders','POST',buyer,checkoutData([{id:listing.id,quantity:1,price:product.price}])))[0],409);
});

test('Dormant email OTP only issues verified and scoped native sessions', async()=>{
  const previous=globalThis.fetch; let calls=[],used=false,confirmed=true,anonymous=false,autoConfirm=false,returnedEmail=buyer[1],providerDown=false,runtime;
  globalThis.fetch=async(input,opts)=>{
    const url=new URL(input); assert.equal(url.origin,'https://auth.example.test'); calls.push(url.pathname); const body=opts.body?JSON.parse(opts.body):{};
    if(url.pathname.endsWith('/settings'))return Response.json({external:{email:true},mailer_autoconfirm:autoConfirm});
    if(url.pathname.endsWith('/otp')){assert.equal(body.create_user,true);return providerDown?Response.json({}, {status:503}):Response.json({});}
    if(url.pathname.endsWith('/verify')){assert.equal(body.type,'email');if(body.token!=='123456'||used)return Response.json({error_code:'otp_expired'},{status:400});used=true;return Response.json({access_token:'opaque-test-token'});}
    if(url.pathname.endsWith('/user')){assert.equal(opts.headers.Authorization,'Bearer opaque-test-token');return Response.json({email:returnedEmail,email_confirmed_at:confirmed?'2026-12-29T00:00:00Z':null,is_anonymous:anonymous});}
    throw new Error('Unexpected provider call');
  };
  try {
    const request=await setup({headers:true,captureEnv:env=>runtime=env,env:{MOMTY_REQUIRE_NATIVE_AUTH:'1',SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'test'}});
    const data={email:buyer[1],code:'123456',next:'/orders'};
    const send=(dataArg=data,requestOrigin=origin)=>request('auth/otp/email/send','POST',null,dataArg,requestOrigin);
    const verify=(dataArg=data)=>request('auth/otp/email/verify','POST',null,dataArg);
    assert.equal((await request('auth/options'))[1].emailOtp,undefined); assert.equal((await send())[0],503); assert.equal(calls.length,0);
    runtime.MOMTY_EMAIL_OTP_ENABLED='1';runtime.MOMTY_HOSTED_PILOT='1';assert.equal((await send())[0],503);assert.equal(calls.length,0);delete runtime.MOMTY_HOSTED_PILOT;
    assert.equal((await request('auth/options'))[1].emailOtp,true); assert.equal((await send(data,'https://foreign.test'))[0],403);assert.equal(calls.length,0);
    assert.equal((await verify({...data,code:'abc'}))[0],400);assert.equal(calls.length,0);
    const [sent,,sentHeaders]=await send();assert.equal(sent,200);assert.equal(sentHeaders.has('set-cookie'),false);
    assert.equal((await verify({...data,code:'999999'}))[0],400);
    const [status,result,headers]=await verify();assert.equal(status,200);assert.equal(result.next,'/orders');assert.match(headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Lax/);
    const session=headers.get('set-cookie').split(';')[0];assert.equal((await request('me','GET',null,null,origin,session))[1].email,buyer[1]);assert.equal((await request('admin','GET',null,null,origin,session))[0],403);
    assert.equal((await verify())[0],400);used=false;returnedEmail='other@momty.test';assert.equal((await verify())[0],403);
    used=false;returnedEmail=buyer[1];confirmed=false;assert.equal((await verify())[0],403);used=false;confirmed=true;anonymous=true;assert.equal((await verify())[0],403);
    used=false;anonymous=false;assert.equal((await verify({...data,next:'https://evil.test'}))[1].next,'/account');
    autoConfirm=true;assert.equal((await send({email:'other@momty.test'}))[0],503);autoConfirm=false;
    providerDown=true;assert.equal((await send({email:'test@momty.test'}))[0],503);providerDown=false;
    for(let i=0;i<3;i++)assert.equal((await send())[0],200);const n=calls.length;assert.equal((await send())[0],429);assert.equal(calls.length,n);
  } finally {globalThis.fetch=previous;}
});

test('paused Event Services denies buyer and seller routes by default and accepts only an explicit opt-in',async()=>{
  let env;
  const request=await setup({env:{VERCEL_ENV:'production'},captureEnv:value=>{env=value;}});
  assert.equal((await request('admin/event-services'))[0],401);
  assert.equal((await request('admin/event-services','GET',buyer))[0],403);
  assert.deepEqual(await request('admin/event-services','GET',admin),[200,[]]);
  for(const flag of [undefined,'0','true']){
    env.MOMTY_EVENT_SERVICES_ENABLED=flag;
    const id=crypto.randomUUID();
    assert.equal((await request('event-services?type=gender-reveal'))[0],404);
    assert.equal((await request('event-services/'+id+'/photo?index=0','GET',buyer))[0],404);
    assert.equal((await request('seller/event-services','GET',seller))[0],404);
    assert.equal((await request('seller/event-services','POST',seller,{}))[0],404);
    assert.equal((await request('seller/event-services/'+id,'PATCH',seller,{action:'withdraw',revision:1}))[0],404);
    for(const lang of ['en','ar']){
      const redirect=await worker.fetch(new Request(origin+'/services/gender-reveal/?lang='+lang),env);
      assert.equal(redirect.status,302);
      assert.equal(redirect.headers.get('location'),'/shop?lang='+lang);
      assert.equal(redirect.headers.get('cache-control'),'no-store');
      const sellerResponse=await worker.fetch(new Request(origin+'/seller?lang='+lang+'&tab=event-services'),env);
      assert.equal(sellerResponse.status,404);
    }
  }
  env.MOMTY_EVENT_SERVICES_ENABLED='1';
  assert.deepEqual(await request('event-services'),[200,{items:[],has_next:false}]);
  assert.equal((await request('seller/event-services'))[0],401);
});

test('staff can review existing Event Services during the pause and opt-in restores the directory',async()=>{
  let env;
  const request=await setup({env:{MOMTY_EVENT_SERVICES_ENABLED:'1'},captureEnv:value=>{env=value;}});
  const service={event_type:'gender-reveal',title_en:'Event decorations',title_ar:'زينة المناسبة',description_en:'Decorations for family celebrations',description_ar:'زينة للاحتفالات العائلية الجميلة',city:'Damascus',
    photos:['data:image/png;base64,'+readFileSync('public/assets/mark.png').toString('base64'),'data:image/webp;base64,'+readFileSync('public/assets/sample-bibs.webp').toString('base64')]};
  assert.equal((await request('seller/event-services','POST',buyer,service))[0],403);
  await request('seller/register','POST',seller,{name:'Event seller'});
  await request('seller/register','POST',other,{name:'Other event seller'});
  assert.equal((await request('seller/event-services','POST',seller,service))[0],403);
  assert.equal((await approveSeller(request,seller))[0],200);
  assert.equal((await approveSeller(request,other))[0],200);
  assert.equal((await request('seller/event-services','POST',seller,{...service,photos:[service.photos[0],service.photos[0]]}))[0],400);
  assert.equal((await request('seller/event-services','POST',seller,{...service,event_type:'cosmetics'}))[0],400);
  assert.equal((await request('seller/event-services','POST',seller,{...service,photos:['https://example.com/a.webp','https://example.com/b.webp']}))[0],400);
  const [created,{id}]=await request('seller/event-services','POST',seller,{...service,seller_id:other[0]});
  assert.equal(created,201);
  assert.equal((await request('event-services'))[1].items.length,0);
  assert.equal((await request('event-services/'+id+'/photo?index=0'))[0],404);
  assert.equal((await request('seller/event-services','GET',other))[1].length,0);
  assert.equal((await request('seller/event-services/'+id,'PATCH',other,{...service,revision:1}))[0],404);
  assert.equal((await request('admin/event-services','GET',buyer))[0],403);
  assert.equal((await request('admin/event-services/'+id,'PATCH',buyer,{decision:'approve',confirmed:true,revision:1}))[0],403);
  assert.equal((await request('seller/event-services/'+id,'PATCH',seller,{...service,title_en:'Updated decorations',revision:1}))[0],200);
  env.MOMTY_EVENT_SERVICES_ENABLED='0';
  const [stored]=(await request('admin/event-services','GET',admin))[1];
  assert.equal(stored.id,id);
  assert.equal(stored.title_en,'Updated decorations');
  assert.equal(stored.revision,2);
  assert.equal(stored.photos.length,2);
  assert.equal((await request('seller/event-services','POST',seller,service))[0],404);
  assert.equal((await request('seller/event-services/'+id,'PATCH',seller,{...service,revision:2}))[0],404);
  assert.equal((await request('admin/event-services/'+id,'PATCH',admin,{decision:'approve',confirmed:true,revision:1}))[0],409);
  assert.equal((await request('admin/event-services/'+id,'PATCH',admin,{decision:'reject',revision:2,note:''}))[0],400);
  assert.equal((await request('admin/event-services/'+id,'PATCH',admin,{decision:'approve',confirmed:true,revision:2}))[0],200);
  assert.equal((await request('event-services'))[0],404);
  assert.equal((await request('event-services/'+id+'/photo?index=0'))[0],404);
  env.MOMTY_EVENT_SERVICES_ENABLED='1';
  const records=(await request('event-services?type=gender-reveal'))[1].items;
  assert.equal(records.length,1);assert.equal(records[0].title_en,'Updated decorations');
  assert.deepEqual(records[0].photos,['/api/event-services/'+id+'/photo?index=0','/api/event-services/'+id+'/photo?index=1']);
  assert.equal((await request('event-services/'+id+'/photo?index=0'))[0],200);
  assert.equal((await request('admin/event-services','GET',admin))[1][0].moderation_actor,admin[1]);
  assert.equal(Object.hasOwn((await request('seller/event-services','GET',seller))[1][0],'moderation_actor'),false);
  assert.deepEqual(Object.keys(records[0]).sort(),['id','event_type','title_en','title_ar','description_en','description_ar','city','photos','seller'].sort());
  assert.equal((await request('event-services?type=baby-shower'))[1].items.length,0);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('seller/event-services/'+id,'PATCH',seller,{...service,revision:3}))[0],200);
  assert.equal((await request('event-services'))[1].items.length,0);
  assert.equal((await request('admin/event-services/'+id,'PATCH',admin,{decision:'reject',revision:4,note:'Review photos'}))[0],200);
  assert.equal((await request('seller/event-services','GET',seller))[1][0].review_note,'Review photos');
  assert.equal((await request('seller/event-services/'+id,'PATCH',seller,{...service,revision:5}))[0],200);
  assert.equal((await request('admin/event-services/'+id,'PATCH',admin,{decision:'approve',confirmed:true,revision:6}))[0],200);
  assert.equal((await request('admin/sellers/'+seller[0],'PATCH',admin,{state:'suspended'}))[0],200);
  assert.equal((await request('event-services'))[1].items.length,0);
  assert.equal((await request('event-services/'+id+'/photo?index=0'))[0],404);
});

test('event service browser markup escapes seller-controlled text and renders separate moderation forms',async()=>{
  const {sellerEventServices,adminEventServices}=await import('../public/event-services.js');
  const html=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const t=(a,b)=>a;
  const panel=(title,body)=>'<section class="panel"><h2>'+title+'</h2>'+body+'</section>';
  const item={id:'123',event_type:'aqiqah',title_en:'<script>evil</script>',title_ar:'خدمة',description_en:'description',description_ar:'وصف',city:'Damascus',seller:'<script>evil</script>',photos:['https://example.com/my.webp','https://example.com/second.webp'],revision:1,state:'pending',review_note:'',moderation_actor:'staff@momty.test',moderated_at:'2026-12-31'};
  const sellerMarkup=sellerEventServices([item],{html,t,panel});
  const adminMarkup=adminEventServices([item],{html,t,panel,orderDate:value=>value});
  for(const markup of [sellerMarkup,adminMarkup]){
    assert.ok(!markup.includes('<script>evil</script>'));
    assert.ok(markup.includes('&lt;script&gt;evil&lt;/script&gt;'));
  }
  assert.ok(sellerMarkup.includes('data-form="event-service"'));
  assert.ok(adminMarkup.includes('data-form="event-review"'));
  assert.ok(adminMarkup.includes('name="confirmed"'));
  assert.match(adminMarkup,/Last reviewed · 2026-12-31 · <bdi>staff@momty.test<\/bdi>/);
});

test('dynamic categories and Others requests: scoped notifications, duplicate/replay safety, atomic mapping/new approval, archive preserves history',async()=>{
  const request=await setup();
  const [,initial]=await request('categories');assert.equal(initial.length,11);
  assert.ok(initial.every(row=>row.key!=='cosmetics'&&Object.keys(row).sort().join(',')==='department,key,name_ar,name_en,sort_order'));
  assert.equal((await request('admin/categories','GET',buyer))[0],403);
  assert.equal((await request('seller/category-requests','POST',buyer,{name:'New option'}))[0],403);
  assert.equal((await request('seller/category-requests','POST',undefined,{name:'New option'}))[0],401);
  await request('seller/register','POST',seller,{name:'Fixture shop'});await approveSeller(request,seller);
  await request('seller/register','POST',other,{name:'Second fixture shop'});await approveSeller(request,other);
  const draft={name:'Baby carriers'};
  const [one,two]=await Promise.all([request('seller/category-requests','POST',seller,draft),request('seller/category-requests','POST',seller,{name:'baby carriers'})]);
  assert.deepEqual([one[0],two[0]].sort(),[200,201]);
  const id=one[1].id;assert.equal(id,two[1].id);
  assert.equal((await request('seller/category-requests','GET',other))[1].length,0);
  assert.equal((await request('notifications?workspace=admin','GET',admin))[1].items.filter(n=>n.kind==='admin_category_request'&&n.target_id===id).length,1);
  assert.equal((await request('notifications?workspace=admin','GET',seller))[0],403);
  const create={decision:'create',name_en:'Baby carriers',name_ar:'حمالات الأطفال',department:'gear',sort_order:40,confirmed:true,revision:1};
  assert.equal((await request('admin/category-requests/'+id,'PATCH',seller,create))[0],403);
  const [created,competing]=await Promise.all([request('admin/category-requests/'+id,'PATCH',admin,create),request('admin/category-requests/'+id,'PATCH',admin,{...create,name_en:'Other carrier',name_ar:'حمالة ثانية'})]);
  const [win]=[created,competing].filter(row=>row[0]===200);
  assert.ok(win);assert.deepEqual([created[0],competing[0]].sort(),[200,409]);
  const key=win[1].key;
  const [,after]=await request('categories');assert.equal(after.length,12);assert.ok(after.some(c=>c.key===key));
  const [,own]=await request('seller/category-requests','GET',seller);
  assert.equal(own[0].state,'approved');assert.equal(own[0].resolved_category,key);
  assert.equal((await request('notifications?workspace=seller','GET',seller))[1].items.filter(n=>n.kind==='seller_category_approved'&&n.target_id===id).length,1);
  const [,replay]=await request('seller/category-requests','POST',seller,draft);assert.ok(['approved','available'].includes(replay.state));
  const [,otherAfter]=await request('seller/category-requests','GET',other);assert.deepEqual(otherAfter,[]);
  const [,mapped]=await request('seller/category-requests','POST',seller,{name:'A different item'});
  assert.equal((await request('admin/category-requests/'+mapped.id,'PATCH',admin,{decision:'map',key:'newborn',revision:1}))[0],200);
  const [,declined]=await request('seller/category-requests','POST',other,{name:'Rejected proposal'});
  assert.equal((await request('admin/category-requests/'+declined.id,'PATCH',admin,{decision:'reject',note:'Not suitable',revision:1}))[0],200);
  const [,rejected]=await request('seller/category-requests','GET',other);assert.equal(rejected[0].state,'rejected');assert.equal(rejected[0].review_note,'Not suitable');
  assert.equal((await request('seller/category-requests','POST',other,{name:'Rejected proposal'}))[1].state,'rejected');
  // Duplicate category by normalized label cannot create another record.
  const cat=after.find(row=>row.key===key);
  assert.equal((await request('admin/categories','POST',admin,{...cat,name_en:cat.name_en.toUpperCase(),confirmed:true}))[0],409);
  assert.equal((await request('admin/categories','POST',buyer,{name_en:'Physical category',name_ar:'قسم جديد',department:'gear',sort_order:50,confirmed:true}))[0],403);
  const [independent,newCat]=await request('admin/categories','POST',admin,{name_en:'Physical category',name_ar:'قسم جديد',department:'clothing',sort_order:50,confirmed:true});assert.equal(independent,201);
  assert.equal((await request('admin/categories/'+newCat.key,'PATCH',admin,{action:'edit',name_en:cat.name_en,name_ar:'اسم مستقل',department:'clothing',sort_order:51,revision:1}))[0],409);
  const [createdProduct,listing]=await request('seller/products','POST',seller,{...product,category:key});
  assert.equal(createdProduct,201);assert.deepEqual((await request('products?category='+key))[1],[]);
  assert.equal((await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.equal((await request('products?department=gear&category='+key))[1][0].id,listing.id);
  assert.equal((await request('products?q='+encodeURIComponent(cat.name_ar)))[1][0].id,listing.id);
  assert.deepEqual((await request('products?department=care&category='+key))[1],[]);
  const order=checkoutData([{id:listing.id,quantity:1,price:product.price}]);
  assert.equal((await request('orders','POST',buyer,order))[0],201);
  const [,staff]=await request('admin/categories','GET',admin);const record=staff.categories.find(c=>c.key===key);
  assert.equal(record.product_count,1);
  assert.equal((await request('admin/categories/'+key,'PATCH',admin,{action:'edit',name_en:'Changed name',name_ar:'اسم معدل',department:'gear',sort_order:2,revision:record.revision}))[0],200);
  assert.equal((await request('admin/categories/'+key,'PATCH',admin,{action:'archive',revision:record.revision,confirmed:true}))[0],409);
  assert.equal((await request('admin/categories/'+key,'PATCH',admin,{action:'archive',revision:record.revision+1,confirmed:true}))[0],200);
  assert.deepEqual((await request('products?category='+key))[1],[]);assert.equal((await request('products/'+listing.id))[0],404);
  assert.equal((await request('seller/products','POST',seller,{...product,category:key}))[0],400);
  assert.equal((await request('orders','POST',buyer,checkoutData([{id:listing.id,quantity:1,price:product.price}])))[0],409);
  assert.equal((await request('orders','GET',buyer))[1].some(row=>row.order_id===order.id),true);
  const [,dashboard]=await request('seller/dashboard','GET',seller);assert.ok(dashboard.products.some(p=>p.id===listing.id));
  assert.equal((await request('admin/categories/'+key,'PATCH',admin,{action:'edit',name_en:'Restored',name_ar:'استعادة',department:'gear',sort_order:1,revision:record.revision+2}))[0],409);
  assert.equal((await request('admin/categories/'+newCat.key,'PATCH',buyer,{action:'archive',revision:1,confirmed:true}))[0],403);
});

test('placeholder copy cannot enter the approval queue; genuine bilingual listings still require review',async()=>{
  const request=await setup();
  await request('seller/register','POST',seller,{name:'Cotton shop'});
  await approveSeller(request,seller);
  for(const copy of [{name_en:'Test 123'},{name_ar:'١٢٣'},{description_ar:'............'},{name_en:'xxxx'},{name_ar:'jnkjnkjn',description_ar:'jdkqhedkh hdkqjhkdhqkd'}]){
    assert.deepEqual(await request('seller/products','POST',seller,{...product,...copy}),[400,{error:'listing_placeholder'}]);
  }
  const [status,{id}]=await request('seller/products','POST',seller,product);
  assert.equal(status,201);
  assert.equal((await request('products/'+id))[0],404);
  assert.equal((await request('admin/products/'+id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.equal((await request('products/'+id))[0],200);
});

test('manual COD opens only published regions, reprices, and fulfils without a carrier API',async()=>{
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'}});
  const path='admin/delivery-rates';
  const save=async(damascus,rif=null)=>{
    const [,config]=await request(path,'GET',admin);
    config.zones.forEach((zone,i)=>{zone.price=i?rif:damascus;zone.enabled=zone.price!=null;});
    return request(path,'PATCH',admin,{...config,confirmed:true});
  };
  const items=[];
  for(const shop of [seller,other]){
    await request('seller/register','POST',shop,{name:shop[0]+' shop'});
    await approveSeller(request,shop);
    const [,listing]=await request('seller/products','POST',shop,product);
    await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
    items.push({id:listing.id,price:product.price,quantity:1});
  }
  const payload={items,address:{...address,name:'Local buyer',city:'Malki'}};
  const quote=()=>request('checkout/quote','POST',buyer,payload);
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  assert.equal((await request(path,'PATCH',seller,{damascus:500,rif:null,confirmed:true}))[0],403);
  assert.equal((await request(path,'PATCH',admin,{damascus:500,rif:null}))[0],400);
  assert.equal((await save(500))[0],200);
  assert.deepEqual((await request('me'))[1].activeRegions,['Damascus']);
  assert.equal((await request('me','GET',buyer))[1].checkoutPaused,false);
  assert.equal((await request('admin/readiness','GET',admin))[1].manualCOD,true);
  assert.deepEqual(await request('checkout/quote','POST',buyer,{...payload,address:{...payload.address,governorate:'Rif Dimashq'}}),[409,{error:'delivery_quote_unavailable'}]);
  const estimate=await request('checkout/delivery-estimate','POST',buyer,{items,destination:payload.address});
  assert.equal(estimate[1].delivery,100000);
  const productEstimate='products/'+items[0].id+'/delivery-estimate?'+new URLSearchParams({governorate:address.governorate,area:'Malki',quantity:1,price:items[0].price});
  assert.equal((await request(productEstimate))[1].delivery,50000);
  const [code,fees]=await quote();
  assert.equal(code,200);
  assert.equal(fees.delivery,100000);
  assert.equal(fees.total,product.price*2+100000);
  const order={...payload,mode:'cod',fees:fees.fees,delivery:fees.delivery,id:crypto.randomUUID()};
  const submit=()=>request('orders','POST',buyer,order);
  await save(600);
  assert.deepEqual(await submit(),[409,{error:'quote_changed'}]);
  await save(500);
  assert.equal((await submit())[0],201);
  assert.equal((await submit())[0],200);
  await save(null);
  assert.equal((await quote())[0],409);
  for(const shop of [seller,other]){
    const [,shipments]=await request('seller/shipments','GET',shop);
    assert.equal(shipments.length,1);
    const id=shipments[0].id;
    for(const state of ['accepted','ready'])assert.equal((await request('seller/shipments/'+id,'PATCH',shop,{state}))[0],200);
    for(const state of ['picked_up','out_for_delivery','delivered']){
      assert.equal((await request('admin/shipments/'+id,'PATCH',admin,{state,note:'Local manual update',tracking:'LOCAL-123'}))[0],200);
    }
  }
  assert.ok((await request('orders','GET',buyer))[1].every(item=>item.fulfillment==='delivered'));
  await save(0);
  assert.equal((await quote())[1].delivery,0);
});

test('admin can prepare zones without opening checkout',async()=>{
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'off'}});
  const path='admin/delivery-rates';
  const [,config]=await request(path,'GET',admin);
  Object.assign(config.zones[0],{price:5000,enabled:true});
  assert.equal((await request(path,'PATCH',admin,{...config,confirmed:true}))[0],200);
  assert.equal((await request('me','GET',buyer))[1].checkoutPaused,true);
  const [code,readiness]=await request('admin/readiness','GET',admin);
  assert.equal(code,200);
  assert.equal(readiness.checkoutPaused,true);
  assert.equal(readiness.manualCOD,false);
  assert.equal(readiness.liveCarrierVerified,false);
  assert.equal(readiness.settlementVerified,false);
  assert.deepEqual(readiness.rates.map(zone=>[zone.governorate,zone.price]),[['Damascus',5000]]);
  assert.equal((await request('admin/readiness','GET',buyer))[0],403);
});

test('town pricing, overlap, stale edits and inactive governorates',async()=>{
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'}});
  await request('seller/register','POST',seller,{name:'Local shop'});
  await approveSeller(request,seller);
  const [,listing]=await request('seller/products','POST',seller,product);
  await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
  const items=[{id:listing.id,price:product.price,quantity:1}];
  const quote=(city,governorate='Rif Dimashq')=>request('checkout/quote','POST',buyer,{items,address:{...address,name:'Local buyer',city,governorate}});
  const path='admin/delivery-rates';
  const [,config]=await request(path,'GET',admin);
  const save=()=>request(path,'PATCH',admin,{...config,confirmed:true});
  config.zones.forEach((z,i)=>Object.assign(z,{enabled:true,price:[5000,7000,9500][i]}));
  config.zones.push({governorate:'Aleppo',areas:[],price:null,enabled:false});
  assert.equal((await save())[0],200);
  assert.equal((await save())[0],409);
  config.revision++;
  assert.deepEqual((await request('me'))[1].activeRegions,['Damascus','Rif Dimashq']);
  assert.equal((await quote('جرمانا'))[1].delivery,700000);
  assert.equal((await quote('Al Tall'))[1].delivery,950000);
  assert.equal((await quote('Unknown'))[0],409);
  assert.equal((await quote('Aleppo','Aleppo'))[0],409);
  config.zones.push({governorate:'Rif Dimashq',ar:'جرمانا',en:'Jaramana',areas:[['جرمانا','Jaramana']],price:5,enabled:true});
  assert.equal((await save())[0],409);
  config.zones.pop();
  Object.assign(config.zones[3],{enabled:true,price:12000});
  assert.equal((await save())[0],200);
  assert.equal((await quote('Aleppo','Aleppo'))[1].delivery,1200000);
});

test('Joud list loads inactive, reassignments persist and invalidate stale orders',async()=>{
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'}});
  const path='admin/delivery-rates';
  const read=async()=> (await request(path,'GET',admin))[1];
  let config=await read();
  const save=()=>request(path,'PATCH',admin,{...config,confirmed:true});
  assert.deepEqual(config.zones.map(z=>[z.price,z.areas.length,z.enabled]),[[25000,48,false],[40000,12,false],[50000,19,false]]);
  await request('seller/register','POST',seller,{name:'Local shop'});
  await approveSeller(request,seller);
  const [,listing]=await request('seller/products','POST',seller,product);
  await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
  const payload={items:[{id:listing.id,price:product.price,quantity:1}],address:{...address,name:'Local buyer',governorate:'Rif Dimashq',city:'جرمانا'}};
  const quote=()=>request('checkout/quote','POST',buyer,payload);
  config.zones.forEach(z=>z.enabled=true);
  assert.equal((await save())[0],200);
  const [,fees]=await quote();
  assert.equal(fees.delivery,4000000);
  config=await read();
  const [,near,far]=config.zones;
  const [town]=near.areas.splice(near.areas.findIndex(a=>a[0]==='جرمانا'),1);
  assert.equal((await save())[0],400);
  far.areas.push(town);
  near.areas.push(town);
  assert.equal((await save())[0],409);
  near.areas.pop();
  assert.equal((await save())[0],200);
  assert.equal((await read()).zones[2].areas.length,20);
  assert.equal((await quote())[1].delivery,5000000);
  const old={...payload,mode:'cod',fees:fees.fees,delivery:fees.delivery,id:crypto.randomUUID()};
  assert.deepEqual(await request('orders','POST',buyer,old),[409,{error:'quote_changed'}]);
  payload.address.city='Jaramana';
  assert.equal((await quote())[1].delivery,5000000);
  payload.address.governorate='Damascus';
  assert.equal((await quote())[0],409);
  payload.address.city='مالكي';
  assert.equal((await quote())[1].delivery,2500000);
  config=await read();
  config.preset.forEach((z,i)=>Object.assign(config.zones[i],z));
  assert.equal((await save())[0],200);
  assert.equal((await read()).zones[1].areas.length,12);
});

test('Momty stock is managed by staff only, mixed COD bag splits by shop without self commission',async()=>{
  let db;
  const req=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'},captureEnv:env=>db=env.DB});
  const own=(path,method='GET',body)=>req('admin/own/'+path,method,admin,body);
  const details={name:'Momty Shop',description:'Ready to ship from Damascus'};
  for(const account of [buyer,seller]){
    assert.equal((await req('admin/own/setup','POST',account,details))[0],403);
    assert.equal((await req('admin/own/dashboard','GET',account))[0],403);
  }
  assert.equal((await own('setup','POST',details))[0],200);
  assert.equal((await own('setup','POST',details))[0],409);
  assert.equal((await req('me','GET',admin))[1].seller,null);
  assert.equal((await own('register','POST',details))[0],404);
  assert.equal((await req('admin/agreements','POST',admin,{seller_id:'momty:owned'}))[0],403);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM seller_agreements').first()).n,0);
  const [status,{id}]=await own('products','POST',product);
  assert.equal(status,201);
  assert.equal((await req('products/'+id))[0],404);
  assert.equal((await own('products/'+id,'PATCH',{state:'publish',revision:1}))[0],200);
  assert.equal((await req('products/'+id))[0],200);
  await req('seller/register','POST',seller,{name:'Local shop'});
  await approveSeller(req,seller);
  const [,listing]=await req('seller/products','POST',seller,product);
  assert.equal((await own('products/'+listing.id,'PATCH',{state:'publish',revision:1}))[0],409);
  assert.equal((await req('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  assert.equal((await req('seller/products/'+id,'PATCH',seller,{state:'draft',revision:2}))[0],409);
  const [,config]=await req('admin/delivery-rates','GET',admin);
  config.zones.forEach(z=>z.enabled=true);
  await req('admin/delivery-rates','PATCH',admin,{...config,confirmed:true});
  await req('admin/commission','PATCH',admin,{bps:1000});
  const payload={items:[id,listing.id].map(id=>({id,price:product.price,quantity:1})),address:{...address,name:'Local customer',governorate:'Rif Dimashq',city:'Jaramana'}};
  const [,quote]=await req('checkout/quote','POST',buyer,payload);
  assert.equal(quote.delivery,8000000);
  const order={...payload,id:crypto.randomUUID(),mode:'cod',delivery:quote.delivery,fees:quote.fees};
  assert.equal((await req('orders','POST',buyer,order))[0],201);
  assert.equal((await req('orders','POST',buyer,order))[0],200);
  const [,a]=await own('shipments'),[,b]=await req('seller/shipments','GET',seller);
  assert.equal(a.length,1);assert.equal(b.length,1);assert.notEqual(a[0].id,b[0].id);
  const fees=await db.prepare('SELECT product_id,commission_bps FROM order_items').all();
  assert.equal(fees.results.find(x=>x.product_id===id).commission_bps,0);
  assert.equal(fees.results.find(x=>x.product_id===listing.id).commission_bps,1000);
  assert.notEqual((await own('shipments/'+b[0].id,'PATCH',{state:'accepted'}))[0],200);
  for(const state of ['accepted','ready'])assert.equal((await own('shipments/'+a[0].id,'PATCH',{state}))[0],200);
  for(const state of ['picked_up','out_for_delivery','delivered'])assert.equal((await req('admin/shipments/'+a[0].id,'PATCH',admin,{state,note:'Local test'}))[0],200);
  assert.equal((await own('finance'))[1].totals.gross,0);
  assert.equal((await req('admin/shipments/'+a[0].id+'/collection','POST',admin,{amount:product.price+4000000,reference:'Local receipt 123',note:'Simulated test confirmation',confirmed:true}))[0],201);
  assert.equal((await own('finance'))[1].totals.gross,product.price);
  const [,report]=await req('admin/finance','GET',admin);
  assert.equal(report.totals.ownNet,product.price);
  assert.equal(report.totals.sellerNet,0);
  assert.equal(report.totals.balanceAfterPayouts,0);
  assert.equal(report.sellers.some(row=>row.seller_id==='momty:owned'),false);
  assert.equal((await req('admin/shipments/'+a[0].id+'/payouts','POST',admin,{}))[0],403);
  assert.equal((await req('seller/shipments','GET',seller))[1][0].status,'pending');
  assert.equal((await req('products/'+id))[1].stock,product.stock-1);
});

// Single white H.264 frame held for exactly 30 seconds.
test('product video is moderated, capped at 30s and separate from listing payloads',async()=>{
  let env;
  const req=await setup({captureEnv:value=>env=value});
  const content=verifiedReviewVideo;
  const bytes=Buffer.from(content,'base64');
  const own=(path,method,body)=>req('admin/own/'+path,method,admin,body);
  await own('setup','POST',{name:'Momty Shop',description:'Ready to ship from Damascus'});
  const add=content=>own('products','POST',{...product,video:{content,position:'first'}});
  assert.equal((await add('AAAA'))[0],400);
  const longer=Buffer.from(bytes);
  const offset=longer.indexOf('stts')+16;
  longer.writeUInt32BE(longer.readUInt32BE(offset)*2,offset);
  assert.equal((await add(longer.toString('base64')))[1].error,'video_long');
  const [status,{id}]=await add(content);
  assert.equal(status,201);
  const row=(await own('dashboard','GET'))[1].products.find(x=>x.id===id);
  assert.ok(!row.facts.includes(content));
  const video=JSON.parse(row.facts).video;
  assert.equal(video.seconds,30);
  const url='clips/'+video.token;
  assert.equal((await req(url))[0],404);
  assert.equal((await req(url,'GET',seller))[0],404);
  assert.deepEqual((await req(url,'GET',admin))[1],bytes);
  assert.equal((await own('products/'+id,'PATCH',{state:'publish',revision:1}))[0],200);
  assert.deepEqual((await req(url))[1],bytes);
  const edit={...product,expected_price:product.price,expected_stock:product.stock,revision:2};
  assert.equal((await own('products/'+id,'PATCH',{...edit,video:{position:'last'}}))[0],200);
  assert.equal((await req(url))[0],404);
  assert.deepEqual((await req(url,'GET',admin))[1],bytes);
  assert.equal((await own('products/'+id,'PATCH',{...edit,revision:3,video:null}))[0],200);
  assert.equal((await req(url,'GET',admin))[0],404);

  await req('seller/register','POST',seller,{name:'Video shop'});
  await approveSeller(req,seller);
  const [created,listing]=await req('seller/products','POST',seller,{...product,video:{content,position:'last'}});
  assert.equal(created,201);
  const dashboard=(await req('seller/dashboard','GET',seller))[1];
  assert.equal(dashboard.videoEnabled,true);
  const clip='clips/'+JSON.parse(dashboard.products[0].facts).video.token;
  assert.equal((await req(clip,'GET',other))[0],404);
  assert.equal((await req(clip,'GET',buyer))[0],404);
  assert.deepEqual((await req(clip,'GET',seller))[1],bytes);
  assert.equal((await req('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  const range=value=>worker.fetch(new Request(origin+'/api/'+clip,{headers:{Range:value}}),env);
  const partial=await range('bytes=0-7');
  assert.equal(partial.status,206);
  assert.equal(partial.headers.get('Content-Range'),'bytes 0-7/'+bytes.length);
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()),bytes.subarray(0,8));
  assert.equal((await range('bytes=-')).status,416);
  assert.equal((await range('bytes='+bytes.length+'-')).status,416);
});

test('photo listings remain usable before the video migration',async()=>{
  const req=await setup({seed:db=>db.prepare('DROP TABLE product_videos').run()});
  const own=(path,method,body)=>req('admin/own/'+path,method,admin,body);
  await own('setup','POST',{name:'Momty Shop',description:'Ready to ship from Damascus'});
  assert.equal((await own('dashboard','GET'))[1].videoEnabled,false);
  assert.equal((await own('products','POST',{...product,video:{content:'AAAA',position:'last'}}))[0],503);
  assert.equal((await own('products','POST',product))[0],201);
});

test('shop minimum is opt-in, scoped, auditable and rechecked on COD submission without changing replay',async()=>{
  let env;
  const request=await setup({env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod'},captureEnv:e=>env=e});
  const rule='admin/basket';
  const save=(revision,minimumSyp,confirmed=true)=>request(rule,'PATCH',admin,{revision,minimumSyp,confirmed});
  assert.deepEqual(await request(rule,'GET',admin),[200,{revision:0,minimumSyp:0}]);
  assert.equal((await request(rule))[0],401);
  for(const user of [seller,buyer]) {
    assert.equal((await request(rule,'GET',user))[0],403);
    assert.equal((await request(rule,'PATCH',user,{revision:0,minimumSyp:1,confirmed:true}))[0],403);
  }
  for(const amount of [-1,1.1,'500',null,1000000001])assert.equal((await save(0,amount))[0],400);
  assert.equal((await save(0,195,false))[0],400);
  const attempts=await Promise.all([save(0,195),save(0,200)]);
  assert.deepEqual(attempts.map(x=>x[0]).sort(),[200,409]);
  assert.equal((await request('me'))[1].checkoutPaused,true);
  const current=(await request(rule,'GET',admin))[1];
  const active=(await save(current.revision,195))[1];
  const items=[];
  for(const shop of [seller,other]){
    await request('seller/register','POST',shop,{name:shop[0]+' shop'});
    await approveSeller(request,shop);
    const [,listing]=await request('seller/products','POST',shop,product);
    await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
    items.push({id:listing.id,price:product.price,quantity:items.length?2:1});
  }
  const progress=lines=>request('basket/progress','POST',null,{items:lines});
  assert.equal((await request('basket/progress','POST',null,{items},'https://other.test'))[0],403);
  assert.equal((await progress([{...items[0],price:1}]))[0],409);
  assert.equal((await progress([items[0],items[0]]))[0],400);
  assert.deepEqual((await progress(items))[1],{minimumSyp:195,shops:[
    {seller:'seller shop',lines:[0],subtotal:19500,remaining:0},
    {seller:'other shop',lines:[1],subtotal:39000,remaining:0}
  ]});
  const payload={items,address:{...address,name:'Local buyer',city:'Malki'}};
  const quote=()=>request('checkout/quote','POST',buyer,payload);
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  const [,config]=await request('admin/delivery-rates','GET',admin);
  Object.assign(config.zones[0],{enabled:true,price:500});
  assert.equal((await request('admin/delivery-rates','PATCH',admin,{...config,confirmed:true}))[0],200);
  const [status,fees]=await quote();
  assert.equal(status,200);
  assert.equal(fees.delivery,100000);
  const order={...payload,mode:'cod',fees:fees.fees,delivery:fees.delivery,id:crypto.randomUUID()};
  const submit=()=>request('orders','POST',buyer,order);
  const raised=(await save(active.revision,300))[1];
  assert.equal((await save(active.revision,0))[0],409);
  assert.deepEqual((await progress(items))[1].shops.map(s=>s.remaining),[10500,0]);
  assert.deepEqual(await quote(),[409,{error:'basket_minimum'}]);
  assert.deepEqual(await submit(),[409,{error:'basket_minimum'}]);
  assert.equal((await request('products/'+items[0].id))[1].stock,2);
  const disabled=(await save(raised.revision,0))[1];
  assert.deepEqual(await progress(items),[200,{minimumSyp:0,shops:[]}]);
  assert.equal((await submit())[0],201);
  await save(disabled.revision,500);
  assert.equal((await submit())[0],200);
  assert.equal((await request('products/'+items[0].id))[1].stock,1);
  const audit=await env.DB.prepare("SELECT actor,note FROM marketplace_audit WHERE kind='basket_minimum' ORDER BY id DESC LIMIT 1").first();
  assert.equal(audit.actor,admin[1]);
  assert.equal(audit.note,'500');
});

test('recommendations expose only comparable, available approved SYP listings from signed shops',async()=>{
  let db;
  const request=await setup({captureEnv:env=>{db=env.DB;}});
  for(const account of [seller,other]){
    assert.equal((await request('seller/register','POST',account,{name:account[0]+' recommendation shop'}))[0],201);
    assert.equal((await approveSeller(request,account))[0],200);
  }
  const listing=async(account,name_en,name_ar,extra={},publish=true)=>{
    const [status,item]=await request('seller/products','POST',account,{...product,name_en,name_ar,...extra});
    assert.equal(status,201,JSON.stringify(item));
    if(publish)assert.equal((await request('admin/products/'+item.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
    return item.id;
  };
  const anchor=await listing(seller,'Red baby bottle','رضاعة حمراء',{brand:'Brand A',variants:[{label:'Red',price:20000,stock:1},{label:'Green',price:21000,stock:2}]});
  const green=await listing(seller,'Green baby bottle','رضاعة خضراء',{brand:'Brand A'});
  const alternate=await listing(other,'Blue feeding bottle','بيبرونة زرقاء',{brand:'Brand B'});
  const unique=await listing(other,'Silicone soother','لهاية سيليكون');
  const brush=await listing(other,'Baby bottle brush','فرشاة تنظيف رضاعة');
  const bowl=await listing(other,'Baby bowl','وعاء طفل');
  const hidden=await listing(other,'Hidden baby bottle','رضاعة مخفية');
  const draft=await listing(other,'Pending baby bottle','رضاعة قيد المراجعة',{},false);
  const sold=await listing(other,'Sold out baby bottle','رضاعة نفدت',{variants:[{label:'Red',price:19500,stock:0}]});
  const legacy=await listing(other,'Legacy feeding bottle','رضاعة قديمة');
  const paused=await listing(other,'Paused feeding bottle','رضاعة متوقفة');
  await db.batch([
    db.prepare("UPDATE products SET state='hidden' WHERE id=?").bind(hidden),
    db.prepare("UPDATE products SET currency='TRY' WHERE id=?").bind(legacy),
    db.prepare("UPDATE products SET paused=1 WHERE id=?").bind(paused)
  ]);
  const path='products/'+anchor+'/recommendations';
  const [status,items]=await request(path);
  assert.equal(status,200,JSON.stringify(items));
  assert.deepEqual(items.map(item=>item.id),[alternate,green]);
  assert.deepEqual(items.map(item=>item.brand),['Brand B','Brand A']);
  assert.ok(items.every(item=>item.stock>0&&item.currency==='SYP'&&!('facts'in item)&&!('seller_id'in item)));
  assert.deepEqual((await request('products?view=cards&feed=related&exclude='+anchor))[1],items);
  for(const id of [unique,bowl,brush])assert.deepEqual(await request('products/'+id+'/recommendations'),[200,[]]);
  for(const id of [hidden,draft])assert.deepEqual(await request('products/'+id+'/recommendations'),[404,{error:'not_found'}]);
  assert.ok(!items.some(item=>[sold,legacy,paused].includes(item.id)));
  const detail=(await request('products/'+anchor))[1];
  assert.equal(JSON.parse(detail.facts).brand,'Brand A');
  assert.equal(detail.variants.filter(v=>v.stock>0).length,2);

  const towel=await listing(seller,'Hooded towel','منشفة بغطاء للرأس',{category:'bath',material:'البامبو',material_en:'Bamboo'});
  const bambooOther=await listing(other,'Soft baby towel','منشفة ناعمة للطفل',{category:'bath',material:'خيزران',material_en:'Bamboo'});
  const bambooOwn=await listing(seller,'Small baby towel','منشفة صغيرة للطفل',{category:'bath',material:'بامبو',material_en:'Bamboo'});
  const cotton=await listing(other,'Cotton baby towel','منشفة قطنية للطفل',{category:'bath',material:'قطن',material_en:'Cotton'});
  const alternatives=(await request('products/'+towel+'/recommendations'))[1];
  assert.deepEqual(alternatives.map(item=>item.id),[bambooOther,bambooOwn,cotton]);
  assert.deepEqual(alternatives.map(item=>item.material_match),[true,true,false]);
  assert.equal(alternatives[0].material_en,'Bamboo');
  const search=(await request('products?view=cards&q='+encodeURIComponent('بشكير بامبو')))[1];
  assert.deepEqual(new Set(search.map(item=>item.id)),new Set([towel,bambooOther,bambooOwn]));
});

test('live checkout requires owner authorization, public support and current policy consent; acceptance is recorded once with the order',async()=>{
  let runtime;
  const request=await setup({explicitConsent:true,captureEnv:e=>{runtime=e;},
    env:{VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'cod',MOMTY_LIVE_CHECKOUT_APPROVED:'0'}});
  await request('seller/register','POST',seller,{name:'QA readiness shop'});
  await approveSeller(request,seller);
  const [,listing]=await request('seller/products','POST',seller,product);
  await request('admin/products/'+listing.id,'PATCH',admin,{state:'approve',revision:1});
  const [,config]=await request('admin/delivery-rates','GET',admin);
  config.zones.forEach((z,i)=>{z.enabled=i===0;z.price=i===0?5000:null;});
  assert.equal((await request('admin/delivery-rates','PATCH',admin,{...config,confirmed:true}))[0],200);
  const payload={items:[{id:listing.id,price:product.price,quantity:1}],address:{...address,name:'QA only',city:'Malki'}};
  const quote=()=>request('checkout/quote','POST',buyer,payload);
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  assert.equal((await request('admin/readiness','GET',admin))[1].ownerApprovalConfigured,false);
  runtime.MOMTY_LIVE_CHECKOUT_APPROVED='1';
  runtime.MOMTY_SUPPORT_EMAIL='';
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  runtime.MOMTY_SUPPORT_EMAIL=testPolicies.MOMTY_SUPPORT_EMAIL;
  runtime.MOMTY_TERMS_URL='javascript:alert(1)';
  assert.deepEqual(await request('policies'),[200,{policies:null}]);
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  runtime.MOMTY_TERMS_URL=testPolicies.MOMTY_TERMS_URL;
  const [quoted,q]=await quote();assert.equal(quoted,200);
  assert.equal(q.policies.revision,testPolicyRevision);
  const order={...payload,id:crypto.randomUUID(),mode:q.mode,delivery:q.delivery,fees:q.fees};
  const accept={...order,acceptedPolicies:true,policyRevision:q.policies.revision};
  assert.deepEqual(await request('orders','POST',buyer,order),[409,{error:'policies_required'}]);
  assert.deepEqual(await request('orders','POST',buyer,{...accept,policyRevision:'expired'}),[409,{error:'policies_required'}]);
  runtime.MOMTY_POLICY_VERSION='qa-2';
  assert.deepEqual(await request('orders','POST',buyer,accept),[409,{error:'policies_required'}]);
  assert.equal((await request('products/'+listing.id))[1].stock,product.stock);
  const [,fresh]=await quote();
  const accepted={...accept,policyRevision:fresh.policies.revision};
  assert.equal((await request('orders','POST',buyer,accepted))[0],201);
  assert.equal((await request('orders','POST',buyer,accepted))[0],200);
  const evidence=await runtime.DB.prepare("SELECT actor,target,note FROM marketplace_audit WHERE kind='buyer_policy_acceptance' AND target=?").bind(order.id).all();
  assert.equal(evidence.results.length,1);
  assert.equal(evidence.results[0].actor,buyer[1]);
  assert.deepEqual(JSON.parse(evidence.results[0].note),{account_id:buyer[0],version:'qa-2',terms:testPolicies.MOMTY_TERMS_URL,privacy:testPolicies.MOMTY_PRIVACY_URL});
  runtime.MOMTY_LIVE_CHECKOUT_APPROVED='0';
  assert.deepEqual(await quote(),[409,{error:'checkout_paused'}]);
  assert.equal((await request('orders','GET',buyer))[1].length,1);
  assert.equal((await request('orders','POST',buyer,accepted))[0],200);
});

test('legacy untranslated listings are quarantined from public reads and inline covers are not embedded in card feeds',async()=>{
  let db;
  const request=await setup({captureEnv:env=>{db=env.DB;}});
  await request('seller/register','POST',seller,{name:'Bilingual QA shop'});
  await approveSeller(request,seller);
  const cover='data:image/webp;base64,'+readFileSync('public/assets/sample-bibs.webp').toString('base64');
  const [,valid]=await request('seller/products','POST',seller,{...product,photos:[cover,product.photos[1],product.photos[2]]});
  assert.equal((await request('admin/products/'+valid.id,'PATCH',admin,{state:'approve',revision:1}))[0],200);
  const [,cards]=await request('products?view=cards');
  assert.equal(cards[0].photo,'/api/products/'+valid.id+'/photo');
  assert.equal((await request('products/'+valid.id))[1].photo,cover);
  assert.equal((await request('products/'+valid.id+'/photo'))[0],200);
  // Recreate an old approved listing whose purported Arabic title is not Arabic.
  await db.prepare("UPDATE products SET name_ar='jnkjnkjn',description_ar='invalid untranslated copy' WHERE id=?").bind(valid.id).run();
  assert.deepEqual(await request('products?view=cards'),[200,[]]);
  for(const suffix of ['', '/photo','/recommendations','/reviews'])
    assert.equal((await request('products/'+valid.id+suffix))[0],404);
  const readiness=(await request('admin/readiness','GET',admin))[1];
  assert.equal(readiness.counts.language_review_products,1);
  assert.equal(readiness.counts.buyable_products,0);
  const own=(await request('seller/dashboard','GET',seller))[1];
  assert.ok(own.products.some(p=>p.id===valid.id));
  assert.equal((await request('admin/readiness','GET',buyer))[0],403);
});

test('sign out all devices revokes only the authenticated native account sessions',async()=>{
  const tokens=['a','b','c'].map(ch=>ch.repeat(43));
  const request=await setup({headers:true,env:{MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'1'},seed:async db=>{
    for(const [i,token] of tokens.entries()){
      const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('base64url');
      await db.prepare('INSERT INTO momty_email_links(token,email,destination,expires) VALUES(?,?,?,?)').bind(hash,i===2?admin[1]:buyer[1],'/account',Math.floor(Date.now()/1000)+300).run();
    }
  }});
  const sessions=[];
  for(const token of tokens){
    const [code,,h]=await request('auth/verify','POST',null,{token});
    assert.equal(code,200);sessions.push(h.get('set-cookie').split(';')[0]);
  }
  assert.equal((await request('auth/logout-all','POST',null,{},'https://foreign.test',sessions[0]))[0],403);
  assert.equal((await request('auth/logout-all','POST',null,{},origin,sessions[0]))[0],200);
  for(const session of sessions.slice(0,2))assert.equal((await request('me','GET',null,null,origin,session))[1].signedIn,false);
  assert.equal((await request('me','GET',null,null,origin,sessions[2]))[1].admin,true);
  assert.equal((await request('auth/logout-all','POST',null,{}))[0],401);
});

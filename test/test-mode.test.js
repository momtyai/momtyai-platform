import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import { createHash,randomBytes,randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { postgresDatabase } from '../server/postgres.js';
import { testModeSchema,testModeSeed } from '../scripts/test-mode-schema.mjs';
import { simulateJoudUpdate } from '../scripts/joud-demo.mjs';
import worker from '../worker/index.js';

test('owner test accounts share a private order, never use live checkout or carrier network',async()=>{
  const pg=new PGlite();
  try {
    for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort())
      await pg.transaction(tx=>tx.exec(readFileSync('supabase/migrations/'+name,'utf8')));
    const ids=Object.fromEntries(['buyer','seller','admin','ordinary','primary'].map(role=>[role,randomUUID()]));
    const sessions={};
    for(const [role,id] of Object.entries(ids)){
      const token=randomBytes(32).toString('base64url');
      const email=role+'@momty.test';
      await pg.query('INSERT INTO momty.momty_accounts(id,email) VALUES($1,$2)',[id,email]);
      await pg.query('INSERT INTO momty.momty_sessions(token,account_id,expires) VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('base64url'),id,Math.floor(Date.now()/1000)+600]);
      sessions[role]='__Host-momty='+token;
    }
    await pg.transaction(tx=>tx.exec(testModeSchema()));
    await pg.transaction(tx=>tx.exec(testModeSeed(ids)));
    const db=schema=>postgresDatabase(run=>pg.transaction(async tx=>{
      await tx.exec('SET LOCAL search_path = '+schema+', pg_catalog');
      return run({async query(sql,args){const r=await tx.query(sql,args);return {...r,rowCount:r.affectedRows}}});
    }));
    let simulated=0;
    const env={DB:db('momty'),MOMTY_TEST_DB:db('momty_test'),MOMTY_TEST_ROUTING:true,MOMTY_PUBLIC_TEST_CATALOG:true,
      MOMTY_TEST_SIMULATOR:(...args)=>{simulated++;return simulateJoudUpdate(...args)},MOMTY_REQUIRE_NATIVE_AUTH:'1',
      MOMTY_ADDITIONAL_ADMIN_IDS:ids.admin,MOMTY_ADMIN_EMAIL:'primary@momty.test',VERCEL_ENV:'production',MOMTY_CHECKOUT_MODE:'request'};
    async function call(role,path,method='GET',body,settings=env,status=200){
      const headers={origin:'https://momty.test'};
      if(role)headers.cookie=sessions[role];
      if(body)headers['content-type']='application/json';
      const response=await worker.fetch(new Request('https://momty.test/api/'+path,{method,headers,body:body?JSON.stringify(body):undefined}),settings);
      const payload=await response.json();
      assert.equal(response.status,status,role+' '+method+' '+path+': '+JSON.stringify(payload));
      return payload;
    }
    for(const role of ['buyer','seller','admin']){
      const me=await call(role,'me');
      assert.equal(me.testRole,role);
      assert.equal(me.testMode,true);
      assert.equal(me.admin,role==='admin');
      assert.equal(Boolean(me.seller),role==='seller');
      assert.equal(me.checkoutPaused,false);
    }
    assert.equal((await call('ordinary','me')).checkoutPaused,true);
    assert.equal((await call('primary','me')).admin,true);
    assert.equal((await call('primary','me')).testMode,undefined);
    const product=(await call('buyer','products'))[0];
    assert.ok(product);
    const guestMe=await call(null,'me');
    assert.equal(guestMe.signedIn,false);
    assert.equal(guestMe.catalogPreview,true);
    assert.equal(guestMe.checkoutPaused,true);
    const guestProducts=await call(null,'products');
    assert.equal(guestProducts.length,16);
    for(const source of guestProducts){
      const {similar,complements,discover}=await call(null,'products/'+source.id+'/recommendations?include=suggestions');
      const picks=[...similar,...complements,...discover];
      assert.ok(picks.length>0&&picks.every(p=>p.stock>0&&p.currency==='SYP'));
      assert.equal(new Set([source.id,...picks.map(p=>p.id)]).size,picks.length+1);
      if(source.category==='maternity')assert.ok(complements.some(p=>p.category==='feeding'));
    }
    for(const category of ['bath','nursery']){
      const source=guestProducts.find(p=>p.category===category);
      const matches=await call(null,'products/'+source.id+'/recommendations');
      assert.equal(matches.length,4);
      assert.equal(new Set([source.photo,...matches.map(p=>p.photo)]).size,5);
      assert.ok(matches.every(item=>item.material_match&&item.category===category));
      const price=await call(null,'products/'+source.id+'/delivery-estimate?area=Malki&governorate=Damascus&quantity=1&price='+source.price);
      assert.equal(price.delivery,500000);
    }
    for(const department of ['newborn','feeding','care','clothing','toys','gear','maternity']){
      const catalog=await call(null,'products?department='+department);
      assert.ok(catalog.length,department);
      const opened=await call(null,'products/'+catalog[0].id);
      assert.equal(opened.id,catalog[0].id);
    }
    assert.equal((await call('ordinary','products')).length,16);
    assert.equal((await call(null,'products', 'GET',undefined,{...env,MOMTY_PUBLIC_TEST_CATALOG:false})).length,0);
    await call(null,'products/'+product.id,'GET',undefined,{...env,MOMTY_PUBLIC_TEST_CATALOG:false},404);
    await call(null,'orders','GET',undefined,env,401);
    await call(null,'admin/shipments','GET',undefined,env,401);
    await call('buyer','admin/shipments','GET',undefined,env,403);
    await call('buyer','seller/dashboard','GET',undefined,env,403);
    await call('admin','me','GET',undefined,{...env,MOMTY_TEST_DB:null},503);
    const address={name:'Fictional buyer',governorate:'Damascus',city:'Malki',address:'Fictional test street',phone:'+963999000123'};
    const items=[{id:product.id,price:product.price,quantity:1}];
    await call(null,'basket/progress','POST',{items});
    await call('buyer','account/address','PATCH',{address:{...address,notes:'Door 3'}});
    assert.equal((await call('buyer','account/address')).address.notes,'Door 3');
    assert.equal((await call('seller','account/address')).address,null);
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM momty.buyer_addresses')).rows[0].n,0);
    const book='account/address?book=1';
    const readBook=()=>call('buyer',book);
    const revision=(await readBook()).revision;
    const addAddress={action:'add',revision,address:{...address,label:'Work',governorate:'Rif Dimashq',city:'Jaramana'}};
    await call('buyer',book,'POST',addAddress);
    await call('buyer',book,'POST',addAddress,env,409);
    const added=await readBook();
    assert.equal(added.list.length,2);
    assert.equal(added.list[0].label,'Work');
    assert.deepEqual((await call('seller',book)).list,[]);
    await call('buyer',book,'POST',{action:'select',revision:added.revision,index:1});
    assert.equal((await call('buyer','account/address')).address.notes,'Door 3');
    await call('buyer',book,'POST',{action:'remove',revision:(await readBook()).revision,index:1});
    assert.equal((await readBook()).list.length,1);
    await call(null,'checkout/quote','POST',{items,address},env,401);
    const quote=await call('buyer','checkout/quote','POST',{items,address});
    const preview=await call(null,'basket/progress','POST',{items,destination:address});
    assert.equal(preview.subtotal,product.price);
    assert.equal(preview.delivery,quote.delivery);
    assert.equal(preview.total,product.price+500000);
    assert.equal(quote.delivery,500000);
    assert.equal(quote.mode,'cod');
    const order={id:randomUUID(),items,address,mode:'cod',delivery:quote.delivery,fees:quote.fees};
    await call(null,'orders','POST',order,env,401);
    await call('ordinary','orders','POST',order,env,409);
    await call('seller','orders','POST',order,env,403);
    await call('buyer','orders','POST',order,env,201);
    const shipments=await call('seller','seller/shipments');
    assert.equal(shipments.length,1);
    assert.equal(shipments[0].order_id,order.id);
    const shipment=shipments[0].id;
    for(const state of ['accepted','ready'])await call('seller','seller/shipments/'+shipment,'PATCH',{state});
    const adminShipments=await call('admin','admin/shipments');
    assert.equal(adminShipments.demo,true);
    assert.equal(adminShipments.shipments[0].order_id,order.id);
    assert.equal((await call('primary','admin/shipments')).shipments.length,0);
    for(let n=0;n<3;n++)await call('admin','admin/shipments/'+shipment,'PATCH',{state:'demo'});
    const orders=await call('buyer','orders');
    assert.equal(orders[0].shipment_status,'delivered');
    assert.equal(simulated,4);
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM momty.orders')).rows[0].n,0);
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM momty.shipments')).rows[0].n,0);
    assert.equal((await pg.query('SELECT count(*)::int AS n FROM momty_test.orders')).rows[0].n,1);
    // Disposable schema only. Two buyers and one repeat must not pass the threshold.
    const nursing=guestProducts.find(p=>p.category==='maternity');
    const bib=guestProducts.find(p=>p.category==='feeding');
    const suggestions=()=>call(null,'products/'+nursing.id+'/recommendations?include=suggestions');
    for(const customer of ['A','B','A','C']){
      const key=randomUUID();
      await pg.query("INSERT INTO momty_test.orders(id,buyer_id,buyer_email,currency,payment_mode) VALUES($1,$2,'fixture@momty.test','SYP','cod')",[key,customer]);
      for(const item of [nursing,bib])await pg.query(`INSERT INTO momty_test.order_items
        (id,order_id,product_id,seller_id,name_en,name_ar,quantity,unit_price,state,fulfillment)
        SELECT $1,$2,id,seller_id,name_en,name_ar,1,price,'completed','delivered' FROM momty_test.products WHERE id=$3`,[randomUUID(),key,item.id]);
      const result=await suggestions();
      assert.deepEqual(result.together.map(p=>p.id),customer==='C'?[bib.id]:[]);
      if(customer==='C'){
        assert.ok(![...result.complements,...result.similar,...result.discover].some(p=>p.id===bib.id));
        assert.ok(!('buyers' in result.together[0]));
        await pg.query("UPDATE momty_test.order_items SET return_state='requested' WHERE order_id=$1 AND product_id=$2",[key,bib.id]);
        assert.deepEqual((await suggestions()).together,[]);
      }
    }
    const adminBundles='admin/bundles',sellerBundles='seller/bundles';
    const [one,two]=(await call('seller',sellerBundles)).eligible;
    const offer={first:one.id,second:two.id,syp:Math.floor((one.price+two.price)/100)-1000,limit:10};
    await call('buyer',sellerBundles,'POST',offer,env,403);
    await call('seller',sellerBundles,'POST',{...offer,second:one.id},env,400);
    await call('seller',sellerBundles,'POST',{...offer,limit:0},env,400);
    await call('seller',sellerBundles,'POST',{...offer,limit:31},env,400);
    const created=await call('seller',sellerBundles,'POST',offer,env,201);
    const deals=()=>call(null,'products/'+one.id+'/recommendations?include=suggestions');
    const bundle=(await deals()).bundles[0];
    assert.equal(bundle.id,created.id);
    assert.equal(bundle.remaining,10);
    const lines=bundle.items.map(p=>({id:p.id,bundle:bundle.id,price:p.net,quantity:1}));
    const check=(items,status=200)=>call('buyer','checkout/quote','POST',{items,address},env,status);
    await check(lines.slice(1),409);
    await check([{...lines[0],price:1},lines[1]],409);
    await call('seller',sellerBundles,'PATCH',{feature:'similar',value:0},env,403);
    await call('admin',adminBundles,'PATCH',{id:bundle.id,value:1});
    await check(lines,409);
    await call('seller',sellerBundles,'PATCH',{id:bundle.id,value:1},env,403);
    await call('admin',adminBundles,'PATCH',{id:bundle.id,value:0});
    for(const feature of ['bundles','similar','complements'])await call('admin',adminBundles,'PATCH',{feature,value:0});
    assert.deepEqual((await deals()).bundles,[]);
    assert.deepEqual((await deals()).similar,[]);
    assert.deepEqual((await deals()).complements,[]);
    await check(lines,409);
    for(const feature of ['bundles','similar','complements'])await call('admin',adminBundles,'PATCH',{feature,value:1});
    await call('seller',sellerBundles,'PATCH',{id:bundle.id,value:0});
    assert.deepEqual((await deals()).bundles,[]);
    await call('seller',sellerBundles,'PATCH',{id:bundle.id,value:1});
    const priced=await check(lines);
    assert.equal(priced.total,offer.syp*100+500000);
    const grouped={id:randomUUID(),items:lines,address,mode:'cod',delivery:priced.delivery,fees:priced.fees};
    await call('buyer','orders','POST',grouped,env,201);
    await call('buyer','orders','POST',grouped);
    const stored=await pg.query('SELECT sum(unit_price)::int as net,count(*)::int as n FROM momty_test.order_items WHERE bundle_id=$1',[created.id]);
    assert.deepEqual(stored.rows[0],{net:offer.syp*100,n:2});
    assert.equal((await deals()).bundles[0].remaining,9);
    await check(lines.map(l=>({...l,quantity:10})),409);
    const rest=lines.map(l=>({...l,quantity:9})).reverse();
    const finalQuote=await check(rest);
    await call('buyer','orders','POST',{...grouped,id:randomUUID(),items:rest,fees:finalQuote.fees},env,201);
    assert.deepEqual((await deals()).bundles,[]);
    assert.equal((await call('admin',adminBundles)).offers[0].remaining,0);
    await check(lines,409);
    for(const p of [one,two])assert.equal((await call(null,'products/'+p.id)).stock,p.stock-10);
    const [x,y]=(await call('seller',sellerBundles)).eligible.filter(p=>! [one.id,two.id].includes(p.id)).sort((a,b)=>b.price-a.price);
    const promo=await call('seller',sellerBundles,'POST',{first:x.id,second:y.id,syp:30000,all:true,reserve:true},env,201);
    const getPromo=async()=>(await call(null,'products/'+x.id+'/recommendations?include=storefront')).bundles[0];
    const standard=await getPromo();
    assert.equal(standard.remaining,Math.min(x.stock,y.stock));
    assert.equal((await call(null,'products/'+x.id)).stock,x.stock-standard.remaining);
    if(x.stock<=y.stock)await check([{id:x.id,quantity:1,price:x.price}],409)
    const start=Date.now()-1000;
    const campaign=await call('admin','admin/campaigns','POST',{title:'Black Friday',start,end:start+86400000,commission:500,discount:2500},env,201);
    const terms={bundle:promo.id,id:campaign.id,syp:22500};
    await call('seller','seller/campaigns','POST',{...terms,syp:22501},env,400);

    const other=await call('seller',sellerBundles,'POST',{first:one.id,second:two.id,limit:2,syp:20000},env,201);
    const batch={id:campaign.id,bundles:[terms,{bundle:other.id,syp:15000}]};
    await call('buyer','seller/campaigns','POST',batch,env,403);
    await call('seller','seller/campaigns','POST',{...batch,bundles:[terms,{bundle:other.id,syp:15001}]},env,400);
    await call('seller','seller/campaigns','POST',{...batch,bundles:[terms,{bundle:randomUUID(),syp:100}]},env,409);
    assert.equal((await call('admin','admin/campaigns')).bundlePrices.length,0);
    await call('seller','seller/campaigns','POST',batch);
    await call('seller','seller/campaigns','POST',{...batch,bundles:[{...terms,syp:22000}]});
    assert.equal((await call('admin','admin/campaigns')).bundlePrices.length,2);
    const otherDeal=(await deals()).bundles[0];
    assert.equal(otherDeal.items.reduce((sum,p)=>sum+p.net,0),1500000);
    assert.equal(otherDeal.remaining,2);
    const active=await getPromo();
    assert.equal(active.title,'Black Friday');
    const promoLines=active.items.map(p=>({id:p.id,bundle:promo.id,price:p.net,quantity:1}));
    const promoQuote=await check(promoLines);
    assert.equal(promoQuote.subtotal,2250000);
    await call('buyer','orders','POST',{...grouped,id:randomUUID(),items:promoLines,fees:promoQuote.fees},env,201);
    const sold=(await pg.query('SELECT commission_bps,campaign_id,unit_price FROM momty_test.order_items WHERE bundle_id=$1',[promo.id])).rows;
    assert.equal(sold.length,2);
    assert.ok(sold.every(row=>row.commission_bps===500&&row.campaign_id===campaign.id));
    assert.equal(sold.reduce((n,row)=>n+Number(row.unit_price),0),2250000);
    await call('admin','admin/campaigns','PATCH',{id:campaign.id});
    await check(promoLines,409);
    const reverted=await getPromo();
    assert.equal(reverted.items.reduce((n,i)=>n+i.net,0),3000000);
    assert.equal(reverted.remaining,standard.remaining-1);
    await call('buyer','auth/logout','POST',{});
    assert.equal((await call('buyer','me')).signedIn,false);
  }finally{await pg.close();}
});

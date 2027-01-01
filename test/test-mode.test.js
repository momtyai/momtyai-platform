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
    await call('buyer','auth/logout','POST',{});
    assert.equal((await call('buyer','me')).signedIn,false);
  }finally{await pg.close();}
});

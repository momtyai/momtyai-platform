import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdir,readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import worker from '../worker/index.js';
import {postgresDatabase} from '../server/postgres.js';
import {createMomtyClient} from '../mobile/client.js';

async function fixture(engine) {
  const pg=engine==='postgres'?new PGlite():null,sqlite=pg?null:new DatabaseSync(':memory:');
  const dir=pg?'supabase/migrations':'drizzle';
  for(const f of (await readdir(dir)).filter(n=>n.endsWith('.sql')).sort()){
    const sql=await readFile(dir+'/'+f,'utf8');
    if(pg)await pg.transaction(tx=>tx.exec(sql));else sqlite.exec(sql);
  }
  const db=pg?postgresDatabase(run=>pg.transaction(async tx=>{
    await tx.exec('SET LOCAL search_path=momty,pg_catalog');
    return run({query:async(sql,args)=>{const r=await tx.query(sql,args);return {...r,rowCount:r.affectedRows};}});
  })): {prepare(sql,args=[]){const stmt=sqlite.prepare(sql);return {bind:(...values)=>this.prepare(sql,values),first:async()=>stmt.get(...args)||null,all:async()=>({results:stmt.all(...args)}),run:async()=>({meta:stmt.run(...args)})};}};
  return {db,close:()=>pg?pg.close():sqlite.close()};
}
const origin='https://momty.test';
const accounts={buyer:'buyer@momty.test',other:'other@momty.test',admin:'admin@momty.test'};
const sessionStore=()=>{let value=null;return {getItem:async()=>value,setItem:async(_,v)=>{value=v;},deleteItem:async()=>{value=null;}};};
for(const engine of ['sqlite','postgres'])test(engine+' · mobile paging, native-only session, scoped inbox and client',async()=>{
  const {db,close}=await fixture(engine);
  const run=async(sql,...args)=>db.prepare(sql).bind(...args).run();
  const saved=globalThis.fetch;let loginEmail,confirmed=true,autoConfirm=false;
  // Auth provider only; all application traffic uses the real worker below.
  globalThis.fetch=async(input,opts)=>{
    const url=new URL(input);
    assert.equal(url.origin,'https://auth.example.test');
    if(url.pathname.endsWith('/settings'))return Response.json({external:{email:true},mailer_autoconfirm:autoConfirm});
    if(url.pathname.endsWith('/token')){
      loginEmail=JSON.parse(opts.body).email;
      return confirmed?Response.json({access_token:'fixture-access'}):Response.json({error_code:'email_not_confirmed'},{status:400});
    }
    if(url.pathname.endsWith('/user'))return Response.json({email:loginEmail,email_confirmed_at:'2026-12-18T00:00:00Z',is_anonymous:false});
    throw Error('Unexpected provider request');
  };
  const env={DB:db,VERCEL_ENV:'production',MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_ADMIN_EMAIL:accounts.admin,SUPABASE_URL:'https://auth.example.test',SUPABASE_PUBLISHABLE_KEY:'fixture'};
  const fetcher=(url,opts)=>worker.fetch(new Request(url,opts),env);
  async function call(path,method='GET',body,headers={}){
    const r=await fetcher(origin+'/api/'+path,{method,headers:{...headers,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    return {status:r.status,data:await r.json(),headers:r.headers};
  }
  const login=async(email,web=false)=>call((web?'':'v1/')+'auth/password/login','POST',{email,password:'test-password-123'},web?{origin}:{});
  try{
    await run("INSERT INTO sellers(id,email,name,state) VALUES('momty:owned','','Momty QA','approved')");
    const facts=JSON.stringify({photos:['https://example.test/a.webp','https://example.test/b.webp','https://example.test/c.webp'],material:'Cotton',size:'Small',care:'Wash',age_months:6});
    for(let i=0;i<133;i++){
      const id='00000000-0000-4000-8000-'+String(i).padStart(12,'0');
      await run(`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,currency,facts,created_at)
        VALUES(?,'momty:owned','QA bib','مريلة اختبار','Cotton baby bib','مريلة قطنية','feeding','https://example.test/a.webp',10000,2,?,'approved','SYP',?,?)`,id,i===132?'draft':'active',facts,'2026-12-30 12:00:00');
    }
    const config=await call('v1/config');
    assert.equal(config.data.api_version,1);assert.equal(config.data.notifications.push,false);assert.equal(config.data.checkout.paused,true);
    assert.equal((await call('products?view=cards')).data.length,120);
    let cursor=null;const ids=[];
    do {
      const r=await call('v1/products?limit=24&department=feeding'+(cursor?'&cursor='+encodeURIComponent(cursor):''));
      assert.equal(r.status,200);
      assert.ok(r.data.items.length<=24);
      for(const p of r.data.items){assert.ok(!('page_time' in p));ids.push(p.id);}
      cursor=r.data.next_cursor;
    }while(cursor);
    assert.equal(ids.length,132);assert.equal(new Set(ids).size,132);
    const page=(await call('v1/products?limit=2')).data;
    assert.equal((await call('v1/products?limit=2&max=1&cursor='+page.next_cursor)).status,400);
    assert.equal((await call('v1/products?limit=999')).status,400);
    assert.equal((await call('v1/products?cursor=invalid')).status,400);
    const forged=JSON.parse(Buffer.from(page.next_cursor,'base64url').toString());
    forged[1]='2026-02-31 12:00:00';
    assert.equal((await call('v1/products?cursor='+Buffer.from(JSON.stringify(forged)).toString('base64url'))).status,400);
    assert.equal((await call('v1/orders','POST',{})).status,404);
    assert.equal((await call('v1/notifications')).status,401);
    assert.equal((await call('v1/me','GET',null,{'oai-authenticated-user-id':'admin','oai-authenticated-user-email':accounts.admin})).data.signedIn,false);
    confirmed=false;assert.equal((await login(accounts.buyer)).status,403);confirmed=true;
    assert.equal((await call('v1/auth/password/login','POST',{email:accounts.buyer,password:'test-password-123'},{origin})).status,403);
    autoConfirm=true;assert.equal((await login(accounts.buyer)).status,503);autoConfirm=false;
    const device=await login(accounts.buyer);
    assert.equal(device.status,200);assert.equal(device.headers.has('set-cookie'),false);
    const bearer={authorization:'Bearer '+device.data.access_token};
    assert.equal((await call('v1/me','GET',null,bearer)).data.email,accounts.buyer);
    assert.equal((await call('me','GET',null,{cookie:'__Host-momty='+device.data.access_token})).data.signedIn,false);
    const web=await login(accounts.buyer,true),cookie=web.headers.get('set-cookie').split(';')[0];
    assert.equal((await call('v1/me','GET',null,{authorization:'Bearer '+cookie.split('=')[1]})).status,401);
    assert.equal((await call('v1/me','GET',null,{cookie})).data.signedIn,false);
    const buyerId=(await db.prepare('SELECT id FROM momty_accounts WHERE email=?').bind(accounts.buyer).first()).id;
    const other=await login(accounts.other),otherBearer={authorization:'Bearer '+other.data.access_token};
    const staff=await login(accounts.admin),staffBearer={authorization:'Bearer '+staff.data.access_token};
    for(let i=0;i<4;i++)await run('INSERT INTO notifications(id,recipient_id,kind,target_id,created_at) VALUES(?,?,?,?,?)','buyer-'+i,buyerId,'buyer_order_received','fixture-'+i,'2026-12-30 12:00:00');
    await run("INSERT INTO notifications(id,recipient_id,kind,target_id) VALUES('staff-alert',NULL,'admin_order_new','fixture-staff')");
    let feed=await call('v1/notifications?limit=2','GET',null,bearer);
    assert.equal(feed.data.unread,4);assert.equal(feed.data.items.length,2);
    let next=await call('v1/notifications?limit=2&cursor='+feed.data.next_cursor,'GET',null,bearer);
    assert.equal(next.data.items.length,2);assert.equal(next.data.next_cursor,null);
    assert.equal(new Set([...feed.data.items,...next.data.items].map(x=>x.id)).size,4);
    assert.equal((await call('v1/notifications?cursor='+feed.data.next_cursor,'GET',null,otherBearer)).status,400);
    assert.equal((await call('v1/notifications?workspace=admin','GET',null,bearer)).status,403);
    assert.equal((await call('v1/admin/readiness','GET',null,bearer)).status,403);
    env.MOMTY_ADDITIONAL_ADMIN_IDS=buyerId;
    assert.equal((await call('v1/admin/readiness','GET',null,bearer)).status,200);
    assert.equal((await call('v1/admin/readiness','GET',null,staffBearer)).status,200);
    assert.equal((await call('v1/admin/readiness','GET',null,otherBearer)).status,403);
    delete env.MOMTY_ADDITIONAL_ADMIN_IDS;
    assert.equal((await call('v1/admin/readiness','GET',null,bearer)).status,403);
    assert.equal((await call('v1/notifications?workspace=admin','GET',null,staffBearer)).data.items[0].id,'staff-alert');
    assert.equal((await call('v1/notifications','PATCH',{all:true},{...bearer,origin})).status,403);
    assert.equal((await call('v1/notifications','PATCH',{id:'buyer-0'},otherBearer)).status,200);
    assert.equal((await call('v1/notifications?count=1','GET',null,bearer)).data.unread,4);
    assert.equal((await call('v1/notifications','PATCH',{all:true},bearer)).status,200);
    assert.equal((await call('v1/notifications?count=1','GET',null,bearer)).data.unread,0);
    assert.equal((await call('v1/auth/logout','POST',{},bearer)).status,200);
    assert.equal((await call('v1/me','GET',null,bearer)).status,401);
    assert.equal((await call('me','GET',null,{cookie})).data.signedIn,true);
    const secureStore=sessionStore(),client=createMomtyClient({origin,fetcher,secureStore});
    assert.equal(await client.restore(),false);
    await client.login(accounts.buyer,'test-password-123');
    assert.equal((await client.profile()).email,accounts.buyer);
    assert.equal((await client.products({limit:3})).items.length,3);
    assert.equal((await client.notifications()).unread,0);
    assert.equal(await createMomtyClient({origin,fetcher,secureStore}).restore(),true);
    await client.logoutAll();
    assert.equal((await call('me','GET',null,{cookie})).data.signedIn,false);
    assert.equal((await call('v1/me','GET',null,otherBearer)).status,200);
    assert.equal(await client.restore(),false);
  }finally{globalThis.fetch=saved;await close();}
});

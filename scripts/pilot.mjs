import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { postgresDatabase } from '../server/postgres.js';
import worker from '../dist/server/index.js';
import { simulateJoudUpdate } from './joud-demo.mjs';
import { seedPilotCatalog,rehearsePilotJourney } from './pilot-catalog.mjs';

const origin='http://localhost:4173';
const pg=new PGlite();
const migrations=new URL('../supabase/migrations/',import.meta.url);
for (const name of (await readdir(migrations)).filter(name=>name.endsWith('.sql')).sort()) {
  const sql=await readFile(new URL(name,migrations),'utf8');
  await pg.transaction(tx=>tx.exec(sql));
}
const DB=postgresDatabase(run=>pg.transaction(async tx=>{
  await tx.exec('SET LOCAL search_path = momty, pg_catalog');
  return run({async query(sql,args) {
    const result=await tx.query(sql,args);
    return {...result,rowCount:result.affectedRows};
  }});
}));
const pausedJourney=process.argv.includes('--manual-journey-paused');
const manualJourney=pausedJourney||process.argv.includes('--manual-journey');
const joudRun=process.argv.includes('--joud-local');
const rehearse=process.argv.includes('--rehearse')||joudRun;
const deliveryDemo=!manualJourney&&(process.argv.includes('--delivery-demo')||rehearse);
const env={
  DB,MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'1',MOMTY_ADMIN_EMAIL:'staff@momty.test',
  MOMTY_CHECKOUT_MODE:deliveryDemo||manualJourney?'cod':'test',MOMTY_PILOT_GOVERNORATE:'Damascus',MOMTY_PILOT_SHIPPING_SYP:'500',
  ...(deliveryDemo?{MOMTY_DEMO_CARRIER:simulateJoudUpdate}:{}),
  // Exercise the production manual-COD code path without a production database,
  // credentials, real carrier or any payment service. Only this localhost runner
  // owns the disposable PGlite instance.
  ...(manualJourney?{VERCEL_ENV:'production',MOMTY_PUBLIC_DEMOS:'0',MOMTY_LIVE_CHECKOUT_APPROVED:pausedJourney?'0':'1',
    MOMTY_POLICY_VERSION:'qa-1',MOMTY_TERMS_URL:'https://momty.test/qa-terms',MOMTY_PRIVACY_URL:'https://momty.test/qa-privacy',MOMTY_SUPPORT_EMAIL:'qa-support@momty.test'}:{})
};
const destinations={buyer:'/shop','buyer-two':'/shop','seller-a':'/seller/signup','seller-b':'/seller/signup',staff:'/admin'};
async function signInToken(role, path) {
  const token=randomBytes(32).toString('base64url');
  const hash=createHash('sha256').update(token).digest('base64url');
  await DB.prepare('INSERT INTO momty_email_links(token,email,destination,expires) VALUES(?,?,?,?)')
    .bind(hash,role+'@momty.test',path+'?lang=en',Math.floor(Date.now()/1000)+3600).run();
  return token;
}

async function pilotRequest(path, method, body, cookie) {
  const response=await worker.fetch(new Request(origin+'/api/'+path,{
    method,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},
    body:body===undefined?undefined:JSON.stringify(body)
  }),env);
  if (!response.ok) throw new Error(`Pilot setup: ${method} ${path} returned ${response.status}`);
  return response;
}

async function pilotSession(role) {
  const token=await signInToken(role,destinations[role]);
  const response=await pilotRequest('auth/verify','POST',{token});
  return response.headers.getSetCookie()[0].split(';',1)[0];
}

async function publishPilotListings() {
  const sessions={};
  for(const role of ['seller-a','seller-b','staff','buyer']) sessions[role]=await pilotSession(role);
  const call=async(role,path,method,body)=>(await pilotRequest(path,method,body,sessions[role])).json();
  const listings=await seedPilotCatalog(call,{deliveryDemo});
  if(manualJourney&&!pausedJourney){
    const config=await call('staff','admin/delivery-rates','GET');
    config.zones.forEach((zone,index)=>{zone.enabled=index===0;zone.price=index===0?5000:null;});
    await call('staff','admin/delivery-rates','PATCH',{...config,confirmed:true});
  }
  destinations.buyer='/shop';
  destinations['seller-a']='/seller';
  destinations['seller-b']='/seller';
  console.log('Seeded two fictional shops, two signed test agreements and '+listings.length+' approved products.');
  if(joudRun){
    const {run}=await import('./joud-local.mjs');
    await run(env,call,listings);
  } else if(rehearse){
    const result=await rehearsePilotJourney(call,listings,()=>crypto.randomUUID());
    console.log('PILOT REHEARSAL PASSED '+JSON.stringify(result));
  }
}
if (deliveryDemo || manualJourney || process.argv.includes('--ready-to-buy')) await publishPilotListings();
if(rehearse){await pg.close();process.exit(0);}

const links=[];
for (const [role,path] of Object.entries(destinations)) {
  const token=await signInToken(role,path);
  links.push([role,origin+'/login?lang=en#token='+token]);
}
const server=createServer(async (incoming,outgoing)=>{
  try {
    const url=new URL(incoming.url,origin);
    if (url.origin!==origin) {
      outgoing.writeHead(400).end();
      return;
    }
    const hasBody=!['GET','HEAD'].includes(incoming.method);
    const request=new Request(url,{method:incoming.method,headers:incoming.headers,
      ...(hasBody?{body:incoming,duplex:'half'}:{})});
    const response=await worker.fetch(request,env);
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error(error);
    if (!outgoing.headersSent) outgoing.writeHead(500);
    outgoing.end();
  }
});
server.listen(4173,'127.0.0.1',()=>{
  console.log('Momty pilot at '+origin+' · in-memory database and fictional payments'+(manualJourney?' · production manual COD workflow':''));
  for (const [role,link] of links) console.log(role+' '+link);
});


// An IPC-only bridge for the local acceptance runner. Never a public endpoint,
// never accepts a remote URL, database credentials or a user-supplied path.
if(manualJourney&&process.send){
  const fingerprint=async database=>{
    const {rows:tables}=await database.query("SELECT tablename FROM pg_tables WHERE schemaname='momty' ORDER BY tablename");
    const checks=[];
    for(const {tablename} of tables){
      if(!/^[a-z_][a-z0-9_]*$/.test(tablename))throw Error('Unexpected test table name');
      const {rows:[record]}=await database.query(`SELECT COUNT(*)::integer AS rows,
        md5(COALESCE(string_agg(md5(row_to_json(t)::text),'' ORDER BY md5(row_to_json(t)::text)),'')) AS checksum
        FROM momty."${tablename}" AS t`);
      checks.push({table:tablename,...record});
    }
    return checks;
  };
  process.once('message',async message=>{
    if(message?.kind!=='verify-backup')return;
    let restored;
    try{
      const before=await fingerprint(pg);
      const snapshot=await pg.dumpDataDir('gzip');
      restored=new PGlite({loadDataDir:snapshot});
      const after=await fingerprint(restored);
      if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Snapshot restore checksums differ');
      process.send({kind:'backup-result',ok:true,tables:before.length,rows:before.reduce((sum,x)=>sum+x.rows,0)});
    }catch(e){process.send({kind:'backup-result',ok:false,error:String(e?.message||e).slice(0,200)});}
    finally{await restored?.close();}
  });
}

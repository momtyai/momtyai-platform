import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { postgresDatabase } from '../server/postgres.js';
import worker from '../dist/server/index.js';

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
const env={
  DB,MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'1',MOMTY_ADMIN_EMAIL:'staff@momty.test',
  MOMTY_CHECKOUT_MODE:'test',MOMTY_PILOT_GOVERNORATE:'Damascus',MOMTY_PILOT_SHIPPING_SYP:'500'
};
const destinations={buyer:'/shop','buyer-two':'/shop','seller-a':'/seller/signup','seller-b':'/seller/signup',staff:'/admin'};
const links=[];
for (const [role,path] of Object.entries(destinations)) {
  const token=randomBytes(32).toString('base64url');
  const hash=createHash('sha256').update(token).digest('base64url');
  await DB.prepare('INSERT INTO momty_email_links(token,email,destination,expires) VALUES(?,?,?,?)')
    .bind(hash,role+'@momty.test',path+'?lang=en',Math.floor(Date.now()/1000)+3600).run();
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
  console.log('Momty pilot at '+origin+' · in-memory database and simulated payments');
  for (const [role,link] of links) console.log(role+' '+link);
});

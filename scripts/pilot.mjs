import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { postgresDatabase } from '../server/postgres.js';
import worker from '../dist/server/index.js';
import { simulateJoudUpdate } from './joud-demo.mjs';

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
const deliveryDemo=process.argv.includes('--delivery-demo');
const env={
  DB,MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'1',MOMTY_ADMIN_EMAIL:'staff@momty.test',
  MOMTY_CHECKOUT_MODE:deliveryDemo?'cod':'test',MOMTY_PILOT_GOVERNORATE:'Damascus',MOMTY_PILOT_SHIPPING_SYP:'500',
  ...(deliveryDemo?{MOMTY_DEMO_CARRIER:simulateJoudUpdate}:{})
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

async function publishPilotListing() {
  const seller=await pilotSession('seller-a');
  const staff=await pilotSession('staff');
  await pilotRequest('seller/register','POST',{
    name:'Momty Pilot Test Shop',description:'Test-only shop for the Momty checkout rehearsal.'
  },seller);
  const {seller:shop}=await (await pilotRequest('me','GET',undefined,seller)).json();
  await pilotRequest('admin/sellers/'+shop.id,'PATCH',{state:'approved'},staff);
  const photos=await Promise.all(['swaddle','bibs','towel'].map(async name=>{
    const image=await readFile(new URL('../public/assets/sample-'+name+'.webp',import.meta.url));
    return 'data:image/webp;base64,'+image.toString('base64');
  }));
  const {id}=await (await pilotRequest('seller/products','POST',{
    name_en:'Pilot cotton swaddle',name_ar:'لفافة قطنية للاختبار',
    description_en:'Cotton swaddle for a simulated Momty purchase.',
    description_ar:'لفافة قطنية مخصصة لتجربة الشراء على مومتي.',
    category:'newborn',photos,
    price:42000,stock:12,material:'Cotton'
  },seller)).json();
  const {products}=await (await pilotRequest('admin','GET',undefined,staff)).json();
  const {review_revision:revision}=products.find(product=>product.id===id);
  await pilotRequest('admin/products/'+id,'PATCH',{state:'approve',revision},staff);
  const {stock}=await (await pilotRequest('products/'+id,'GET')).json();
  if (stock!==12) throw new Error('Pilot listing stock was not published');
  destinations.buyer='/product/'+id;
  destinations['seller-a']='/seller';
}

if (deliveryDemo || process.argv.includes('--ready-to-buy')) await publishPilotListing();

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
  console.log('Momty pilot at '+origin+' · in-memory database and simulated payments');
  for (const [role,link] of links) console.log(role+' '+link);
});

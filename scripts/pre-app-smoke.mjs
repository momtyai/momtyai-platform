// Read-only production release gate while checkout is paused.
// No credentials, test accounts, orders, carrier requests or payment mutations.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export const productionOrigin = 'https://momtyai-platform.vercel.app';
const denied = [
  '/api/orders','/api/favorites','/api/notifications',
  '/api/seller/dashboard','/api/admin/readiness','/api/admin/shipments'
];
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v,keys) => keys.every(k => typeof v[k] === 'string' && v[k].length>0);

export async function smoke({origin=productionOrigin,expectedSha,fetcher=fetch,timeoutMs=15000}={}) {
  assert.match(expectedSha || '', /^[a-f0-9]{40}$/, 'Pass the exact expected main SHA');
  const url = new URL(origin);
  assert.equal(url.protocol,'https:','HTTPS required');
  assert.equal(url.origin,origin,'Use only the origin, without a path or credentials');
  assert.ok(!url.username && !url.password);
  const checks=[];
  async function check(path,status,validate,extraHeaders={}) {
    const start=performance.now();
    const res=await fetcher(origin+path,{
      method:'GET',redirect:'error',cache:'no-store',credentials:'omit',
      headers:{accept:'application/json',...extraHeaders},
      signal:AbortSignal.timeout(timeoutMs)
    });
    assert.equal(res.status,status,path+' HTTP status');
    assert.match(res.headers.get('content-type')||'', /^application\/json\b/i,path+' JSON');
    assert.match(res.headers.get('cache-control')||'', /\bno-store\b/i,path+' cache policy');
    const data=await res.json();
    validate(data);
    // Only check names/status/timing are logged, never response payloads.
    checks.push({path,status,ms:Math.round(performance.now()-start)});
  }
  await check('/api/version',200,v=>assert.equal(v.sha,expectedSha,'Live SHA differs from expected main'));
  await check('/api/health',200,v=>{
    assert.equal(v.status,'ok');assert.equal(v.database,'connected');assert.equal(v.schema,'momty');
    assert.notEqual(v.environment,'isolated-pilot');
  });
  await check('/api/auth/options',200,v=>{
    assert.ok(isObject(v));
    for(const key of ['email','password','google','legacy'])assert.equal(typeof v[key],'boolean',key);
    assert.equal(v.legacy,false,'Legacy identity must not be enabled');
  });
  const guest=v=>{
    assert.equal(v.signedIn,false,'Anonymous session must not authenticate');
    assert.equal(v.checkoutPaused,true,'Pre-launch checkout must remain paused');
  };
  await check('/api/me',200,guest);
  // Reserved synthetic values emulate a caller sending the integration headers.
  await check('/api/me',200,guest,{
    'oai-authenticated-user-id':'pre-app-smoke-no-account',
    'oai-authenticated-user-email':'pre-app-smoke@example.invalid'
  });
  await check('/api/categories',200,v=>{
    assert.ok(Array.isArray(v) && v.length>0,'Taxonomy is empty');
    for(const c of v)assert.ok(strings(c,['key','department','name_ar','name_en']));
  });
  const catalog=v=>{
    assert.ok(Array.isArray(v));
    for(const p of v){
      assert.ok(strings(p,['id','name_ar','name_en','category','currency']));
      assert.ok(Number.isSafeInteger(p.price) && p.price>=0);
      assert.ok(Number.isSafeInteger(p.stock) && p.stock>=0);
      assert.ok(!String(p.photo||'').startsWith('data:'),'Card feeds must not embed images');
      for(const field of ['email','seller_id','account_id','password','token','phone'])assert.ok(!(field in p),'Unexpected private field in catalog: '+field);
    }
  };
  await check('/api/products?view=cards&feed=home',200,catalog);
  await check('/api/products?view=cards&department=feeding',200,catalog);
  await check('/api/stores',200,v=>{
    assert.ok(Array.isArray(v));
    for(const s of v)assert.ok(strings(s,['slug','name']) && !('email' in s) && !('phone' in s));
  });
  await check('/api/support',200,v=>{
    assert.ok(isObject(v));
    for(const k of ['email','whatsapp'])assert.ok(v[k]===null || typeof v[k]==='string',k);
  });
  await check('/api/policies',200,v=>assert.ok(isObject(v) && (v.policies===null || isObject(v.policies))));
  for(const path of denied)await check(path,401,v=>assert.equal(v.error,'sign_in_required'));
  await check('/api/version',200,v=>assert.equal(v.sha,expectedSha,'Deployment changed mid-check'));
  return checks;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    const checks=await smoke({expectedSha:process.argv[2],origin:process.argv[3]||productionOrigin});
    console.table(checks);
    console.log('Pre-app read-only release gate passed: '+checks.length+' checks.');
  } catch(error) {
    console.error('Pre-app release gate FAILED:',error.message);
    process.exitCode=1;
  }
}

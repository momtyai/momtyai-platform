import worker from '../dist/server/index.js';
import { database, openDatabase } from '../server/libsql.js';
import { openPostgres, usePostgres } from '../server/postgres.js';
import { pilotPreviewConfiguration } from '../server/pilot-preview.js';
import { simulateJoudUpdate } from '../scripts/joud-demo.mjs';

let adapter, testAdapter, pool;

async function handle(request) {
  const url=new URL(request.url);
  const path=url.searchParams.get('__momty_path');
  if (path==='api/version' && ['GET','HEAD'].includes(request.method)) {
    const sha=process.env.VERCEL_GIT_COMMIT_SHA;
    const known=/^[0-9a-f]{40}$/.test(sha || '');
    return Response.json({sha:known?sha:null},{status:known?200:503,headers:{'Cache-Control':'no-store'}});
  }
  if (path!==null && path!=='') {
    if (!/^[a-z0-9/_-]+(?:\.[a-z0-9]+)?$/i.test(path)||path.startsWith('/')) return new Response('Not found',{status:404});
    url.pathname='/'+path;
  } else {
    url.pathname='/';
  }
  url.searchParams.delete('__momty_path');
  const headers=new Headers(request.headers);
  // Vercel does not provide the trusted Sites identity integration.
  for (const name of headers.keys()) {
    if (name.startsWith('oai-authenticated-')) headers.delete(name);
  }
  const sanitized=new Request(url,new Request(request,{headers}));
  try {
    const pilot=pilotPreviewConfiguration(process.env);
    if (pilot) {
      if (url.pathname.startsWith('/api/') && url.pathname!=='/api/auth/options') {
        adapter ||= usePostgres(openPostgres(pilot.connection));
      }
      return await worker.fetch(sanitized,{...pilot.settings,DB:adapter,MOMTY_DEMO_CARRIER:simulateJoudUpdate});
    }
    if (url.pathname.startsWith('/api/') && url.pathname!=='/api/auth/options') {
      adapter ||= (process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL || process.env.MOMTY_POSTGRES_URL)
        ? usePostgres(pool ||= openPostgres(process.env))
        : database(openDatabase(process.env));
    }
    const production=process.env.VERCEL_ENV==='production';
    if (production && pool) testAdapter ||= usePostgres(pool,"momty_test");
    return await worker.fetch(sanitized,{
      ...process.env,DB:adapter,MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'0',
      ...(production ? {MOMTY_TEST_ROUTING:true,MOMTY_PUBLIC_TEST_CATALOG:process.env.MOMTY_PUBLIC_TEST_CATALOG!=='0',MOMTY_TEST_DB:testAdapter,MOMTY_TEST_SIMULATOR:simulateJoudUpdate,MOMTY_PUBLIC_DEMOS:'0',MOMTY_CHECKOUT_MODE:process.env.MOMTY_CHECKOUT_MODE==='cod' ? 'cod' : 'request'} : {})
    });
  } catch (error) {
    console.error(error.message);
    return Response.json({error:'service_unavailable'},{status:503});
  }
}

export const GET=handle;
export const HEAD=handle;
export const POST=handle;
export const PATCH=handle;


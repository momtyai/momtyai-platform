import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import worker from '../worker/index.js';
import {postgresDatabase} from '../server/postgres.js';
import {smoke} from '../scripts/pre-app-smoke.mjs';

const sha='a'.repeat(40);
test('PostgreSQL migration covers the reviewed foreign keys and read-only app gate matches the actual worker',async()=>{
  const pg=new PGlite();
  try {
    for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()){
      const sql=await readFile('supabase/migrations/'+file,'utf8');
      await pg.transaction(tx=>tx.exec(sql));
    }
    const result=await pg.query(`SELECT c.relname AS table_name,a.attname AS column_name, EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid
          AND i.indisvalid AND i.indisready AND i.indpred IS NULL AND i.indkey[0]=f.conkey[1]) AS covered
      FROM pg_constraint f
      JOIN pg_class c ON c.oid=f.conrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=f.conkey[1]
      WHERE n.nspname='momty' AND f.contype='f' AND cardinality(f.conkey)=1
        `);
    const coverage=new Map(result.rows.map(r=>[r.table_name+'.'+r.column_name,r.covered]));
    for(const key of ['campaign_prices.campaign_id','favorites.product_id','momty_sessions.account_id',
      'notification_reads.notification_id','order_items.campaign_id','order_items.product_id',
      'order_items.variant_id','products.category','seller_category_requests.resolved_category','shipments.seller_id']){
      assert.equal(coverage.get(key),true,'Missing FK or leading index: '+key);
    }
    const db=postgresDatabase(run=>pg.transaction(async tx=>{
      await tx.exec('SET LOCAL search_path=momty,pg_catalog');
      return run({query:async(sql,args)=>{const r=await tx.query(sql,args);return {...r,rowCount:r.affectedRows};}});
    }));
    const env={DB:db,VERCEL_ENV:'production',MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PUBLIC_DEMOS:'0'};
    const fetcher=async(url,options)=>{
      assert.equal(options.method,'GET');
      const request=new Request(url,options);
      // /version lives in the Vercel wrapper, not the worker.
      if(new URL(url).pathname==='/api/version')return Response.json({sha},{headers:{'cache-control':'no-store'}});
      return worker.fetch(request,env);
    };
    const checks=await smoke({expectedSha:sha,fetcher});
    assert.equal(checks.length,18);
    await assert.rejects(smoke({expectedSha:'b'.repeat(40),fetcher}),/Live SHA differs/);
    await assert.rejects(smoke({expectedSha:sha,fetcher:async(url,options)=>
      new URL(url).pathname==='/api/me' ? Response.json({signedIn:false,checkoutPaused:false},{headers:{'cache-control':'no-store'}})
        :fetcher(url,options)}),/checkout must remain paused/);
    await assert.rejects(smoke({expectedSha:sha,fetcher:async(url,options)=>
      new URL(url).pathname==='/api/admin/readiness' ? Response.json({},{headers:{'cache-control':'no-store'}})
        :fetcher(url,options)}),/admin\/readiness HTTP status/);
  } finally { await pg.close(); }
});

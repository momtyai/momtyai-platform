import { createClient } from '@libsql/client';

export function database(client) {
  function prepare(sql,args=[]) {
    const query={sql,args};
    return {
      query,
      bind:(...values)=>prepare(sql,values),
      first:async()=> (await client.execute(query)).rows[0] || null,
      all:async()=>({results:(await client.execute(query)).rows}),
      run:async()=>({meta:{changes:(await client.execute(query)).rowsAffected}})
    };
  }
  return {prepare,batch: async statements=>{
    const results = await client.batch(statements.map(statement=>statement.query),'write');
    return results.map(result=>({meta:{changes:result.rowsAffected}}));
  }};
}

export function openDatabase(env) {
  if (!env.MOMTY_DATABASE_URL || !env.MOMTY_DATABASE_TOKEN) throw new Error('Momty database configuration is missing.');
  return createClient({url:env.MOMTY_DATABASE_URL,authToken:env.MOMTY_DATABASE_TOKEN});
}

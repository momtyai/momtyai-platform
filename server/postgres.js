import pg from 'pg';

export function openPostgres(env) {
  const connectionString = env.POSTGRES_PRISMA_URL || env.POSTGRES_URL || env.MOMTY_POSTGRES_URL;
  if (!connectionString) throw new Error('Missing Momty PostgreSQL connection string');
  // pg-connection-string SSL query options override the explicit pg SSL object.
  // Remove those options so Supabase's pooler uses the configured TLS policy below.
  const databaseUrl = new URL(connectionString);
  for (const key of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'sslpassword']) databaseUrl.searchParams.delete(key);
  const pool = new pg.Pool({
    connectionString: databaseUrl.toString(),
    max: 1,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    ssl: { rejectUnauthorized: true, ...(env.MOMTY_POSTGRES_CA ? {ca: env.MOMTY_POSTGRES_CA.replaceAll("\\n", "\n")} : {}) }
  });
  pool.on('error', () => console.error('Idle Momty database connection failed'));
  return pool;
}

export function postgresDatabase(transaction) {
  function prepare(sql, args = []) {
    let parameter = 0;
    const query = sql.replaceAll('?', () => '$' + ++parameter);
    const execute = async client => {
      const result = await client.query(query, args);
      for (const field of result.fields) {
        if (field.dataTypeID !== 20) continue;
        for (const row of result.rows) {
          if (row[field.name] === null) continue;
          const number = Number(row[field.name]);
          if (!Number.isSafeInteger(number)) throw new RangeError('Database integer exceeds safe range');
          row[field.name] = number;
        }
      }
      return result;
    };
    return {
      execute,
      bind: (...values) => prepare(sql, values),
      first: async () => (await transaction(execute)).rows[0] ?? null,
      all: async () => ({results: (await transaction(execute)).rows}),
      run: async () => ({meta: {changes: (await transaction(execute)).rowCount}})
    };
  }
  return {
    dialect: 'postgres',
    prepare,
    batch: statements => transaction(async client => {
      const results = [];
      for (const statement of statements) {
        results.push({meta:{changes:(await statement.execute(client)).rowCount}});
      }
      return results;
    })
  };
}

export function usePostgres(pool, schema = "momty") {
  if (!["momty","momty_test"].includes(schema)) throw new Error("Invalid DB scope");
  return postgresDatabase(async run => {
    const client = await pool.connect();
    let failure;
    try {
      await client.query('BEGIN');
      await client.query(schema==='momty_test'?'SET LOCAL search_path = momty_test, pg_catalog':'SET LOCAL search_path = momty, pg_catalog');
      const result = await run(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        failure = rollbackError;
      }
      throw error;
    } finally {
      client.release(failure);
    }
  });
}

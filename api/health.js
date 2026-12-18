import pg from 'pg';

const { Pool } = pg;
let pool;

function database() {
  if (!process.env.MOMTY_POSTGRES_URL) {
    const error = new Error('database_not_configured');
    error.code = 'database_not_configured';
    throw error;
  }
  pool ??= new Pool({
    connectionString: process.env.MOMTY_POSTGRES_URL,
    max: 2,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 5000,
    ssl: { rejectUnauthorized: false }
  });
  return pool;
}

export default async function handler(_request, response) {
  try {
    const result = await database().query('SELECT current_database() AS database, current_schema() AS schema, NOW() AS checked_at');
    return response.status(200).setHeader('Cache-Control', 'no-store').json({
      status: 'ok',
      service: 'momty-api',
      database: 'connected',
      schema: result.rows[0].schema,
      checkedAt: result.rows[0].checked_at
    });
  } catch (error) {
    const code = error.code === 'database_not_configured' ? error.code : 'database_unavailable';
    console.error('Momty health check failed:', error.message);
    return response.status(code === 'database_not_configured' ? 503 : 503)
      .setHeader('Cache-Control', 'no-store')
      .json({ status: 'error', error: code });
  }
}

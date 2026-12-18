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

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'method_not_allowed' });
  }

  try {
    const result = await database().query(`
      SELECT
        p.id,
        p.name_en,
        p.name_ar,
        p.description_en,
        p.description_ar,
        p.category,
        p.photo,
        COALESCE(
          (SELECT MIN(v.price) FROM momty.product_variants v WHERE v.product_id = p.id),
          p.price
        )::integer AS price,
        COALESCE(
          (SELECT SUM(v.stock) FROM momty.product_variants v WHERE v.product_id = p.id),
          p.stock
        )::integer AS stock,
        p.currency,
        p.facts,
        s.name AS seller,
        s.shop_slug
      FROM momty.products p
      JOIN momty.sellers s ON s.id = p.seller_id
      WHERE p.state = 'active'
        AND s.state = 'approved'
        AND p.review_state = 'approved'
      ORDER BY p.created_at DESC
      LIMIT 120
    `);

    return response.status(200)
      .setHeader('Cache-Control', 'no-store')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .json(result.rows);
  } catch (error) {
    const code = error.code === 'database_not_configured'
      ? 'database_not_configured'
      : error.code === '42P01' || error.code === '3F000'
        ? 'marketplace_schema_missing'
        : 'service_unavailable';
    console.error('Momty products API failed:', error.message);
    return response.status(503)
      .setHeader('Cache-Control', 'no-store')
      .setHeader('X-Content-Type-Options', 'nosniff')
      .json({ error: code });
  }
}

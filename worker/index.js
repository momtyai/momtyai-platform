const categories = ['newborn', 'feeding', 'bath'];
const publicColumns = 'p.id,p.name_en,p.name_ar,p.description_en,p.description_ar,p.category,p.photo,p.price,p.stock,s.name AS seller';
const visible = "p.state='active' AND s.state='approved'";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

const fail = (status, code) => { throw new RequestError(status, code); };
const json = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});

function statement(db, sql, ...params) {
  const query = db.prepare(sql);
  return params.length ? query.bind(...params) : query;
}

async function rows(db, sql, ...params) {
  return (await statement(db, sql, ...params).all()).results;
}

function identity(request, env) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  return id && email ? {
    id, email, admin: Boolean(env.MOMTY_ADMIN_EMAIL && email.toLowerCase() === env.MOMTY_ADMIN_EMAIL.trim().toLowerCase())
  } : null;
}

function text(value, min, max) {
  if (typeof value !== 'string') fail(400, 'invalid_fields');
  const clean = value.trim();
  if (clean.length < min || clean.length > max) fail(400, 'invalid_fields');
  return clean;
}

function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(400, 'invalid_fields');
  return value;
}

function productFields(data) {
  const photo = text(data.photo, 10, 900);
  let url;
  try { url = new URL(photo); } catch { fail(400, 'invalid_fields'); }
  if (url.protocol !== 'https:' || url.username || url.password) fail(400, 'invalid_fields');
  if (!categories.includes(data.category)) fail(400, 'invalid_fields');
  return [
    text(data.name_en, 2, 120), text(data.name_ar, 2, 120),
    text(data.description_en, 10, 2400), text(data.description_ar, 10, 2400),
    data.category, url.href, integer(data.price, 1, 10000000), integer(data.stock, 0, 100000)
  ];
}

async function placeOrder(db, user, data) {
  if (!uuid.test(data.id) || !Array.isArray(data.items) || data.items.length < 1 || data.items.length > 20) fail(400, 'invalid_fields');
  const existing = await statement(db, 'SELECT id FROM orders WHERE id=? AND buyer_id=?', data.id, user.id).first();
  if (existing) return json(existing);
  const seen = new Set();
  const transactions = [statement(db, 'INSERT INTO orders(id,buyer_id,buyer_email) VALUES (?,?,?)', data.id, user.id, user.email)];
  for (const item of data.items) {
    if (!item || !uuid.test(item.id) || seen.has(item.id)) fail(400, 'invalid_fields');
    seen.add(item.id);
    const quantity = integer(item.quantity, 1, 20);
    const price = integer(item.price, 1, 10000000);
    const product = await statement(db, 'SELECT seller_id,name_en,name_ar FROM products WHERE id=?', item.id).first();
    if (!product) fail(409, 'product_unavailable');
    transactions.push(statement(db,
      'INSERT INTO order_items(id,order_id,product_id,seller_id,name_en,name_ar,quantity,unit_price) VALUES (?,?,?,?,?,?,?,?)',
      crypto.randomUUID(), data.id, item.id, product.seller_id, product.name_en, product.name_ar, quantity, price));
  }
  try {
    await db.batch(transactions);
  } catch (error) {
    const retry = await statement(db, 'SELECT id FROM orders WHERE id=? AND buyer_id=?', data.id, user.id).first();
    if (retry) return json(retry);
    if (String(error).includes('product_unavailable')) fail(409, 'product_unavailable');
    throw error;
  }
  return json({ id: data.id }, 201);
}

async function api(request, env, path) {
  const db = env.DB;
  const user = identity(request, env);
  const method = request.method;
  const productId = path.match(/^\/api\/products\/([a-f0-9-]+)$/i)?.[1];
  if (method === 'GET' && (path === '/api/products' || productId)) {
    const projection = `SELECT ${publicColumns} FROM products p JOIN sellers s ON s.id=p.seller_id WHERE ${visible}`;
    if (!productId) return json(await rows(db, projection + ' ORDER BY p.created_at DESC LIMIT 120'));
    const product = await statement(db, projection + ' AND p.id=?', productId).first();
    return product ? json(product) : json({ error: 'not_found' }, 404);
  }
  if (method === 'GET' && path === '/api/me' && !user) return json({ signedIn: false });
  if (!user) fail(401, 'sign_in_required');
  let data;
  if (method === 'POST' || method === 'PATCH') {
    if (request.headers.get('origin') !== new URL(request.url).origin) fail(403, 'forbidden');
    if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415, 'invalid_fields');
    const body = await request.text();
    if (body.length > 12000) fail(413, 'invalid_fields');
    try { data = JSON.parse(body); } catch { fail(400, 'invalid_fields'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'invalid_fields');
  } else if (method !== 'GET') {
    fail(405, 'method_not_allowed');
  }

  if (path.startsWith('/api/admin')) {
    if (!user.admin) fail(403, 'forbidden');
    if (method === 'GET' && path === '/api/admin') {
      const [sellers, products, orders] = await Promise.all([
        rows(db, 'SELECT * FROM sellers ORDER BY created_at DESC LIMIT 150'),
        rows(db, 'SELECT p.id,p.name_en,p.name_ar,p.state,p.stock,s.name AS seller FROM products p JOIN sellers s ON s.id=p.seller_id ORDER BY p.created_at DESC LIMIT 150'),
        rows(db, 'SELECT i.*,o.created_at,s.name AS seller FROM order_items i JOIN orders o ON o.id=i.order_id JOIN sellers s ON s.id=i.seller_id ORDER BY o.created_at DESC LIMIT 150')
      ]);
      return json({ sellers, products, orders });
    }
    const sellerId = path.match(/^\/api\/admin\/sellers\/([^/]+)$/)?.[1];
    if (method === 'PATCH' && sellerId && ['approved','suspended'].includes(data.state)) {
      const result = await statement(db, 'UPDATE sellers SET state=? WHERE id=?', data.state, decodeURIComponent(sellerId)).run();
      if (!result.meta.changes) fail(404, 'not_found');
      return json({ ok: true });
    }
    const id = path.match(/^\/api\/admin\/products\/([a-f0-9-]+)$/i)?.[1];
    if (method === 'PATCH' && id && ['hidden','draft'].includes(data.state)) {
      const result = await statement(db, 'UPDATE products SET state=? WHERE id=? AND (?=\'hidden\' OR state=\'hidden\')', data.state, id, data.state).run();
      if (!result.meta.changes) fail(404, 'not_found');
      return json({ ok: true });
    }
    fail(404, 'not_found');
  }

  if (method === 'POST' && path === '/api/orders') return placeOrder(db, user, data);
  if (method === 'GET' && path === '/api/orders') {
    return json(await rows(db,
      'SELECT i.*,o.created_at,s.name AS seller FROM order_items i JOIN orders o ON o.id=i.order_id JOIN sellers s ON s.id=i.seller_id WHERE o.buyer_id=? ORDER BY o.created_at DESC LIMIT 120', user.id));
  }

  const seller = await statement(db, 'SELECT id,name,state FROM sellers WHERE id=?', user.id).first();
  if (method === 'GET' && path === '/api/me') return json({ signedIn: true, admin: user.admin, seller });
  if (method === 'POST' && path === '/api/seller/register') {
    const name = text(data.name, 2, 100);
    const result = await statement(db, 'INSERT INTO sellers(id,email,name) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING', user.id, user.email, name).run();
    if (!result.meta.changes) fail(409, 'store_exists');
    return json({ ok: true }, 201);
  }
  if (!path.startsWith('/api/seller/')) fail(404, 'not_found');
  if (path === '/api/seller/dashboard' && method === 'GET') {
    if (seller?.state !== 'approved') fail(403, 'store_approval_required');
    const [products, orders] = await Promise.all([
      rows(db, 'SELECT * FROM products WHERE seller_id=? ORDER BY created_at DESC LIMIT 150', user.id),
      rows(db, 'SELECT i.*,o.buyer_email,o.created_at FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.seller_id=? ORDER BY o.created_at DESC LIMIT 150', user.id)
    ]);
    return json({ products, orders });
  }
  if (seller?.state !== 'approved') fail(403, 'store_approval_required');
  if (path === '/api/seller/products' && method === 'POST') {
    const id = crypto.randomUUID();
    await statement(db, `INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock)
      SELECT ?,id,?,?,?,?,?,?,?,? FROM sellers WHERE id=? AND state='approved'`, id, ...productFields(data), user.id).run();
    return json({ id }, 201);
  }
  const sellerProduct = path.match(/^\/api\/seller\/products\/([a-f0-9-]+)$/i)?.[1];
  if (sellerProduct && method === 'PATCH') {
    const enabled = "seller_id=? AND state<>'hidden' AND EXISTS(SELECT 1 FROM sellers WHERE id=products.seller_id AND state='approved')";
    const result = typeof data.state === 'string'
      ? await statement(db, 'UPDATE products SET state=? WHERE id=? AND ' + enabled,
        ['active', 'draft'].includes(data.state) ? data.state : fail(400, 'invalid_fields'), sellerProduct, user.id).run()
      : await statement(db, 'UPDATE products SET name_en=?,name_ar=?,description_en=?,description_ar=?,category=?,photo=?,price=?,stock=? WHERE id=? AND ' + enabled + ' AND stock=?',
        ...productFields(data), sellerProduct, user.id, integer(data.expected_stock, 0, 100000)).run();
    if (!result.meta.changes) fail(409, 'listing_changed');
    return json({ ok: true });
  }
  const orderItem = path.match(/^\/api\/seller\/orders\/([a-f0-9-]+)$/i)?.[1];
  if (orderItem && method === 'PATCH') {
    const previous = { accepted: ['requested'], declined: ['requested','accepted'], completed: ['accepted'] };
    if (!Object.hasOwn(previous, data.state)) fail(400, 'invalid_fields');
    const [first, second = first] = previous[data.state];
    const result = await statement(db, `UPDATE order_items SET state=? WHERE id=? AND seller_id=? AND state IN (?,?)
      AND EXISTS(SELECT 1 FROM sellers WHERE id=order_items.seller_id AND state='approved')`, data.state, orderItem, user.id, first, second).run();
    if (!result.meta.changes) fail(409, 'order_changed');
    return json({ ok: true });
  }
  fail(404, 'not_found');
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try { return await api(request, env, pathname); }
      catch (error) {
        if (error instanceof RequestError) return json({ error: error.message }, error.status);
        console.error(String(error));
        return json({ error: 'service_unavailable' }, 503);
      }
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const route = /^\/(shop|seller|admin|orders|bag)\/?$|^\/product\/[a-z0-9-]+\/?$/i.test(pathname) ? '/' : pathname;
    const asset = ASSETS[route];
    if (!asset) return new Response('Not found', { status: 404 });
    const [type, encoded] = asset;
    return new Response(request.method === 'HEAD' ? null : Uint8Array.from(atob(encoded), char => char.charCodeAt(0)), {
      headers: {
        'Content-Type': type,
        'Cache-Control': route.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'"
      }
    });
  }
};

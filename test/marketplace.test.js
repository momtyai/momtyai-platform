import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';

const origin = 'https://momty.test';
const admin = ['admin','admin@momty.test'];
const seller = ['seller','seller@momty.test'];
const other = ['other','other@momty.test'];
const buyer = ['buyer','buyer@momty.test'];

function setup() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync('drizzle/0000_marketplace.sql','utf8'));
  function prepare(sql, params = []) {
    const statement = sqlite.prepare(sql);
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => statement.get(...params) || null,
      all: async () => ({ results: statement.all(...params) }),
      run: async () => ({ meta: statement.run(...params) })
    };
  }
  async function batch(statements) {
    sqlite.exec('BEGIN');
    try {
      for (const statement of statements) await statement.run();
      sqlite.exec('COMMIT');
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  }
  const env = { DB:{prepare,batch},MOMTY_ADMIN_EMAIL:admin[1] };
  return async (path, method='GET', user, body, requestOrigin=origin) => {
    const headers = { origin:requestOrigin };
    if (user) {
      headers['oai-authenticated-user-id'] = user[0];
      headers['oai-authenticated-user-email'] = user[1];
    }
    if (body) headers['content-type'] = 'application/json';
    const response = await worker.fetch(new Request(origin + '/api/' + path, {
      method, headers, body:body ? JSON.stringify(body) : undefined
    }),env);
    return [response.status,await response.json()];
  };
}

const product = {
  name_en:'Baby bib',name_ar:'مريلة طفل',
  description_en:'Cotton baby feeding bib',description_ar:'مريلة قطنية لإطعام الطفل',
  photo:'https://example.com/bib.webp',category:'feeding',price:19500,stock:2
};

test('seller approval, scoping, moderation and buyer order lifecycle', async () => {
  const request = setup();
  assert.deepEqual(await request('me'),[200,{signedIn:false}]);
  assert.equal((await request('admin','GET',buyer))[0],403);
  assert.equal((await request('seller/register','POST',seller,{name:'Test store'},'https://foreign.test'))[0],403);
  assert.equal((await request('seller/register','POST',seller,{name:'Test store'}))[0],201);
  assert.equal((await request('seller/products','POST',seller,product))[0],403);
  for (const id of [seller[0],other[0]]) {
    if (id === 'other') await request('seller/register','POST',other,{name:'Other store'});
    assert.equal((await request('admin/sellers/' + id,'PATCH',admin,{state:'approved'}))[0],200);
  }
  const [created,{id}] = await request('seller/products','POST',seller,product);
  assert.equal(created,201);
  assert.deepEqual(await request('products'),[200,[]]);
  assert.equal((await request('seller/products/' + id,'PATCH',other,{state:'active'}))[0],409);
  assert.equal((await request('seller/products/' + id,'PATCH',seller,{state:'active'}))[0],200);
  assert.equal((await request('products/' + id))[1].stock,2);
  const checkout = {id:crypto.randomUUID(),items:[{id,quantity:2,price:19500}]};
  assert.equal((await request('orders','POST',buyer,checkout))[0],201);
  assert.equal((await request('orders','POST',buyer,checkout))[0],200);
  assert.equal((await request('orders','POST',other,{...checkout,id:crypto.randomUUID()}))[0],409);
  assert.equal((await request('products/' + id))[1].stock,0);
  assert.equal((await request('seller/products/' + id,'PATCH',seller,{...product,expected_stock:2}))[0],409);
  const [,dashboard] = await request('seller/dashboard','GET',seller);
  const item = dashboard.orders[0];
  assert.equal(item.buyer_email,buyer[1]);
  assert.equal((await request('seller/dashboard','GET',other))[1].orders.length,0);
  for (const state of ['accepted','declined']) assert.equal((await request('seller/orders/' + item.id,'PATCH',seller,{state}))[0],200);
  assert.equal((await request('seller/orders/' + item.id,'PATCH',seller,{state:'declined'}))[0],409);
  assert.equal((await request('products/' + id))[1].stock,2);
  assert.equal((await request('orders','GET',buyer))[1][0].state,'declined');
  assert.equal((await request('admin/products/' + id,'PATCH',admin,{state:'hidden'}))[0],200);
  assert.equal((await request('products/' + id))[0],404);
  assert.equal((await request('seller/products/' + id,'PATCH',seller,{state:'active'}))[0],409);
});

test('the whole multi-product request rolls back when later stock is unavailable', async () => {
  const request = setup();
  await request('seller/register','POST',seller,{name:'Test store'});
  await request('admin/sellers/seller','PATCH',admin,{state:'approved'});
  const [,first] = await request('seller/products','POST',seller,product);
  const [,second] = await request('seller/products','POST',seller,{...product,stock:0});
  await request('seller/products/' + first.id,'PATCH',seller,{state:'active'});
  await request('seller/products/' + second.id,'PATCH',seller,{state:'active'});
  const id = crypto.randomUUID();
  const items = [first,second].map(item => ({id:item.id,quantity:1,price:product.price}));
  assert.equal((await request('orders','POST',buyer,{id,items}))[0],409);
  assert.equal((await request('products/' + first.id))[1].stock,2);
  assert.deepEqual(await request('orders','GET',buyer),[200,[]]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {createTour} from '../public/tour.js';
test('walkthrough is local, role-aware and shares only its fictional records',async()=>{
  const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const buyer=createTour('buyer',storage);
  assert.equal((await buyer('me')).admin,false);
  await assert.rejects(buyer('admin'),/forbidden/);
  const p=(await buyer('products'))[0];
  assert.ok(p.stock>0);
  assert.equal((await buyer('checkout/quote','POST',{items:[{id:p.id,quantity:1,price:p.price}]})).mode,'test');
  await buyer('orders','POST',{id:'example-order',items:[{id:p.id,quantity:1,price:p.price}]});
  const staff=createTour('admin',storage);
  assert.equal((await staff('me')).admin,true);
  assert.ok((await staff('admin')).orders.find(o=>o.order_id==='example-order'));
  const app=createTour('applicant',storage);
  await app('seller/register','POST',{name:'Example shop'});
  assert.equal((await createTour('applicant',storage)('me')).seller.state,'pending');
});

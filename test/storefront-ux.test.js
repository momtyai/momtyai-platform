import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleFeaturedDepartments, addressReturnPath } from '../public/storefront-ux.js';
import { productDepartments } from '../public/market.js';

test('home categories are curated in the approved order and respect active taxonomy', () => {
  const rows=[{department:'care'},{department:'feeding'},{department:'clothing'},{department:'newborn'},{department:'toys'}];
  assert.deepEqual(visibleFeaturedDepartments(rows,productDepartments).map(x=>x.key),['newborn','feeding','clothing','care']);
  assert.deepEqual(visibleFeaturedDepartments([{department:'care'}],productDepartments).map(x=>x.key),['care']);
  assert.deepEqual(visibleFeaturedDepartments([],productDepartments),[]);
  assert.deepEqual(visibleFeaturedDepartments(null,productDepartments),[]);
});
test('address edit return path is internal and strictly scoped', () => {
  assert.equal(addressReturnPath('/bag'),'/bag');
  assert.equal(addressReturnPath('/product/489bd792-2e42-4c29-8b4e-6f9025a7f7bc'),'/product/489bd792-2e42-4c29-8b4e-6f9025a7f7bc');
  for (const value of ['//example.com','https://example.com','/admin','/bag?return=//example.com','/product/foo','/bag#x','/product/abc/../admin',null]) assert.equal(addressReturnPath(value),'');
});

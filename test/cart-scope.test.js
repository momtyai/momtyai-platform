import test from 'node:test';
import assert from 'node:assert/strict';
import {cartScope,cartKey,mergeCart} from '../public/cart-scope.js';
test('guest, live and test account carts never share keys; login merges only matching catalog',()=>{
  const guest=cartScope({signedIn:false,catalogPreview:true});
  const buyer=cartScope({signedIn:true,testMode:true,cartScope:'buyer'});
  const seller=cartScope({signedIn:true,testMode:true,cartScope:'seller'});
  const live=cartScope({signedIn:true,cartScope:'buyer'});
  assert.equal(new Set([guest,buyer,seller,live].map(s=>cartKey(s,'market-bag'))).size,4);
  assert.notEqual(cartScope({signedIn:false}),guest);
  assert.deepEqual(mergeCart([{id:'a',quantity:2}],[{id:'a',quantity:1},{id:'b',quantity:1}]),[{id:'a',quantity:3},{id:'b',quantity:1}]);
  assert.deepEqual(mergeCart([],[{id:'a',quantity:0},null,{id:'b',quantity:21}]),[{id:'b',quantity:20}]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSellerRate,calculateSellerSyp,sellerRateStatus,RATE_REVIEW_MS} from '../public/seller-price-calculator.js';
test('seller cost calculator uses exact minor-unit rounding in new SYP',()=>{
  assert.equal(calculateSellerSyp('12.34','150.123456'),'1852.52');
  assert.equal(calculateSellerSyp('0.01','0.5'),'0.01');
  assert.equal(calculateSellerSyp('١٢٫٣٤','١٥٠٫١٢٣٤٥٦'),'1852.52');
  assert.equal(calculateSellerSyp('100.00','100000'),'10000000.00');
  for(const values of [['100.01','100000'],['0','100'],['0.01','0.01'],['1e3','150'],['0.001','1'],['10','1.1234567'],['10','-5'],['10','Infinity'],['1,000','20']]) assert.equal(calculateSellerSyp(...values),null);
});
test('normalized rate and timestamp are explicit; stale or malformed values cannot apply',()=>{
  assert.equal(normalizeSellerRate('0100.000000'),'100');
  assert.equal(normalizeSellerRate('100.250000'),'100.25');
  assert.equal(normalizeSellerRate('0.000001'),'0.000001');
  assert.equal(normalizeSellerRate('0'),null);
  assert.equal(normalizeSellerRate('1000001'),null);
  assert.deepEqual(sellerRateStatus({rate:'100.00',updatedAt:1000},1000+RATE_REVIEW_MS-1),{rate:'100',updatedAt:1000,stale:false});
  assert.equal(sellerRateStatus({rate:'100',updatedAt:1000},1000+RATE_REVIEW_MS).stale,true);
  assert.equal(sellerRateStatus({rate:'100',updatedAt:1001},1000),null);
  assert.equal(sellerRateStatus({rate:'0',updatedAt:1000},1000),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { adminFinancialReconciliation, sellerFinancialStatement } from '../server/finance.js';

test('a partial collection, an outstanding collection and a cancellation stay distinct',()=>{
  const items=[{seller_id:'shop',payment_mode:'cod',state:'declined'}];
  const delivered={seller_id:'shop',subtotal:1500000,delivery:500000,status:'delivered'};
  const shipments=[
    {...delivered,collected:1800000},
    {...delivered,collected:null},
    {...delivered,status:'cancelled',collected:null}
  ];
  const {totals}=sellerFinancialStatement(items,shipments);
  assert.equal(totals.cashShortfall,200000);
  assert.equal(totals.expectedCash,4000000);
  assert.equal(totals.cashCollected,1800000);
  assert.equal(totals.unconfirmedCollections,1);
  assert.equal(totals.pendingOrderItems,0);
  assert.deepEqual(adminFinancialReconciliation(items,shipments).totals,totals);
});

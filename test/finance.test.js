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

test('a seller-funded return can leave a negative balance without reducing another shop’s earnings',()=>{
  const item={seller_id:'one',state:'completed',quantity:1,unit_price:100000,commission_bps:1000,payment_mode:'cod'};
  const returned={...item,return_state:'approved',return_quantity:1,refund_amount:100000,return_delivery_fee:25000};
  const result=adminFinancialReconciliation([returned,{...item,seller_id:'two'}]);
  assert.equal(sellerFinancialStatement([returned]).totals.sellerNet,-25000);
  assert.deepEqual(result.sellers.map(s=>s.totals.sellerNet),[-25000,90000]);
  assert.equal(result.totals.sellerNet,65000);
});

function amount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function summarize(items, shipments) {
  const financial = items.filter(item => item.payment_mode === 'cod' || item.payment_mode === 'test');
  const awaiting=new Set(shipments.filter(sh=>sh.status==='delivered'&&sh.collected==null&&sh.order_id!=null).map(sh=>JSON.stringify([sh.order_id,sh.seller_id])));
  const pendingCOD=item=>item.payment_mode==='cod'&&awaiting.has(JSON.stringify([item.order_id,item.seller_id]));
  const completed = financial.filter(item => item.state === 'completed'&&!pendingCOD(item)).map(item => {
    const retained = item.return_state === 'approved'
      ? amount(item.quantity)-amount(item.return_quantity ?? item.quantity)
      : amount(item.quantity);
    return {...item,commission_amount:Math.round(retained*amount(item.unit_price)*amount(item.commission_bps)/10000)};
  });
  const gross = completed.reduce((sum,item)=>sum+amount(item.quantity)*amount(item.unit_price),0);
  const refunds = completed.reduce((sum,item)=>sum+amount(item.refund_amount),0);
  const commission = completed.reduce((sum,item)=>sum+item.commission_amount,0);
  const returnDeliveryFees=completed.reduce((sum,item)=>sum+amount(item.return_delivery_fee),0);
  const buyerReturnFees=completed.reduce((sum,item)=>sum+(item.refund_amount!=null?amount(item.buyer_return_fee):0),0);
  const deliveryFees = completed.reduce((sum,item)=>sum+amount(item.delivery_fee),0);
  const delivered = shipments.filter(shipment=>shipment.status==='delivered');
  const expectedCash = delivered.reduce((sum,shipment)=>sum+amount(shipment.subtotal)+amount(shipment.delivery),0);
  const cashShortfall = delivered.reduce((sum,shipment)=>{
    if (shipment.collected==null) return sum;
    return sum+Math.max(0,amount(shipment.subtotal)+amount(shipment.delivery)-amount(shipment.collected));
  },0);
  const cashCollected = shipments.reduce((sum,shipment)=>sum+(shipment.collected==null?0:amount(shipment.collected)),0);
  const cashRemitted = delivered.reduce((sum,shipment)=>sum+amount(shipment.remitted),0);
  const cashAwaitingRemittance = delivered.reduce((sum,shipment)=>
    sum+Math.max(0,amount(shipment.collected)-amount(shipment.remitted)),0);
  const sellerPayouts=delivered.reduce((sum,shipment)=>sum+amount(shipment.paid_out),0);
  const sellerNet=gross-refunds-commission-returnDeliveryFees;
  return {
    totals:{
      gross, refunds, commission, sellerNet, sellerPayouts, balanceAfterPayouts:sellerNet-sellerPayouts, returnDeliveryFees, buyerReturnFees, deliveryFees, cashCollected, cashRemitted, cashAwaitingRemittance, expectedCash, cashShortfall,
      completedItems:completed.length,
      pendingOrderItems:financial.filter(item=>!['completed','declined','cancelled'].includes(item.state)||pendingCOD(item)).length,
      testItems:completed.filter(item=>item.payment_mode==='test').length,
      codItems:completed.filter(item=>item.payment_mode==='cod').length,
      requestOnlyItems:items.filter(item=>item.payment_mode==='request').length,
      unconfirmedCollections:shipments.filter(shipment=>shipment.status==='delivered'&&shipment.collected==null).length
    },
    items:completed,
    shipments
  };
}

export function sellerFinancialStatement(items, shipments=[]) {
  return summarize(items,shipments);
}

export function adminFinancialReconciliation(items, shipments=[]) {
  const grouped=new Map();
  for (const item of items) {
    const key=item.seller_id;
    if (!grouped.has(key)) grouped.set(key,{seller_id:key,name:item.seller||key,items:[],shipments:[]});
    grouped.get(key).items.push(item);
  }
  for (const shipment of shipments) {
    const key=shipment.seller_id;
    if (!grouped.has(key)) grouped.set(key,{seller_id:key,name:shipment.seller||key,items:[],shipments:[]});
    grouped.get(key).shipments.push(shipment);
  }
  const sellers=[...grouped.values()].map(group=>({
    seller_id:group.seller_id,name:group.name,...summarize(group.items,group.shipments)
  })).filter(group=>group.shipments.length||group.totals.completedItems||group.totals.pendingOrderItems||group.totals.requestOnlyItems)
    .sort((a,b)=>a.name.localeCompare(b.name));
  const keys=['gross','refunds','commission','sellerNet','sellerPayouts','balanceAfterPayouts','returnDeliveryFees','buyerReturnFees','deliveryFees','cashCollected','cashRemitted','cashAwaitingRemittance','expectedCash','cashShortfall','completedItems',
    'pendingOrderItems','testItems','codItems','requestOnlyItems','unconfirmedCollections'];
  const totals=Object.fromEntries(keys.map(key=>[key,sellers.reduce((sum,seller)=>sum+seller.totals[key],0)]));
  return {sellers,totals};
}


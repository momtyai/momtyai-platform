/**
 * Fictional, bilingual inventory for isolated testing only.
 * Image references are reusable mock catalog pictures, not seller photography.
 * All money values in application payloads are minor units of SYP.
 */
const root = 'https://momtyai-platform.vercel.app/assets/';
const photos = ['swaddle', 'bibs', 'bowl', 'towel'];
const photoUrls = primary => [primary,...photos.filter(p=>p!==primary)].slice(0,3).map(p=>root+'sample-'+p+'.webp');
const product = (en,ar,category,photo,price,stock,material,size,care,age,options=[]) => ({
  name_en: 'PILOT · '+en,
  name_ar: 'تجريبي · '+ar,
  description_en: en+' — fictional product for Momty QA only. Mock images and prices; not for real sale.',
  description_ar: ar+' — منتج افتراضي لاختبار مومتي فقط. الصور والأسعار تجريبية وليس للبيع الحقيقي.',
  category,photos:photoUrls(photo),price:price*100,stock,material,size,care,age_months:age,
  variants:options.map(([label,variantStock,extra=0])=>({label,stock:variantStock,price:(price+extra)*100}))
});

export const pilotShops = [
  {role:'seller-a',email:'seller-a@momty.test',name:'PILOT · Momty Baby Store | متجر مومتي بيبي',description:'Fictional Momty QA store. cotton baby essentials; no real sales. متجر تجريبي فقط.',
    products:[
      product('Sage cotton muslin swaddle','لفافة موسلين قطنية خضراء','newborn','swaddle',42000,24,'Cotton muslin','110 × 110 cm','Machine wash 30°C',0,[['Sage / أخضر',12],['Cream / كريمي',12]]),
      product('Newborn cotton swaddle twin pack','طقم لفافتين قطنيتين','newborn','swaddle',76000,10,'Cotton muslin','2 × 100 × 100 cm','Machine wash 30°C',0),
      product('Everyday cotton bandana bib set','طقم مرايل قطنية يومية','feeding','bibs',24000,18,'Cotton outer','Set of 2','Machine wash 30°C',3,[['Rose / وردي',9],['Cream / كريمي',9]]),
      product('Large cotton feeding bib','مريلة قطنية كبيرة','feeding','bibs',19000,16,'Cotton outer','28 × 30 cm','Machine wash 30°C',6),
      product('Cotton hooded baby towel','منشفة قطنية بغطاء للرأس','bath','towel',56000,12,'Cotton terry','75 × 75 cm','Machine wash 40°C',0)
    ]},
  {role:'seller-b',email:'seller-b@momty.test',name:'PILOT · Momty Kids Store | متجر مومتي كيدز',description:'Fictional Momty QA store. feeding and bath essentials; no real sales. متجر تجريبي فقط.',
    products:[
      product('First meals bowl and spoon','وعاء وملعقة للوجبات الأولى','feeding','bowl',39000,20,'Silicone bowl','350 ml','Hand wash',6,[['Sage / أخضر',10],['Terracotta / طيني',10]]),
      product('Large feeding bowl and spoon','وعاء كبير وملعقة للإطعام','feeding','bowl',48000,15,'Silicone bowl','450 ml','Hand wash',9),
      product('Cotton bib trio','طقم ثلاث مرايل قطنية','feeding','bibs',33000,15,'Cotton outer','Set of 3','Machine wash 30°C',3),
      product('Terracotta hooded bath towel','منشفة حمام بغطاء رأس بلون طيني','bath','towel',59000,10,'Cotton terry','80 × 80 cm','Machine wash 40°C',0,[['Terracotta / طيني',5],['Cream / كريمي',5]]),
      product('Bath towel twin pack','طقم منشفتين للحمام','bath','towel',99000,8,'Cotton terry','2 × 75 × 75 cm','Machine wash 40°C',0)
    ]}
];
export const pilotAgreement={
  title:'PILOT ONLY — Synthetic seller agreement',
  body:'Fictional agreement for pre-launch QA. No real parties, commercial commitments, carrier bookings, payments, or legal signatures. Test commission is 10%; test return fee is charged to the simulated seller. اتفاقية اختبار افتراضية فقط ولا تنشئ التزامًا تجاريًا أو قانونيًا.'
};
export const pilotSettings={damascus:5000,rif:7000,commissionBps:1000,returnFee:2500};

/**
 * Run the actual seller/account/moderation API journey on an empty test DB.
 * The caller must supply isolated accounts and must never connect production.
 * call(role, path, method, body) must throw on any non-2xx response.
 */
export async function seedPilotCatalog(call, {deliveryDemo=true}={}) {
  const listingIds=[];
  for (const shop of pilotShops) {
    await call(shop.role,'seller/register','POST',{name:shop.name,description:shop.description});
    const {seller}=await call(shop.role,'me','GET');
    await call('staff','admin/agreements','POST',{seller_id:seller.id,...pilotAgreement});
    const agreements=await call(shop.role,'seller/agreements','GET');
    const agreement=agreements.find(a=>a.title===pilotAgreement.title);
    if (!agreement) throw new Error('Pilot agreement was not issued');
    await call(shop.role,'seller/agreements/'+agreement.id,'PATCH',{name:'Synthetic QA signer '+shop.role,consent:true});
    await call('staff','admin/sellers/'+seller.id,'PATCH',{state:'approved',revision:seller.application_revision});
    for (const product of shop.products) {
      const {id}=await call(shop.role,'seller/products','POST',product);
      const {products}=await call(shop.role,'seller/dashboard','GET');
      const submitted=products.find(p=>p.id===id);
      if (!submitted||submitted.review_state!=='pending') throw new Error('Pilot listing did not enter review');
      await call('staff','admin/products/'+id,'PATCH',{state:'approve',revision:submitted.review_revision});
      const listing=await call('buyer','products/'+id,'GET');
      if (listing.stock!==product.stock||listing.currency!=='SYP') throw new Error('Pilot listing was not published correctly');
      listingIds.push({id,role:shop.role,price:listing.price,stock:listing.stock,variant:listing.variants[0]?.id,variantPrice:listing.variants[0]?.price});
    }
  }
  await call('staff','admin/commission','PATCH',{bps:pilotSettings.commissionBps});
  if (deliveryDemo) await call('staff','admin/delivery-rates','PATCH',{damascus:pilotSettings.damascus,rif:pilotSettings.rif});
  return listingIds;
}

/** Simulated two-seller checkout, delivery, return and ledger. No external carrier calls. */
export async function rehearsePilotJourney(call, listingIds, uuid) {
  const picks=pilotShops.map(shop=>listingIds.find(l=>l.role===shop.role&&l.variant));
  const items=picks.map(l=>({id:l.id,variant:l.variant,quantity:1,price:l.variantPrice}));
  const address={name:'Momty fictional pilot buyer',governorate:'Damascus',city:'Damascus',address:'PILOT ONLY — simulated delivery, no real address',phone:'+963000000000'};
  const quote=await call('buyer','checkout/quote','POST',{address,items});
  if(quote.mode!=='cod'||quote.shipments.length!==2) throw new Error('Expected two pilot COD shipments');
  const order={id:uuid(),items,address,mode:quote.mode,delivery:quote.delivery,fees:quote.fees};
  await call('buyer','orders','POST',order);
  const lines=await call('buyer','orders?ref='+order.id,'GET');
  if(lines.length!==2) throw new Error('Expected two order lines');
  for(const role of pilotShops.map(s=>s.role)){
    const shipments=await call(role,'seller/shipments','GET');
    const shipment=shipments.find(sh=>sh.order_id===order.id);
    if(!shipment||shipments.filter(sh=>sh.order_id===order.id).length!==1) throw new Error('Seller shipment isolation failed');
    await call(role,'seller/shipments/'+shipment.id,'PATCH',{state:'accepted'});
    await call(role,'seller/shipments/'+shipment.id,'PATCH',{state:'ready'});
    for(const state of ['picked_up','out_for_delivery','delivered']){
      await call('staff','admin/shipments/'+shipment.id,'PATCH',{state:'demo'});
    }
  }
  const delivered=await call('buyer','orders?ref='+order.id,'GET');
  if(!delivered.every(l=>l.shipment_status==='delivered'&&l.shipment_collected!==null)) throw new Error('Simulated delivery did not complete');
  const returning=delivered.find(l=>l.product_id===picks[0].id);
  const returnPath='admin/orders/'+returning.id;
  await call('buyer','orders/'+returning.id,'PATCH',{action:'return',reason:'PILOT — simulated wrong size'});
  await call('staff',returnPath,'PATCH',{state:'cod_return_approve',reason_code:'seller_error',note:'PILOT — manual simulated approval'});
  await call('staff',returnPath,'PATCH',{state:'cod_return_received',fee:pilotSettings.returnFee,note:'PILOT — simulated seller receipt'});
  await call('staff',returnPath,'PATCH',{state:'cod_return_refund',refund_confirmed:true,restock:true,net_refund:items[0].price,note:'PILOT — simulated refund, no money moved'});
  const after=await call('buyer','orders?ref='+order.id,'GET');
  const refunded=after.find(l=>l.id===returning.id);
  if(refunded.refund_amount!==items[0].price||refunded.return_delivery_fee!==pilotSettings.returnFee*100||
    after.find(l=>l.id!==returning.id).refund_amount!==null) throw new Error('Partial-return isolation failed');
  const a=await call('seller-a','seller/finance','GET');
  const b=await call('seller-b','seller/finance','GET');
  if(a.totals.sellerNet!==-pilotSettings.returnFee*100||b.totals.sellerNet!==items[1].price-Math.round(items[1].price*pilotSettings.commissionBps/10000)) throw new Error('Pilot seller reconciliation failed');
  const restored=await call('buyer','products/'+picks[0].id,'GET');
  if(restored.stock!==picks[0].stock) throw new Error('Returned stock was not restored');
  return {orderId:order.id,mode:'simulation',shipments:2,refund:refunded.refund_amount,returnFee:refunded.return_delivery_fee,
    sellerANet:a.totals.sellerNet,sellerBNet:b.totals.sellerNet,quote};
}

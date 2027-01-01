import { linkProjection, linkJoin, linkView, transitions as linkTransitions } from '../server/delivery-accounts.js';
import { validSchedule, workingWindows } from '../public/deadlines.js';
import { MIN_LISTING_PHOTOS, MAX_LISTING_PHOTOS, syria, categoryNames, productDepartments, eventCategories, normalizeSearch, catalogFilters, listingReview, deliveryZones, placeholderListing, recommendationProfile, recommendationMatch, recommendationMaterialMatch, catalogSearchAliases } from '../public/market.js';
import { joudTariff, joudTariffState, joudTariffExpiresAt, joudDestination, joudEstimate, customerTariff } from '../server/tariff.js';
import { adminFinancialReconciliation, sellerFinancialStatement } from '../server/finance.js';

const categoryDepartments = productDepartments.map(item=>item.key);
const publicPrice = `COALESCE(
  (SELECT MIN(v.price) FROM product_variants v WHERE v.product_id=p.id AND v.stock>0),
  (SELECT MIN(v.price) FROM product_variants v WHERE v.product_id=p.id),p.price)`;
const offerPrice=`COALESCE(
  (SELECT MIN(COALESCE(a.offer_price,v.price)) FROM product_variants v LEFT JOIN active_offers a ON a.product_id=v.product_id AND a.option_key=v.id WHERE v.product_id=p.id AND v.stock>0),
  (SELECT MIN(offer_price) FROM active_offers WHERE product_id=p.id),${publicPrice})`;
const heldUnits=`COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE p.id IN (h.first_id,h.second_id)),0)`;
const freeStock=`(CASE WHEN p.stock>${heldUnits} THEN p.stock-${heldUnits} ELSE 0 END)`;
const publicStock = `COALESCE((SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id=p.id),${freeStock})`;
// A catalog feed must not embed base64 image bodies in JSON. Keep the private
// snapshot and product detail unchanged; the visibility-checked photo route
// handles inline covers and still fails closed when the listing is withdrawn.
const cardPhoto = "CASE WHEN p.photo LIKE 'data:image/%' THEN '/api/products/' || p.id || '/photo' ELSE p.photo END AS photo";
const cardColumns = `p.id,p.name_en,p.name_ar,p.category,${cardPhoto},
  ${offerPrice} AS price,(SELECT MIN(base_price) FROM active_offers WHERE product_id=p.id) AS original_price,${publicStock} AS stock,p.currency,s.name AS seller,s.shop_slug,
  (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id=p.id) AS review_count,
  (SELECT SUM(r.rating) FROM product_reviews r WHERE r.product_id=p.id) AS rating_total,
  EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id=p.id) AS has_variants`;
const publicColumns = cardColumns.replace(cardPhoto,'p.photo') + ',p.description_en,p.description_ar,p.facts';
const catalogColumns = request => new URL(request.url).searchParams.get('view')==='cards' ? cardColumns : publicColumns;
const purchasedPhotoColumns = `CASE WHEN i.purchased_photo LIKE 'https://%' THEN i.purchased_photo END AS photo,
  CASE WHEN i.purchased_photo LIKE 'data:image/%' THEN 1 ELSE 0 END AS has_inline_photo`;
// Recorded operational gates: no carrier booking or payment is implied.
const returnPickup = "EXISTS (SELECT 1 FROM marketplace_audit a WHERE a.id='return-decision:' || i.id AND a.decision IN ('pickup_approved','pickup_seller_paid_change_of_mind','pickup_change_of_mind'))";
// Historical approvals retain their original payer; new approvals never emit pickup_change_of_mind.
const buyerPaysReturn = "EXISTS (SELECT 1 FROM marketplace_audit a WHERE a.id='return-decision:' || i.id AND a.decision='pickup_change_of_mind')";
const recordedFee = "(SELECT CAST(a.decision AS BIGINT) FROM marketplace_audit a WHERE a.id='return-received:' || i.id)";
const returnReceived = "EXISTS (SELECT 1 FROM marketplace_audit a WHERE a.id='return-received:' || i.id)";
const latestReturnTransport = column=>`(SELECT e.${column} FROM return_transport_events e
  WHERE e.item_id=i.id ORDER BY e.revision DESC LIMIT 1)`;
const returnTransportState = latestReturnTransport('state');
const pendingCodReturn = `FROM order_items i JOIN orders o ON o.id=i.order_id
  WHERE i.id=? AND o.payment_mode='cod' AND i.state='completed' AND i.fulfillment='delivered' AND i.return_state='requested'`;
const returnTransportMoves = {
  pickup_scheduled:['pickup_approved','pickup_failed'],
  pickup_failed:['pickup_scheduled'],
  picked_up:['pickup_scheduled'],
  in_transit:['picked_up']
};
const returnDetails = `i.return_quantity,i.return_restock_quantity,CASE WHEN i.return_state='requested' AND ${returnReceived} THEN 'received'
  WHEN i.return_state='requested' AND ${returnPickup} THEN COALESCE(${returnTransportState},'pickup_approved') ELSE i.return_state END AS return_progress,
  ${latestReturnTransport('tracking')} AS return_tracking,
  COALESCE(${latestReturnTransport('revision')},0) AS return_transport_revision,
  (SELECT a.note FROM marketplace_audit a WHERE a.target=i.id AND a.kind='order' AND a.decision='return_requested'
    ORDER BY a.created_at DESC LIMIT 1) AS return_reason,
  ${buyerPaysReturn} AS buyer_pays_return,
  CASE WHEN ${buyerPaysReturn} THEN ${recordedFee} END AS buyer_return_fee,
  CASE WHEN NOT ${buyerPaysReturn} THEN ${recordedFee} END AS return_delivery_fee`;
const scopedOrderColumns = `i.id,i.order_id,i.product_id,i.seller_id,i.name_en,i.name_ar,i.quantity,i.state,
  i.unit_price,i.commission_bps,i.variant_id,i.variant_label,i.variant_attributes,i.fulfillment,i.return_state,i.delivery_fee,i.tracking,
  i.refund_amount,i.refund_recorded_at,${returnDetails},${purchasedPhotoColumns}`;
const cancellationTicket = "EXISTS (SELECT 1 FROM marketplace_audit a WHERE a.id='cancellation:' || i.id)";
const verifiedPurchase = `EXISTS (SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id
  WHERE o.buyer_id=? AND i.product_id=p.id AND i.state='completed' AND (o.payment_mode IS NULL OR o.payment_mode IN ('request','cod')))`;
const searchFields = ['p.name_en','p.name_ar','p.description_en','p.description_ar','s.name',
  "COALESCE((SELECT c.name_en || ' ' || c.name_ar FROM catalog_categories c WHERE c.key=p.category),'')"];
const searchable = db => [...'أإآىـًٌٍَُِّْ'].reduce((sql,char)=>
  `REPLACE(${sql},'${char}','${'أإآ'.includes(char)?'ا':char==='ى'?'ي':''}')`,`LOWER(${[...searchFields,...['material','material_en'].map(key=>`COALESCE(${recommendationFact(db,key)},'')`)].join(" || ' ' || ")})`);
// Reserved stock owner only. No authentication identity, registration or contract.
const houseId='momty:owned';
function bilingualListingSql(db) {
  const letter=(field,range)=>db.dialect==='postgres'?`${field} ~ '[${range}]'`:`${field} GLOB '*[${range}]*'`;
  return ['name_ar','description_ar'].map(field=>letter('p.'+field,'ء-ي')).concat(
    ['name_en','description_en'].map(field=>letter('p.'+field,'A-Za-z'))).map(test=>'('+test+')').join(' AND ');
}
function visible(db) {
  const ready = db.dialect === 'postgres'
    ? `CASE WHEN p.facts IS JSON OBJECT THEN
        CASE WHEN jsonb_typeof((p.facts::jsonb)->'photos')='array'
          THEN jsonb_array_length((p.facts::jsonb)->'photos') BETWEEN ${MIN_LISTING_PHOTOS} AND ${MAX_LISTING_PHOTOS} ELSE false END
        AND COALESCE(NULLIF(BTRIM((p.facts::jsonb)->>'material'),''),'')<>''
        AND COALESCE(NULLIF(BTRIM((p.facts::jsonb)->>'size'),''),'')<>''
        AND COALESCE(NULLIF(BTRIM((p.facts::jsonb)->>'care'),''),'')<>''
        AND CASE WHEN COALESCE((p.facts::jsonb)->>'age_months','') ~ '^(0|[1-9][0-9]{0,2})$'
          THEN ((p.facts::jsonb)->>'age_months')::integer BETWEEN 0 AND 144 ELSE false END
      ELSE false END`
    : `CASE WHEN json_valid(p.facts) THEN
        COALESCE(json_array_length(json_extract(p.facts,'$.photos')),0) BETWEEN ${MIN_LISTING_PHOTOS} AND ${MAX_LISTING_PHOTOS}
        AND length(trim(COALESCE(json_extract(p.facts,'$.material'),'')))>0
        AND length(trim(COALESCE(json_extract(p.facts,'$.size'),'')))>0
        AND length(trim(COALESCE(json_extract(p.facts,'$.care'),'')))>0
        AND json_type(p.facts,'$.age_months')='integer'
        AND CAST(json_extract(p.facts,'$.age_months') AS INTEGER) BETWEEN 0 AND 144
      ELSE 0 END`;
  return `EXISTS (SELECT 1 FROM catalog_categories c WHERE c.key=p.category AND c.active=1) AND p.archived=0 AND p.paused=0 AND p.state='active' AND p.review_state='approved' AND s.state='approved'
    AND (s.id='${houseId}' OR EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL))
    AND (${ready}) AND (${bilingualListingSql(db)})`;
}
// Authoritative product recommendations. Scan narrow, visible category rows in
// bounded batches and load full cards only for the final four.
function recommendationFact(db,key) {
  return db.dialect==='postgres'
    ? `CASE WHEN p.facts IS JSON OBJECT THEN (p.facts::jsonb)->>'${key}' END`
    : `CASE WHEN json_valid(p.facts) THEN json_extract(p.facts,'$.${key}') END`;
}
// Editorial pairings, independent of customer history. Prefer variety and one shipment.
const pairings={
  maternity:['feeding','newborn','clothing'],feeding:['clothing','maternity','newborn'],
  newborn:['nursery','bath','diapering','clothing'],bath:['clothing','diapering','newborn'],
  diapering:['bath','clothing','travel'],clothing:['bath','newborn','feeding'],
  nursery:['newborn','toys','clothing'],toys:['nursery','travel','clothing'],
  safety:['nursery','travel'],travel:['car_seats','diapering','toys'],car_seats:['travel','toys']
};
const bundleEligible=`p.currency='SYP' AND p.stock>0
  AND NOT EXISTS(SELECT 1 FROM product_variants v WHERE v.product_id=p.id)
  `;
const features=db=>statement(db,'SELECT bundles,show_similar AS "similar",complements FROM shopping_features WHERE id=1').first();
const campaignEligible=db=>`(SELECT COUNT(*) FROM products p JOIN sellers s ON s.id=p.seller_id
  WHERE p.id IN (b.first_id,b.second_id) AND p.seller_id=b.seller_id AND ${visible(db)} AND ${bundleEligible}
  AND p.price=CASE WHEN p.id=b.first_id THEN b.first_base ELSE b.second_base END
  AND p.stock>COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE h.id<>b.id AND p.id IN (h.first_id,h.second_id)),0))=2`;
async function bundleRoute(db,method,data,user,admin){
  if(method==='GET'){
    const offers=await rows(db,`SELECT b.*,a.stock-COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE h.id<>b.id AND a.id IN (h.first_id,h.second_id)),0) AS first_stock,z.stock-COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE h.id<>b.id AND z.id IN (h.first_id,h.second_id)),0) AS second_stock,s.name AS seller,a.name_ar AS first_ar,a.name_en AS first_en,
      z.name_ar AS second_ar,z.name_en AS second_en,
      ${cardPhoto.replaceAll('p.','a.').replace('AS photo','AS first_photo')},
      ${cardPhoto.replaceAll('p.','z.').replace('AS photo','AS second_photo')},
      CASE WHEN ${liveBundle} AND ${campaignEligible(db)} THEN 1 ELSE 0 END AS can_join
      FROM shop_bundles b JOIN sellers s ON s.id=b.seller_id JOIN products a ON a.id=b.first_id JOIN products z ON z.id=b.second_id
      ${admin?'':'WHERE b.seller_id=?'} ORDER BY b.remaining DESC,b.id`,...admin?[]:[user.id]);
    const eligible=admin?[]:await rows(db,`SELECT p.id,p.name_en,p.name_ar,p.price,${cardPhoto},${freeStock} AS stock FROM products p JOIN sellers s ON s.id=p.seller_id
      WHERE p.seller_id=? AND ${visible(db)} AND ${bundleEligible} AND ${freeStock}>0 ORDER BY p.name_en`,user.id);
    return json({offers,eligible,settings:await features(db)});
  }
  if(method==='PATCH'){
    const value=integer(data.value,0,1);
    if(data.feature){
      if(!admin)fail(403,'forbidden');
      if(!['bundles','similar','complements'].includes(data.feature))fail(400,'invalid_fields');
      await statement(db,'UPDATE shopping_features SET '+(data.feature==='similar'?'show_similar':data.feature)+'=? WHERE id=1',value).run();
    }else{
      if(!uuid.test(data.id))fail(400,'invalid_fields');
      const result=await statement(db,admin?'UPDATE shop_bundles SET blocked=? WHERE id=?':
        'UPDATE shop_bundles SET enabled=? WHERE id=? AND seller_id=? AND blocked=0',value,data.id,...admin?[]:[user.id]).run();
      if(!result.meta.changes)fail(403,'forbidden');
    }
    return json({ok:true});
  }
  if(method!=='POST'||admin)fail(403,'forbidden');
  if(!(await features(db)).bundles)fail(403,'forbidden');
  const {first,second}=data;
  if(!uuid.test(first)||!uuid.test(second)||first===second)fail(400,'invalid_fields');

  const pair=await rows(db,`SELECT p.id,p.price,${freeStock} AS stock FROM products p JOIN sellers s ON s.id=p.seller_id
    WHERE p.seller_id=? AND p.id IN (?,?) AND ${visible(db)} AND ${bundleEligible}`,user.id,first,second);
  if(pair.length!==2)fail(409,'product_unavailable');
  const max=Math.min(...pair.map(p=>p.stock));
  const limit=integer(data.all===true?max:data.limit,1,max);
  const [a,b]=[first,second].map(id=>pair.find(p=>p.id===id).price);
  const net=integer(data.syp,2,Math.floor((a+b-1)/100))*100;
  const left=Math.max(1,Math.min(a,net-1,Math.round(net*a/(a+b)/100)*100));
  if(net-left>b)fail(400,'invalid_fields');
  const id=crypto.randomUUID();
  await statement(db,`INSERT INTO shop_bundles(id,seller_id,first_id,second_id,first_base,second_base,first_net,second_net,quantity_limit,remaining,exclusive_stock)
    VALUES(?,?,?,?,?,?,?,?,?,?,?)`,id,user.id,first,second,a,b,left,net-left,limit,limit,Number(data.reserve===true)).run();
  return json({id},201);
}
const liveBundle='b.enabled=1 AND b.blocked=0 AND b.remaining>0 AND (SELECT bundles FROM shopping_features WHERE id=1)=1';
async function publicBundles(db,id){
  const result=await rows(db,`SELECT b.id AS offer_id,b.first_id,b.first_net+b.second_net AS regular,b.effective_first,b.effective_second,b.title,b.ends_at,b.remaining,
      p.stock-COALESCE((SELECT SUM(h.remaining) FROM bundle_holds h WHERE p.id IN (h.first_id,h.second_id) AND h.id<>b.id),0) AS usable,${cardColumns}
    FROM priced_bundles b JOIN products p ON p.id IN (b.first_id,b.second_id) AND p.seller_id=b.seller_id
    JOIN sellers s ON s.id=p.seller_id
    WHERE ? IN (b.first_id,b.second_id) AND ${liveBundle} AND ${visible(db)} AND ${bundleEligible}
    AND p.price=CASE WHEN p.id=b.first_id THEN b.first_base ELSE b.second_base END
    ORDER BY b.remaining DESC,b.id`,id);
  const groups=new Map();
  for(const {offer_id,first_id,regular,effective_first,effective_second,title,ends_at,remaining,usable,...card} of result){
    if(!groups.has(offer_id))groups.set(offer_id,{id:offer_id,remaining,regular,title,ends_at,items:[]});
    groups.get(offer_id).remaining=Math.min(groups.get(offer_id).remaining,usable);
    groups.get(offer_id).items.push({...card,net:card.id===first_id?effective_first:effective_second});
  }
  return [...groups.values()].filter(g=>g.remaining>0&&g.items.length===2&&g.items.reduce((n,i)=>n+i.price-i.net,0)>0).slice(0,4);
}
async function checkBundles(db,items){
  const ids=[...new Set(items.map(i=>i.bundle).filter(Boolean))];
  if(!ids.length)return;
  const offers=await rows(db,`SELECT b.* FROM priced_bundles b WHERE ${liveBundle} AND b.id IN (${ids.map(()=>'?')})`,...ids);
  for(const id of ids){
    const pair=items.filter(i=>i.bundle===id),offer=offers.find(o=>o.id===id);
    if(!offer||pair.length!==2||pair[0].quantity>offer.remaining||pair[0].quantity!==pair[1].quantity)fail(409,'quote_changed');
    if(pair.reduce((n,i)=>n+i.product.price-i.price,0)<=0)fail(409,'quote_changed');
    for(const side of ['first','second']){
      const line=pair.find(i=>i.id===offer[side+'_id']);
      if(!line||line.variant||line.product.seller_id!==offer.seller_id||
        line.product.catalog_price!==offer[side+'_base']||line.price!==offer['effective_'+side])fail(409,'quote_changed');
      line.product.bundle=id;
      line.product.campaign_id=offer.campaign_id;
      line.product.commission_bps=offer.commission_bps;
    }
  }
}

async function productSuggestions(db,source,similar,scope,storefront){
  // Count each buyer once per pair, even with repeat orders or multiple variants.
  // Return public cards only. No buyer identifiers or purchase counts leave the query.
  const delivered=alias=>`${alias}.state='completed' AND ${alias}.fulfillment='delivered' AND ${alias}.return_state IS NULL`;
  const together=storefront?[]:await rows(db,`WITH pairs AS (
    SELECT b.product_id,COUNT(DISTINCT o.buyer_id) AS buyers
    FROM order_items a JOIN orders o ON o.id=a.order_id
    JOIN order_items b ON b.order_id=a.order_id AND b.product_id<>a.product_id
    WHERE a.product_id=? AND o.payment_mode='cod' AND o.currency='SYP'
      AND ${delivered('a')} AND ${delivered('b')}
    GROUP BY b.product_id HAVING COUNT(DISTINCT o.buyer_id)>=3
  )
  SELECT ${cardColumns} FROM pairs JOIN products p ON p.id=pairs.product_id JOIN sellers s ON s.id=p.seller_id
  WHERE ${visible(db)} AND p.currency='SYP' AND ${publicStock}>0
  ORDER BY pairs.buyers DESC,p.id LIMIT 4`,source.id);
  similar=similar.filter(card=>!together.some(p=>p.id===card.id));
  const settings=await features(db);
  const bundles=settings.bundles?await publicBundles(db,source.id):[];
  if(!settings.similar)similar=[];
  const preferred=Object.hasOwn(pairings,source.category)?pairings[source.category]:[];
  const bundled=bundles.flatMap(b=>b.items.map(i=>i.id));
  similar=similar.filter(p=>!bundled.includes(p.id));
  if(!settings.complements)return {similar,together,bundles,complements:[],discover:[]};
  const excluded=[source.id,...similar.map(item=>item.id),...together.map(item=>item.id),...bundled];
  const priority=preferred.length?'CASE p.category '+preferred.map((_,i)=>'WHEN ? THEN '+i).join(' ')+' ELSE 20 END':'20';
  const picks=await rows(db,`WITH candidates AS (
    SELECT p.id,p.category,${priority} AS priority,
      ROW_NUMBER() OVER (PARTITION BY p.category ORDER BY CASE WHEN p.seller_id=? THEN 0 ELSE 1 END,
        CASE WHEN ${recommendationFact(db,'age_months')}=? THEN 0 ELSE 1 END,p.created_at DESC,p.id) AS position_in_category
    ${scope} AND p.currency='SYP' AND ${publicStock}>0 AND p.id NOT IN (${excluded.map(()=>'?').join(',')})
  ), chosen AS (
    SELECT * FROM candidates ORDER BY CASE WHEN priority<20 THEN 0 ELSE 1 END,position_in_category,priority,id LIMIT 4
  )
  SELECT ${cardColumns},c.priority FROM chosen c JOIN products p ON p.id=c.id JOIN sellers s ON s.id=p.seller_id
  ORDER BY c.position_in_category,c.priority,c.id`,...preferred,source.seller_id,source.age_months,...excluded);
  const paired=picks.filter(item=>item.priority<20);
  const strip=({priority,...card})=>card;
  return {similar,together,bundles,complements:paired.map(strip),discover:paired.length||together.length?[]:picks.map(strip)};
}
async function productRecommendations(db,id,includeSuggestions=false) {
  const columns=`p.id,p.name_en,p.name_ar,p.category,p.seller_id,p.currency,${offerPrice} AS price,${recommendationFact(db,'age_months')} AS age_months,${recommendationFact(db,'brand')} AS brand,${recommendationFact(db,'material')} AS material,${recommendationFact(db,'material_en')} AS material_en`;
  const scope=`FROM products p JOIN sellers s ON s.id=p.seller_id WHERE ${visible(db)}`;
  const source=await statement(db,`SELECT ${columns} ${scope} AND p.id=?`,id).first();
  if(!source)return null;
  const profile=recommendationProfile(source);
  const finish=async similar=>includeSuggestions?productSuggestions(db,source,similar,scope,includeSuggestions==='storefront'):
    (await features(db)).similar?similar:[];
  if(!profile.terms.length)return finish([]);
  const rank=(a,b)=>Number(b.materialMatch)-Number(a.materialMatch)||
    (a.materialMatch&&b.materialMatch?Number(b.differentShop)-Number(a.differentShop):0)||Number(b.reason==='matching_title')-Number(a.reason==='matching_title')||
    Number(b.ageMatch)-Number(a.ageMatch)||Number(b.differentBrand)-Number(a.differentBrand)||
    Number(b.differentShop)-Number(a.differentShop)||a.priceDifference-b.priceDifference||a.id.localeCompare(b.id);
  let ranked=[],cursor='';
  for(;;){
    const candidates=await rows(db,`SELECT ${columns} ${scope} AND p.id>? AND p.id<>? AND p.category=? AND p.currency='SYP'
      AND ${publicStock}>0 ORDER BY p.id LIMIT 160`,cursor,source.id,source.category);
    for(const candidate of candidates){
      const reason=recommendationMatch(source,candidate);
      if(!reason)continue;
      const sourceBrand=normalizeSearch(source.brand||''),brand=normalizeSearch(candidate.brand||'');
      const ageMatch=String(source.age_months)===String(candidate.age_months);
      const priceDifference=source.currency==='SYP'?Math.abs(Number(candidate.price)-Number(source.price)):0;
      ranked.push({id:candidate.id,reason,ageMatch,materialMatch:recommendationMaterialMatch(source,candidate),differentBrand:Boolean(sourceBrand&&brand&&sourceBrand!==brand),
        differentShop:source.seller_id!==candidate.seller_id,priceDifference});
    }
    ranked.sort(rank);ranked=ranked.slice(0,4);
    if(candidates.length<160)break;
    cursor=candidates[candidates.length-1].id;
  }
  if(!ranked.length)return finish([]);
  const cards=await rows(db,`SELECT ${cardColumns},${recommendationFact(db,'age_months')} AS age_months,
    ${recommendationFact(db,'brand')} AS brand,${recommendationFact(db,'material')} AS material,${recommendationFact(db,'material_en')} AS material_en ${scope} AND p.currency='SYP' AND ${publicStock}>0 AND p.id IN (${ranked.map(()=>'?').join(',')})`,...ranked.map(item=>item.id));
  const indexed=new Map(cards.map(card=>[card.id,card]));
  return finish(ranked.flatMap(item=>{const card=indexed.get(item.id);const reason=card&&recommendationMatch(source,card);return reason?[{...card,recommendation_reason:reason,material_match:recommendationMaterialMatch(source,card)}]:[];}));
}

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

function legacyIdentity(request, env) {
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

function imageUrl(value) {
  const photo = text(value,10,220000);
  const uploaded = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo);
  if (!uploaded && photo.length>900) fail(400,'invalid_fields');
  let url;
  try { url = new URL(photo); } catch { fail(400, 'invalid_fields'); }
  if (!uploaded && (url.protocol !== 'https:' || url.username || url.password)) fail(400, 'invalid_fields');
  return url.href;
}

async function listingPhotos(values, minimum=MIN_LISTING_PHOTOS) {
  if (!Array.isArray(values) || values.length < minimum || values.length > MAX_LISTING_PHOTOS) fail(400,'listing_photo_count');
  const photos = values.map(imageUrl);
  if (new Set(photos).size !== photos.length) fail(400,'listing_photo_count');
  for (const photo of photos) {
    if (!photo.startsWith('data:')) continue;
    const { default: sharp } = await import('sharp');
    const bytes = Buffer.from(photo.slice(photo.indexOf(',') + 1), 'base64');
    try {
      const image = sharp(bytes, { limitInputPixels: 25000000, failOn: 'warning' });
      const { format } = await image.metadata();
      if (!photo.startsWith('data:image/' + format + ';')) fail(400, 'photo_invalid');
      // Metadata can survive a truncated file. Decode the pixels before saving.
      await image.stats();
    } catch {
      fail(400, 'photo_invalid');
    }
  }
  return photos;
}

const savedPhotos = facts => JSON.parse(facts || '{}').photos;
function variantIdentity(data, previous) {
  if (data.attributes===undefined) {
    if (!previous?.attributes) return [text(data.label,1,80),null];
    if (data.label!==undefined && data.label!==previous.label) fail(400,'option_attributes_required');
    return [previous.label,previous.attributes];
  }
  const input=data.attributes;
  if (!input || typeof input!=='object' || Array.isArray(input)) fail(400,'invalid_fields');
  const attributes={};
  for (const key of ['size_ar','size_en','color_ar','color_en']) {
    const value=input[key]===undefined?'':text(input[key],0,40);
    if (value.includes('|')) fail(400,'invalid_fields');
    if (value) attributes[key]=value;
  }
  const ar=[attributes.size_ar||attributes.size_en,attributes.color_ar||attributes.color_en].filter(Boolean).join(' · ');
  const en=[attributes.size_en||attributes.size_ar,attributes.color_en||attributes.color_ar].filter(Boolean).join(' · ');
  if (!ar) fail(400,'option_attributes_required');
  return [ar===en?ar:ar+' | '+en,JSON.stringify(attributes)];
}

const variantPhotoKey = (photos,index) => index==null ? null : digest(photos[integer(index,0,photos.length-1)]);
async function galleryPhotoIndex(facts,key) {
  if (!key) return -1;
  const photos=savedPhotos(facts)??[];
  return (await Promise.all(photos.map(digest))).indexOf(key);
}
async function variantsWithPhotos(products,variants) {
  const byId=new Map(products.map(product=>[product.id,product.facts]));
  const keysByProduct=new Map();
  return Promise.all(variants.map(async ({photo_key,attributes,...variant})=>{
    if (attributes) variant.attributes=attributes;
    const id=variant.product_id??products[0]?.id;
    if (!photo_key || !byId.has(id)) return variant;
    if (!keysByProduct.has(id)) keysByProduct.set(id,Promise.all((savedPhotos(byId.get(id))??[]).map(digest)));
    const index=(await keysByProduct.get(id)).indexOf(photo_key);
    return index>=0?{...variant,photo_index:index}:variant;
  }));
}
async function selectedListingPhoto(cover,facts,key) {
  const index=await galleryPhotoIndex(facts,key);
  return index<0 ? cover : savedPhotos(facts)[index];
}

function requireListingFacts(facts, descriptions) {
  let parsed;
  try { parsed = typeof facts === 'string' ? JSON.parse(facts || '{}') : facts; }
  catch { fail(409,'listing_facts_required'); }
  const normalized={...(parsed || {}),material:String(parsed?.material||'').trim(),size:String(parsed?.size||'').trim(),care:String(parsed?.care||'').trim()};
  if (listingReview(normalized, descriptions || '').missing.length) fail(409,'listing_facts_required');
}
const pendingReview = "state='draft',review_state='pending',review_revision=review_revision+1,review_note=''";

async function videoStorageReady(db) {
  const sql=db.dialect==='postgres'
    ? "SELECT to_regclass('product_videos') IS NOT NULL AS ready"
    : "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='product_videos') AS ready";
  return Boolean((await statement(db,sql).first()).ready);
}

async function listingVideo(db,data,previous) {
  if (data.video===null) return;
  if (data.video===undefined) return previous;
  if (!await videoStorageReady(db)) fail(503,'video_unavailable');
  const {position,content}=data.video||{};
  if (!['first','last'].includes(position)) fail(400,'video_invalid');
  if (!content && previous) return {...previous,position};
  if (typeof content!=='string'||!content.length||content.length>3000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(content)) fail(400,'video_invalid');
  const {Input,MP4,BufferSource,EncodedPacketSink}=await import('mediabunny');
  const input=new Input({formats:[MP4],source:new BufferSource(Buffer.from(content,'base64'))});
  let duration=0;
  try {
    const track=await input.getPrimaryVideoTrack();
    if (!track || await track.getCodec()!=='avc' || (await input.getTracks()).length>2) throw Error();
    if ((await input.getVideoTracks()).length!==1) throw Error();
    const audio=await input.getPrimaryAudioTrack();
    if (audio && await audio.getCodec()!=='aac') throw Error();
    duration=Math.max(await input.computeDuration(),await input.getDurationFromMetadata()||0);
    const sink=new EncodedPacketSink(track);
    const first=await sink.getFirstPacket({verifyKeyPackets:true});
    if (!first || first.type!=='key' || !(duration>0 && Number.isFinite(duration))) throw Error();
  } catch { fail(400,'video_invalid'); }
  finally { input.dispose(); }
  if(duration>30.000001)fail(400,'video_long');
  return {token:crypto.randomUUID(),position,seconds:Math.ceil(duration-0.000001)};
}

// Guard the second write with the exact post-edit facts so a stale PATCH cannot replace media.
function videoWrites(db,id,facts,data,previous) {
  const video=JSON.parse(facts).video;
  if(data.video?.content) return [statement(db,`INSERT INTO product_videos(product_id,token,content)
    SELECT id,?,? FROM products WHERE id=? AND facts=?
    ON CONFLICT(product_id) DO UPDATE SET token=excluded.token,content=excluded.content`,video.token,data.video.content,id,facts)];
  if(previous && !video) return [statement(db,`DELETE FROM product_videos WHERE product_id=? AND token=?
    AND EXISTS(SELECT 1 FROM products WHERE id=? AND facts=?)`,id,previous.token,id,facts)];
  return [];
}

async function serveClip(db,request,env,token) {
  if (!await videoStorageReady(db)) fail(404,'not_found');
  const row=await statement(db,`SELECT p.seller_id,CASE WHEN ${visible(db)} THEN 1 ELSE 0 END AS published
    FROM product_videos v JOIN products p ON p.id=v.product_id JOIN sellers s ON s.id=p.seller_id WHERE v.token=?`,token).first();
  if (!row) fail(404,'not_found');
  if (!row.published) {
    const viewer=await accountIdentity(request,env)??(env.MOMTY_REQUIRE_NATIVE_AUTH==='1'?null:legacyIdentity(request,env));
    if(!viewer?.admin && (!viewer||viewer.id!==row.seller_id||viewer.id===houseId))fail(404,'not_found');
  }
  const clip=await statement(db,'SELECT content FROM product_videos WHERE token=?',token).first();
  if(!clip)fail(404,'not_found');
  return videoResponse(request,clip.content);
}
function videoResponse(request,content){
  const bytes=Buffer.from(content,'base64'), size=bytes.length;
  const headers={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'};
  const range=request.headers.get('range');
  if(!range)return new Response(bytes,{headers});
  const parts=/^bytes=(\d*)-(\d*)$/.exec(range);
  const start=parts?.[1]?Number(parts[1]):Math.max(0,size-Number(parts?.[2]));
  const end=parts?.[1]&&parts[2]?Math.min(size-1,Number(parts[2])):size-1;
  if(!parts || !(parts[1] || parts[2]) || !(start<=end))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  return new Response(bytes.subarray(start,end+1),{status:206,headers});
}

async function productFields(db,data,previous,previousBrand) {
  if (placeholderListing(data)) fail(400,'listing_placeholder');
  const photos = await listingPhotos(data.photos);
  if (!await isActiveCategory(db,data.category)) fail(400, 'invalid_fields');
  return [
    text(data.name_en, 2, 120), text(data.name_ar, 2, 120),
    text(data.description_en, 10, 2400), text(data.description_ar, 10, 2400),
    data.category, photos[0], integer(data.price, 1, 1000000000), integer(data.stock, 0, 100000), sellerFacts({...data,brand:data.brand===undefined?previousBrand:data.brand},photos,await listingVideo(db,data,previous))
  ];
}

function deliveryAddress(data) {
  if (!data || !syria.some(([key]) => key === data.governorate)) fail(400,'invalid_fields');
  const phone = text(data.phone,9,20).replace(/[\s-]/g,'');
  if (!/^(?:\+963|0)\d{8,10}$/.test(phone)) fail(400,'invalid_fields');
  const name=data.name?text(data.name,2,120):undefined;
  return { governorate:data.governorate, city:text(data.city,2,100), address:text(data.address,5,250), phone,
    ...(name?{name}:{}),...(data.notes?.trim?.()?{notes:text(data.notes,0,300)}:{}) };
}

async function shopFields(db,data, seller) {
  if (!data.contact && !data.categories) return [seller?.seller_contact||'{}',seller?.shop_categories||''];
  const contact=deliveryAddress(data.contact);
  if (data.contact.pickup) contact.pickup=text(data.contact.pickup,5,250);
  if (!Array.isArray(data.categories)||!data.categories.length||data.categories.length>100||!(await Promise.all(data.categories.map(c=>isActiveCategory(db,c)))).every(Boolean)) fail(400,'invalid_fields');
  return [JSON.stringify(contact),[...new Set(data.categories)].join(',')];
}
async function shopImage(value) {
  if (!value) return '';
  if (typeof value!=='string'||!value.startsWith('data:image/')) fail(400,'photo_invalid');
  await listingPhotos([value],1);
  return value;
}

function sellerFacts(data,photos,video) {
  const optional = (key,max) => data[key] ? text(data[key],1,max) : '';
  const age = data.age_months === '' || data.age_months === undefined ? null : integer(Number(data.age_months),0,144);
  return JSON.stringify({age_months:age,material:optional('material',120),size:optional('size',100),care:optional('care',240),material_en:optional('material_en',120),size_en:optional('size_en',100),care_en:optional('care_en',240),brand:optional('brand',100),photos,video});
}

const deliveryOperations=env=>env.MOMTY_DELIVERY_OPERATIONS==='1'||env.MOMTY_CHECKOUT_MODE==='cod';
async function sellerLink(db,id) {
  const row=await statement(db,`SELECT ${linkProjection} ${linkJoin} WHERE s.id=?`,id).first();
  return row?linkView(row):null;
}
async function deliveryLinkRoute(db,method,data,user,path,request) {
  if(path==='/api/admin/delivery-accounts'&&method==='GET'){
    const query=new URL(request.url).searchParams, page=integer(Number(query.get('page')||1),1,1000);
    const found=await rows(db,`SELECT ${linkProjection} ${linkJoin} ORDER BY CASE WHEN s.state='approved' THEN 0 ELSE 1 END,s.name,s.id LIMIT 51 OFFSET ?`,(page-1)*50);
    const accounts=await Promise.all(found.slice(0,50).map(linkView));
    return json({accounts:accounts.map(({hash,...account})=>account),has_next:found.length>50});
  }
  const match=path.match(/^\/api\/admin\/delivery-accounts\/([^/]+)$/);
  if(!match||method!=='PATCH') fail(405,'method_not_allowed');
  const id=decodeURIComponent(match[1]), link=await sellerLink(db,id);
  if(!link) fail(404,'not_found');
  if(!link.eligible) fail(409,'delivery_account_ineligible');
  if(integer(data.revision,0,2147483647)!==link.revision) fail(409,'delivery_account_changed');
  const next=data.state;
  if(!linkTransitions[link.state]?.includes(next)) fail(409,'delivery_account_changed');
  const note=text(data.note,5,300);
  if(data.confirmed!==true) fail(400,'invalid_fields');
  let sender=link.sender_id,activation=null;
  if(next==='verified'){
    sender=text(data.sender_id,1,20);
    if(!/^[1-9]\d{0,19}$/.test(sender)) fail(400,'invalid_fields');
    const duplicate=await statement(db,'SELECT 1 AS found FROM seller_delivery_links WHERE sender_id=? AND seller_id<>?',sender,id).first();
    if(duplicate) fail(409,'delivery_account_duplicate');
    // Staff must have actual external evidence, not just a successful API test
    // or sender reference. Bind it to the exact structured pickup snapshot.
    if(data.provider_pickup_active!==true)fail(400,'pickup_activation_required');
    const reference=text(data.provider_reference,3,120);
    const pickup=link.pickup;
    if(!pickup||!joudDestination(pickup.governorate,pickup.city)||typeof pickup.address!=='string'||pickup.address.trim().length<5||
      (pickup.alternate&&pickup.alternate.trim()!==pickup.address.trim()))fail(409,'pickup_address_unverified');
    activation={providerPickupActive:true,reference,senderId:sender,scope:link.hash,revision:link.revision+1,
      district:joudDestination(pickup.governorate,pickup.city).area,governorate:pickup.governorate};
  }
  const operation=crypto.randomUUID();
  const write=statement(db,`INSERT INTO seller_delivery_links(seller_id,state,sender_id,scope_hash,revision,operation_id,updated_by)
    SELECT s.id,?,?,?,?,?,? FROM sellers s WHERE s.id=? AND s.state='approved'
      AND EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL)
    ON CONFLICT(seller_id) DO UPDATE SET state=excluded.state,sender_id=excluded.sender_id,scope_hash=excluded.scope_hash,
      revision=excluded.revision,operation_id=excluded.operation_id,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP
      WHERE seller_delivery_links.revision=?`,next,sender,link.hash,link.revision+1,operation,user.email,id,link.revision);
  let results;
  try {
    const statements=[write,statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
      SELECT ?,?,seller_id,'seller_delivery_account',?,? FROM seller_delivery_links WHERE seller_id=? AND operation_id=?`,
      operation,user.email,next,note,id,operation)];
    if(activation) statements.push(statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
      SELECT ?,?,seller_id,'seller_delivery_pickup_activation','provider_confirmed',? FROM seller_delivery_links
      WHERE seller_id=? AND operation_id=?`,'seller-delivery-pickup:'+id+':'+activation.revision,user.email,JSON.stringify(activation),id,operation));
    results=await db.batch(statements);
  } catch(error) {
    if(error.code==='23505'||String(error.message).includes('UNIQUE constraint failed')) fail(409,'delivery_account_duplicate');
    throw error;
  }
  if(!results[0].meta.changes) fail(409,'delivery_account_changed');
  const {hash,...view}=await sellerLink(db,id);
  return json(view);
}
const deliveryRateColumns=new Map([['Damascus','delivery_damascus_syp'],['Rif Dimashq','delivery_rif_dimashq_syp']]);

// Live bookings are blocked until the verified carrier adapter is wired in.
// The isolated pilot continues to use its simulated carrier.
function supportContact(env) {
  const email=String(env.MOMTY_SUPPORT_EMAIL||'').trim();
  const phone=String(env.MOMTY_SUPPORT_WHATSAPP||'').trim();
  return {
    email:email.length<=254 && /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)?email:null,
    whatsapp:/^\+[1-9]\d{7,14}$/.test(phone)?phone:null
  };
}
// Historical simulations must never contribute to production reconciliation.
const remittedCash = 'COALESCE((SELECT SUM(r.amount) FROM carrier_remittances r WHERE r.shipment_id=sh.id),0)';
const recordedPayouts = 'COALESCE((SELECT SUM(p.amount) FROM seller_payout_receipts p WHERE p.shipment_id=sh.id),0)';
const financeScope = env => env.VERCEL_ENV==='production' ? " AND o.payment_mode<>'test'" : '';
// Explicit COD mode and a newly published manual price are both required.
const manualCOD=env=>manualZoneAdmin(env)&&env.MOMTY_CHECKOUT_MODE==='cod';
const manualZoneAdmin=env=>env.MOMTY_TEST_MODE===true || (env.VERCEL_ENV==='production' &&
  !env.MOMTY_DEMO_CARRIER && env.MOMTY_HOSTED_PILOT!=='1');
const districtKey=value=>normalizeSearch(value).replace(/\s+/g,' ');
function checkedZones(input){
  if(!Array.isArray(input)||input.length<3||input.length>100)fail(400,'invalid_fields');
  // Send only canonical bilingual labels to checkout, even after reassignment.
  const remaining=new Map(deliveryZones.slice(1,3).flatMap(z=>z.areas.map(a=>[a[0],a])));
  function takeTown(pair){
    const town=remaining.get(pair?.[0]);
    if(!town)fail(409,'zone_overlap');
    remaining.delete(town[0]);
    return town;
  }
  const covered=new Map();
  const zones=input.map((entry,index)=>{
    if(!entry||typeof entry.enabled!=='boolean')fail(400,'invalid_fields');
    const builtin=deliveryZones[index];
    const governorate=builtin?.governorate??entry.governorate;
    const province=syria.find(([key])=>key===governorate);
    if(!province)fail(400,'invalid_fields');
    let areas=entry.areas;
    if(builtin){
      if(!Array.isArray(areas))fail(400,'invalid_fields');
      if(index===0)areas=areas.length?builtin.areas:[]; // Preserve legacy city-wide rates.
      else {
        if(!areas.length)fail(400,'zone_empty');
        areas=areas.map(takeTown);
      }
    }
    if(!Array.isArray(areas)||areas.length>100)fail(400,'invalid_fields');
    const names=covered.get(governorate)||new Set();
    if(names.has('*')||(!areas.length&&names.size))fail(409,'zone_overlap');
    if(!areas.length)names.add('*');
    const districts=areas.map(pair=>{
      if(!Array.isArray(pair)||pair.length<2||pair.length>3)fail(400,'invalid_fields');
      const labels=pair.map(value=>text(value,2,80));
      for(const key of new Set(labels.map(districtKey))){
        if(!key||names.has(key))fail(409,'zone_overlap');
        names.add(key);
      }
      return labels;
    });
    covered.set(governorate,names);
    const price=entry.price===null?null:integer(entry.price,0,9999999);
    if(entry.enabled&&price===null)fail(400,'zone_price_required');
    return {governorate,ar:builtin?.ar??(areas.length?text(entry.ar,2,80):province[1]),
      en:builtin?.en??(areas.length?text(entry.en,2,80):province[0]),areas:districts,price,enabled:entry.enabled};
  });
  if(remaining.size)fail(400,'invalid_fields');
  return zones;
}
async function manualRates(db){
  const row=await statement(db,'SELECT delivery_zones,zones_revision,manual_damascus_syp,manual_rif_syp FROM marketplace_settings WHERE id=1').first();
  const preset=joudTariff.zones.map(z=>({price:z.rateSyp,areas:z.areas}));
  const legacy=row.manual_damascus_syp!=null||row.manual_rif_syp!=null;
  const zones=row.delivery_zones?JSON.parse(row.delivery_zones):preset.map((zone,i)=>{
    if(!legacy)return {...zone,enabled:false};
    const price=i===0?row.manual_damascus_syp:row.manual_rif_syp;
    return {price,enabled:price!=null,areas:i?zone.areas:[]};
  });
  return {revision:row.zones_revision,zones:checkedZones(zones),preset};
}
function regionPrice(zones,governorate,city){
  if(!syria.some(([key])=>key===governorate))fail(409,'outside_delivery_area');
  const key=typeof city==='string'?districtKey(city):'';
  const match=zones.find(z=>z.governorate===governorate&&z.enabled&&
    (!z.areas.length||z.areas.some(labels=>labels.some(label=>districtKey(label)===key))));
  return match?.price??null;
}
// Only an owner-controlled deployment setting can authorize live checkout.
// A rate edit in the admin panel is not authorization. No policy is fabricated.
function buyerPolicies(env) {
  if(env.MOMTY_TEST_MODE===true)return null;
  const version=String(env.MOMTY_POLICY_VERSION||'').trim();
  const validUrl=value=>{
    try { const u=new URL(value); return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&u.href.length<=500?u.href:null; }
    catch { return null; }
  };
  const terms=validUrl(env.MOMTY_TERMS_URL),privacy=validUrl(env.MOMTY_PRIVACY_URL);
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(version)||!terms||!privacy||terms===privacy)return null;
  return {version,terms,privacy,revision:JSON.stringify([version,terms,privacy])};
}
const ownerApproved=env=>env.MOMTY_LIVE_CHECKOUT_APPROVED==='1';
const checkoutPaused = env => env.MOMTY_TEST_MODE===true ? !env.activeRegions?.length : env.VERCEL_ENV === 'production' && !(manualCOD(env)&&env.activeRegions?.length&&ownerApproved(env)&&buyerPolicies(env)&&(supportContact(env).email||supportContact(env).whatsapp));
const deliveryPricingAvailable=()=>joudTariffState()==='current' && joudTariff.currencyDenomination==='new-syp' && joudTariff.effectiveDateConfirmed===true;
const shipmentTracking=env=>deliveryOperations(env)||checkoutPaused(env);

// Flat rates belong only to explicitly isolated simulations, not live commerce.
const legacyPilotRates=env=>env.VERCEL_ENV!=='production'&&(typeof env.MOMTY_DEMO_CARRIER==='function'||env.MOMTY_HOSTED_PILOT==='1');
function canonicalAddress(address) {
  const destination=joudDestination(address.governorate,address.city);
  return destination?{...address,city:destination.area}:address;
}
async function sharedJoudQuote(db,items,destination,at=Date.now()) {
  const vendors=new Map();
  let subtotal=0;
  const tariff={reference:joudTariff.reference,version:joudTariff.version,source:joudTariff.source,receivedOn:joudTariff.receivedOn,
    effectiveDateConfirmed:joudTariff.effectiveDateConfirmed,validityCapSource:joudTariff.validityCapSource,validThrough:joudTariff.validThrough,
    expiresAt:new Date(joudTariffExpiresAt()).toISOString(),status:joudTariffState(at)};
  for (const {product,quantity,price} of items) {
    subtotal+=quantity*price;
    if(vendors.has(product.seller_id))continue;
    const row=await statement(db,`SELECT ${linkProjection} ${linkJoin} WHERE s.id=?`,product.seller_id).first();
    let contact;
    try{contact=JSON.parse(row?.seller_contact||'{}');}catch{contact=null;}
    const estimate=joudEstimate(contact,destination,at);
    const origin=contact&&joudDestination(contact.governorate,contact.city);
    const link=row?await linkView(row):null;
    const verified=Boolean(estimate.delivery!==null&&origin&&link?.eligible&&
      ['verified','operational_approved'].includes(link.state)&&link.pickup_active&&link.sender_id&&row.seller_contact===product.seller_contact);
    const reason=estimate.reason||(verified?(link.state==='operational_approved'?null:'operation_approval_pending'):'pickup_verification_pending');
    vendors.set(product.seller_id,{seller:product.seller,delivery:estimate.delivery,reason,
      verified,zone:estimate.zone??null,origin:origin?{governorate:contact.governorate,area:origin.area}:null,
      row,link});
  }
  const routes=[...vendors.entries()].sort(([a],[b])=>a.localeCompare(b));
  const complete=routes.every(([,route])=>route.delivery!==null);
  const verified=complete&&routes.every(([,route])=>route.verified&&route.link.state==='operational_approved');
  const delivery=complete?routes.reduce((sum,[,route])=>sum+route.delivery,0):null;
  const publicShipments=[...vendors.values()].map(({seller,delivery,reason,verified,zone})=>({seller,delivery,reason,verified,zone}));
  // Deterministic review token: binds current tariff, canonical destination, seller
  // pickup verification revision, price and quantity, but exposes no private address/ID.
  const snapshot=verified?await digest(JSON.stringify([tariff.reference,tariff.version,tariff.expiresAt,destination.code,destination.area,
    routes.map(([id,r])=>[id,r.origin,r.link.hash,r.link.revision,r.delivery]),
    items.map(({id,variant,quantity,price})=>[id,variant,quantity,price]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))
  ])):null;
  return {subtotal,delivery,total:complete?subtotal+delivery:null,currency:'SYP',shipments:publicShipments,
    tariff,quoteId:snapshot,verified,checkoutAvailable:false,routes:vendors,destination};
}

// Like seller schedules, each change is an immutable staff decision. Fixed-width
// revision keys make concurrent saves conflict even within the same second.
const latestBasketRule="SELECT id FROM marketplace_audit WHERE kind='basket_minimum' AND target='marketplace' ORDER BY id DESC LIMIT 1";
const basketRevisionKey=revision=>'basket-minimum:'+String(revision).padStart(10,'0');

async function basketRule(db) {
  const row=await statement(db,`SELECT id,note FROM marketplace_audit WHERE id=(${latestBasketRule})`).first();
  if(!row)return {revision:0,minimumSyp:0};
  const revision=Number(row.id.split(':')[1]);
  const minimumSyp=Number(row.note);
  if(!Number.isSafeInteger(revision)||!Number.isSafeInteger(minimumSyp)||minimumSyp<0)fail(503,'service_unavailable');
  return {revision,minimumSyp};
}

async function manageBasketRule(db,method,user,data) {
  const rule=await basketRule(db);
  if(method==='GET')return json(rule);
  if(method!=='PATCH')fail(405,'method_not_allowed');
  const minimumSyp=integer(data.minimumSyp,0,1000000000);
  if(data.confirmed!==true)fail(400,'invalid_fields');
  if(integer(data.revision,0,9999999998)!==rule.revision)fail(409,'basket_rule_changed');
  if(minimumSyp===rule.minimumSyp)return json(rule);
  const revision=rule.revision+1;
  const result=await statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
    VALUES(?,?,'marketplace','basket_minimum',?,?) ON CONFLICT(id) DO NOTHING`,
    basketRevisionKey(revision),user.email,minimumSyp?'activated':'disabled',String(minimumSyp)).run();
  if(!result.meta.changes)fail(409,'basket_rule_changed');
  return json({revision,minimumSyp});
}

function basketProgress(products,minimumSyp) {
  const shops=new Map();
  for(const [index,{product,price,quantity}] of products.entries()) {
    if(!shops.has(product.seller_id))shops.set(product.seller_id,{seller:product.seller,lines:[],subtotal:0});
    const group=shops.get(product.seller_id);
    group.lines.push(index);
    group.subtotal+=price*quantity;
  }
  return [...shops.values()].map(group=>({...group,remaining:Math.max(0,minimumSyp*100-group.subtotal)}));
}

async function manualBasketEstimate(db,data){
  const dest=data.destination;
  const rate=regionPrice((await manualRates(db)).zones,dest?.governorate,dest?.area||dest?.city);
  if(rate==null)fail(409,'delivery_quote_unavailable');
  const items=await quoteProducts(db,data.items);
  const shipments=basketProgress(items,0).map(({seller,lines,subtotal})=>({seller,lines,subtotal,delivery:rate*100}));
  const subtotal=shipments.reduce((sum,shop)=>sum+shop.subtotal,0);
  const delivery=shipments.reduce((sum,shop)=>sum+shop.delivery,0);
  return {subtotal,delivery,total:subtotal+delivery,currency:'SYP',shipments};
}

async function previewBasket(db,request,env) {
  if(request.headers.get('origin')!==new URL(request.url).origin)fail(403,'forbidden');
  if(!request.headers.get('content-type')?.startsWith('application/json'))fail(415,'invalid_fields');
  const body=await request.text();
  if(body.length>8192)fail(413,'invalid_fields');
  let data;
  try { data=JSON.parse(body); } catch { fail(400,'invalid_fields'); }
  const {minimumSyp}=await basketRule(db);
  if(data?.destination&&manualCOD(env))return json(await manualBasketEstimate(db,data));
  if(!minimumSyp)return json({minimumSyp:0,shops:[]});
  const products=await quoteProducts(db,data?.items);
  return json({minimumSyp,shops:basketProgress(products,minimumSyp)});
}

async function orderQuote(db,env,data,capturePhoto=false) {
  if (checkoutPaused(env)) fail(409,'checkout_paused');
  const mode = ['test','cod'].includes(env.MOMTY_CHECKOUT_MODE) ? env.MOMTY_CHECKOUT_MODE : 'request';
  let address=deliveryAddress(data.address);
  if (mode==='test' && env.MOMTY_PILOT_GOVERNORATE && address.governorate!==env.MOMTY_PILOT_GOVERNORATE) fail(409,'outside_delivery_area');
  const vendors = new Map(), items = [];
  const products=await quoteProducts(db,data.items,capturePhoto);
  const rule=await basketRule(db);
  if(rule.minimumSyp && basketProgress(products,rule.minimumSyp).some(shop=>shop.remaining>0))fail(409,'basket_minimum');
  let rate=0,joud=null;
  if (mode==='cod') {
    if (!address.name) fail(400,'invalid_fields');
    if(manualCOD(env)){
      const amount=regionPrice(env.manualPrices,address.governorate,address.city);
      if(amount==null)fail(409,'delivery_quote_unavailable');
      rate=amount*100;
    } else if(legacyPilotRates(env)){
      const column=deliveryRateColumns.get(address.governorate);
      if (!column) fail(409,'outside_delivery_area');
      const saved=await statement(db,'SELECT '+column+' AS rate FROM marketplace_settings WHERE id=1').first();
      if (saved?.rate==null) fail(409,'delivery_quote_unavailable');
      rate=saved.rate*100;
    } else {
      address=canonicalAddress(address);
      const destination=joudDestination(address.governorate,address.city);
      joud=await sharedJoudQuote(db,products,destination);
      if(!joud.verified)fail(409,'delivery_quote_unavailable');
    }
  } else if (mode==='test' && /^\d{1,7}$/.test(env.MOMTY_PILOT_SHIPPING_SYP || '')) {
    rate=Number(env.MOMTY_PILOT_SHIPPING_SYP)*100;
  }
  let subtotal=0, delivery=0;
  for (const {product,id,variant,quantity,price} of products) {
    const deliveryFee=vendors.has(product.seller_id)?0:joud?joud.routes.get(product.seller_id).delivery:rate;
    if (!vendors.has(product.seller_id)) vendors.set(product.seller_id,{seller:product.seller,delivery:deliveryFee});
    subtotal+=price*quantity;
    delivery+=deliveryFee;
    items.push({product,id,variant,quantity,price,deliveryFee});
  }
  const fees=mode==='cod'?shipmentFees([...vendors].map(([seller_id,shipment])=>({seller_id,delivery_fee:shipment.delivery}))):undefined;
  return {mode,subtotal,delivery,total:subtotal+delivery,items,address,shipments:[...vendors.values()],fees,joud,basketRevision:rule.revision};
}

async function quoteProducts(db,requested,capturePhoto=false) {
  if (!Array.isArray(requested) || !requested.length || requested.length>20) fail(400,'invalid_fields');
  const seen=new Set(), items=[];
  for (const item of requested) {
    if (!item || !uuid.test(item.id) || (item.variant && !uuid.test(item.variant))) fail(400,'invalid_fields');
    const key = item.id+':'+(item.variant||'');
    if (seen.has(key)) fail(400,'invalid_fields');
    seen.add(key);
    const quantity=integer(item.quantity,1,20), price=integer(item.price,1,1000000000);
    if(item.bundle&&!uuid.test(item.bundle))fail(400,'invalid_fields');
    items.push({id:item.id,variant:item.variant||null,quantity,price,bundle:item.bundle||null});
  }
  // One catalog snapshot for every shop, in the same order as the buyer's lines.
  const lines=items.map((_,i)=>`SELECT ${i} AS line_no,CAST(? AS TEXT) AS product_id,CAST(? AS TEXT) AS variant_id`).join(' UNION ALL ');
  const products=await rows(db,`SELECT l.line_no,p.seller_id,p.currency,p.price AS catalog_price,${freeStock} AS free_stock,s.name AS seller,s.seller_contact,
      COALESCE(a.offer_price,v.price,p.price) AS price,a.commission_bps,a.campaign_id,
      CASE WHEN v.id IS NULL THEN p.stock ELSE v.stock END AS stock,v.label AS variant_label
      ${capturePhoto?',p.name_en,p.name_ar,p.photo,v.attributes AS variant_attributes,v.photo_key,CASE WHEN v.photo_key IS NOT NULL THEN p.facts END AS variant_gallery':''}
      FROM (${lines}) l JOIN products p ON p.id=l.product_id JOIN sellers s ON s.id=p.seller_id
      LEFT JOIN product_variants v ON v.product_id=p.id AND v.id=l.variant_id
      LEFT JOIN active_offers a ON a.product_id=p.id AND a.option_key=COALESCE(v.id,'')
      WHERE ${visible(db)} AND (v.id IS NOT NULL
        OR (l.variant_id IS NULL AND NOT EXISTS (SELECT 1 FROM product_variants WHERE product_id=p.id)))
      ORDER BY l.line_no`,...items.flatMap(item=>[item.id,item.variant]));
  if(products.length!==items.length)fail(409,'product_unavailable');
  for(const [index,item] of items.entries()){
    const product=products[index];
    if (product.line_no!==index || product.stock<item.quantity || (!item.bundle&&!item.variant&&product.free_stock<item.quantity) || (!item.bundle&&product.price!==item.price) || product.currency!=='SYP') fail(409,'product_unavailable');
    if (product.photo_key) product.photo=await selectedListingPhoto(product.photo,product.variant_gallery,product.photo_key);
    item.product=product;
  }
  await checkBundles(db,items);
  return items;
}

// A read-only, preliminary estimate. Never calls the carrier or writes an order,
// and never removes the existing production order pause.
async function deliveryEstimate(db,data) {
  if (!data.destination || typeof data.destination.governorate!=='string' ||
      typeof data.destination.area!=='string' || data.destination.area.length>100) fail(400,'invalid_fields');
  const destination=joudDestination(data.destination.governorate,data.destination.area);
  const {routes,destination:canonical,...result}=await sharedJoudQuote(db,await quoteProducts(db,data.items),destination);
  return {...result,tariff:customerTariff(result.tariff)};
}

// Public product estimate: one currently visible purchasable listing only.
// No session, street, phone, personal address, pickup proof, quote token or booking.
async function productDeliveryEstimate(db,request,id,env) {
  if(!uuid.test(id))fail(400,'invalid_fields');
  const p=new URL(request.url).searchParams;
  const quantity=Number(p.get('quantity')),price=Number(p.get('price'));
  const variant=p.get('variant')||null;
  if(manualCOD(env)){
    await quoteProducts(db,[{id,variant,quantity,price}]);
    const rate=regionPrice((await manualRates(db)).zones,p.get('governorate'),p.get('area')||p.get('city'));
    return {delivery:rate==null?null:rate*100,reason:rate==null?'destination_unconfirmed':null};
  }
  const quote=await deliveryEstimate(db,{items:[{id,variant,quantity,price}],
    destination:{governorate:p.get('governorate'),area:p.get('area')}});
  const hasRate=quote.delivery!==null;
  const normalized=deliveryPricingAvailable();
  return {delivery:hasRate&&normalized?quote.delivery:null,
    reason:hasRate&&!normalized?'currency_unit_unconfirmed':quote.shipments[0].reason,
    tariffStatus:quote.tariff.status,checkoutAvailable:false};
}

function shipmentFees(items) {
  const fees = new Map();
  for (const { seller_id, delivery_fee } of items) {
    fees.set(seller_id,(fees.get(seller_id)||0)+delivery_fee);
  }
  return [...fees.entries()].sort(([a],[b])=>a.localeCompare(b));
}

async function matchesExistingOrder(db,user,data,address) {
  const order=await statement(db,'SELECT buyer_id,shipping_address,payment_mode FROM orders WHERE id=?',data.id).first();
  if (!order) return false;
  if (order.buyer_id!==user.id || !Array.isArray(data.items) || data.items.length>20) fail(409,'checkout_conflict');
  const saved=await rows(db,'SELECT product_id AS id,variant_id AS variant,quantity,unit_price AS price,seller_id,delivery_fee FROM order_items WHERE order_id=?',data.id);
  const itemKeys=items=>items.map(item=>JSON.stringify([item?.id,item?.variant||null,item?.quantity,item?.price])).sort();
  const tariffRows=await rows(db,`SELECT a.note FROM marketplace_audit a JOIN shipments sh ON sh.id=a.target
    WHERE sh.order_id=? AND a.kind='shipment_tariff'`,data.id);
  const savedQuote=tariffRows.length?JSON.parse(tariffRows[0].note).quoteId:null;
  if ((savedQuote!==null&&savedQuote!==data.quoteId)||(savedQuote===null&&data.quoteId!=null)||
      order.shipping_address!==JSON.stringify(savedQuote?canonicalAddress(address):address)||order.payment_mode!==data.mode||
      saved.reduce((sum,item)=>sum+item.delivery_fee,0)!==data.delivery||
      (data.mode==='cod'&&JSON.stringify(shipmentFees(saved))!==JSON.stringify(data.fees))||
      JSON.stringify(itemKeys(saved))!==JSON.stringify(itemKeys(data.items))) fail(409,'checkout_conflict');
  return true;
}

async function placeOrder(db, env, user, data) {
  if (!uuid.test(data.id)) fail(400,'invalid_fields');
  const address=deliveryAddress(data.address);
  if (await matchesExistingOrder(db,user,data,address)) return json({id:data.id});
  const quote=await orderQuote(db,env,data,true);
  const policies=env.VERCEL_ENV==='production'?buyerPolicies(env):null;
  if(policies&&(data.acceptedPolicies!==true||data.policyRevision!==policies.revision))fail(409,'policies_required');
  if ((quote.joud&&data.quoteId!==quote.joud.quoteId)||data.delivery!==quote.delivery || data.mode!==quote.mode ||
      (quote.mode==='cod'&&JSON.stringify(quote.fees)!==JSON.stringify(data.fees))) fail(409,'quote_changed');
  const transactions=[statement(db,`INSERT INTO orders(id,buyer_id,buyer_email,currency,shipping_address,payment_mode)
    SELECT ?,?,?,'SYP',?,? WHERE COALESCE((${latestBasketRule}),'')=?`,
    data.id,user.id,user.email,JSON.stringify(quote.address),quote.mode,quote.basketRevision?basketRevisionKey(quote.basketRevision):'')];
  if(policies)transactions.push(statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
    VALUES(?,?,?,'buyer_policy_acceptance','accepted',?)`,'buyer-policy:'+data.id,user.email,data.id,
    JSON.stringify({account_id:user.id,version:policies.version,terms:policies.terms,privacy:policies.privacy})));
  // Charge the pair once. A conflicting last-unit purchase fails the CHECK
  // and rolls the order, both stock reservations and all other quotas back.
  const quantities=new Map(quote.items.filter(i=>i.product.bundle).map(i=>[i.product.bundle,i.quantity]));
  for(const id of [...quantities.keys()].sort()){
    transactions.push(statement(db,'UPDATE shop_bundles SET remaining=remaining-? WHERE id=?',quantities.get(id),id));
  }
  for (const {product,id,variant,quantity,price,deliveryFee} of quote.items) {
    const lineId=crypto.randomUUID();
    transactions.push(statement(db,`INSERT INTO order_items(id,order_id,product_id,seller_id,name_en,name_ar,quantity,
      unit_price,commission_bps,variant_id,variant_label,variant_attributes,fulfillment,delivery_fee,purchased_photo,campaign_id,bundle_id)
      VALUES(?,?,?,?,?,?,?, ?, COALESCE(CAST(? AS INTEGER),(SELECT commission_bps FROM marketplace_settings WHERE id=1)),?,?,?,'requested',?,?,?,?)`,
      lineId,data.id,id,product.seller_id,product.name_en,product.name_ar,quantity,price,product.seller_id===houseId?0:product.commission_bps??null,variant,product.variant_label,product.variant_attributes??null,deliveryFee,product.photo||null,product.campaign_id??null,product.bundle??null));

  }
  if (quote.mode==='cod') {
    const subtotals=new Map();
    for (const {product,price,quantity} of quote.items) {
      const sellerId=product.seller_id;
      subtotals.set(sellerId,(subtotals.get(sellerId)||0)+price*quantity);
    }
    for (const [sellerId,delivery] of quote.fees) {
      const shipmentId=crypto.randomUUID();
      if(quote.joud) {
        const route=quote.joud.routes.get(sellerId), row=route.row, link=route.link;
        // Verify the same link/pickup snapshot inside the order transaction. A
        // no-match cannot create its required shipment event (FK), rolling back.
        transactions.push(statement(db,`INSERT INTO shipments(id,order_id,seller_id,subtotal,delivery)
          SELECT ?,?,s.id,?,? FROM sellers s JOIN seller_delivery_links l ON l.seller_id=s.id
          WHERE s.id=? AND s.state='approved' AND s.name=? AND s.seller_contact=? AND l.revision=? AND l.scope_hash=?
          AND l.state='operational_approved'
          AND EXISTS(SELECT 1 FROM marketplace_audit a WHERE a.id='seller-delivery-pickup:' || s.id || ':' || CAST(l.revision-1 AS TEXT) AND a.kind='seller_delivery_pickup_activation')
          AND (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)=?
          AND (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL)=?
          AND (SELECT COUNT(*) FROM seller_agreements a WHERE a.seller_id=s.id)=?
          AND (SELECT COUNT(*) FROM marketplace_audit a WHERE a.target=s.id AND a.kind IN ('seller','seller_delivery_profile'))=?`,
          shipmentId,data.id,subtotals.get(sellerId),delivery,sellerId,row.name,row.seller_contact,link.revision,link.hash,
          row.signed,row.pending,row.agreements,row.profile_revision));
        const accepted={quoteId:quote.joud.quoteId,tariff:quote.joud.tariff,origin:route.origin,
          destination:{governorate:quote.address.governorate,area:quote.joud.destination.area,zone:quote.joud.destination.code},
          delivery,linkRevision:link.revision,senderId:link.sender_id,maxBoxCm:joudTariff.maxBoxCm};
        transactions.push(statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
          SELECT ?,?,id,'shipment_tariff','accepted',? FROM shipments WHERE id=?`,
          'shipment-tariff:'+shipmentId,user.email,JSON.stringify(accepted),shipmentId));
      } else if(manualCOD(env)) {
        // The required event below rolls the transaction back if the price changed.
        transactions.push(statement(db,`INSERT INTO shipments(id,order_id,seller_id,subtotal,delivery)
          SELECT ?,?,?,?,? FROM marketplace_settings WHERE id=1 AND zones_revision=?`,
          shipmentId,data.id,sellerId,subtotals.get(sellerId),delivery,env.zonesRevision));
      } else transactions.push(statement(db,'INSERT INTO shipments(id,order_id,seller_id,subtotal,delivery) VALUES(?,?,?,?,?)',
        shipmentId,data.id,sellerId,subtotals.get(sellerId),delivery));
      transactions.push(statement(db,`INSERT INTO shipment_events(id,shipment_id,status,revision,source,actor)
        VALUES(?,?,'pending',0,'buyer',?)`,crypto.randomUUID(),shipmentId,user.email));
    }
  }
  if(quote.joud&&joudTariffState()!=='current')fail(409,'quote_changed');
  try {
    await db.batch(transactions);
  } catch (error) {
    if (await matchesExistingOrder(db,user,data,address)) return json({id:data.id});
    if ((await basketRule(db)).revision!==quote.basketRevision)fail(409,'basket_rule_changed');
    if (quote.items.some(i=>i.product.bundle)&&(error.code==='23514'||String(error).includes('CHECK constraint')))fail(409,'quote_changed');
    if (String(error).includes('product_unavailable')) fail(409,'product_unavailable');
    if((quote.joud||manualCOD(env))&&(error.code==='23503'||String(error).includes('FOREIGN KEY constraint failed')))fail(409,'quote_changed');
    throw error;
  }
  return json({id:data.id},201);
}

const authCookie = '__Host-momty';
const oauthCookie = '__Host-momty-google';
const now = () => Math.floor(Date.now() / 1000);
const randomToken = () => toBase64(crypto.getRandomValues(new Uint8Array(32)));
const toBase64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const digest = async value => toBase64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
const isToken = value => typeof value === 'string' && /^[\w-]{43}$/.test(value);
// The bearer namespace is deliberately disjoint from existing browser-cookie
// sessions. A token cannot be replayed using the other transport.
const mobileSessionHash=token=>digest('momty-mobile-v1:'+token);
const mobileToken=request=>{
  const match=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization')||'');
  return match?.[1]||null;
};
function mobileMutation(request) {
  // Native bearer requests do not rely on browser cookies or Origin.
  // Browser-origin mutations remain on the existing CSRF-protected web API.
  if(request.headers.has('origin')||request.headers.has('cookie'))fail(403,'forbidden');
}
const mobilePageSize=(params,defaultSize=24)=>{
  if(!params.has('limit'))return defaultSize;
  if(!/^[1-9][0-9]?$/.test(params.get('limit')))fail(400,'invalid_fields');
  return integer(Number(params.get('limit')),1,50);
};
function validCursorDate(value){
  if(typeof value!=='string')return false;
  const m=/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|([+-])(\d{2})(?::?(\d{2}))?)?$/.exec(value);
  if(!m)return false;
  const [y,month,day,h,min,sec]=m.slice(1,7).map(Number);
  const leap=y%4===0&&(y%100!==0||y%400===0);
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return y>=1&&month>=1&&month<=12&&day>=1&&day<=days[month-1]&&h<24&&min<60&&sec<60&&
    (!m[7]||(Number(m[8])<=15&&Number(m[9]||0)<60))&&Number.isFinite(Date.parse(value));
}
async function mobileCursor(params,scope) {
  const binding=await digest(JSON.stringify(scope)),raw=params.get('cursor');
  if(raw===null)return {binding,after:null};
  try {
    if(raw.length>1200||!/^[A-Za-z0-9_-]+$/.test(raw))throw Error();
    const decoded=JSON.parse(atob(raw.replaceAll('-','+').replaceAll('_','/')));
    if(!Array.isArray(decoded)||decoded.length!==3||decoded[0]!==binding||
      !validCursorDate(decoded[1])||typeof decoded[2]!=='string'||!decoded[2].length||decoded[2].length>280||!/^[\x20-\x7e]+$/.test(decoded[2]))throw Error();
    return {binding,after:{time:decoded[1],id:decoded[2]}};
  } catch {fail(400,'invalid_cursor');}
}
function mobilePage(data,limit,binding){
  const items=data.slice(0,limit),last=items.at(-1);
  const next_cursor=data.length>limit?toBase64(new TextEncoder().encode(JSON.stringify([binding,last.page_time,last.id]))):null;
  return {items:items.map(({page_time,...item})=>item),next_cursor};
}
// Release only explicitly supported routes; not an alias for arbitrary
// back-office writes. Public catalog reads, private account/notification reads,
// and scoped notification read mutations are available in this increment.
function mobileRoute(path,method){
  const route=path.slice('/api/v1'.length);
  const reads=['/config','/categories','/products','/stores','/support','/policies','/me','/favorites','/favorite-ids','/orders','/notifications','/seller/dashboard','/admin/readiness','/auth/options'];
  const readPattern=/^\/(?:products\/[a-f0-9-]+(?:\/(?:recommendations|reviews|delivery-estimate))?|stores\/[a-f0-9]{32})$/i;
  const valid=method==='GET'&&(reads.includes(route)||readPattern.test(route))||
    method==='POST'&&['/auth/password/login','/auth/logout','/auth/logout-all'].includes(route)||
    method==='PATCH'&&route==='/notifications';
  if(!valid)fail(404,'not_found');
  return '/api'+route;
}

const cookie = (name,value,age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const fromCookie = (request,name) => (request.headers.get('cookie') || '').split(';')
  .map(part => part.trim()).find(part => part.startsWith(name+'='))?.slice(name.length+1);
const emailEnabled = env => Boolean(env.MOMTY_EMAIL_API_KEY && env.MOMTY_EMAIL_FROM);
const supabaseUrl = env => env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || (env.SUPABASE_JWKS_URL ? new URL(env.SUPABASE_JWKS_URL).origin : '');
const supabaseEnabled = env => Boolean(supabaseUrl(env) && (env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY));
async function supabaseAuth(env, path, body, token, method = 'POST') {
  const url = new URL(supabaseUrl(env));
  if (url.protocol !== 'https:') fail(503,'auth_unavailable');
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  let response;
  try {
    response=await fetch(new URL('/auth/v1/'+path,url),{
      method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
      signal:AbortSignal.timeout(12000),...(body===undefined?{}:{body:JSON.stringify(body)})
    });
  } catch { fail(503,'auth_unavailable'); }
  const result = await response.json().catch(()=>({}));
  if (!response.ok) {
    if (response.status===429) fail(429,'too_many_attempts');
    if (response.status>=500) fail(503,'auth_unavailable');
    if (result.error_code==='email_not_confirmed' || result.code==='email_not_confirmed') fail(403,'email_not_confirmed');
    if (result.error_code==='weak_password' || result.code==='weak_password') fail(400,'weak_password');
    fail(400, path.startsWith('token')?'invalid_credentials':'auth_request_failed');
  }
  return result;
}
async function requireConfirmedEmailProvider(env) {
  const settings = await supabaseAuth(env,'settings',undefined,undefined,'GET');
  // Fail closed if email confirmation is disabled: it must never be possible to claim a staff email.
  if (settings.mailer_autoconfirm !== false || settings.external?.email !== true) fail(503,'auth_unavailable');
}
function emailAddress(value) {
  const email=text(value,5,254).toLowerCase();
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)) fail(400,'invalid_fields');
  return email;
}
function accountPassword(value) {
  if (typeof value!=='string' || value.length<8 || value.length>72) fail(400,'weak_password');
  return value;
}
const googleEnabled = env => Boolean(env.MOMTY_GOOGLE_CLIENT_ID && env.MOMTY_GOOGLE_CLIENT_SECRET);
const emailOtpEnabled = env => env.MOMTY_EMAIL_OTP_ENABLED === '1' && env.MOMTY_HOSTED_PILOT !== '1' && supabaseEnabled(env);

function authDestination(value) {
  if (typeof value !== 'string' || !/^\/(shop|account|favorites|orders|notifications|bag|seller(?:\/(?:signup|notifications))?|admin(?:\/notifications)?|product\/[a-f0-9-]+)(?:\?lang=(?:en|ar))?$/.test(value)) return '/account';
  return value;
}

function authRedirect(location, cookies = []) {
  const headers = new Headers({Location:location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  for (const value of cookies) headers.append('Set-Cookie',value);
  return new Response(null,{status:303,headers});
}

async function accountIdentity(request,env,mobile=false) {
  if(Object.hasOwn(env,'RESOLVED_NATIVE_IDENTITY'))return env.RESOLVED_NATIVE_IDENTITY;
  const token = mobile?mobileToken(request):fromCookie(request,authCookie);
  if (!isToken(token)) return null;
  const account = await statement(env.DB,`SELECT a.id,a.email FROM momty_sessions s JOIN momty_accounts a
    ON a.id=s.account_id WHERE s.token=? AND s.expires>?`,await (mobile?mobileSessionHash(token):digest(token)),now()).first();
  // Additional staff accounts require a server-configured, verified Momty
  // account ID. Keep the original administrator email; never trust user metadata.
  const extraStaff=String(env.MOMTY_ADDITIONAL_ADMIN_IDS||'').split(',').map(id=>id.trim()).filter(id=>uuid.test(id));
  return account ? {...account,native:true,admin:account.email === env.MOMTY_ADMIN_EMAIL?.trim().toLowerCase()||extraStaff.includes(account.id)} : null;
}

function addressWrite(db,id,a,replace){
  const conflict=replace?`DO UPDATE SET recipient_name=excluded.recipient_name, governorate=excluded.governorate,
    district=excluded.district,street_address=excluded.street_address,phone=excluded.phone,notes=excluded.notes,updated_at=CURRENT_TIMESTAMP`:'DO NOTHING';
  return statement(db,`INSERT INTO buyer_addresses(buyer_id,recipient_name,governorate,district,street_address,phone,notes)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(buyer_id) ${conflict}`,id,a.name,a.governorate,a.city,a.address,a.phone,a.notes||'');
}
async function startSession(db,email,subject,mobile=false,deliveryKey) {
  let account = await statement(db,'SELECT id,email,google_sub FROM momty_accounts WHERE email=?',email).first();
  if (!account) {
    const legacy = await rows(db,`SELECT id FROM sellers WHERE id<>'${houseId}' AND lower(email)=? UNION SELECT buyer_id AS id FROM orders WHERE lower(buyer_email)=? LIMIT 2`,email,email);
    if (legacy.length > 1) fail(409,'account_link_required');
    await statement(db,'INSERT INTO momty_accounts(id,email,google_sub) VALUES(?,?,?) ON CONFLICT DO NOTHING',
      legacy[0]?.id || crypto.randomUUID(),email,subject ?? null).run();
    account = await statement(db,'SELECT id,email,google_sub FROM momty_accounts WHERE email=?',email).first();
  }
  if (!account || (subject && account.google_sub && account.google_sub !== subject)) fail(409,'account_link_required');
  if (subject && !account.google_sub) {
    let updated;
    try {
      updated = await statement(db,'UPDATE momty_accounts SET google_sub=? WHERE id=? AND google_sub IS NULL',subject,account.id).run();
    } catch (error) {
      const duplicate = error.constraint === 'momty_accounts_google_sub_key' ||
        error.message?.includes('UNIQUE constraint failed: momty_accounts.google_sub');
      if (!duplicate) throw error;
    }
    if (!updated?.meta.changes) {
      const latest = await statement(db,'SELECT google_sub FROM momty_accounts WHERE id=?',account.id).first();
      if (latest?.google_sub !== subject) fail(409,'account_link_required');
    }
  }
  if(typeof deliveryKey==='string' && uuid.test(deliveryKey)){
    const pending=await statement(db,'SELECT address_json FROM signup_delivery WHERE token=? AND email=? AND expires>?',deliveryKey,email,now()).first();
    if(pending)await db.batch([addressWrite(db,account.id,JSON.parse(pending.address_json),false),
      statement(db,'DELETE FROM signup_delivery WHERE token=? AND email=?',deliveryKey,email)]);
  }
  const token = randomToken();
  const age = 60*60*24*(mobile?1:14),expires=now()+age;
  await statement(db,'INSERT INTO momty_sessions(token,account_id,expires) VALUES(?,?,?)',await (mobile?mobileSessionHash(token):digest(token)),account.id,expires).run();
  return mobile?{access_token:token,token_type:'Bearer',expires_at:expires}:cookie(authCookie,token,age);
}

async function rateLimit(db,key,maximum) {
  const expires = now()+900;
  const result = await statement(db,`INSERT INTO momty_auth_limits(bucket,count,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN momty_auth_limits.expires<=? THEN 1 ELSE momty_auth_limits.count+1 END,
    expires=CASE WHEN momty_auth_limits.expires<=? THEN excluded.expires ELSE momty_auth_limits.expires END RETURNING count`,
    await digest(key),expires,now(),now()).first();
  if (result.count > maximum) fail(429,'too_many_attempts');
}

async function authentication(request,env,path,mobile=false) {
  const db = env.DB;
  const url = new URL(request.url);
  const base = '/api/auth/';
  if (request.method === 'GET' && path === base+'options') {
    return json(mobile?{password:supabaseEnabled(env),email:false,google:false,legacy:false,transport:'bearer',session_seconds:86400}:{email:emailEnabled(env),password:supabaseEnabled(env),google:googleEnabled(env),legacy:env.MOMTY_REQUIRE_NATIVE_AUTH !== '1',...(emailOtpEnabled(env)?{emailOtp:true}:{})});
  }
  if (request.method === 'GET' && path === base+'google' && googleEnabled(env)) {
    const state = randomToken(), verifier = randomToken();
    const target = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    target.search = new URLSearchParams({client_id:env.MOMTY_GOOGLE_CLIENT_ID,response_type:'code',
      redirect_uri:url.origin+base+'google/callback',scope:'openid email',state,code_challenge:await digest(verifier),
      code_challenge_method:'S256',prompt:'select_account'}).toString();
    const destination = authDestination(url.searchParams.get('next'));
    return authRedirect(target.href,[cookie(oauthCookie,[state,verifier,encodeURIComponent(destination)].join('.'),600)]);
  }
  if (request.method === 'GET' && path === base+'google/callback' && googleEnabled(env)) {
    const [state,verifier,destination] = (fromCookie(request,oauthCookie)||'').split('.');
    const clear = cookie(oauthCookie,'',0);
    const denied = () => authRedirect('/login?auth_error=google',[clear]);
    const code = url.searchParams.get('code');
    if (!isToken(state) || !isToken(verifier) || state !== url.searchParams.get('state') || !code) return denied();
    try {
      const exchange = await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
        code,client_id:env.MOMTY_GOOGLE_CLIENT_ID,client_secret:env.MOMTY_GOOGLE_CLIENT_SECRET,
        redirect_uri:url.origin+base+'google/callback',grant_type:'authorization_code',code_verifier:verifier
      })});
      if (!exchange.ok) return denied();
      const {access_token} = await exchange.json();
      if (!access_token) return denied();
      const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+access_token}});
      if (!info.ok) return denied();
      const {sub,email,email_verified,hd} = await info.json();
      if (typeof sub !== 'string' || typeof email !== 'string' || email_verified !== true ||
        (!email.toLowerCase().endsWith('@gmail.com') && !hd)) return denied();
      return authRedirect(authDestination(decodeURIComponent(destination)),[clear,await startSession(db,email.toLowerCase(),sub)]);
    } catch {
      return denied();
    }
  }
  if (request.method !== 'POST') fail(404,'not_found');
  if(mobile)mobileMutation(request);
  else if (request.headers.get('origin') !== url.origin) fail(403,'forbidden');
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415,'invalid_fields');
  const raw = await request.text();
  if (raw.length > 4096) fail(413,'invalid_fields');
  let data;
  try { data = JSON.parse(raw); } catch { fail(400,'invalid_fields'); }
  if (!data || typeof data !== 'object') fail(400,'invalid_fields');
  if (supabaseEnabled(env) && ['password/signup','password/login','password/recover','password/reset'].some(action=>path===base+action)) {
    if(mobile)await rateLimit(db,'mobile-password-global',200);
    await requireConfirmedEmailProvider(env);
    if (path===base+'password/reset') {
      if (typeof data.token!=='string'||data.token.length>3000||!/^[-\w.]+$/.test(data.token)) fail(400,'invalid_link');
      const user=await supabaseAuth(env,'user',undefined,data.token,'GET');
      if (!user.email_confirmed_at || !user.email || user.is_anonymous) fail(403,'email_not_confirmed');
      await supabaseAuth(env,'user',{password:accountPassword(data.password)},data.token,'PUT');
      // A reset invalidates Momty sessions issued for this identity.
      await statement(db,'DELETE FROM momty_sessions WHERE account_id IN (SELECT id FROM momty_accounts WHERE email=?)',user.email.toLowerCase()).run();
      return json({ok:true});
    }
    const email=emailAddress(data.email);
    await rateLimit(db,'password:'+email,12);
    if (path===base+'password/recover') {
      await supabaseAuth(env,'recover?redirect_to='+encodeURIComponent(url.origin+'/login'),{email});
      return json({ok:true});
    }
    const password=accountPassword(data.password);
    if (path===base+'password/signup') {
      const key=crypto.randomUUID();
      const address=data.address?canonicalAddress(deliveryAddress(data.address)):null;
      if(address&&!address.name)fail(400,'invalid_fields');
      // Only an opaque reference goes to Auth. No address in JWTs or browser storage.
      if(address)await db.batch([
        statement(db,'DELETE FROM signup_delivery WHERE expires<=?',now()),
        statement(db,'INSERT INTO signup_delivery(token,email,address_json,expires) VALUES(?,?,?,?)',key,email,JSON.stringify(address),now()+86400)]);
      try{
        await supabaseAuth(env,'signup?redirect_to='+encodeURIComponent(url.origin+'/login'),{email,password,...(address?{data:{delivery_key:key}}:{})});
      }catch(error){
        if(address)await statement(db,'DELETE FROM signup_delivery WHERE token=?',key).run();
        throw error;
      }
      // Never create a Momty session on signup. Require email verification and a fresh login.
      return json({ok:true});
    }
    const session=await supabaseAuth(env,'token?grant_type=password',{email,password});
    if (!session.access_token) fail(403,'email_not_confirmed');
    const user=await supabaseAuth(env,'user',undefined,session.access_token,'GET');
    if (!user.email_confirmed_at || user.email?.toLowerCase()!==email || user.is_anonymous) fail(403,'email_not_confirmed');
    if(mobile)return json(await startSession(db,email,undefined,true,user.user_metadata?.delivery_key));
    const response=json({next:authDestination(data.next)});
    response.headers.append('Set-Cookie',await startSession(db,email,undefined,false,user.user_metadata?.delivery_key));
    return response;
  }
  if (emailOtpEnabled(env) && (path===base+'otp/email/send' || path===base+'otp/email/verify')) {
    const email=emailAddress(data.email);
    const sending=path===base+'otp/email/send';
    if (!sending && (typeof data.code!=='string' || !/^[0-9]{6}$/.test(data.code))) fail(400,'invalid_otp');
    await rateLimit(db,'otp-email-global:'+(sending?'send':'verify'),sending?100:300);
    await rateLimit(db,'otp-email:'+email+':'+(sending?'send':'verify'),sending?4:10);
    await requireConfirmedEmailProvider(env);
    if (sending) {
      await supabaseAuth(env,'otp',{email,create_user:true});
      return json({ok:true});
    }
    let session;
    try { session=await supabaseAuth(env,'verify',{email,token:data.code,type:'email'}); }
    catch (error) {
      if (error instanceof RequestError && error.status===400) fail(400,'invalid_otp');
      throw error;
    }
    if (!session.access_token) fail(403,'email_not_confirmed');
    const user=await supabaseAuth(env,'user',undefined,session.access_token,'GET');
    if (!user.email_confirmed_at || user.email?.toLowerCase()!==email || user.is_anonymous) fail(403,'email_not_confirmed');
    const response=json({next:authDestination(data.next)});
    response.headers.append('Set-Cookie',await startSession(db,email,undefined,false,user.user_metadata?.delivery_key));
    return response;
  }
  if (path === base+'email' && emailEnabled(env)) {
    const email = text(data.email,5,254).toLowerCase();
    if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email)) fail(400,'invalid_fields');
    await rateLimit(db,'ip:'+(request.headers.get('cf-connecting-ip')||'shared'),40);
    await rateLimit(db,'email:'+email,4);
    const token = randomToken(), hashed = await digest(token);
    await db.batch([
      statement(db,'DELETE FROM momty_email_links WHERE expires<=?',now()),
      statement(db,'DELETE FROM momty_sessions WHERE expires<=?',now()),
      statement(db,'DELETE FROM momty_auth_limits WHERE expires<=?',now()),
      statement(db,'INSERT INTO momty_email_links(token,email,destination,expires) VALUES(?,?,?,?)',hashed,email,authDestination(data.next),now()+900)
    ]);
    const result = await fetch('https://api.resend.com/emails',{method:'POST',headers:{
      Authorization:'Bearer '+env.MOMTY_EMAIL_API_KEY,'Content-Type':'application/json'
    },body:JSON.stringify({from:env.MOMTY_EMAIL_FROM,to:[email],subject:'Your Momty sign-in link',
      text:'Open this link and confirm within 15 minutes to sign in to Momty.\n'+url.origin+'/login#token='+token})});
    if (!result.ok) {
      await statement(db,'DELETE FROM momty_email_links WHERE token=?',hashed).run();
      fail(503,'email_unavailable');
    }
    return json({ok:true});
  }
  if (path === base+'verify' && (emailEnabled(env) || env.MOMTY_PILOT_TEST_LOGIN==='1')) {
    if (!isToken(data.token)) fail(400,'invalid_link');
    const record = await statement(db,'DELETE FROM momty_email_links WHERE token=? AND expires>? RETURNING email,destination',await digest(data.token),now()).first();
    if (!record) fail(400,'invalid_link');
    const response = json({next:record.destination});
    response.headers.append('Set-Cookie',await startSession(db,record.email));
    return response;
  }
  if (path === base+'logout-all') {
    const account=await accountIdentity(request,env,mobile);
    if(!account)fail(401,'sign_in_required');
    await statement(db,'DELETE FROM momty_sessions WHERE account_id=?',account.id).run();
    const response=json({ok:true});
    if(!mobile)response.headers.append('Set-Cookie',cookie(authCookie,'',0));
    return response;
  }
  if (path === base+'logout') {
    const token = mobile?mobileToken(request):fromCookie(request,authCookie);
    if (isToken(token)) await statement(db,'DELETE FROM momty_sessions WHERE token=?',await (mobile?mobileSessionHash(token):digest(token))).run();
    const response = json(mobile?{ok:true}:{legacy:Boolean(legacyIdentity(request,env))});
    if(!mobile)response.headers.append('Set-Cookie',cookie(authCookie,'',0));
    return response;
  }
  fail(503,'auth_unavailable');
}

async function settlementLedger(db, env, request, sellerId) {
  const params = new URL(request.url).searchParams;
  const page = integer(Number(params.get('page') || 1),1,100000);
  const pageSize = 25;
  const scoped = sellerId !== undefined;
  const scope = `${financeScope(env)}${scoped?' AND s.id=?':''}`;
  const entries = await rows(db,`WITH delivered_items AS (
    SELECT i.id AS item_id,i.order_id,sh.id AS shipment_id,i.seller_id,s.name AS seller,o.currency,o.payment_mode,
      i.quantity*i.unit_price AS gross,i.refund_amount,i.refund_recorded_at,
      (i.quantity*i.unit_price*i.commission_bps+5000)/10000 AS commission,
      ((CASE WHEN i.return_state='approved' THEN i.quantity-COALESCE(i.return_quantity,i.quantity) ELSE i.quantity END)
        *i.unit_price*i.commission_bps+5000)/10000 AS retained_commission,
      CASE WHEN ${buyerPaysReturn} THEN CAST(receipt.decision AS BIGINT) END AS buyer_fee,
      CASE WHEN NOT ${buyerPaysReturn} THEN CAST(receipt.decision AS BIGINT) END AS seller_fee,
      receipt.created_at AS received_at,COALESCE((SELECT a.created_at FROM marketplace_audit a WHERE a.id='shipment-collection:' || sh.id),(SELECT MIN(e.created_at) FROM shipment_events e WHERE e.shipment_id=sh.id AND e.status='delivered'),sh.updated_at,
        (SELECT a.created_at FROM marketplace_audit a WHERE a.target=i.id AND a.kind='order' AND a.decision='delivered'
          ORDER BY a.created_at,a.id LIMIT 1),o.created_at) AS delivered_at
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN sellers s ON s.id=i.seller_id
    LEFT JOIN shipments sh ON sh.order_id=i.order_id AND sh.seller_id=i.seller_id
    LEFT JOIN marketplace_audit receipt ON receipt.id='return-received:' || i.id
    WHERE i.state='completed' AND o.payment_mode IN ('cod','test') AND (o.payment_mode<>'cod' OR sh.id IS NULL OR sh.collected IS NOT NULL)${scope}
  ), item_entries AS (
    SELECT d.*,k.kind,
      CASE k.kind WHEN 'sale' THEN d.gross WHEN 'commission' THEN -d.commission
        WHEN 'refund' THEN -d.refund_amount WHEN 'commission_reversal' THEN d.commission-d.retained_commission
        WHEN 'seller_return_fee' THEN -d.seller_fee WHEN 'buyer_return_fee' THEN d.buyer_fee END AS amount,
      CASE k.kind WHEN 'sale' THEN d.delivered_at WHEN 'commission' THEN d.delivered_at
        WHEN 'seller_return_fee' THEN d.received_at ELSE d.refund_recorded_at END AS recorded_at
    FROM delivered_items d CROSS JOIN (
      SELECT 'sale' AS kind UNION ALL SELECT 'commission' UNION ALL SELECT 'refund'
      UNION ALL SELECT 'commission_reversal' UNION ALL SELECT 'seller_return_fee' UNION ALL SELECT 'buyer_return_fee'
    ) k
  ), ledger AS (
    SELECT item_id || ':' || kind AS id,kind,order_id,item_id,shipment_id,seller_id,seller,currency,payment_mode,amount,recorded_at,
      CASE WHEN kind='buyer_return_fee' THEN 0 ELSE amount END AS seller_balance_effect,CAST(NULL AS TEXT) AS paid_on
    FROM item_entries WHERE amount<>0 AND recorded_at IS NOT NULL
    UNION ALL
    SELECT sh.id || ':carrier_collection','carrier_collection',sh.order_id,CAST(NULL AS TEXT),sh.id,sh.seller_id,s.name,
      o.currency,o.payment_mode,sh.collected,COALESCE((SELECT a.created_at FROM marketplace_audit a WHERE a.id='shipment-collection:' || sh.id),(SELECT MIN(e.created_at) FROM shipment_events e WHERE e.shipment_id=sh.id AND e.status='delivered'),sh.updated_at),0,CAST(NULL AS TEXT)
    FROM shipments sh JOIN orders o ON o.id=sh.order_id JOIN sellers s ON s.id=sh.seller_id
    WHERE sh.status='delivered' AND sh.collected IS NOT NULL AND o.payment_mode='cod'${scope}
    UNION ALL
    SELECT r.id || ':carrier_remittance','carrier_remittance',sh.order_id,CAST(NULL AS TEXT),sh.id,sh.seller_id,s.name,
      o.currency,o.payment_mode,r.amount,r.created_at,0,CAST(NULL AS TEXT)
    FROM carrier_remittances r JOIN shipments sh ON sh.id=r.shipment_id
    JOIN orders o ON o.id=sh.order_id JOIN sellers s ON s.id=sh.seller_id WHERE o.payment_mode='cod'${scope}
    UNION ALL
    SELECT p.id || ':seller_payout','seller_payout',sh.order_id,CAST(NULL AS TEXT),sh.id,sh.seller_id,s.name,
      o.currency,o.payment_mode,-p.amount,p.created_at,-p.amount,CAST(p.paid_on AS TEXT)
    FROM seller_payout_receipts p JOIN shipments sh ON sh.id=p.shipment_id
    JOIN orders o ON o.id=sh.order_id JOIN sellers s ON s.id=sh.seller_id WHERE o.payment_mode='cod'${scope}
  ) SELECT * FROM ledger ORDER BY recorded_at DESC,id DESC LIMIT ? OFFSET ?`,
  ...(scoped?[sellerId,sellerId,sellerId,sellerId]:[]),pageSize+1,(page-1)*pageSize);
  return json({entries:entries.slice(0,pageSize),page,hasNext:entries.length>pageSize});
}

async function orderHistory(db, request, sellerId) {
  const params = new URL(request.url).searchParams;
  const reference = (params.get('ref') || '').trim().toLowerCase().replace(/^#/, '');
  const state = params.get('state') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const page = Number(params.get('page') || 1);
  const dateValid = value => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value);
  if ((reference && !/^[0-9a-f]{8}$/.test(reference) && !uuid.test(reference)) ||
      (state && !['requested','preparing','shipped','completed','declined'].includes(state)) ||
      !dateValid(from) || !dateValid(to) || (from && to && from>to) ||
      !Number.isSafeInteger(page) || page<1 || page>100000) fail(400,'invalid_fields');
  const conditions = ['1=1'];
  const args = [];
  if (sellerId) {
    conditions.push('i.seller_id=?');
    args.push(sellerId);
  }
  if (reference) {
    conditions.push(reference.length===8 ? 'o.id LIKE ?' : 'o.id=?');
    args.push(reference.length===8 ? reference+'-%' : reference);
  }
  if (state) {
    conditions.push(state==='preparing' || state==='shipped' ? 'i.fulfillment=?' : 'i.state=?');
    args.push(state);
  }
  if (from) {
    conditions.push('o.created_at>=?');
    args.push(from);
  }
  if (to) {
    conditions.push('o.created_at<?');
    args.push(new Date(Date.parse(to)+86400000).toISOString().slice(0,10));
  }
  const pageSize = 12;
  const items = await rows(db,`SELECT ${scopedOrderColumns},o.created_at,o.currency,o.payment_mode,
    o.buyer_email,o.shipping_address,s.name AS seller,
    ${cancellationTicket} AS cancellation_requested
    FROM order_items i JOIN orders o ON o.id=i.order_id JOIN sellers s ON s.id=i.seller_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY o.created_at DESC,o.id DESC,i.id LIMIT ? OFFSET ?`,...args,pageSize+1,(page-1)*pageSize);
  const hasNext = items.length>pageSize;
  if (hasNext) items.pop();
  const itemIds = items.map(item=>item.id);
  const events = !sellerId && reference && itemIds.length ? await rows(db,`SELECT target,kind,decision,created_at
    FROM marketplace_audit WHERE target IN (${itemIds.map(()=>'?').join(',')})
      AND kind IN ('order','cancellation_support','cod_return','cod_return_received','cod_return_transport') ORDER BY created_at DESC,id DESC LIMIT 100`,...itemIds) : [];
  return json({items,events,page,hasNext});
}

// Transport and receipt writes share the item lock so a staff receipt cannot race a pickup change.
function lockReturnItem(db,id) {
  const sql=db.dialect==='postgres'
    ? 'SELECT id FROM order_items WHERE id=? FOR NO KEY UPDATE'
    : 'UPDATE order_items SET operation_note=operation_note WHERE id=?';
  return statement(db,sql,id);
}

async function recordReturnTransport(db,user,id,data) {
  const state=data.state;
  if (!Object.hasOwn(returnTransportMoves,state)) fail(400,'invalid_fields');
  const [first,second=first]=returnTransportMoves[state];
  const revision=integer(data.revision,0,2147483646);
  const tracking=state==='pickup_scheduled'?text(data.tracking,2,100):null;
  const note=text(data.note,3,300);
  const operation=crypto.randomUUID();
  const [,written]=await db.batch([
    lockReturnItem(db,id),
    statement(db,`INSERT INTO return_transport_events(id,item_id,revision,state,tracking)
      SELECT ?,i.id,?,?,COALESCE(?,${latestReturnTransport('tracking')}) ${pendingCodReturn}
      AND ${returnPickup} AND NOT ${returnReceived}
      AND COALESCE(${latestReturnTransport('revision')},0)=?
      AND COALESCE(${returnTransportState},'pickup_approved') IN (?,?)
      ON CONFLICT(item_id,revision) DO NOTHING`,operation,revision+1,state,tracking,id,revision,first,second),
    statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
      SELECT e.id,?,e.item_id,'cod_return_transport',e.state,? FROM return_transport_events e WHERE e.id=?`,
      user.email,note,operation)
  ]);
  if (!written.meta.changes) fail(409,'return_transport_changed');
  return json({ok:true});
}

async function returnTransportTimeline(db,user,id) {
  const events=await rows(db,`SELECT e.state AS status,e.tracking,e.created_at
    FROM order_items i JOIN orders o ON o.id=i.order_id
    LEFT JOIN return_transport_events e ON e.item_id=i.id
    WHERE i.id=? AND o.payment_mode='cod' AND i.return_state IS NOT NULL
    AND (?=1 OR i.seller_id=? OR o.buyer_id=?) ORDER BY e.revision`,
    id,Number(user.admin),user.id,user.id);
  if (!events.length) fail(404,'not_found');
  return json(events[0].status===null?[]:events);
}

async function purchasedItemPhoto(db,user,id) {
  const item = await statement(db,`SELECT i.purchased_photo FROM order_items i JOIN orders o ON o.id=i.order_id
    WHERE i.id=? AND (?=1 OR i.seller_id=? OR o.buyer_id=?)`,id,Number(user.admin),user.id,user.id).first();
  return inlinePhoto(item?.purchased_photo);
}

function inlinePhoto(photo) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo || '');
  if (!match) fail(404,'not_found');
  let bytes;
  try { bytes=Uint8Array.from(atob(match[2]),character=>character.charCodeAt(0)); }
  catch { fail(404,'not_found'); }
  return new Response(bytes,{headers:{'Content-Type':match[1],'Cache-Control':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; sandbox",'X-Content-Type-Options':'nosniff'}});
}

async function catalogItemPhoto(db,request,id) {
  const variant=new URL(request.url).searchParams.get('variant');
  if (!uuid.test(id) || (variant && !uuid.test(variant))) fail(404,'not_found');
  const row=await statement(db,`SELECT p.photo,CASE WHEN v.photo_key IS NOT NULL THEN p.facts END AS facts,v.photo_key
    FROM products p JOIN sellers s ON s.id=p.seller_id LEFT JOIN product_variants v ON v.product_id=p.id AND v.id=?
    WHERE p.id=? AND ${visible(db)} AND (CAST(? AS TEXT) IS NULL OR v.id IS NOT NULL)`,variant||null,id,variant||null).first();
  if (!row) fail(404,'not_found');
  const photo=await selectedListingPhoto(row.photo,row.facts,row.photo_key);
  if (photo?.startsWith('data:')) return inlinePhoto(photo);
  if (!photo?.startsWith('https://')) fail(404,'not_found');
  return new Response(null,{status:302,headers:{location:photo,'cache-control':'no-store','referrer-policy':'no-referrer'}});
}

const shipmentMoves = {
  pending:['accepted','cancelled'],
  accepted:['ready','cancelled'],
  ready:['picked_up','cancelled'],
  picked_up:['out_for_delivery','delivered','delivery_failed'],
  out_for_delivery:['delivered','delivery_failed'],
  delivery_failed:['out_for_delivery','returned']
};

const shipmentScope = `FROM shipments sh JOIN orders o ON o.id=sh.order_id
  JOIN sellers s ON s.id=sh.seller_id`;
const shipmentStatusSql="CASE WHEN sh.status='pending' AND sh.seller_received_at IS NOT NULL THEN 'accepted' ELSE sh.status END";
const shipmentColumns = `sh.id,sh.order_id,o.created_at AS placed_at,${shipmentStatusSql} AS status,sh.subtotal,sh.delivery,sh.collected,
  sh.carrier_id,sh.updated_at,o.payment_mode,sh.seller_received_at,sh.cancellation_requested_at,s.name AS seller`;
const supportCancellationStates=['accepted','ready','picked_up','out_for_delivery','delivery_failed'];

function timestampMs(value) {
  if (value instanceof Date) return value.getTime();
  return Date.parse(String(value).replace(' ','T').replace(/(T\d\d:\d\d:\d\d)$/,'$1Z'));
}

async function scheduleHistory(db,includeDraft=false) {
  const records=await rows(db,`SELECT created_at,note FROM marketplace_audit
    WHERE kind='seller_schedule' ${includeDraft?'':"AND decision='activated'"} ORDER BY created_at DESC,id DESC`);
  return records.map(record=>({from:timestampMs(record.created_at),settings:JSON.parse(record.note)}));
}

async function shipmentList(db, request, role, user) {
  const query=new URL(request.url).searchParams;
  const ref=(query.get('ref')||'').trim().toLowerCase().replace(/^#/,'');
  const state=query.get('status')||'';
  if ((ref && !/^[a-f0-9]{8}$/.test(ref) && !uuid.test(ref)) ||
      (state && !Object.keys(shipmentMoves).concat('delivered','returned','cancelled').includes(state))) fail(400,'invalid_fields');
  const params=[];
  const filters=[];
  if (role==='seller') { filters.push('sh.seller_id=?'); params.push(user.id); }
  if (ref) { filters.push('LOWER(sh.order_id) LIKE ?'); params.push(ref+'%'); }
  if (state) { filters.push(shipmentStatusSql+'=?'); params.push(state); }
  if (role==='admin' && query.get('cancellation')==='1') {
    filters.push("sh.cancellation_requested_at IS NOT NULL AND sh.status NOT IN ('cancelled','returned','delivered')");
  }
  const shipments=await rows(db,`SELECT ${shipmentColumns}${role==='admin'?`,o.shipping_address,o.buyer_email,sh.seller_id='${houseId}' AS owned`:''} ${shipmentScope}
    ${filters.length?'WHERE '+filters.join(' AND '):''} ORDER BY sh.updated_at DESC,sh.id LIMIT 100`,...params);
  const history=await scheduleHistory(db);
  for (const shipment of shipments) {
    if(role==='admin')shipment.owned=Boolean(shipment.owned);
    if (!['pending','accepted'].includes(shipment.status) || shipment.cancellation_requested_at) continue;
    const accepted=shipment.status==='accepted';
    const start=timestampMs(accepted?shipment.seller_received_at:shipment.placed_at);
    const schedule=history.find(entry=>entry.from<=start)?.settings;
    if (!schedule) continue;
    const hours=accepted?schedule.prepareHours:schedule.acceptHours;
    shipment.windows=workingWindows(start,hours,schedule);
    shipment.serverTime=Date.now();
  }
  return shipments;
}

async function shipmentTimeline(db, id, user, role) {
  if (!uuid.test(id)) fail(404,'not_found');
  const owner = role==='seller' ? 'sh.seller_id' : 'o.buyer_id';
  const events = await rows(db,`SELECT e.status,e.created_at FROM shipments sh JOIN orders o ON o.id=sh.order_id
    LEFT JOIN shipment_events e ON e.shipment_id=sh.id
    WHERE sh.id=? AND ${owner}=? ORDER BY e.revision`,id,user.id);
  if (!events.length) fail(404,'not_found');
  return json(events[0].status===null ? [] : events);
}

// Separate physical delivery from COD evidence. One immutable confirmation
// per shipment, keyed by shipment ID. Replays do not alter cash or audit.
async function collectionEvidence(db,id) {
  const row=await statement(db,`SELECT note,actor AS recorded_by,created_at FROM marketplace_audit
    WHERE id=? AND kind='shipment_collection'`,'shipment-collection:'+id).first();
  if(!row)return null;
  return {...JSON.parse(row.note),recorded_by:row.recorded_by,created_at:row.created_at};
}
async function recordCollection(db,user,id,data) {
  const amount=integer(data.amount,0,Number.MAX_SAFE_INTEGER),reference=text(data.reference,3,120),note=text(data.note,5,300);
  if(data.confirmed!==true) fail(400,'invalid_fields');
  const evidence={amount,reference,note};
  const shipment=await statement(db,`SELECT sh.status,sh.collected,sh.subtotal,sh.delivery,o.payment_mode,o.currency
    FROM shipments sh JOIN orders o ON o.id=sh.order_id WHERE sh.id=?`,id).first();
  if(!shipment) fail(404,'not_found');
  if(shipment.status!=='delivered'||shipment.payment_mode!=='cod'||shipment.currency!=='SYP'||amount>shipment.subtotal+shipment.delivery)
    fail(409,'collection_unavailable');
  const operation=crypto.randomUUID();
  const [changed]=await db.batch([
    statement(db,`UPDATE shipments SET collected=?,operation_id=?,revision=revision+1
      WHERE id=? AND status='delivered' AND collected IS NULL AND ?<=subtotal+delivery
        AND EXISTS(SELECT 1 FROM orders o WHERE o.id=shipments.order_id AND o.payment_mode='cod' AND o.currency='SYP')`,
      amount,operation,id,amount),
    statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
      SELECT ?,?,id,'shipment_collection','confirmed',? FROM shipments WHERE id=? AND operation_id=?`,
      'shipment-collection:'+id,user.email,JSON.stringify(evidence),id,operation)
  ]);
  const existing=await collectionEvidence(db,id);
  if(changed.meta.changes) return json({ok:true,evidence:existing},201);
  if(existing&&existing.amount===amount&&existing.reference===reference&&existing.note===note)
    return json({ok:true,evidence:existing});
  fail(409,existing?'collection_conflict':'collection_unavailable');
}
const carrierReceiptColumns = `reference,amount,allocated,amount-allocated AS remaining,
  CAST(received_on AS TEXT) AS received_on,recorded_by,created_at`;
async function recordCarrierCashReceipt(db,user,data) {
  const reference=text(data.reference,3,120),amount=integer(data.amount,1,Number.MAX_SAFE_INTEGER);
  const receivedOn=text(data.received_on,10,10);
  const today=new Intl.DateTimeFormat('en-CA',{dateStyle:'short',timeZone:'Asia/Damascus'}).format(new Date());
  const receivedAt=Date.parse(receivedOn+'T00:00:00Z');
  if(data.confirmed!==true||!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)||!Number.isFinite(receivedAt)||
    new Date(receivedAt).toISOString().slice(0,10)!==receivedOn||receivedOn<'0001-01-01'||receivedOn>today) fail(400,'invalid_fields');
  let inserted;
  try {
    inserted=await statement(db,`INSERT INTO carrier_cash_receipts(reference,amount,received_on,recorded_by)
      VALUES(?,?,?,?) ON CONFLICT(reference) DO NOTHING`,reference,amount,receivedOn,user.email).run();
  } catch(error) {
    if(error.message.includes('carrier_receipt_legacy_reference'))fail(409,'carrier_receipt_legacy_reference');
    throw error;
  }
  const receipt=await statement(db,`SELECT ${carrierReceiptColumns} FROM carrier_cash_receipts WHERE reference=?`,reference).first();
  if(!receipt||receipt.amount!==amount||receipt.received_on!==receivedOn)fail(409,'carrier_receipt_conflict');
  return json({ok:true,receipt},inserted.meta.changes?201:200);
}
async function recordCarrierRemittance(db, user, shipmentId, data) {
  const reference=text(data.reference,3,120);
  const amount=integer(data.amount,1,Number.MAX_SAFE_INTEGER);
  if (data.confirmed!==true) fail(400,'invalid_fields');
  try {
    const inserted=await statement(db,`INSERT INTO carrier_remittances(id,shipment_id,reference,amount,recorded_by)
      SELECT ?,sh.id,?,?,? FROM shipments sh WHERE sh.id=?
      ON CONFLICT(shipment_id,reference) DO NOTHING`,crypto.randomUUID(),reference,amount,user.email,shipmentId).run();
    if (inserted.meta.changes) return json({ok:true},201);
  } catch (error) {
    if (error.message.includes('carrier_remittance_outside_collection')) fail(409,'carrier_remittance_outside_collection');
    if (error.message.includes('carrier_receipt_required')) fail(409,'carrier_receipt_required');
    if (error.message.includes('carrier_receipt_exhausted')) fail(409,'carrier_receipt_exhausted');
    throw error;
  }
  const match=await statement(db,'SELECT amount FROM carrier_remittances WHERE shipment_id=? AND reference=?',shipmentId,reference).first();
  if (!match) fail(404,'not_found');
  if (match.amount!==amount) fail(409,'remittance_reference_conflict');
  return json({ok:true});
}

async function recordSellerPayout(db, user, shipmentId, data) {
  const reference=text(data.reference,3,120);
  const amount=integer(data.amount,1,Number.MAX_SAFE_INTEGER);
  const paidOn=text(data.paid_on,10,10);
  const today=new Intl.DateTimeFormat('en-CA',{dateStyle:'short',timeZone:'Asia/Damascus'}).format(new Date());
  const paidAt=Date.parse(paidOn+'T00:00:00Z');
  if (data.confirmed!==true || !/^\d{4}-\d{2}-\d{2}$/.test(paidOn) ||
      !Number.isFinite(paidAt) || new Date(paidAt).toISOString().slice(0,10)!==paidOn ||
      paidOn<'0001-01-01' || paidOn>today) fail(400,'invalid_fields');
  try {
    const inserted=await statement(db,`INSERT INTO seller_payout_receipts(id,shipment_id,reference,amount,paid_on,recorded_by)
      SELECT ?,sh.id,?,?,?,? FROM shipments sh WHERE sh.id=?
      ON CONFLICT(shipment_id,reference) DO NOTHING`,crypto.randomUUID(),reference,amount,paidOn,user.email,shipmentId).run();
    if (inserted.meta.changes) return json({ok:true},201);
  } catch (error) {
    if (error.message.includes('payout_outside_remittance')) fail(409,'payout_outside_remittance');
    throw error;
  }
  const match=await statement(db,'SELECT amount,CAST(paid_on AS TEXT) AS paid_on FROM seller_payout_receipts WHERE shipment_id=? AND reference=?',shipmentId,reference).first();
  if (!match) fail(404,'not_found');
  if (match.amount!==amount || match.paid_on!==paidOn) fail(409,'payout_reference_conflict');
  return json({ok:true});
}

async function updateShipment(db, env, user, role, id, data) {
  const shipment=await statement(db,`SELECT sh.*,o.buyer_id,o.shipping_address,s.name AS seller ${shipmentScope} WHERE sh.id=?`,id).first();
  if (!shipment || (role==='seller'&&shipment.seller_id!==user.id) ||
      (role==='buyer'&&shipment.buyer_id!==user.id)) fail(404,'not_found');
  const current=shipment.status==='pending'&&shipment.seller_received_at?'accepted':shipment.status;
  if (role==='buyer' && data.state==='request_cancellation') {
    if (!supportCancellationStates.includes(current)) fail(409,'shipment_changed');
    if (shipment.cancellation_requested_at) return json({ok:true});
    const operation=crypto.randomUUID();
    const [changed]=await db.batch([
      statement(db,`UPDATE shipments SET cancellation_requested_at=CURRENT_TIMESTAMP,operation_id=?,revision=revision+1
        WHERE id=? AND revision=?`,operation,id,shipment.revision),
      statement(db,`INSERT INTO shipment_events(id,shipment_id,status,revision,source,actor)
        SELECT ?,id,'cancellation_requested',revision,'buyer',? FROM shipments WHERE id=? AND operation_id=?`,
        operation,user.email,id,operation),
      statement(db,`INSERT INTO notifications(id,recipient_id,kind,target_id)
        SELECT ?,NULL,'admin_shipment_cancellation',id FROM shipments WHERE id=? AND operation_id=?`,
        'shipment-cancellation:'+operation,id,operation)
    ]);
    if (!changed.meta.changes) fail(409,'shipment_changed');
    return json({ok:true});
  }
  if (role==='admin' && data.state==='dismiss_cancellation') {
    if (!supportCancellationStates.includes(current) || !shipment.cancellation_requested_at) fail(409,'shipment_changed');
    const operation=crypto.randomUUID();
    const note=text(data.note,3,300);
    const [changed]=await db.batch([
      statement(db,`UPDATE shipments SET cancellation_requested_at=NULL,operation_id=?,revision=revision+1
        WHERE id=? AND revision=?`,operation,id,shipment.revision),
      statement(db,`INSERT INTO shipment_events(id,shipment_id,status,revision,source,actor,note)
        SELECT ?,id,'cancellation_dismissed',revision,'admin',?,? FROM shipments WHERE id=? AND operation_id=?`,
        operation,user.email,note,id,operation)
    ]);
    if (!changed.meta.changes) fail(409,'shipment_changed');
    return json({ok:true});
  }
  let state=data.state;
  let source=role;
  let carrierId=shipment.carrier_id;
  let collected=null;
  let note='';
  if (role==='admin') {
    if (state==='demo') {
      if (!env.MOMTY_DEMO_CARRIER) fail(403,'forbidden');
      if (!['ready','picked_up','out_for_delivery'].includes(shipment.status)) fail(409,'shipment_changed');
      const simulated=await env.MOMTY_DEMO_CARRIER(shipment);
      ({state,carrierId,collected}=simulated);
      source='joud_demo';
    } else {
      if (['accepted','ready'].includes(state)) fail(403,'forbidden');
      note=text(data.note,3,300);
      if (data.tracking) carrierId=text(data.tracking,1,100);
      if (state==='delivered'&&data.collected!=null) fail(400,'collection_separate');
    }
  } else {
    if (role==='seller' && !['accepted','ready','cancelled'].includes(state)) fail(403,'forbidden');
    if (role==='buyer' && (state!=='cancelled' || current!=='pending')) fail(403,'forbidden');
    if (role==='seller' && state==='cancelled' && current!=='pending') fail(409,'shipment_changed');
  }
  if ((state==='ready'&&shipment.cancellation_requested_at)||!shipmentMoves[current]?.includes(state)) fail(409,'shipment_changed');
  if (state==='ready' && env.MOMTY_DEMO_CARRIER) {
    const booked=await env.MOMTY_DEMO_CARRIER({...shipment,status:'ready'},'book');
    carrierId=booked.carrierId;
  }
  const itemState={accepted:'accepted',ready:'accepted',picked_up:'accepted',out_for_delivery:'accepted',delivery_failed:'accepted',
    delivered:'completed',cancelled:'declined',returned:'declined'}[state];
  const fulfillment={accepted:'accepted',ready:'preparing',picked_up:'shipped',out_for_delivery:'shipped',delivery_failed:'delivery_failed',
    delivered:'delivered',cancelled:'cancelled',returned:'cancelled'}[state];
  const operation=crypto.randomUUID();
  const [changed]=await db.batch([
    statement(db,`UPDATE shipments SET status=?,carrier_id=?,collected=?,operation_id=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP,
      seller_received_at=CASE WHEN ?='accepted' THEN CURRENT_TIMESTAMP ELSE seller_received_at END
      WHERE id=? AND revision=?`,state==='accepted'?'pending':state,carrierId,collected,operation,state,id,shipment.revision),
    statement(db,`UPDATE order_items SET state=?,fulfillment=?,tracking=?,operation_actor=?,operation_note=?
      WHERE order_id=? AND seller_id=? AND EXISTS (SELECT 1 FROM shipments WHERE id=? AND operation_id=?)`,
      itemState,fulfillment,carrierId,user.email,note,shipment.order_id,shipment.seller_id,id,operation),
    statement(db,`INSERT INTO shipment_events(id,shipment_id,status,revision,source,actor,note)
      SELECT ?,id,?,revision,?,?,? FROM shipments WHERE id=? AND operation_id=?`,operation,state,source,user.email,note,id,operation)
  ]);
  if (!changed.meta.changes) fail(409,'shipment_changed');
  return json({ok:true});
}

async function campaignRoute(db,method,data,user,staff) {
  const settings=await statement(db,'SELECT commission_bps,updated_by FROM marketplace_settings WHERE id=1').first();
  const rate=settings?.updated_by?settings.commission_bps:null;
  if(method==='GET'){
    const campaigns=await rows(db,'SELECT id,title,starts_at,ends_at,commission_bps,discount_bps,cancelled FROM campaigns ORDER BY starts_at DESC LIMIT 50');
    const entries=await rows(db,`SELECT cp.*,p.name_en,p.name_ar,p.photo AS cover,CASE WHEN v.photo_key IS NOT NULL THEN p.facts END AS facts,v.photo_key,s.name AS shop,v.label,p.review_revision FROM campaign_prices cp
      JOIN products p ON p.id=cp.product_id JOIN sellers s ON s.id=p.seller_id LEFT JOIN product_variants v ON v.id=cp.option_key AND v.product_id=p.id
      WHERE cp.campaign_id IN (SELECT id FROM campaigns ORDER BY starts_at DESC LIMIT 50) ${staff?'':'AND p.seller_id=?'}`,...(staff?[]:[user.id]));
    const prices=await Promise.all(entries.map(async ({cover,facts,photo_key,...entry})=>({...entry,photo:await selectedListingPhoto(cover,facts,photo_key)})));
    const bundlePrices=await rows(db,`SELECT bc.*,s.name AS shop, a.name_ar AS first_ar,a.name_en AS first_en,
      z.name_ar AS second_ar,z.name_en AS second_en,b.first_net+b.second_net AS regular FROM bundle_campaigns bc JOIN shop_bundles b ON b.id=bc.bundle_id
      JOIN sellers s ON s.id=b.seller_id JOIN products a ON a.id=b.first_id JOIN products z ON z.id=b.second_id
      WHERE bc.campaign_id IN (SELECT id FROM campaigns ORDER BY starts_at DESC LIMIT 50) ${staff?'':'AND b.seller_id=?'}`,...staff?[]:[user.id]);
    return json({campaigns,prices,rate,bundlePrices});
  }
  if(staff&&method==='POST'){
    const start=integer(data.start,1,4102444800000),end=integer(data.end,start+60000,4102444800000);
    if (end<=Date.now()||rate==null||rate<=0) fail(400,'campaign_terms');
    const id=crypto.randomUUID(),title=text(data.title,2,100);
    const commission=integer(data.commission,0,rate-1),discount=integer(data.discount,1,9999);
    if(await statement(db,'SELECT id FROM campaigns WHERE cancelled=0 AND starts_at<? AND ends_at>?',end,start).first()) fail(409,'campaign_overlap');
    await db.batch([
      statement(db,'INSERT INTO campaigns(id,title,actor,starts_at,ends_at,commission_bps,discount_bps) VALUES(?,?,?,?,?,?,?)',id,title,user.email,start,end,commission,discount),
      statement(db,`INSERT INTO notifications(id,recipient_id,kind,target_id) SELECT ?||s.id,s.id,'seller_campaign_open',? FROM sellers s
        WHERE s.state='approved' AND EXISTS(SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)`,id+':',id)
    ]);
    return json({id},201);
  }
  if(staff&&method==='PATCH'){
    const result=await statement(db,'UPDATE campaigns SET cancelled=1 WHERE id=? AND cancelled=0',text(data.id,36,36)).run();
    if(!result.meta.changes) fail(409,'campaign_terms');
    return json({ok:true});
  }
  if(!staff&&method==='POST'){
    const id=text(data.id,36,36);
    const campaign=await statement(db,'SELECT * FROM campaigns WHERE id=? AND cancelled=0 AND ends_at>?',id,Date.now()).first();
    if(!campaign||rate==null||campaign.commission_bps>=rate)fail(409,'campaign_terms');
    if(data.bundle||data.bundles!==undefined){
      const bulk=data.bundles!==undefined;
      const entries=bulk?data.bundles:[data];
      if(!Array.isArray(entries)||!entries.length||new Set(entries.map(e=>e?.bundle)).size!==entries.length)fail(400,'campaign_terms');
      const eligible=await rows(db,`SELECT b.id,b.first_net,b.second_net FROM shop_bundles b
        WHERE b.seller_id=? AND ${liveBundle} AND ${campaignEligible(db)}`,user.id);
      const offers=new Map(eligible.map(b=>[b.id,b]));
      // Validate the entire selection before one atomic batch. Bulk enrollment never reprices an existing entry.
      const changes=entries.map(entry=>{
        const b=offers.get(entry?.bundle);
        if(!b)fail(409,'campaign_terms');
        const base=b.first_net+b.second_net;
        const net=integer(entry.syp,2,Math.floor(base*(10000-campaign.discount_bps)/1000000))*100;
        const first=Math.max(1,Math.min(net-1,Math.round(net*b.first_net/base)));
        return statement(db,`INSERT INTO bundle_campaigns(bundle_id,campaign_id,first_price,second_price) VALUES(?,?,?,?)
          ON CONFLICT(bundle_id,campaign_id) DO ${bulk?'NOTHING':'UPDATE SET first_price=excluded.first_price,second_price=excluded.second_price'}`,b.id,id,first,net-first);
      });
      await db.batch(changes);
      return json({ok:true});
    }
    const productId=text(data.product,36,36);
    const product=await statement(db,`SELECT id,price,review_revision FROM products WHERE id=? AND seller_id=? AND state='active' AND review_state='approved' AND paused=0 AND archived=0 AND currency='SYP'`,productId,user.id).first();
    if(!product||product.review_revision!==data.revision)fail(409,'listing_changed');
    const options=await rows(db,'SELECT id,price FROM product_variants WHERE product_id=?',productId);
    if(!options.length)options.push({id:'',price:product.price});
    if(!Array.isArray(data.prices)||data.prices.length!==options.length)fail(400,'campaign_terms');
    const changes=options.map(option=>{
      const price=integer(data.prices.find(p=>p?.option===option.id)?.price,1,Math.floor(option.price*(10000-campaign.discount_bps)/10000));
      return statement(db,`INSERT INTO campaign_prices(campaign_id,product_id,option_key,base_price,offer_price,revision)
        VALUES(?,?,?,?,?,?) ON CONFLICT(product_id,option_key,campaign_id) DO UPDATE SET offer_price=excluded.offer_price,base_price=excluded.base_price,revision=excluded.revision`,
        id,productId,option.id,option.price,price,product.review_revision);
    });
    await db.batch(changes);
    return json({ok:true});
  }
  fail(405,'invalid_fields');
}

// Event services are a browse-only directory, deliberately separate from orderable products.
const eventServicesEnabled = env => env.MOMTY_EVENT_SERVICES_ENABLED === '1';
const eventTypes = new Set(Object.keys(eventCategories));
const eligibleEventSeller = "s.state='approved' AND EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)";
const eventSellerGuard = "EXISTS (SELECT 1 FROM sellers s WHERE s.id=event_services.seller_id AND "+eligibleEventSeller+")";
const eventView = item => ({...item,photos:JSON.parse(item.photos)});
const publicEventView = ({photo_count,...item}) => ({...item,photos:Array.from({length:photo_count},(_,index)=>'/api/event-services/'+item.id+'/photo?index='+index)});
async function eventFields(data) {
  if (!eventTypes.has(data.event_type)) fail(400,'invalid_fields');
  const photos=await listingPhotos(data.photos,MIN_LISTING_PHOTOS);
  if(photos.some(photo=>!photo.startsWith('data:image/')))fail(400,'photo_invalid');
  return [data.event_type,text(data.title_en,2,100),text(data.title_ar,2,100),
    text(data.description_en,10,1600),text(data.description_ar,10,1600),
    text(data.city,2,100),JSON.stringify(photos)];
}
async function eventServiceRoute(db,request,path,user,data,scope) {
  const method=request.method;
  const base=scope==='public'?'/api/event-services':'/api/'+scope+'/event-services';
  const photoRoute=scope==='public' && path.match(/^\/api\/event-services\/([a-f0-9-]{36})\/photo$/i);
  if(photoRoute&&method==='GET'){
    const raw=new URL(request.url).searchParams.get('index');
    if(!/^[0-4]$/.test(raw||''))fail(404,'not_found');
    const item=await statement(db,`SELECT e.photos FROM event_services e JOIN sellers s ON s.id=e.seller_id
      WHERE e.id=? AND e.state='approved' AND ${eligibleEventSeller}`,photoRoute[1]).first();
    if(!item)fail(404,'not_found');
    return inlinePhoto(JSON.parse(item.photos)[Number(raw)]);
  }
  const id=path.startsWith(base+'/')?path.slice(base.length+1):null;
  if (id&&!/^[a-f0-9-]{36}$/i.test(id)) fail(404,'not_found');
  if(scope==='public'&&method==='GET'&&path===base) {
    const type=new URL(request.url).searchParams.get('type');
    const page=integer(Number(new URL(request.url).searchParams.get('page')||1),1,1000);
    if(type&&!eventTypes.has(type)) fail(400,'invalid_fields');
    const photoCount=db.dialect==='postgres'?'jsonb_array_length(e.photos::jsonb)':'json_array_length(e.photos)';
    const records=await rows(db,`SELECT e.id,e.event_type,e.title_en,e.title_ar,e.description_en,e.description_ar,e.city,${photoCount} AS photo_count,s.name AS seller
      FROM event_services e JOIN sellers s ON s.id=e.seller_id WHERE e.state='approved' AND ${eligibleEventSeller}
      AND (CAST(? AS TEXT) IS NULL OR e.event_type=?) ORDER BY e.updated_at DESC,e.id LIMIT 9 OFFSET ?`,
      type||null,type||null,(page-1)*8);
    return json({items:records.slice(0,8).map(publicEventView),has_next:records.length>8});
  }
  if(scope==='seller') {
    if(method==='GET'&&path===base) return json((await rows(db,"SELECT id,seller_id,event_type,title_en,title_ar,description_en,description_ar,city,photos,state,revision,review_note,created_at,updated_at FROM event_services WHERE seller_id=? ORDER BY updated_at DESC,id",user.id)).map(eventView));
    if(method==='POST'&&path===base) {
      const values=await eventFields(data), newId=crypto.randomUUID();
      const result=await statement(db,`INSERT INTO event_services (id,seller_id,event_type,title_en,title_ar,description_en,description_ar,city,photos)
        SELECT ?,s.id,?,?,?,?,?,?,? FROM sellers s WHERE s.id=? AND ${eligibleEventSeller}`,newId,...values,user.id).run();
      if(!result.meta.changes) fail(403,'agreement_required');
      return json({id:newId,revision:1},201);
    }
    if(method==='PATCH'&&id) {
      const revision=integer(data.revision,1,1000000000);
      const existing=await statement(db,"SELECT id FROM event_services WHERE id=? AND seller_id=?",id,user.id).first();
      if(!existing) fail(404,'not_found');
      const withdraw=data.action==='withdraw';
      const values=withdraw?[]:await eventFields(data);
      const edits=withdraw?"state='hidden'":"event_type=?,title_en=?,title_ar=?,description_en=?,description_ar=?,city=?,photos=?,state='pending',review_note=''";
      const result=await statement(db,`UPDATE event_services SET ${edits},revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND seller_id=? AND revision=? AND ${eventSellerGuard}`,...values,id,user.id,revision).run();
      if(!result.meta.changes) fail(409,'stale_revision');
      return json({ok:true,revision:revision+1});
    }
  }
  if(scope==='admin') {
    if(method==='GET'&&path===base) return json((await rows(db,"SELECT e.*,s.name AS seller FROM event_services e JOIN sellers s ON s.id=e.seller_id ORDER BY e.updated_at DESC,e.id")).map(eventView));
    if(method==='PATCH'&&id) {
      const revision=integer(data.revision,1,1000000000);
      if(!['approve','reject','hide'].includes(data.decision)) fail(400,'invalid_fields');
      const state={approve:'approved',reject:'rejected',hide:'hidden'}[data.decision];
      if(state==='approved'&&data.confirmed!==true) fail(400,'invalid_fields');
      const note=state==='approved'?'':text(data.note,2,800);
      const guard=state==='hidden'?"state IN ('approved','pending')":state==='approved'?"state='pending' AND "+eventSellerGuard:"state='pending'";
      const result=await statement(db,`UPDATE event_services SET state=?,review_note=?,moderation_actor=?,moderated_at=CURRENT_TIMESTAMP,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND revision=? AND ${guard}`,state,note,user.email,id,revision).run();
      if(!result.meta.changes) fail(409,'stale_revision');
      return json({ok:true,revision:revision+1});
    }
  }
  fail(404,'not_found');
}
async function isActiveCategory(db,key) {
  if(typeof key!=='string'||!key||key.length>50)return false;
  return Boolean(await statement(db,'SELECT 1 FROM catalog_categories WHERE key=? AND active=1',key).first());
}
function categoryFields(data,withKey=true) {
  const en=text(data.name_en,2,80),ar=text(data.name_ar,2,80);
  const normalizedEn=normalizeSearch(en).replace(/\s+/g,' '),normalizedAr=normalizeSearch(ar).replace(/\s+/g,' ');
  if(!normalizedEn||!normalizedAr||!categoryDepartments.includes(data.department))fail(400,'invalid_fields');
  const order=integer(data.sort_order,0,10000),department=data.department;
  const fields=[department,en,ar,normalizedEn,normalizedAr,order];
  if(!withKey)return fields;
  const key=String(data.key||normalizedEn.replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')).trim().toLowerCase();
  if(!/^[a-z][a-z0-9_-]{1,47}$/.test(key)||['all','other','others','cosmetics','services','events'].includes(key)||Object.hasOwn(eventCategories,key))fail(400,'invalid_fields');
  if(data.confirmed!==true)fail(400,'invalid_fields');
  return [key,...fields];
}
const categoryInsert = 'INSERT INTO catalog_categories(key,department,name_en,name_ar,normalized_en,normalized_ar,sort_order,updated_by) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING';
async function taxonomyAdminRoute(db,request,path,user,data) {
  const method=request.method;
  if(method==='GET'&&path==='/api/admin/categories'){
    const focus=(new URL(request.url).searchParams.get('focus')||'').slice(0,50);
    const [categories,requests]=await Promise.all([
      rows(db,`SELECT c.key,c.department,c.name_en,c.name_ar,c.sort_order,c.active,c.revision,c.updated_at,
        (SELECT COUNT(*) FROM products p WHERE p.category=c.key) AS product_count
        FROM catalog_categories c ORDER BY c.active DESC,c.department,c.sort_order,c.key`),
      rows(db,`SELECT r.id,r.seller_id,s.name AS shop,r.proposed_name,r.state,r.resolved_category,r.review_note,r.revision,r.created_at
        FROM seller_category_requests r JOIN sellers s ON s.id=r.seller_id ORDER BY CASE WHEN r.id=? THEN 0 WHEN r.state='pending' THEN 1 ELSE 2 END,r.created_at DESC,r.id LIMIT 250`,focus)
    ]);
    return json({categories,requests});
  }
  if(method==='POST'&&path==='/api/admin/categories'){
    const fields=categoryFields(data);
    const result=await statement(db,categoryInsert,...fields,user.email).run();
    if(!result.meta.changes)fail(409,'category_duplicate');
    return json({key:fields[0]},201);
  }
  const categoryMatch=path.match(/^\/api\/admin\/categories\/([a-z][a-z0-9_-]{1,47})$/);
  if(method==='PATCH'&&categoryMatch){
    const key=categoryMatch[1],revision=integer(data.revision,1,Number.MAX_SAFE_INTEGER);
    if(data.action==='archive'){
      if(data.confirmed!==true)fail(400,'invalid_fields');
      const result=await statement(db,`UPDATE catalog_categories SET active=0,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP
          WHERE key=? AND active=1 AND revision=?`,user.email,key,revision).run();
      if(!result.meta.changes)fail(409,'category_changed');
      return json({ok:true});
    }
    if(data.action!=='edit')fail(400,'invalid_fields');
    const [department,en,ar,normalizedEn,normalizedAr,order]=categoryFields(data,false);
    // Do not edit an archived category or restore it implicitly.
    const result=await statement(db,`UPDATE catalog_categories SET department=?,name_en=?,name_ar=?,normalized_en=?,normalized_ar=?,sort_order=?,revision=revision+1,updated_by=?,updated_at=CURRENT_TIMESTAMP
      WHERE key=? AND active=1 AND revision=?`,department,en,ar,normalizedEn,normalizedAr,order,user.email,key,revision).run();
    if(!result.meta.changes)fail(409,'category_changed');
    return json({ok:true});
  }
  const match=path.match(/^\/api\/admin\/category-requests\/([a-f0-9-]+)$/i);
  if(method==='PATCH'&&match&&uuid.test(match[1])){
    const id=match[1],revision=integer(data.revision,1,Number.MAX_SAFE_INTEGER);
    if(data.decision==='reject'){
      const change=await statement(db,`UPDATE seller_category_requests SET state='rejected',review_note=?,reviewed_by=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND revision=? AND state='pending' AND decision_token IS NULL`,text(data.note,2,500),user.email,id,revision).run();
      if(!change.meta.changes)fail(409,'category_changed');
      return json({ok:true});
    }
    if(data.decision==='map'){
      if(typeof data.key!=='string'||data.key.length>48)fail(400,'invalid_fields');
      const change=await statement(db,`UPDATE seller_category_requests SET state='approved',resolved_category=?,reviewed_by=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND revision=? AND state='pending' AND decision_token IS NULL
          AND EXISTS (SELECT 1 FROM catalog_categories WHERE key=? AND active=1)`,data.key,user.email,id,revision,data.key).run();
      if(!change.meta.changes)fail(409,'category_changed');
      return json({ok:true});
    }
    if(data.decision!=='create')fail(400,'invalid_fields');
    const fields=categoryFields(data),key=fields[0],token=crypto.randomUUID();
    // Claim the request inside one transaction before inserting the category.
    // A racing decision cannot insert an orphan category; duplicate labels leave
    // the request pending so staff can explicitly map an existing category.
    const result=await db.batch([
      statement(db,`UPDATE seller_category_requests SET decision_token=? WHERE id=? AND revision=? AND state='pending' AND decision_token IS NULL`,token,id,revision),
      statement(db,`INSERT INTO catalog_categories(key,department,name_en,name_ar,normalized_en,normalized_ar,sort_order,updated_by)
        SELECT ?,?,?,?,?,?,?,? FROM seller_category_requests WHERE id=? AND decision_token=? ON CONFLICT DO NOTHING`,...fields,token,id,token),
      statement(db,`UPDATE seller_category_requests SET state='approved',resolved_category=?,reviewed_by=?,decision_token=NULL,revision=revision+1,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND decision_token=? AND EXISTS(SELECT 1 FROM catalog_categories WHERE key=? AND updated_by=? AND active=1)`,key,user.email,id,token,key,token),
      statement(db,`UPDATE catalog_categories SET updated_by=? WHERE key=? AND updated_by=?`,user.email,key,token),
      statement(db,`UPDATE seller_category_requests SET decision_token=NULL WHERE id=? AND decision_token=? AND state='pending'`,id,token)
    ]);
    if(!result[0].meta.changes)fail(409,'category_changed');
    if(!result[2].meta.changes)fail(409,'category_duplicate');
    return json({ok:true,key});
  }
  fail(404,'not_found');
}
async function categoryRequestRoute(db,request,user,data){
  if(request.method==='GET')return json(await rows(db,`SELECT r.id,r.proposed_name,r.state,r.resolved_category,r.review_note,r.revision,r.created_at,c.name_en,c.name_ar,c.active
    FROM seller_category_requests r LEFT JOIN catalog_categories c ON c.key=r.resolved_category WHERE r.seller_id=? ORDER BY CASE WHEN r.id=? THEN 0 ELSE 1 END,r.created_at DESC,r.id LIMIT 150`,user.id,(new URL(request.url).searchParams.get('focus')||'').slice(0,50)));
  if(request.method!=='POST')fail(405,'method_not_allowed');
  const name=text(data.name,2,100),normalized=normalizeSearch(name).replace(/\s+/g,' ');
  if(!normalized)fail(400,'invalid_fields');
  const id=crypto.randomUUID();
  // Active exact matches return a category rather than creating redundant requests.
  const existing=await statement(db,'SELECT key FROM catalog_categories WHERE active=1 AND (normalized_en=? OR normalized_ar=?)',normalized,normalized).first();
  if(existing)return json({state:'available',key:existing.key});
  const change=await statement(db,`INSERT INTO seller_category_requests(id,seller_id,proposed_name,normalized_name)
    VALUES(?,?,?,?) ON CONFLICT DO NOTHING`,id,user.id,name,normalized).run();
  if(change.meta.changes)return json({id,state:'pending'},201);
  const existingRequest=await statement(db,`SELECT id,state,resolved_category AS key,review_note FROM seller_category_requests WHERE seller_id=? AND normalized_name=?`,user.id,normalized).first();
  if(!existingRequest)fail(409,'category_changed');
  return json(existingRequest);
}

async function scopedEnvironment(request,env,path) {
  if(!env.MOMTY_TEST_ROUTING || /^\/api\/(?:v1\/)?auth\//.test(path))return env;
  const identity=await accountIdentity(request,env,path.startsWith('/api/v1/'));
  // The public pre-launch preview exposes ONLY published, read-only catalog endpoints.
  // No unauthenticated or ordinary session can select test orders, writes, or staff APIs.
  const membership=identity?await statement(env.DB,'SELECT role FROM test_mode_accounts WHERE account_id=?',identity.id).first():null;
  if(!membership){
    const preview=env.MOMTY_PUBLIC_TEST_CATALOG===true && env.VERCEL_ENV==='production' &&
      env.MOMTY_LIVE_CHECKOUT_APPROVED!=='1' && env.MOMTY_CHECKOUT_MODE!=='cod';
    const scoped={...env,RESOLVED_NATIVE_IDENTITY:identity,MOMTY_CATALOG_PREVIEW:preview};
    const publicRead=/^\/api\/(?:v1\/)?(?:categories|products(?:\/[a-f0-9-]+(?:\/(?:recommendations|reviews|delivery-estimate|photo))?)?|stores(?:\/[a-f0-9]{32})?|(?:clips|review-media)\/[a-f0-9-]{36})$/i.test(path);
    const publicBasket=request.method==='POST'&&path==='/api/basket/progress';
    if(preview&&((request.method==='GET'&&publicRead)||publicBasket)){
      if(!env.MOMTY_TEST_DB)fail(503,'service_unavailable');
      return {...scoped,DB:env.MOMTY_TEST_DB,RESOLVED_NATIVE_IDENTITY:null,
        MOMTY_TEST_MODE:true,MOMTY_CHECKOUT_MODE:'cod',MOMTY_LIVE_CHECKOUT_APPROVED:'0'};
    }
    return scoped;
  }
  // Only a database-managed membership permits transactional test access.
  if(!['buyer','seller','admin'].includes(membership.role)||!env.MOMTY_TEST_DB||
    typeof env.MOMTY_TEST_SIMULATOR!=='function')fail(503,'service_unavailable');
  const testIdentity={...identity,admin:membership.role==='admin',testRole:membership.role};
  return {...env,DB:env.MOMTY_TEST_DB,RESOLVED_NATIVE_IDENTITY:testIdentity,MOMTY_TEST_MODE:true,
    MOMTY_CHECKOUT_MODE:'cod',MOMTY_LIVE_CHECKOUT_APPROVED:'0',MOMTY_DEMO_CARRIER:env.MOMTY_TEST_SIMULATOR,
    MOMTY_SUPPORT_EMAIL:'',MOMTY_SUPPORT_WHATSAPP:'',MOMTY_PUBLIC_DEMOS:'0'};
}

async function api(request, env, path) {
  const db = env.DB;
  const method = request.method;
  const mobile=path.startsWith('/api/v1/');
  if(mobile)path=mobileRoute(path,method);
  if (!eventServicesEnabled(env) && /^\/api\/(?:seller\/)?event-services(?:\/|$)/.test(path)) {
    fail(404,'not_found');
  }
  if(manualCOD(env) && ['/api/me','/api/config','/api/checkout/quote','/api/orders','/api/admin/readiness'].includes(path)){
    const {zones,revision}=await manualRates(db);
    const manualPrices=zones.filter(z=>z.enabled);
    const activeRegions=[...new Set(manualPrices.map(z=>z.governorate))];
    env={...env,activeRegions,manualPrices,zonesRevision:revision};
  }
  if((path==='/api/event-services'||path.startsWith('/api/event-services/'))&&method==='GET')return eventServiceRoute(db,request,path,null,null,'public');
  if (method==='GET' && path==='/api/categories') return json(await rows(db,'SELECT key,department,name_en,name_ar,sort_order FROM catalog_categories WHERE active=1 ORDER BY department,sort_order,key'));
  if (mobile&&path==='/api/config')return json({api_version:1,catalog:{pagination:'cursor',max_page_size:50},
    auth:{password:supabaseEnabled(env),transport:'bearer',session_seconds:86400},notifications:{inbox:true,poll_seconds:45,push:false},
    ...(env.MOMTY_CATALOG_PREVIEW?{catalog_preview:true}:{}),checkout:{paused:checkoutPaused(env),cash_on_delivery:manualCOD(env),write_supported:false},...(env.MOMTY_TEST_MODE===true?{test_mode:true}:{}),languages:['ar','en']});
  if (path.startsWith('/api/auth/')) return authentication(request, env, path,mobile);
  if (method==='POST' && path==='/api/basket/progress')return previewBasket(db,request,env);
  if (method === 'GET' && path === '/api/health') {
    await statement(db, 'SELECT 1 AS ok').first();
    return json({ status: 'ok', database: 'connected', schema: env.MOMTY_TEST_MODE===true?'momty_test':'momty',...(env.MOMTY_HOSTED_PILOT==='1'?{environment:'isolated-pilot',carrier:'simulation'}:{}) });
  }
  const estimateProduct=path.match(/^\/api\/products\/([a-f0-9-]+)\/delivery-estimate$/i)?.[1];
  if(estimateProduct&&method==='GET')return json(await productDeliveryEstimate(db,request,estimateProduct,env));
  const mediaKey=path.match(/^\/api\/review-media\/([a-f0-9-]{36})$/i)?.[1];
  if(mediaKey&&method==='GET'){
    const media=await statement(db,`SELECT r.media_type,r.media_body FROM product_reviews r
      JOIN products p ON p.id=r.product_id JOIN sellers s ON s.id=p.seller_id WHERE r.media_token=? AND ${visible(db)}`,mediaKey).first();
    if(!media?.media_body)fail(404,'not_found');
    if(media.media_type==='video/mp4')return videoResponse(request,media.media_body);
    return new Response(Buffer.from(media.media_body,'base64'),{headers:{'Content-Type':'image/webp','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'}});
  }
  const reviewProduct = path.match(/^\/api\/products\/([a-f0-9-]+)\/reviews$/i)?.[1];
  if (reviewProduct && method === 'GET') {
    const product = await statement(db,`SELECT p.id FROM products p JOIN sellers s ON s.id=p.seller_id WHERE p.id=? AND ${visible(db)}`,reviewProduct).first();
    if (!product) fail(404,'not_found');
    const user = await accountIdentity(request,env,mobile) ?? (mobile||env.MOMTY_REQUIRE_NATIVE_AUTH === '1' ? null : legacyIdentity(request,env));
    const page = integer(Number(new URL(request.url).searchParams.get('page') || 1),1,1000);
    const [reviews,own] = await Promise.all([
      rows(db,`SELECT rating,comment,updated_at,media_token,media_type FROM product_reviews WHERE product_id=?
        ORDER BY updated_at DESC,buyer_id LIMIT 11 OFFSET ?`,reviewProduct,(page-1)*10),
      user && statement(db,`SELECT r.rating,r.comment,r.media_token,r.media_type,${verifiedPurchase} AS eligible FROM products p
        LEFT JOIN product_reviews r ON r.product_id=p.id AND r.buyer_id=? WHERE p.id=?`,user.id,user.id,reviewProduct).first()
    ]);
    const view=({rating,comment,updated_at,media_token,media_type})=>({rating,comment,...(updated_at?{updated_at}:{}),
      ...(media_token?{media:{type:media_type,url:'/api/review-media/'+media_token}}:{})});
    return json({reviews:reviews.slice(0,10).map(view),has_next:reviews.length>10,own:own?.rating?view(own):null,eligible:Boolean(own?.eligible)});
  }
  const publicPhotoId=path.match(/^\/api\/products\/([a-f0-9-]+)\/photo$/i)?.[1];
  if (method==='GET' && publicPhotoId) return catalogItemPhoto(db,request,publicPhotoId);
  const clip=path.match(/^\/api\/clips\/([a-f0-9-]{36})$/i);
  if(method==='GET'&&clip)return serveClip(db,request,env,clip[1]);
  const recommendationId=path.match(/^\/api\/products\/([a-f0-9-]+)\/recommendations$/i)?.[1];
  if(method==='GET'&&recommendationId){
    const include=new URL(request.url).searchParams.get('include');
    const recommendations=await productRecommendations(db,recommendationId,['storefront','suggestions'].includes(include)?include:false);
    if(recommendations===null)fail(404,'not_found');
    return json(recommendations);
  }
  const productId = path.match(/^\/api\/products\/([a-f0-9-]+)$/i)?.[1];
  if (method === 'GET' && (path === '/api/products' || path.startsWith('/api/products/'))) {
    if (path !== '/api/products' && !productId) fail(404, 'not_found');
    const projection = `SELECT ${productId ? publicColumns : mobile?cardColumns:catalogColumns(request)}${mobile&&!productId?',CAST(p.created_at AS TEXT) AS page_time':''} FROM products p JOIN sellers s ON s.id=p.seller_id WHERE ${visible(db)}`;
    if (!productId) {
      const search = new URL(request.url).searchParams;
      const category = search.get('category');
      const {keyword,age,max,onlyStock} = catalogFilters(search);
      const terms = keyword.split(/\s+/).filter(Boolean);
      const aliases=terms.map(catalogSearchAliases);
      const conditions = aliases.map(group=>`(${group.map(()=>`${searchable(db)} LIKE ? ESCAPE '!'`).join(' OR ')})`);
      const args = aliases.flat().map(term=>'%'+term.replace(/[!%_]/g,char=>'!'+char)+'%');
      const department=search.get('department');
      if (department&&!categoryDepartments.includes(department)) return mobile?json({items:[],next_cursor:null}):json([]);
      if (category) { conditions.push('p.category=?'); args.push(category); }
      if(department){conditions.push('EXISTS (SELECT 1 FROM catalog_categories c WHERE c.key=p.category AND c.department=?)');args.push(department);}
      if (age!==null) {
        const ageValue = db.dialect==='postgres'
          ? "CASE WHEN p.facts IS JSON OBJECT THEN CAST((CAST(p.facts AS JSON) -> 'age_months') AS TEXT) END"
          : "CASE WHEN json_valid(p.facts) THEN p.facts -> 'age_months' END";
        conditions.push(`(${ageValue})=?`);
        args.push(String(age));
      }
      if (max!==null) { conditions.push(`p.currency='SYP' AND ${offerPrice}<=?`); args.push(max*100); }
      if (onlyStock) conditions.push(`${publicStock}>0`);
      if(mobile){
        const limit=mobilePageSize(search);
        const {binding,after}=await mobileCursor(search,['catalog',keyword,age,max,onlyStock,category,department]);
        if(after){conditions.push('(p.created_at < ? OR (p.created_at = ? AND p.id > ?))');args.push(after.time,after.time,after.id);}
        const where=conditions.length?' AND '+conditions.join(' AND '):'';
        const data=await rows(db,projection+where+' ORDER BY p.created_at DESC,p.id LIMIT ?',...args,limit+1);
        return json(mobilePage(data,limit,binding));
      }
      const where = conditions.length ? ' AND ' + conditions.join(' AND ') : '';
      // Only card feeds have smaller limits. Apply visibility and all filters first.
      const feed=search.get('view')==='cards' ? search.get('feed') : null;
      const newest='p.created_at DESC,p.id';
      if (feed==='related') {
        // Legacy web clients use the same source-based rules as the app endpoint.
        return json(await productRecommendations(db,search.get('exclude')||'')||[]);
      }
      const limit=feed==='home' ? 8 : feed==='discover'?16:120;
      return json(await rows(db,projection + where + ' ORDER BY ' + newest + ' LIMIT ' + limit,...args));
    }
    const product = await statement(db, projection + ' AND p.id=?', productId).first();
    if (!product) return json({error:'not_found'},404);
    const variants = await rows(db,`SELECT v.id,v.label,COALESCE(a.offer_price,v.price) AS price,v.stock,v.photo_key,v.attributes FROM product_variants v LEFT JOIN active_offers a ON a.product_id=v.product_id AND a.option_key=v.id WHERE v.product_id=? ORDER BY v.label`,productId);
    product.variants=await variantsWithPhotos([product],variants);
    return json(product);
  }
  if (method === 'GET' && path === '/api/stores') {
    return json(await rows(db, `SELECT shop_slug AS slug,name,banner,logo FROM sellers WHERE state='approved'
      AND (sellers.id='${houseId}' OR EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL))
      ORDER BY name LIMIT 120`));
  }
  const shopSlug = path.match(/^\/api\/stores\/([a-f0-9]{32})$/)?.[1];
  if (method === 'GET' && shopSlug) {
    const store = await statement(db, `SELECT name,description,banner,logo,shop_slug AS slug FROM sellers WHERE shop_slug=? AND state='approved'
      AND (sellers.id='${houseId}' OR EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL))`,shopSlug).first();
    if (!store) fail(404, 'not_found');
    const products = await rows(db, `SELECT ${catalogColumns(request)} FROM products p JOIN sellers s ON s.id=p.seller_id
      WHERE ${visible(db)} AND s.shop_slug=? ORDER BY p.created_at DESC LIMIT 120`,shopSlug);
    return json({ store, products });
  }
  if (method==='GET' && path==='/api/support') return json(supportContact(env));
  if (method==='GET' && path==='/api/policies') return json({policies:buyerPolicies(env)});
  let user = await accountIdentity(request, env,mobile) ?? (mobile||env.MOMTY_REQUIRE_NATIVE_AUTH === '1' ? null : legacyIdentity(request, env));
  if(mobile&&request.headers.has('authorization')&&!user)fail(401,'sign_in_required');
  if (method === 'GET' && path === '/api/me' && !user && env.MOMTY_CATALOG_PREVIEW) return json({signedIn:false,checkoutPaused:true,catalogPreview:true});
  if (method === 'GET' && path === '/api/me' && !user) return json(manualCOD(env)?{signedIn:false,manualCOD:true,activeRegions:env.activeRegions,manualPrices:env.manualPrices,checkoutPaused:checkoutPaused(env),cashOnDelivery:true}:checkoutPaused(env) ? {signedIn:false,checkoutPaused:true} : {signedIn:false});
  if (!user) fail(401, 'sign_in_required');
  if(user.id===houseId)fail(403,'forbidden');
  if(user.testRole && path.startsWith('/api/seller/') && user.testRole!=='seller')fail(403,'forbidden');
  if(user.testRole && user.testRole!=='buyer' && (path==='/api/orders'||path.startsWith('/api/orders/')||path.startsWith('/api/checkout/')))fail(403,'forbidden');
  const returnItem=path.match(/^\/api\/order-items\/([a-f0-9-]+)\/return-transport$/i)?.[1];
  if (method==='GET' && returnItem && uuid.test(returnItem)) return returnTransportTimeline(db,user,returnItem);
  const purchasedPhoto = path.match(/^\/api\/order-items\/([a-f0-9-]+)\/photo$/i)?.[1];
  if (method==='GET' && purchasedPhoto && uuid.test(purchasedPhoto)) return purchasedItemPhoto(db,user,purchasedPhoto);
  const owned=path.startsWith('/api/admin/own/');
  if(owned){
    if(!user.admin)fail(403,'forbidden');
    const resource=path.slice('/api/admin/own/'.length);
    if(!/^(?:setup|dashboard|bundles|finance|order-history|products(?:\/[a-f0-9-]+(?:\/variants(?:\/[a-f0-9-]+)?)?)?|shipments(?:\/[a-f0-9-]+(?:\/events)?)?)$/.test(resource))fail(404,'not_found');
    path='/api/seller/'+resource;
  }
  let data;
  if (method === 'POST' || method === 'PATCH') {
    if(mobile)mobileMutation(request);
    else if (request.headers.get('origin') !== new URL(request.url).origin) fail(403, 'forbidden');
    if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415, 'invalid_fields');
    const body = await request.text();
    if (body.length > (reviewProduct?3010000:path==='/api/seller/shop'?470000:path.startsWith('/api/seller/products') ? 4180000 : path.startsWith('/api/seller/event-services') ? 1130000 : 235000)) fail(413, 'invalid_fields');
    try { data = JSON.parse(body); } catch { fail(400, 'invalid_fields'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'invalid_fields');
  } else if (method !== 'GET') {
    fail(405, 'method_not_allowed');
  }

  // Private, account-scoped default address. The request never chooses the
  // account ID, no address is copied from an order, and no seller/admin route
  // reads this table. An address edit does not create an order.
  if(path==='/api/account/address'&&new URL(request.url).searchParams.get('book')==='1'){
    if(!['GET','POST'].includes(method))fail(405,'invalid_fields');
    const row=await statement(db,`SELECT recipient_name AS name,governorate,district AS city,
      street_address AS address,phone,notes,address_book FROM buyer_addresses WHERE buyer_id=?`,user.id).first();
    const {address_book:raw='{}',...current}=row||{};
    const meta=JSON.parse(raw);
    const list=row?[{...current,label:meta.label||''},...(meta.others||[])]:[];
    const revision=row?await digest(JSON.stringify([user.id,current,raw])):'';
    if(method==='GET')return json({list,revision});
    if(data.revision!==revision)fail(409,'address_changed');
    if(user.testRole&&user.testRole!=='buyer')fail(403,'forbidden');
    if(data.action==='add'){
      const a=canonicalAddress(deliveryAddress(data.address));
      if(!a.name)fail(400,'invalid_fields');
      const label=text(data.address.label||'',0,40);
      list.unshift({...a,notes:a.notes||'',label});
    }else{
      const index=integer(data.index,0,list.length-1);
      if(data.action==='select')list.unshift(...list.splice(index,1));
      else if(data.action==='remove')list.splice(index,1);
      else fail(400,'invalid_fields');
    }
    if(!row&&env.MOMTY_TEST_MODE&&user.testRole==='buyer'&&user.native){
      await statement(db,'INSERT INTO momty_accounts(id,email) VALUES(?,?) ON CONFLICT(id) DO NOTHING',user.id,user.id+'@buyer.test').run();
    }
    if(!row&&!await statement(db,'SELECT id FROM momty_accounts WHERE id=?',user.id).first())fail(403,'forbidden');
    const [a,...others]=list;
    const book=a&&JSON.stringify({label:a.label,others});
    const match='buyer_id=? AND address_book=? AND recipient_name=? AND governorate=? AND district=? AND street_address=? AND phone=? AND notes=?';
    const old=[user.id,raw,current.name,current.governorate,current.city,current.address,current.phone,current.notes];
    const values=a&&[book,a.name,a.governorate,a.city,a.address,a.phone,a.notes];
    const write=!row?statement(db,`INSERT INTO buyer_addresses(buyer_id,address_book,recipient_name,governorate,district,street_address,phone,notes)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(buyer_id) DO NOTHING`,user.id,...values)
      :a?statement(db,`UPDATE buyer_addresses SET address_book=?,recipient_name=?,governorate=?,district=?,street_address=?,phone=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE ${match}`,...values,...old)
      :statement(db,'DELETE FROM buyer_addresses WHERE '+match,...old);
    if(!(await write.run()).meta.changes)fail(409,'address_changed');
    return json({ok:true});
  }
  if (path==='/api/account/address') {
    if (method==='GET') {
      const address=await statement(db,`SELECT recipient_name AS name,governorate,district AS city,
        street_address AS address,phone,notes FROM buyer_addresses WHERE buyer_id=?`,user.id).first();
      if(address&&!address.notes)delete address.notes;
      return json({address});
    }
    if (method==='PATCH') {
      if (data.address===null) {
        await statement(db,'DELETE FROM buyer_addresses WHERE buyer_id=?',user.id).run();
        return json({address:null});
      }
      const address=deliveryAddress(data.address);
      if (!address.name) fail(400,'invalid_fields');
      if (joudDestination(address.governorate,address.city)) address.city=joudDestination(address.governorate,address.city).area;
      // Test authentication lives in the main schema. Only mirror the test buyer ID.
      if(env.MOMTY_TEST_MODE&&user.testRole==='buyer'&&user.native){
        await statement(db,'INSERT INTO momty_accounts(id,email) VALUES(?,?) ON CONFLICT(id) DO NOTHING',user.id,user.id+'@buyer.test').run();
      }
      const account=await statement(db,'SELECT 1 AS found FROM momty_accounts WHERE id=?',user.id).first();
      if (!account) fail(403,'forbidden');
      await addressWrite(db,user.id,address,true).run();
      return json({address});
    }
    fail(405,'method_not_allowed');
  }

  if (path === '/api/notifications') {
    const query = new URL(request.url).searchParams;
    const workspace = query.get('workspace')||(mobile?'buyer':null);
    if (workspace !== null && !['buyer','seller','admin'].includes(workspace)) fail(400,'invalid_fields');
    if (workspace==='admin' && !user.admin) fail(403,'forbidden');
    const workspaceFilter = workspace ? " AND n.kind LIKE ? ESCAPE '!'" : '';
    const scope = '(n.recipient_id=? OR (n.recipient_id IS NULL AND ?=1))'+workspaceFilter;
    const scopeParams = [user.id,user.admin?1:0,...(workspace?[workspace+'!_%']:[])];
    if (method === 'GET') {
      const params = [user.id,...scopeParams];
      const join = 'FROM notifications n LEFT JOIN notification_reads r ON r.notification_id=n.id AND r.account_id=?';
      const count = await statement(db,`SELECT COUNT(*) AS unread ${join} WHERE ${scope} AND r.notification_id IS NULL`,...params).first();
      if (query.get('count')==='1') return json(count);
      if(mobile){
        const limit=mobilePageSize(query,30);
        const {binding,after}=await mobileCursor(query,['notifications',user.id,workspace]);
        const feed=await rows(db,`SELECT n.id,n.kind,n.target_id,CAST(n.created_at AS TEXT) AS created_at,CAST(n.created_at AS TEXT) AS page_time,
          r.notification_id IS NOT NULL AS is_read,s.name AS signed_shop,s.id AS signed_seller
          ${join} LEFT JOIN seller_agreements a ON n.kind='admin_agreement_signed' AND a.id=n.target_id
          LEFT JOIN sellers s ON s.id=a.seller_id WHERE ${scope}${after?' AND (n.created_at < ? OR (n.created_at = ? AND n.id < ?))':''}
          ORDER BY n.created_at DESC,n.id DESC LIMIT ?`,...params,...(after?[after.time,after.time,after.id]:[]),limit+1);
        return json({...count,...mobilePage(feed,limit,binding)});
      }
      const page = integer(Number(query.get('page')||1),1,1000);
      const feed = await rows(db,`SELECT n.id,n.kind,n.target_id,n.created_at,r.notification_id IS NOT NULL AS is_read,
        s.name AS signed_shop,s.id AS signed_seller
        ${join} LEFT JOIN seller_agreements a ON n.kind='admin_agreement_signed' AND a.id=n.target_id
        LEFT JOIN sellers s ON s.id=a.seller_id WHERE ${scope} ORDER BY n.created_at DESC,n.id DESC LIMIT 31 OFFSET ?`,...params,(page-1)*30);
      return json({...count,items:feed.slice(0,30),has_next:feed.length>30});
    }
    if (method === 'PATCH') {
      if (data.all !== true && (typeof data.id!=='string' || !data.id.length || data.id.length>280)) fail(400,'invalid_fields');
      const idFilter = data.all===true ? '' : ' AND n.id=?';
      await statement(db,`INSERT INTO notification_reads(account_id,notification_id)
        SELECT ?,n.id FROM notifications n WHERE ${scope}${idFilter}
        ON CONFLICT(account_id,notification_id) DO NOTHING`,
        user.id,...scopeParams,...(idFilter?[data.id]:[])).run();
      return json({ok:true});
    }
    fail(405,'method_not_allowed');
  }

  if (path.startsWith('/api/admin')) {
    if (!user.admin) fail(403, 'forbidden');
    if(path.startsWith('/api/admin/categories')||path.startsWith('/api/admin/category-requests'))return taxonomyAdminRoute(db,request,path,user,data);
    if(path==='/api/admin/event-services'||path.startsWith('/api/admin/event-services/'))return eventServiceRoute(db,request,path,user,data,'admin');
    if(path.startsWith('/api/admin/delivery-accounts')) return deliveryLinkRoute(db,method,data,user,path,request);
    if(path==='/api/admin/bundles')return bundleRoute(db,method,data,user,true);
    if(path==='/api/admin/campaigns') return campaignRoute(db,method,data,user,true);
    if (path==='/api/admin/basket')return manageBasketRule(db,method,user,data);
    if (path==='/api/admin/schedule') {
      if (method==='GET') {
        const latest=(await scheduleHistory(db,true))[0]?.settings;
        const active=(await scheduleHistory(db))[0]?.settings;
        return json({latest,active});
      }
      if (method==='PATCH') {
        const {open,close,off,holidays,acceptHours,prepareHours}=data;
        const schedule={open,close,off,holidays,acceptHours,prepareHours,active:data.active===true};
        if (!validSchedule(schedule)) fail(400,'invalid_schedule');
        await statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
          VALUES(?,?,'marketplace','seller_schedule',?,?)`,
          'schedule:'+Date.now()+':'+crypto.randomUUID(),user.email,schedule.active?'activated':'draft',JSON.stringify(schedule)).run();
        return json({ok:true});
      }
      fail(405,'method_not_allowed');
    }
    if (path==='/api/admin/readiness' && method==='GET') {
      const settings=await statement(db,'SELECT commission_bps,updated_by,delivery_damascus_syp,delivery_rif_dimashq_syp FROM marketplace_settings WHERE id=1').first();
      const counts=await statement(db,`SELECT
        (SELECT COUNT(*) FROM sellers s WHERE s.state='approved' AND EXISTS
          (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)) AS signed_sellers,
        (SELECT COUNT(*) FROM products p JOIN sellers s ON s.id=p.seller_id WHERE ${visible(db)} AND p.currency='SYP' AND ${publicStock}>0) AS buyable_products,
        (SELECT COUNT(DISTINCT p.seller_id) FROM products p JOIN sellers s ON s.id=p.seller_id WHERE ${visible(db)} AND p.currency='SYP' AND ${publicStock}>0) AS buyable_sellers,
        (SELECT COUNT(*) FROM products p WHERE p.state='active' AND p.review_state='approved' AND p.archived=0 AND NOT (${bilingualListingSql(db)})) AS language_review_products,
        (SELECT COUNT(*) FROM orders WHERE payment_mode='cod') AS cod_orders,
        (SELECT COUNT(*) FROM shipments WHERE status='delivered' AND collected IS NULL) AS unconfirmed_collections`).first();
      // Prepared manual zones must remain visible to staff while checkout is off.
      // Their presence is not authorization to open checkout.
      const rates=manualZoneAdmin(env)?(await manualRates(db)).zones.filter(zone=>zone.enabled):
        {damascus:settings?.delivery_damascus_syp??null,rif:settings?.delivery_rif_dimashq_syp??null};
      return json({counts,rates,manualCOD:manualCOD(env),support:supportContact(env),commissionBps:settings?.commission_bps??0,commissionConfigured:Boolean(settings?.updated_by),
        checkoutMode:env.MOMTY_CHECKOUT_MODE==='cod'?'cod':env.MOMTY_CHECKOUT_MODE==='test'?'test':'request',
        deliveryOperations:deliveryOperations(env),carrierMode:env.MOMTY_DEMO_CARRIER?'simulation':'manual',
        checkoutPaused:checkoutPaused(env),ownerApprovalConfigured:ownerApproved(env),policies:buyerPolicies(env),
        auth:{password:supabaseEnabled(env),emailLink:emailEnabled(env),emailOtp:emailOtpEnabled(env),google:googleEnabled(env),nativeRequired:env.MOMTY_REQUIRE_NATIVE_AUTH==='1'},
        liveCarrierVerified:false,settlementVerified:false,
        carrierApiValidation:env.MOMTY_DEMO_CARRIER?'simulation':'unverified',
        liveDeliveryStatus:'pending',joudTariff:{pricingConfirmed:deliveryPricingAvailable(),reference:joudTariff.reference,version:joudTariff.version,source:joudTariff.source,receivedOn:joudTariff.receivedOn,effectiveDateConfirmed:joudTariff.effectiveDateConfirmed,validThrough:joudTariff.validThrough,status:joudTariffState()}});
    }
    if (path==='/api/admin/finance/ledger' && method==='GET') return settlementLedger(db,env,request);
    if (path==='/api/admin/finance' && method==='GET') {
      const [items,shipments,settings]=await Promise.all([
        rows(db,`SELECT i.id,i.order_id,i.seller_id,i.name_en,i.name_ar,i.variant_label,i.variant_attributes,i.quantity,i.state,
          i.unit_price,i.commission_bps,i.return_state,i.refund_amount,i.delivery_fee,${returnDetails},o.payment_mode,o.currency,o.created_at,
          s.name AS seller FROM order_items i JOIN orders o ON o.id=i.order_id JOIN sellers s ON s.id=i.seller_id WHERE 1=1${financeScope(env)}
          ORDER BY o.created_at DESC`),
        rows(db,`SELECT sh.id,sh.order_id,sh.seller_id,sh.status,sh.subtotal,sh.delivery,sh.collected,sh.updated_at,s.name AS seller,CAST(${remittedCash} AS BIGINT) AS remitted,CAST(${recordedPayouts} AS BIGINT) AS paid_out
          FROM shipments sh JOIN sellers s ON s.id=sh.seller_id JOIN orders o ON o.id=sh.order_id WHERE 1=1${financeScope(env)} ORDER BY sh.updated_at DESC`),
        statement(db,'SELECT commission_bps,updated_by,delivery_damascus_syp,delivery_rif_dimashq_syp FROM marketplace_settings WHERE id=1').first()
      ]);
      const report=adminFinancialReconciliation(items,shipments);
      // Include our stock in gross sales and carrier totals, never in merchant payables.
      const house=report.sellers.find(row=>row.seller_id===houseId);
      if(house){
        report.sellers=report.sellers.filter(row=>row.seller_id!==houseId);
        report.totals.ownNet=house.totals.sellerNet;
        for(const key of ['sellerNet','sellerPayouts','balanceAfterPayouts'])report.totals[key]-=house.totals[key];
      }
      return json({...report,
        currentCommissionBps:settings?.commission_bps??0,commissionConfigured:Boolean(settings?.updated_by),
        deliveryRates:{damascus:settings?.delivery_damascus_syp??null,rif:settings?.delivery_rif_dimashq_syp??null}});
    }
    if ((manualZoneAdmin(env)||deliveryOperations(env)) && path==='/api/admin/delivery-rates') {
      if (method==='GET') {
        if(manualZoneAdmin(env))return json(await manualRates(db));
        const rates=await statement(db,'SELECT delivery_damascus_syp AS damascus,delivery_rif_dimashq_syp AS rif FROM marketplace_settings WHERE id=1').first();
        return json(rates);
      }
      if (method==='PATCH') {
        const rate=value=>value===null?null:integer(value,0,9999999);
        if(manualZoneAdmin(env)){
          if(data.confirmed!==true)fail(400,'invalid_fields');
          const zones=checkedZones(data.zones);
          const revision=integer(data.revision,0,Number.MAX_SAFE_INTEGER);
          const result=await statement(db,`UPDATE marketplace_settings SET delivery_zones=?,zones_revision=zones_revision+1
            WHERE id=1 AND zones_revision=?`,JSON.stringify(zones),revision).run();
          if(!result.meta.changes)fail(409,'zones_changed');
          return json({ok:true});
        }
        await statement(db,'UPDATE marketplace_settings SET delivery_damascus_syp=?,delivery_rif_dimashq_syp=? WHERE id=1',
          rate(data.damascus),rate(data.rif)).run();
        return json({ok:true});
      }
    }
    if (path==='/api/admin/carrier-receipts' && shipmentTracking(env)) {
      if(method==='GET')return json(await rows(db,`SELECT ${carrierReceiptColumns} FROM carrier_cash_receipts
        ORDER BY CASE WHEN allocated<amount THEN 0 ELSE 1 END,received_on DESC,reference LIMIT 100`));
      if(method==='POST'&&deliveryOperations(env))return recordCarrierCashReceipt(db,user,data);
      if(method==='POST')fail(403,'forbidden');
      fail(405,'method_not_allowed');
    }
    if (shipmentTracking(env) && path==='/api/admin/shipments' && method==='GET') {
      return json({shipments:await shipmentList(db,request,'admin',user),demo:Boolean(env.MOMTY_DEMO_CARRIER)});
    }
    const shipmentRoute=shipmentTracking(env)&&path.match(/^\/api\/admin\/shipments\/([a-f0-9-]+)(\/(?:events|items|remittances|payouts|collection))?$/i);
    if (shipmentRoute&&method!=='GET'&&!deliveryOperations(env)) fail(403,'forbidden');
    if (shipmentRoute?.[2]==='/collection') {
      const id=shipmentRoute[1];
      if (!uuid.test(id)) fail(404,'not_found');
      if(method==='POST')return recordCollection(db,user,id,data);
      if(method==='GET')return json({evidence:await collectionEvidence(db,id)});
      fail(405,'method_not_allowed');
    }
    if (shipmentRoute?.[2]==='/remittances') {
      const id=shipmentRoute[1];
      if (!uuid.test(id)) fail(404,'not_found');
      if (method==='POST') return recordCarrierRemittance(db,user,id,data);
      if (method!=='GET') fail(405,'method_not_allowed');
      return json(await rows(db,`SELECT reference,amount,recorded_by,created_at FROM carrier_remittances
        WHERE shipment_id=? ORDER BY created_at DESC,id DESC`,id));
    }
    if (shipmentRoute?.[2]==='/payouts') {
      const id=shipmentRoute[1];
      if (!uuid.test(id)) fail(404,'not_found');
      if (method==='POST'){
        if(await statement(db,'SELECT id FROM shipments WHERE id=? AND seller_id=?',id,houseId).first())fail(403,'forbidden');
        return recordSellerPayout(db,user,id,data);
      }
      if (method!=='GET') fail(405,'method_not_allowed');
      return json(await rows(db,`SELECT reference,amount,CAST(paid_on AS TEXT) AS paid_on,recorded_by,created_at
        FROM seller_payout_receipts WHERE shipment_id=? ORDER BY paid_on DESC,created_at DESC,id DESC`,id));
    }
    if (shipmentRoute?.[2]==='/events' && method==='GET') {
      return json(await rows(db,'SELECT status,source,actor,note,created_at FROM shipment_events WHERE shipment_id=? ORDER BY revision',shipmentRoute[1]));
    }
    if (shipmentRoute?.[2]==='/items' && method==='GET') {
      return json(await rows(db,`SELECT i.id,i.name_en,i.name_ar,i.variant_label,i.variant_attributes,i.quantity,i.unit_price,${purchasedPhotoColumns}
        FROM shipments sh JOIN order_items i ON i.order_id=sh.order_id AND i.seller_id=sh.seller_id
        WHERE sh.id=? ORDER BY i.id`,shipmentRoute[1]));
    }
    if (shipmentRoute && !shipmentRoute[2] && method==='PATCH') return updateShipment(db,env,user,'admin',shipmentRoute[1],data);
    if (method==='GET' && path==='/api/admin/order-history') return orderHistory(db,request);
    if (method === 'GET' && path === '/api/admin') {
      const query=new URL(request.url).searchParams;
      const focus=(query.get('focus')||'').slice(0,200);
      const tab=query.get('tab')||'all';
      const allowed=['all','overview','sellers','products','orders','agreements','commission','audit'];
      if (!allowed.includes(tab)) fail(400,'invalid_fields');
      const include=(...tabs)=>tab==='all'||tabs.includes(tab);
      const [sellers,products,orders,agreements,commission,totals,audit,variants]=await Promise.all([
        include('sellers','agreements') ? rows(db,`SELECT * FROM sellers WHERE id<>'${houseId}' ORDER BY CASE WHEN id=? THEN 0
          WHEN state='pending' AND application_rejection_note IS NULL THEN 1 ELSE 2 END,created_at DESC LIMIT 150`,focus) : [],
        include('products') ? rows(db,`SELECT p.*,s.name AS seller,s.state AS shop_state,
          EXISTS(SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL) AS signed,
          ${publicStock} AS available_stock,${publicPrice} AS available_price
          FROM products p JOIN sellers s ON s.id=p.seller_id WHERE p.seller_id<>'${houseId}' ORDER BY CASE WHEN p.id=? THEN 0 WHEN p.review_state='pending' THEN 1 ELSE 2 END,p.created_at DESC LIMIT 150`,focus) : [],
        include('orders') ? rows(db,`SELECT ${scopedOrderColumns},i.restock_return,i.operation_actor,i.operation_note,o.created_at,o.currency,o.payment_mode,s.name AS seller,
          ${cancellationTicket} AS cancellation_requested FROM order_items i JOIN orders o ON o.id=i.order_id
          JOIN sellers s ON s.id=i.seller_id ORDER BY CASE WHEN i.state='accepted' AND ${cancellationTicket} THEN 0 ELSE 1 END,
          o.created_at DESC LIMIT 150`) : [],
        include('sellers','agreements') ? rows(db,'SELECT a.*,s.name AS seller FROM seller_agreements a JOIN sellers s ON s.id=a.seller_id ORDER BY CASE WHEN a.id=? THEN 0 ELSE 1 END,a.created_at DESC LIMIT 150',focus) : [],
        include('commission') ? statement(db,'SELECT commission_bps,updated_at FROM marketplace_settings WHERE id=1').first() : null,
        include('overview','orders','commission') ? statement(db,`SELECT (SELECT COUNT(*) FROM orders) AS orders,
          (SELECT COUNT(*) FROM sellers WHERE state='pending' AND application_rejection_note IS NULL) AS pending_sellers,
          (SELECT COUNT(*) FROM products WHERE state='draft' AND review_state='pending') AS pending_products,
          (SELECT COUNT(*) FROM seller_agreements WHERE signed_at IS NULL AND withdrawn_at IS NULL) AS pending_agreements,
          (SELECT COUNT(*) FROM orders o WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.state IN ('requested','accepted'))) AS open,
          (SELECT COUNT(*) FROM orders o WHERE EXISTS (SELECT 1 FROM order_items i WHERE i.order_id=o.id) AND NOT EXISTS
            (SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.state<>'completed')) AS completed,
          (SELECT CAST(COALESCE(SUM(((CASE WHEN i.return_state='approved' THEN quantity-COALESCE(return_quantity,quantity) ELSE quantity END)*unit_price*commission_bps+5000)/10000),0) AS BIGINT) FROM order_items i JOIN orders o ON o.id=i.order_id
            WHERE i.state='completed' AND o.currency='SYP' AND NOT EXISTS(SELECT 1 FROM shipments sh WHERE sh.order_id=i.order_id AND sh.seller_id=i.seller_id AND o.payment_mode='cod' AND sh.collected IS NULL)${financeScope(env)}) AS commission`).first() : null,
        include('audit') ? rows(db,`SELECT a.*,s.name AS shop_name,COALESCE(i.name_en,p.name_en) AS name_en,
          COALESCE(i.name_ar,p.name_ar) AS name_ar,i.order_id
          FROM marketplace_audit a
          LEFT JOIN products p ON a.kind='product' AND p.id=a.target
          LEFT JOIN order_items i ON a.kind IN ('order','cod_return','cod_return_received','cod_return_transport','cancellation_support') AND i.id=a.target
          LEFT JOIN sellers s ON s.id=CASE WHEN a.kind IN ('seller','seller_delivery_account','seller_delivery_profile') THEN a.target ELSE COALESCE(i.seller_id,p.seller_id) END
          ORDER BY a.created_at DESC,a.id DESC LIMIT 100`) : [],
        include('products') ? rows(db,"SELECT v.* FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.review_state='pending' ORDER BY v.label") : []
      ]);
      return json({sellers,products,orders,agreements,commission,totals,audit,variants:await variantsWithPhotos(products,variants)});
    }
        if (method === 'PATCH' && path === '/api/admin/commission') {
      await statement(db, 'UPDATE marketplace_settings SET commission_bps=?,updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=1',
        integer(data.bps,0,10000), user.id).run();
      return json({ ok:true });
    }
    if (method === 'POST' && path === '/api/admin/agreements') {
      if(data.seller_id?.trim?.()===houseId)fail(403,'forbidden');
      const result = await statement(db, `INSERT INTO seller_agreements(id,seller_id,title,body,issued_by)
        SELECT ?,id,?,?,? FROM sellers WHERE id=?`, crypto.randomUUID(),
        text(data.title,3,120), text(data.body,20,6000), user.id, text(data.seller_id,1,180)).run();
      if (!result.meta.changes) fail(404,'not_found');
      return json({ ok:true },201);
    }
    const agreementId = path.match(/^\/api\/admin\/agreements\/([a-f0-9-]+)$/i)?.[1];
    if (agreementId && method === 'PATCH' && data.state === 'withdraw') {
      const result = await statement(db,'UPDATE seller_agreements SET withdrawn_at=CURRENT_TIMESTAMP WHERE id=? AND signed_at IS NULL AND withdrawn_at IS NULL',agreementId).run();
      if (!result.meta.changes) fail(409,'agreement_changed');
      return json({ok:true});
    }
    const returnTransportId=path.match(/^\/api\/admin\/orders\/([a-f0-9-]+)\/return-transport$/i)?.[1];
    if (method==='POST' && returnTransportId && uuid.test(returnTransportId)) return recordReturnTransport(db,user,returnTransportId,data);
    const staffOrder = path.match(/^\/api\/admin\/orders\/([a-f0-9-]+)$/)?.[1];
    if (method==='PATCH' && staffOrder && data.state==='approve_cancellation') {
      const result=await statement(db,`UPDATE order_items SET state='declined',fulfillment='cancelled',
        operation_actor=?,operation_note='Cancellation requested through support'
        WHERE id=? AND state='accepted' AND (fulfillment='preparing' OR fulfillment IS NULL)
          AND EXISTS (SELECT 1 FROM marketplace_audit WHERE id='cancellation:' || order_items.id)`,
        user.email,staffOrder).run();
      if (!result.meta.changes) fail(409,'order_changed');
      return json({ok:true});
    }
    if (method==='PATCH' && staffOrder && ['cod_return_approve','cod_return_reject','cod_return_received','cod_return_refund'].includes(data.state)) {
      const note=text(data.note,3,300);
      const base=pendingCodReturn;
      if (data.state==='cod_return_approve'||data.state==='cod_return_reject') {
        let decision='rejected';
        if (data.state==='cod_return_approve') {
          if (!['seller_error','change_of_mind'].includes(data.reason_code)) fail(400,'return_reason_required');
          decision=data.reason_code==='change_of_mind'?'pickup_seller_paid_change_of_mind':'pickup_approved';
        }
        const result=await db.batch([
          statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
            SELECT ?,?,i.id,'cod_return',?,? ${base} ON CONFLICT(id) DO NOTHING`,
            'return-decision:'+staffOrder,user.email,decision,note,staffOrder),
          statement(db,`UPDATE order_items SET return_state='rejected',operation_actor=?,operation_note=?
            WHERE id=? AND return_state='requested' AND ?='rejected' AND EXISTS
            (SELECT 1 FROM marketplace_audit WHERE id=? AND decision='rejected')`,
            user.email,note,staffOrder,decision,'return-decision:'+staffOrder)
        ]);
        if (!result[0].meta.changes) fail(409,'order_changed');
      } else if (data.state==='cod_return_received') {
        // The charged return fee is entered in SYP by staff after carrier confirmation.
        const fee=integer(data.fee,0,9999999)*100;
        const [,result]=await db.batch([
          lockReturnItem(db,staffOrder),
          statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
            SELECT ?,?,i.id,'cod_return_received',?,? ${base} AND ${returnPickup}
            AND COALESCE(${returnTransportState},'direct_receipt') IN ('direct_receipt','picked_up','in_transit')
            AND (NOT ${buyerPaysReturn} OR ? <= COALESCE(i.return_quantity,i.quantity)*i.unit_price)
            ON CONFLICT(id) DO NOTHING`,
            'return-received:'+staffOrder,user.email,String(fee),note,staffOrder,fee)
        ]);
        if (!result.meta.changes) fail(409,'order_changed');
      } else {
        // New approvals refund the full returned product value. Retain the net
        // agreed for legacy buyer-paid approvals and bind every confirmation to it.
        const explicitQuantity=data.restock_quantity!==undefined;
        if (data.refund_confirmed!==true||(!explicitQuantity&&typeof data.restock!=='boolean')) fail(400,'invalid_fields');
        const confirmed=explicitQuantity?integer(data.restock_quantity,0,20):null;
        const restock=explicitQuantity?confirmed>0:data.restock;
        const result=await statement(db,`UPDATE order_items SET return_state='approved',restock_return=?,
          return_restock_quantity=COALESCE(?,CASE WHEN ?=1 THEN COALESCE(return_quantity,quantity) ELSE 0 END),
          refund_amount=COALESCE(return_quantity,quantity)*unit_price,refund_recorded_at=CURRENT_TIMESTAMP,operation_actor=?,operation_note=?
          WHERE id=? AND return_state='requested' AND refund_recorded_at IS NULL
          AND COALESCE(?,0)<=COALESCE(return_quantity,quantity)
          AND EXISTS (SELECT 1 ${base} AND ${returnPickup} AND ${returnReceived}
            AND ?=COALESCE(i.return_quantity,i.quantity)*i.unit_price
              -(CASE WHEN ${buyerPaysReturn} THEN ${recordedFee} ELSE 0 END)
            AND EXISTS (SELECT 1 FROM shipments sh WHERE sh.order_id=i.order_id AND sh.seller_id=i.seller_id
            AND sh.status='delivered' AND sh.collected=sh.subtotal+sh.delivery))`,
          Number(restock),confirmed,Number(restock),user.email,note,staffOrder,confirmed,staffOrder,Number.isSafeInteger(data.net_refund)?data.net_refund:null).run();
        if (!result.meta.changes) fail(409,'order_changed');
      }
      return json({ok:true});
    }
    if (method==='PATCH' && staffOrder && env.MOMTY_CHECKOUT_MODE==='test') {
      const moves = {
        failed: ["fulfillment='delivery_failed'", "state='accepted' AND fulfillment='shipped'"],
        retry: ["fulfillment='preparing',tracking=NULL", "state='accepted' AND fulfillment='delivery_failed'"],
        returned: ["state='declined',fulfillment='cancelled'", "state='accepted' AND fulfillment='delivery_failed'"],
        refund: ["return_state='approved',restock_return=?,refund_amount=quantity*unit_price,refund_recorded_at=CURRENT_TIMESTAMP",
          "state='completed' AND return_state='requested' AND refund_recorded_at IS NULL"],
        reject: ["return_state='rejected'", "state='completed' AND return_state='requested'"]
      };
      if (!Object.hasOwn(moves,data.state)) fail(400,'invalid_fields');
      const [set,condition]=moves[data.state];
      const args=[];
      if (data.state==='refund') {
        if (typeof data.restock!=='boolean') fail(400,'invalid_fields');
        args.push(Number(data.restock));
      }
      const result=await statement(db,`UPDATE order_items SET ${set},operation_actor=?,operation_note=?
        WHERE ${condition} AND id=? AND EXISTS(SELECT 1 FROM orders WHERE id=order_items.order_id AND payment_mode='test')`,
        ...args,user.email,text(data.note,3,300),staffOrder).run();
      if (!result.meta.changes) fail(409,'order_changed');
      return json({ok:true});
    }
    const sellerId = path.match(/^\/api\/admin\/sellers\/([^/]+)$/)?.[1];
    if(sellerId===houseId)fail(403,'forbidden');
    if (method === 'PATCH' && sellerId && ['approved','suspended','rejected'].includes(data.state)) {
      const target = decodeURIComponent(sellerId);
      if (data.state==='rejected') {
        const result = await statement(db,`UPDATE sellers SET application_rejection_note=?,moderation_actor=?
          WHERE id=? AND state='pending' AND application_rejection_note IS NULL AND application_revision=?`,
          text(data.note,3,500),user.email,target,integer(data.revision,1,2147483647)).run();
        if (!result.meta.changes) fail(409,'seller_application_changed');
        return json({ok:true});
      }
      const revision = data.revision===undefined ? 1 : integer(data.revision,1,2147483647);
      const result = await statement(db, `UPDATE sellers SET state=?,moderation_actor=? WHERE id=? AND
        ((?='suspended' AND state='approved') OR (?='approved' AND
          (state='suspended' OR (state='pending' AND application_rejection_note IS NULL AND application_revision=?))
          AND EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL)))`,
        data.state,user.email,target,data.state,data.state,revision).run();
      if (!result.meta.changes) {
        const agreementState = data.state==='approved' ? await statement(db,`SELECT
          EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL) AS signed,
          EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=s.id AND a.signed_at IS NULL AND a.withdrawn_at IS NULL) AS pending
          FROM sellers s WHERE s.id=?`,target).first() : null;
        fail(409,agreementState?.pending?'agreement_pending':agreementState&&!agreementState.signed?'agreement_required':'seller_application_changed');
      }
      return json({ ok: true });
    }
    const id = path.match(/^\/api\/admin\/products\/([a-f0-9-]+)$/i)?.[1];
    if (method === 'PATCH' && id) {
      const transitions = {
        approve: "state='active',review_state='approved',review_note=''",
        reject: "state='draft',review_state='rejected',review_note=?",
        hidden: "state='hidden'",
        draft: "state='draft',review_state='draft',review_note=''"
      };
      if (!Object.hasOwn(transitions,data.state)) fail(400,'invalid_fields');
      const conditions = {
        approve: " AND review_state='pending' AND state='draft' AND review_revision=? AND EXISTS(SELECT 1 FROM catalog_categories c WHERE c.key=products.category AND c.active=1) AND EXISTS(SELECT 1 FROM sellers WHERE id=products.seller_id AND state='approved' AND EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL))",
        reject: " AND review_state='pending' AND state='draft' AND review_revision=?",
        hidden: '',
        draft: " AND state='hidden'"
      };
      const args = data.state === 'reject' ? [text(data.note,3,500),user.email,id] : [user.email,id];
      if (['approve','reject'].includes(data.state)) args.push(integer(data.revision,1,Number.MAX_SAFE_INTEGER));
      if (data.state === 'approve') {
        const submission = await statement(db,"SELECT category,facts,name_en,name_ar,price,description_en,description_ar FROM products WHERE id=? AND review_state='pending' AND review_revision=?",id,data.revision).first();
        if (!submission) fail(409,'listing_changed');
        if (placeholderListing(submission) || submission.price<=0) fail(409,'listing_placeholder');
        if (!await isActiveCategory(db,submission.category)) fail(409,'listing_category_retired');
        await listingPhotos(savedPhotos(submission.facts));
        requireListingFacts(submission.facts,submission.description_en+' '+submission.description_ar);
      }
      const result = await statement(db, 'UPDATE products SET ' + transitions[data.state] + ',moderation_actor=? WHERE id=?' + conditions[data.state], ...args).run();
      if (!result.meta.changes) fail(409,'listing_changed');
      return json({ ok:true });
    }
    fail(404, 'not_found');
  }

  if (method === 'POST' && path === '/api/checkout/delivery-estimate') {
    if(manualCOD(env)){
      return json(await manualBasketEstimate(db,data));
    }
    const estimate=await deliveryEstimate(db,data);
    if(env.VERCEL_ENV==='production' && !deliveryPricingAvailable()){
      // Never present an unconfirmed currency unit as a customer price.
      return json({...estimate,delivery:null,total:null,verified:false,quoteId:null,
        shipments:estimate.shipments.map(row=>row.delivery===null?row:
          {...row,delivery:null,verified:false,reason:'currency_unit_unconfirmed'})});
    }
    return json(estimate);
  }
  if (method === 'POST' && path === '/api/checkout/quote') {
    const {mode,subtotal,delivery,total,shipments,fees,joud} = await orderQuote(db,env,data);
    return json({mode,subtotal,delivery,total,currency:'SYP',...(mode!=='request'?{shipments}:{}),fees,...(env.VERCEL_ENV==='production'?{policies:buyerPolicies(env)}:{}),...(joud?{quoteId:joud.quoteId,tariff:customerTariff(joud.tariff)}: {})});
  }
  if (method === 'POST' && path === '/api/orders') return placeOrder(db,env,user,data);
  const buyerShipment=shipmentTracking(env)&&path.match(/^\/api\/shipments\/([a-f0-9-]+)(\/events)?$/i);
  if (buyerShipment?.[2] && method==='GET') return shipmentTimeline(db,buyerShipment[1],user,'buyer');
  if (deliveryOperations(env) && buyerShipment && !buyerShipment[2] && method==='PATCH') return updateShipment(db,env,user,'buyer',buyerShipment[1],data);
  const buyerItem=path.match(/^\/api\/orders\/([a-f0-9-]+)$/)?.[1];
  if (method==='PATCH' && buyerItem) {
    if (data.action!=='return' && await statement(db,`SELECT 1 AS found FROM order_items i JOIN orders o ON o.id=i.order_id
      WHERE i.id=? AND o.buyer_id=? AND o.payment_mode='cod'`,buyerItem,user.id).first()) fail(409,'shipment_changed');
    if (data.action==='request_cancellation') {
      const ticketId='cancellation:'+buyerItem;
      const result=await statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision)
        SELECT ?,?,i.id,'cancellation_support','requested' FROM order_items i JOIN orders o ON o.id=i.order_id
        WHERE i.id=? AND o.buyer_id=? AND i.state='accepted' ON CONFLICT(id) DO NOTHING`,
        ticketId,user.email,buyerItem,user.id).run();
      if (!result.meta.changes && !await statement(db,`SELECT 1 AS existing FROM marketplace_audit a
        JOIN order_items i ON a.target=i.id JOIN orders o ON o.id=i.order_id WHERE a.id=? AND o.buyer_id=?`,
        ticketId,user.id).first()) fail(409,'order_changed');
      return json({ok:true});
    }
    const update=data.action==='cancel'
      ? "state='declined',fulfillment='cancelled' WHERE state='requested'"
      : data.action==='return'
        ? "return_state='requested' WHERE state='completed' AND fulfillment='delivered' AND return_state IS NULL"
        : fail(400,'invalid_fields');
    if (data.action==='return') {
      const codLine=await statement(db,`SELECT i.quantity FROM order_items i JOIN orders o ON o.id=i.order_id
        WHERE i.id=? AND o.buyer_id=? AND o.payment_mode='cod'`,buyerItem,user.id).first();
      if (codLine) {
        const reason=text(data.reason,3,300);
        const quantity=data.quantity===undefined?codLine.quantity:integer(data.quantity,1,codLine.quantity);
        const result=await statement(db,`UPDATE order_items SET return_state='requested',return_quantity=?,operation_actor=?,operation_note=?
          WHERE id=? AND state='completed' AND fulfillment='delivered' AND return_state IS NULL
          AND EXISTS (SELECT 1 FROM orders WHERE id=order_items.order_id AND buyer_id=? AND payment_mode='cod')`,
          quantity,user.email,reason,buyerItem,user.id).run();
        if (!result.meta.changes) fail(409,'order_changed');
        return json({ok:true});
      }
      if (data.quantity!==undefined) fail(409,'order_changed');
    }
    const reason=data.action==='return'&&data.reason!==undefined?text(data.reason,3,300):'';
    const result=await statement(db,"UPDATE order_items SET operation_actor=?,operation_note=?,"+update+
      ' AND id=? AND EXISTS(SELECT 1 FROM orders WHERE id=order_items.order_id AND buyer_id=?)',user.email,reason,buyerItem,user.id).run();
    if (!result.meta.changes) fail(409,'order_changed');
    return json({ok:true});
  }
  if (method === 'GET' && path === '/api/orders') {
    const ref=(new URL(request.url).searchParams.get('ref')||'').slice(0,36);
    const shipments=shipmentTracking(env);
    return json(await rows(db,
      `SELECT ${scopedOrderColumns},o.created_at,o.currency,o.payment_mode,s.name AS seller,
        ${shipments?`sh.id AS shipment_id,${shipmentStatusSql} AS shipment_status,sh.updated_at AS shipment_updated_at,
          sh.collected AS shipment_collected,sh.cancellation_requested_at AS shipment_cancellation_requested_at,`:''}
        ${cancellationTicket} AS cancellation_requested FROM order_items i JOIN orders o ON o.id=i.order_id
        JOIN sellers s ON s.id=i.seller_id
        ${shipments?'LEFT JOIN shipments sh ON sh.order_id=o.id AND sh.seller_id=i.seller_id':''}
        WHERE o.buyer_id=? AND (?='' OR o.id=?) AND o.id IN (SELECT recent.id FROM orders recent WHERE recent.buyer_id=? AND (?='' OR recent.id=?) ORDER BY recent.created_at DESC,recent.id DESC LIMIT 120) ORDER BY o.created_at DESC,o.id DESC`,user.id,ref,ref,user.id,ref,ref));
  }

  if (reviewProduct && method === 'POST') {
    const rating = integer(data.rating,1,5);
    const comment = data.comment === undefined ? '' : text(data.comment,0,1000);
    const change=data.media!==undefined;
    let media=null;
    if(change&&data.media!==null){
      if(!await statement(db,`SELECT p.id FROM products p JOIN sellers s ON s.id=p.seller_id WHERE p.id=? AND ${visible(db)} AND ${verifiedPurchase}`,reviewProduct,user.id).first())fail(403,'review_purchase_required');
      if(data.media.type==='video/mp4'){
        const clip=await listingVideo(db,{video:{position:'last',content:data.media.content}});
        media=[clip.token,'video/mp4',data.media.content];
      }else{
        const source=data.media.content;
        if(data.media.type!=='image'||typeof source!=='string'||!source.startsWith('data:image/'))fail(400,'photo_invalid');
        await listingPhotos([source],1);
        const {default:sharp}=await import('sharp');
        const photo=await sharp(Buffer.from(source.split(',')[1],'base64'),{limitInputPixels:25000000}).rotate().resize(1200,1200,{fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
        media=[crypto.randomUUID(),'image/webp',photo.toString('base64')];
      }
    }
    const result=await statement(db,`INSERT INTO product_reviews(product_id,buyer_id,rating,comment,media_token,media_type,media_body)
      SELECT p.id,?,?,?,?,?,? FROM products p JOIN sellers s ON s.id=p.seller_id
      WHERE p.id=? AND ${visible(db)} AND ${verifiedPurchase}
      ON CONFLICT(product_id,buyer_id) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,updated_at=CURRENT_TIMESTAMP
      ${change?',media_token=excluded.media_token,media_type=excluded.media_type,media_body=excluded.media_body':''}`,
      user.id,rating,comment,...(media||[null,null,null]),reviewProduct,user.id).run();
    if (!result.meta.changes) fail(403,'review_purchase_required');
    return json({ok:true});
  }
  if (method === 'GET' && path === '/api/favorite-ids') {
    const saved = await rows(db,'SELECT product_id FROM favorites WHERE buyer_id=?',user.id);
    return json(saved.map(row=>row.product_id));
  }
  if (method === 'GET' && path === '/api/favorites') {
    return json(await rows(db, `SELECT ${catalogColumns(request)} FROM favorites f JOIN products p ON p.id=f.product_id
      JOIN sellers s ON s.id=p.seller_id WHERE f.buyer_id=? AND ${visible(db)} ORDER BY f.created_at DESC`,user.id));
  }
  const favorite = path.match(/^\/api\/favorites\/([a-f0-9-]+)$/i)?.[1];
  if (favorite && method === 'PATCH') {
    if (data.saved === false) {
      await statement(db,'DELETE FROM favorites WHERE buyer_id=? AND product_id=?',user.id,favorite).run();
    } else if (data.saved === true) {
      await statement(db,`INSERT INTO favorites(buyer_id,product_id)
        SELECT ?,p.id FROM products p JOIN sellers s ON s.id=p.seller_id WHERE p.id=? AND ${visible(db)} ON CONFLICT DO NOTHING`,user.id,favorite).run();
    } else fail(400,'invalid_fields');
    return json({ok:true});
  }
  if(owned&&path==='/api/seller/setup'){
    if(method==='POST'){
      const name=text(data.name,2,100);
      const description=text(data.description,10,800);
      const result=await statement(db,`INSERT INTO sellers(id,name,email,description,state,shop_slug)
        VALUES(?,?,'',?,'approved',?) ON CONFLICT(id) DO NOTHING`,houseId,name,description,crypto.randomUUID().replaceAll('-','')).run();
      if(!result.meta.changes)fail(409,'store_exists');
    }else if(method!=='GET')fail(405,'method_not_allowed');
    const shop=await statement(db,"SELECT name,description,shop_slug FROM sellers WHERE id=? AND state='approved'",houseId).first();
    return json({shop});
  }
  // Preserve the authenticated actor's email for audit events. Never accept a store ID from the client.
  if(owned)user={...user,id:houseId};
  const seller = await statement(db, `SELECT id,name,state,shop_slug,description,seller_contact,shop_categories,banner,logo,application_revision,application_rejection_note,
    EXISTS (SELECT 1 FROM seller_agreements a WHERE a.seller_id=sellers.id AND a.signed_at IS NOT NULL AND a.withdrawn_at IS NULL) AS agreement_signed
    FROM sellers WHERE id=?`, user.id).first();
  if (method === 'GET' && ['/api/seller/finance','/api/seller/finance/ledger'].includes(path)) {
    if (seller?.state !== 'approved') fail(403,'store_approval_required');
    if (!owned&&!seller.agreement_signed) fail(403,'agreement_required');
    if (path.endsWith('/ledger')) return settlementLedger(db,env,request,user.id);
    const [items,shipments]=await Promise.all([
      rows(db,`SELECT i.id,i.order_id,i.seller_id,i.name_en,i.name_ar,i.variant_label,i.variant_attributes,i.quantity,i.state,i.unit_price,
        i.commission_bps,i.return_state,i.refund_amount,i.delivery_fee,${returnDetails},${purchasedPhotoColumns},o.payment_mode,o.currency,o.created_at
        FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.seller_id=?${financeScope(env)} ORDER BY o.created_at DESC`,user.id),
      rows(db,`SELECT sh.id,sh.order_id,sh.seller_id,sh.status,sh.subtotal,sh.delivery,sh.collected,sh.updated_at,CAST(${remittedCash} AS BIGINT) AS remitted,CAST(${recordedPayouts} AS BIGINT) AS paid_out
        FROM shipments sh JOIN orders o ON o.id=sh.order_id WHERE sh.seller_id=?${financeScope(env)} ORDER BY sh.updated_at DESC`,user.id)
    ]);
    return json(sellerFinancialStatement(items,shipments));
  }
  if (method === 'GET' && path === '/api/me') {
    if(seller&&!env.MOMTY_DEMO_CARRIER) {const link=await sellerLink(db,user.id);seller.delivery_account={state:link.state,pickup_active:link.pickup_active,dispatch_enabled:false};}
    return json({ signedIn:true, admin:user.admin, seller, email:user.email, native:Boolean(user.native),cartScope:user.id,
    ...(env.MOMTY_CATALOG_PREVIEW?{catalogPreview:true}:{}),
    ...(user.testRole?{testMode:true,testRole:user.testRole}:{}),
    manualZoneAdmin:Boolean(user.admin&&manualZoneAdmin(env)),manualCOD:manualCOD(env),activeRegions:env.activeRegions,manualPrices:env.manualPrices,checkoutPaused:checkoutPaused(env),deliveryPricingAvailable:deliveryPricingAvailable(),cashOnDelivery:env.MOMTY_CHECKOUT_MODE==='cod',deliveryOperations:deliveryOperations(env),shipmentTracking:shipmentTracking(env) });
  }
  if (method === 'POST' && path === '/api/seller/register') {
    const name = text(data.name, 2, 100);
    const description = data.description === undefined ? '' : text(data.description,10,800);
    const result = await statement(db, 'INSERT INTO sellers(id,email,name,shop_slug,description,seller_contact,shop_categories) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING', user.id, user.email, name, crypto.randomUUID().replaceAll('-',''), description,...await shopFields(db,data)).run();
    if (!result.meta.changes) fail(409, 'store_exists');
    return json({ ok: true }, 201);
  }
  if (method==='PATCH' && path==='/api/seller/application') {
    const result = await statement(db,`UPDATE sellers SET name=?,description=?,seller_contact=?,shop_categories=?,application_revision=application_revision+1,
      application_rejection_note=NULL,moderation_actor=NULL WHERE id=? AND state='pending'
      AND application_rejection_note IS NOT NULL AND application_revision=?`,text(data.name,2,100),text(data.description,10,800),...await shopFields(db,data,seller),
      user.id,integer(data.revision,1,2147483647)).run();
    if (!result.meta.changes) fail(409,'seller_application_changed');
    return json({ok:true});
  }
  if (!path.startsWith('/api/seller/')) fail(404, 'not_found');
  if (deliveryOperations(env)) {
    const sellerShipment=path.match(/^\/api\/seller\/shipments\/([a-f0-9-]+)(\/events)?$/i);
    const shipmentRead=method==='GET' && (path==='/api/seller/shipments' || sellerShipment?.[2]);
    const shipmentUpdate=method==='PATCH' && sellerShipment && !sellerShipment[2];
    if (shipmentRead || shipmentUpdate) {
      if (seller?.state!=='approved') fail(403,'store_approval_required');
      if (!owned&&!seller.agreement_signed) fail(403,'agreement_required');
      if (shipmentUpdate) return updateShipment(db,env,user,'seller',sellerShipment[1],data);
      if (sellerShipment) return shipmentTimeline(db,sellerShipment[1],user,'seller');
      return json(await shipmentList(db,request,'seller',user));
    }
  }
  if (method==='GET' && path==='/api/seller/order-history') {
    if (!seller || seller.state!=='approved') fail(403,'forbidden');
    if (!owned&&!seller.agreement_signed) fail(403,'agreement_required');
    return orderHistory(db,request,user.id);
  }
  if (seller && path === '/api/seller/agreements' && method === 'GET') {
    return json(await rows(db,'SELECT id,title,body,created_at,signed_name,signed_email,signed_at,withdrawn_at FROM seller_agreements WHERE seller_id=? ORDER BY created_at DESC',user.id));
  }
  const agreementId = path.match(/^\/api\/seller\/agreements\/([a-f0-9-]+)$/i)?.[1];
  if (seller && agreementId && method === 'PATCH') {
    if (data.consent !== true) fail(400,'invalid_fields');
    const result = await statement(db,`UPDATE seller_agreements SET signed_name=?,signed_email=?,signed_at=CURRENT_TIMESTAMP
      WHERE id=? AND seller_id=? AND signed_at IS NULL AND withdrawn_at IS NULL`,text(data.name,2,140),user.email,agreementId,user.id).run();
    if (!result.meta.changes) fail(409,'agreement_changed');
    return json({ok:true});
  }
  if (path === '/api/seller/dashboard' && method === 'GET') {
    const focus=(new URL(request.url).searchParams.get('focus')||'').slice(0,200);
    if (seller?.state !== 'approved') fail(403, 'store_approval_required');
    if (!owned&&!seller.agreement_signed) fail(403,'agreement_required');
    const [products, orders, variants] = await Promise.all([
      rows(db, `SELECT p.*,${publicStock} AS available_stock,${publicPrice} AS available_price FROM products p WHERE p.seller_id=? ORDER BY CASE WHEN p.id=? THEN 0 ELSE 1 END,p.created_at DESC`,user.id,focus),
      rows(db, `SELECT ${scopedOrderColumns},o.buyer_email,o.created_at,o.currency,o.shipping_address,o.payment_mode FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.seller_id=? ORDER BY o.created_at DESC LIMIT 150`, user.id),
      rows(db,'SELECT v.* FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.seller_id=? ORDER BY v.label',user.id)
    ]);
    return json({videoEnabled:await videoStorageReady(db),products,orders,variants:await variantsWithPhotos(products,variants)});
  }
  if (seller?.state !== 'approved') fail(403, 'store_approval_required');
  if (!owned&&!seller.agreement_signed) fail(403,'agreement_required');
  if(path==='/api/seller/category-requests')return categoryRequestRoute(db,request,user,data);
  if(path==='/api/seller/event-services'||path.startsWith('/api/seller/event-services/'))return eventServiceRoute(db,request,path,user,data,'seller');
  if(path==='/api/seller/bundles')return bundleRoute(db,method,data,user,false);
  if(path==='/api/seller/campaigns') return campaignRoute(db,method,data,user,false);
  if (path === '/api/seller/shop' && method === 'PATCH') {
    const name=text(data.name,2,100), [contact,shopCategories]=await shopFields(db,data,seller);
    const description=typeof data.description === 'string' && data.description.length <= 800 ? data.description.trim() : fail(400,'invalid_fields');
    const banner=data.banner===undefined?null:await shopImage(data.banner), logo=data.logo===undefined?null:await shopImage(data.logo);
    const [,result]=await db.batch([
      statement(db,`INSERT INTO marketplace_audit(id,actor,target,kind,decision,note)
        SELECT ?,?,id,'seller_delivery_profile','changed','Shop identity or pickup details changed'
        FROM sellers WHERE id=? AND state='approved' AND (name<>? OR seller_contact<>?)`,
        crypto.randomUUID(),user.email,user.id,name,contact),
      statement(db,"UPDATE sellers SET name=?,description=?,seller_contact=?,shop_categories=?,banner=COALESCE(?,banner),logo=COALESCE(?,logo) WHERE id=? AND state='approved'",
        name,description,contact,shopCategories,banner,logo,user.id)
    ]);
    if (!result.meta.changes) fail(403,'store_approval_required');
    return json({ok:true});
  }
  if (path === '/api/seller/products' && method === 'POST') {
    const id = crypto.randomUUID();
    const fields = await productFields(db,data);
    const options = data.variants ?? [];
    if (!Array.isArray(options) || options.length > 12) fail(400,'invalid_fields');
    const gallery=savedPhotos(fields.at(-1));
    const variants = await Promise.all(options.map(async option => {
      if (!option || typeof option !== 'object') fail(400,'invalid_fields');
      const [label,attributes]=variantIdentity(option);
      return [label,integer(option.price,1,1000000000),integer(option.stock,0,100000),await variantPhotoKey(gallery,option.photo_index),attributes];
    }));
    if (new Set(variants.map(([label])=>label.toLowerCase())).size !== variants.length) fail(400,'duplicate_color');
    const results = await db.batch([
      statement(db,`INSERT INTO products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,facts,currency,review_state,review_revision)
        SELECT ?,id,?,?,?,?,?,?,?,?,?,'SYP','${owned?'draft':'pending'}',1 FROM sellers WHERE id=? AND state='approved'`,id,...fields,user.id),
      ...videoWrites(db,id,fields.at(-1),data),
      ...variants.map(option=>statement(db,`INSERT INTO product_variants(id,product_id,label,price,stock,photo_key,attributes)
        SELECT ?,id,?,?,?,?,? FROM products WHERE id=?`,crypto.randomUUID(),...option,id))
    ]);
    if (!results[0].meta.changes) fail(403,'store_approval_required');
    return json({ id }, 201);
  }
  const reviewUpdate=owned?"state='draft',review_state='draft',review_revision=review_revision+1,review_note=''":pendingReview;
  const sellerProduct = path.match(/^\/api\/seller\/products\/([a-f0-9-]+)$/i)?.[1];
  const variantPath = path.match(/^\/api\/seller\/products\/([a-f0-9-]+)\/variants(?:\/([a-f0-9-]+))?$/i);
  const enabled = "seller_id=? AND archived=0 AND state<>'hidden' AND EXISTS(SELECT 1 FROM sellers WHERE id=products.seller_id AND state='approved')";
  if (sellerProduct && method === 'PATCH') {
    const revision=integer(data.revision,0,Number.MAX_SAFE_INTEGER);
    if(['pause','resume','archive','restore'].includes(data.state)){
      const [set,guard]={
        pause:['paused=1',"state='active' AND paused=0 AND archived=0"],
        resume:['paused=0',"state='active' AND review_state='approved' AND paused=1 AND archived=0"],
        archive:["archived=1,paused=0,state='draft',review_state='draft',review_revision=review_revision+1",'archived=0'],
        restore:['archived=0,review_revision=review_revision+1','archived=1']
      }[data.state];
      const changed=await statement(db,`UPDATE products SET ${set} WHERE id=? AND seller_id=? AND review_revision=? AND state<>'hidden' AND ${guard}`,sellerProduct,user.id,revision).run();
      if(!changed.meta.changes) fail(409,'listing_changed');
      return json({ok:true});
    }
    const current=await statement(db,`SELECT category,facts,name_en,name_ar,description_en,description_ar FROM products WHERE id=? AND ${enabled} AND review_revision=?`,sellerProduct,user.id,revision).first();
    if (!current) fail(409,'listing_changed');
    const scope=`WHERE id=? AND ${enabled} AND review_revision=?`;
    const args=[sellerProduct,user.id,revision];
    let result;
    if (owned&&data.state==='publish'){
      if(!await isActiveCategory(db,current.category))fail(409,'listing_category_retired');
      if(placeholderListing(current))fail(409,'listing_placeholder');
      await listingPhotos(savedPhotos(current.facts));
      requireListingFacts(current.facts,current.description_en+' '+current.description_ar);
      result=await statement(db,`UPDATE products SET state='active',review_state='approved',review_note='',paused=0,
        moderation_actor=?,review_revision=review_revision+1 ${scope} AND state='draft'`,user.email,...args).run();
    } else if (data.state === 'submit') {
      if(!await isActiveCategory(db,current.category))fail(409,'listing_category_retired');
      await listingPhotos(savedPhotos(current.facts));
      requireListingFacts(current.facts,current.description_en+' '+current.description_ar);
      result = await statement(db,`UPDATE products SET ${reviewUpdate} ${scope} AND state='draft' AND review_state<>'pending'`,...args).run();
    } else if (data.state === 'draft') {
      result = await statement(db,`UPDATE products SET paused=0,state='draft',review_state='draft',review_revision=review_revision+1,review_note='' ${scope}`,...args).run();
    } else {
      const expected=[integer(data.expected_stock,0,100000),integer(data.expected_price,1,1000000000)];
      const held=await statement(db,'SELECT COALESCE(SUM(remaining),0) AS units FROM bundle_holds WHERE ? IN (first_id,second_id)',sellerProduct).first();
      if(data.stock<held.units)fail(409,'bundle_reserved');
      if(data.inventory===true && data.price===expected[1]){
        const saved=await statement(db,`UPDATE products SET stock=? ${scope} AND stock=? AND price=? AND state='active' AND review_state='approved'`,integer(data.stock,0,100000),...args,...expected).run();
        if(saved.meta.changes) return json({ok:true});
      }
      if (data.inventory === true) {
        await listingPhotos(savedPhotos(current.facts));
        result = await statement(db,`UPDATE products SET price=?,stock=?,${reviewUpdate} ${scope} AND stock=? AND price=?`,
          integer(data.price,1,1000000000),integer(data.stock,0,100000),...args,...expected).run();
      } else {
        const previousFacts=JSON.parse(current.facts||'{}');
        const previous=previousFacts.video;
        const fields=await productFields(db,data,previous,previousFacts.brand);
        [result] = await db.batch([statement(db,`UPDATE products SET name_en=?,name_ar=?,description_en=?,description_ar=?,category=?,photo=?,price=?,stock=?,facts=?,
          ${reviewUpdate} ${scope} AND stock=? AND price=?`,...fields,...args,...expected),...videoWrites(db,sellerProduct,fields.at(-1),data,previous)]);
      }
    }
    if (!result.meta.changes) fail(409,'listing_changed');
    return json({ ok: true });
  }
  if (variantPath && ((method==='POST' && !variantPath[2]) || (method==='PATCH' && variantPath[2]))) {
    const [,id,variantId]=variantPath;
    const revision=integer(data.revision,0,Number.MAX_SAFE_INTEGER);
    const current=await statement(db,`SELECT facts,review_note,state,review_state FROM products WHERE id=? AND ${enabled} AND currency='SYP' AND review_revision=?`,id,user.id,revision).first();
    if (!current) fail(409,'listing_changed');
    const photos=await listingPhotos(savedPhotos(current.facts));
    const replacePhoto=data.photo_index!==undefined;
    const photoKey=await variantPhotoKey(photos,data.photo_index);
    const price=integer(data.price,1,1000000000), stock=integer(data.stock,0,100000);
    const prior=variantId ? await statement(db,'SELECT label,attributes FROM product_variants WHERE id=? AND product_id=?',variantId,id).first() : null;
    if (variantId && !prior) fail(409,'listing_changed');
    const [label,attributes]=variantIdentity(data,prior);
    const editedId=variantId || crypto.randomUUID();
    const reserved=crypto.randomUUID();
    const duplicate="NOT EXISTS (SELECT 1 FROM product_variants o WHERE o.product_id=? AND LOWER(o.label)=LOWER(?) AND o.id<>?)";
    const expected=variantId
      ? [integer(data.expected_stock,0,100000),integer(data.expected_price,1,1000000000)]
      : [];
    if(variantId && price===expected[1] && current.state==='active' && current.review_state==='approved'){
      const saved=await statement(db,`UPDATE product_variants SET stock=? WHERE id=? AND product_id=? AND stock=? AND price=? AND label=?
        AND COALESCE(attributes,'')=? AND (?=0 OR COALESCE(photo_key,'')=?) AND EXISTS(SELECT 1 FROM products WHERE id=? AND ${enabled} AND state='active' AND review_revision=?)`,
        stock,variantId,id,...expected,label,attributes??'',Number(replacePhoto),photoKey??'',id,user.id,revision).run();
      if(saved.meta.changes)return json({ok:true});
    }
    const variantGuard=variantId
      ? " AND EXISTS (SELECT 1 FROM product_variants WHERE id=? AND product_id=products.id AND stock=? AND price=?)"
      : "";
    const guardArgs=variantId ? [variantId,...expected] : [];
    // The temporary note reserves the parent row within this write batch.
    // Moderation sees either the old listing or the complete new review revision.
    const results=await db.batch([
      statement(db,`UPDATE products SET review_note=? WHERE id=? AND ${enabled} AND review_revision=? AND state=? AND review_state=?${variantGuard}`,
        reserved,id,user.id,revision,current.state,current.review_state,...guardArgs),
      variantId
        ? statement(db,`UPDATE product_variants SET label=?,price=?,stock=?,attributes=?,photo_key=CASE WHEN ?=1 THEN CAST(? AS TEXT) ELSE photo_key END WHERE id=? AND
          product_id IN (SELECT id FROM products WHERE id=? AND review_note=?) AND stock=? AND price=? AND ${duplicate}`,
          label,price,stock,attributes,Number(replacePhoto),photoKey,editedId,id,reserved,...expected,id,label,editedId)
        : statement(db,`INSERT INTO product_variants(id,product_id,label,price,stock,photo_key,attributes)
           SELECT ?,id,?,?,?,?,? FROM products WHERE id=? AND review_note=? AND ${duplicate}
           AND (SELECT COUNT(*) FROM product_variants WHERE product_id=?)<12`,editedId,label,price,stock,photoKey,attributes,id,reserved,id,label,editedId,id),
      statement(db,`UPDATE products SET ${reviewUpdate} WHERE id=? AND review_note=? AND
        EXISTS (SELECT 1 FROM product_variants WHERE id=? AND product_id=? AND label=? AND price=? AND stock=?)`,id,reserved,editedId,id,label,price,stock),
      statement(db,"UPDATE products SET review_note=? WHERE id=? AND review_note=?",current.review_note,id,reserved)
    ]);
    if (!results[2].meta.changes) fail(409,'listing_changed');
    return json({ok:true});
  }
  const orderItem = path.match(/^\/api\/seller\/orders\/([a-f0-9-]+)$/i)?.[1];
  if (orderItem && method === 'PATCH') {
    const moves = {
      accepted: ["state='accepted',fulfillment='preparing'","state='requested'"],
      declined: ["state='declined',fulfillment='cancelled'","state IN ('requested','accepted') AND COALESCE(fulfillment,'') NOT IN ('shipped','delivery_failed')"],
      shipped: ["fulfillment='shipped',tracking=?","state='accepted' AND fulfillment='preparing'"],
      completed: ["state='completed',fulfillment='delivered'","state='accepted' AND (fulfillment='shipped' OR fulfillment IS NULL)"],
      return_approved: ["return_state='approved'","state='completed' AND return_state='requested' AND NOT EXISTS(SELECT 1 FROM orders WHERE id=order_items.order_id AND payment_mode='test')"],
      return_rejected: ["return_state='rejected'","state='completed' AND return_state='requested' AND NOT EXISTS(SELECT 1 FROM orders WHERE id=order_items.order_id AND payment_mode='test')"]
    };
    if (!Object.hasOwn(moves,data.state)) fail(400,'invalid_fields');
    const [set,condition]=moves[data.state];
    const args=data.state==='shipped'?[text(data.tracking,2,100)]:[];
    const result=await statement(db,`UPDATE order_items SET ${set},operation_actor=?,operation_note='' WHERE ${condition} AND id=? AND seller_id=?
      AND EXISTS(SELECT 1 FROM sellers WHERE id=order_items.seller_id AND state='approved')
      AND NOT EXISTS (SELECT 1 FROM orders WHERE id=order_items.order_id AND payment_mode='cod')`,...args,user.email,orderItem,user.id).run();
    if (!result.meta.changes) fail(409,'order_changed');
    return json({ok:true});
  }
  fail(404, 'not_found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const {pathname} = url;
    if (pathname.startsWith('/api/')) {
      try { return await api(request, await scopedEnvironment(request,env,pathname), pathname); }
      catch (error) {
        if (String(error).includes('bundle_stock'))return json({error:'product_unavailable'},409);
        if (error instanceof RequestError) return json({ error: error.message }, error.status);
        if(String(error).includes('category_unavailable'))return json({error:'category_unavailable'},409);
        if(String(error).includes('catalog_categories_normalized_')||String(error).includes('catalog_categories.normalized_'))return json({error:'category_duplicate'},409);
        console.error(String(error));
        return json({ error: 'service_unavailable' }, 503);
      }
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response(null, { status: 405 });
    const publicDemos=env.MOMTY_PUBLIC_DEMOS!=='0';
    if (!publicDemos && /^\/(tour\/?$|(product|store)\/(sample-|tour-))/i.test(pathname)) {
      return new Response('Not found',{status:404});
    }
    const eventServices = eventServicesEnabled(env);
    const page = pathname.replace(/\/$/,'');
    const servicePath = page==='/services'||page.startsWith('/services/');
    const servicePage = eventServices && (page==='/services'||(servicePath&&eventTypes.has(page.slice('/services/'.length))));
    if (servicePath && !servicePage) {
      const lang=url.searchParams.get('lang');
      return new Response(null,{status:302,headers:{Location:'/shop'+(['en','ar'].includes(lang)?'?lang='+lang:''),'Cache-Control':'no-store'}});
    }
    if (!eventServices && /^\/seller\/?$/i.test(pathname) && url.searchParams.get('tab')==='event-services') {
      return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
    }
    const route = servicePage || /^\/(tour|shop|stores|seller(\/(signup|notifications))?|signup|login|account|favorites|admin(\/notifications)?|orders|notifications|help|bag)\/?$|^\/(product|store)\/[a-z0-9-]+\/?$/i.test(pathname) ? '/' : pathname;
    const asset = ASSETS[route];
    if (!asset) return new Response('Not found', { status: 404 });
    const [type, encoded, etag] = asset;
    const cacheHeaders = {
      'Cache-Control': route.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache',
      ...(etag ? {ETag:etag} : {})
    };
    if (etag && request.headers.get('if-none-match')===etag) {
      return new Response(null,{status:304,headers:cacheHeaders});
    }
    let content = request.method === 'HEAD' ? null : Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    if (content && route==='/') {
      const meta=(publicDemos?'<meta name="momty-demos" content="true">':'')+
        (env.MOMTY_HOSTED_PILOT==='1'?'<meta name="momty-pilot" content="true">':'')+
        (eventServices?'<meta name="momty-event-services" content="true">':'');
      // Vercel serves public/index.html directly at /. Other routes share that
      // template through this Worker and should not fetch the home image.
      if (meta || pathname!=='/') {
        content = new TextDecoder().decode(content).replace('<head>','<head>\n  '+meta);
        if (pathname!=='/') content=content.replace(/<link id="home-preload"[^>]*>/,'');
      }
    }
    return new Response(content, {
      headers: {
        'Content-Type': type,
        ...cacheHeaders,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' https: data:; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'"
      }
    });
  }
};


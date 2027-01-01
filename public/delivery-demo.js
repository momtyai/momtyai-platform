import { demoProducts } from './demo-catalog.js';

const key='momty-delivery-demo-v1';
const shop={id:'demo-seller',state:'approved',agreement_signed:true,name:'كتّان دمشق للصغار',shop_slug:'sample-damascus-little-linen'};
export const deliveryDemoProducts=demoProducts.slice(0,2).map((product,i)=>({
  ...product,id:'38129059-6e4b-4dd7-ada5-932cda52644'+i,demo:false,currency:'SYP',stock:12,
  variants:[],seller:shop.name,facts:'{}',state:'active'
}));
const blank=()=>({rates:{damascus:null,rif:null},orders:[]});
const load=()=>JSON.parse(sessionStorage.getItem(key)||'null')||blank();
const save=data=>sessionStorage.setItem(key,JSON.stringify(data));
const reject=error=>{throw new Error(error);};
const iso=()=>new Date().toISOString();

export async function deliveryDemoApi(path,method,data) {
  const url=new URL(path,'https://demo.invalid/');
  const route=url.pathname.slice(1);
  const db=load();
  const actor=location.pathname.startsWith('/admin')?'admin':location.pathname.startsWith('/seller')?'seller':'buyer';
  const lines=db.orders.flatMap(order=>order.items.map((item,index)=>{
    const product=deliveryDemoProducts.find(product=>product.id===item.id);
    const fulfillment={pending:'requested',accepted:'accepted',ready:'preparing',picked_up:'shipped',out_for_delivery:'shipped',delivered:'delivered',delivery_failed:'delivery_failed',returned:'cancelled',cancelled:'cancelled'}[order.status];
    return {...product,id:order.id+index,product_id:item.id,order_id:order.order_id,quantity:item.quantity,
      unit_price:item.price,commission_bps:0,state:order.status==='pending'?'requested':fulfillment==='delivered'?'completed':fulfillment==='cancelled'?'declined':'accepted',
      fulfillment,seller_id:shop.id,payment_mode:'cod',delivery_fee:index===0?order.delivery:0,tracking:order.carrier_id,
      created_at:order.created_at,shipment_status:order.status,shipment_id:order.id,shipment_updated_at:order.updated_at,shipment_collected:order.collected,
      shipment_cancellation_requested_at:order.cancellation_requested_at
    };
  }));
  if(route==='me') return {signedIn:true,admin:actor==='admin',seller:actor==='seller'?shop:null,email:actor+'@demo.invalid',cashOnDelivery:true,deliveryOperations:true};
  if(route==='notifications') {
    db.readNotifications ||= [];
    const items=db.orders.flatMap(order=>{
      const notice=(kind,target_id,created_at)=>({id:kind+':'+order.id,kind,target_id,created_at});
      if(actor==='seller') return [notice('seller_order_new',order.order_id,order.created_at)];
      if(actor==='admin'&&order.cancellation_requested_at) {
        return [notice('admin_shipment_cancellation',order.id,order.cancellation_requested_at)];
      }
      return [];
    });
    if(method==='PATCH') {
      db.readNotifications.push(...(data.all?items.map(item=>item.id):[data.id]));
      save(db);return {ok:true};
    }
    for(const item of items) item.is_read=db.readNotifications.includes(item.id);
    return {unread:items.filter(item=>!item.is_read).length,items,has_next:false};
  }
  if(route==='favorite-ids'||route==='favorites'||route==='stores') return [];
  if(route==='products') return deliveryDemoProducts;
  if(route.endsWith('/reviews')) return {reviews:[]};
  if(route.startsWith('products/')) return deliveryDemoProducts.find(product=>product.id===route.split('/')[1])??reject('not_found');
  if(route==='admin') return {sellers:[shop],products:deliveryDemoProducts,orders:lines,agreements:[],commission:{commission_bps:0},totals:{
    orders:db.orders.length,open:db.orders.filter(order=>order.status!=='delivered').length,completed:db.orders.filter(order=>order.status==='delivered').length,
    pending_sellers:0,pending_products:0,pending_agreements:0,commission:0},audit:[],variants:[]};
  if(route==='seller/dashboard') return {products:deliveryDemoProducts,orders:lines,variants:[]};
  if(route.endsWith('/order-history')) return {items:lines,events:[],page:1,hasNext:false};
  if(route==='admin/delivery-rates') {
    if(method==='PATCH'){
      if([data.damascus,data.rif].some(value=>value!==null&&(!Number.isSafeInteger(value)||value<0||value>9999999))) reject('invalid_fields');
      db.rates=data;save(db);return {ok:true};
    }
    return db.rates;
  }
  if(route==='seller/shipments') {
    const ref=(url.searchParams.get('ref')||'').trim().replace(/^#/,'').toLowerCase();
    return db.orders.filter(order=>order.order_id.startsWith(ref));
  }
  if(route==='admin/shipments') {
    const ref=(url.searchParams.get('ref')||'').replace(/^#/,'').toLowerCase();
    const status=url.searchParams.get('status');
    return {shipments:db.orders.filter(order=>order.order_id.startsWith(ref)&&(!status||status===order.status)&&
      (url.searchParams.get('cancellation')!=='1'||(order.cancellation_requested_at&&!['delivered','cancelled','returned'].includes(order.status)))),demo:true};
  }
  if(route==='checkout/quote'||(route==='orders'&&method==='POST')){
    if(route==='orders'&&db.orders.some(order=>order.order_id===data.id)) return {id:data.id};
    const {address,items}=data;
    const rate=address.governorate==='Damascus'?'damascus':address.governorate==='Rif Dimashq'?'rif':null;
    if(!rate) reject('outside_delivery_area');
    if(db.rates[rate]===null) reject('delivery_quote_unavailable');
    if(!address.name||address.city.length<2||address.address.length<5||!/^(?:\+963|0)\d{8,10}$/.test(address.phone.replace(/[\s-]/g,''))) reject('invalid_fields');
    const subtotal=items.reduce((sum,item)=>sum+item.price*item.quantity,0);
    const delivery=db.rates[rate]*100;
    const fees=[[shop.id,delivery]];
    const quote={mode:'cod',subtotal,delivery,total:subtotal+delivery,fees,shipments:[{seller:shop.name,delivery}]};
    if(route==='checkout/quote') return quote;
    if(data.delivery!==delivery) reject('quote_changed');
    db.orders.unshift({id:crypto.randomUUID(),order_id:data.id,status:'pending',subtotal,delivery,items,collected:null,
      seller:shop.name,buyer_email:'buyer@demo.invalid',shipping_address:JSON.stringify(address),carrier_id:null,
      created_at:iso(),updated_at:iso(),events:[{status:'pending',source:'buyer',actor:'buyer',created_at:iso()}]});
    save(db);return {id:data.id};
  }
  if(route==='orders') return lines.filter(line=>!url.searchParams.get('ref')||line.order_id===url.searchParams.get('ref'));
  const match=route.match(/^(?:(admin|seller)\/)?shipments\/([^/]+)(\/(?:events|items))?$/);
  if(match){
    const order=db.orders.find(item=>item.id===match[2]);
    if(!order) reject('not_found');
    if(match[3]==='/events') return order.events;
    if(match[3]==='/items') return lines.filter(line=>line.shipment_id===order.id);
    const who=match[1]||'buyer';
    if(actor!==who) reject('forbidden');
    const supportStates=['accepted','ready','picked_up','out_for_delivery','delivery_failed'];
    if(data.state==='request_cancellation'&&who==='buyer'){
      if(!supportStates.includes(order.status)) reject('shipment_changed');
      if(!order.cancellation_requested_at){
        order.cancellation_requested_at=iso();
        order.events.push({status:'cancellation_requested',source:'buyer',actor,created_at:iso()});
        save(db);
      }
      return {ok:true};
    }
    if(data.state==='dismiss_cancellation'&&who==='admin'){
      if(!supportStates.includes(order.status)||!order.cancellation_requested_at) reject('shipment_changed');
      order.cancellation_requested_at=null;
      order.events.push({status:'cancellation_dismissed',source:'admin',actor,note:data.note,created_at:iso()});
      save(db);return {ok:true};
    }
    if(who==='buyer'&&(data.state!=='cancelled'||order.status!=='pending')) reject('forbidden');
    if(who==='seller'&&(!['accepted','ready','cancelled'].includes(data.state)||(data.state==='cancelled'&&order.status!=='pending'))) reject('forbidden');
    if(who==='admin'&&['accepted','ready'].includes(data.state)) reject('forbidden');
    const transitions={pending:['accepted','cancelled'],accepted:['ready','cancelled'],ready:['picked_up','cancelled'],picked_up:['out_for_delivery','delivered','delivery_failed'],
      out_for_delivery:['delivered','delivery_failed'],delivery_failed:['out_for_delivery','returned']};
    const simulated={ready:'picked_up',picked_up:'out_for_delivery',out_for_delivery:'delivered'};
    const status=data.state==='demo'?simulated[order.status]:data.state;
    if((status==='ready'&&order.cancellation_requested_at)||!transitions[order.status]?.includes(status)) reject('shipment_changed');
    if(status==='accepted') order.seller_received_at=iso();
    if(status==='ready'||data.state==='demo') order.carrier_id||='JOUD-DEMO-'+order.id.slice(0,8);
    if(data.tracking) order.carrier_id=data.tracking;
    if(status==='delivered'){
      order.collected=data.state==='demo'?order.subtotal+order.delivery:data.collected;
      if(!Number.isSafeInteger(order.collected)||order.collected<0||order.collected>order.subtotal+order.delivery) reject('invalid_fields');
    }
    order.status=status;
    order.updated_at=iso();
    order.events.push({status,source:data.state==='demo'?'joud_demo':actor,actor,note:data.note,created_at:iso()});
    save(db);return {ok:true};
  }
  reject('tour_only');
}

import { starterCategories } from './market.js';
import { demoProducts, demoShops } from './demo-catalog.js';

// This sandbox has no network access, server privileges or live identity.
// It is a rendering fixture for the three real workspaces.
export const tourRoles = ['buyer','seller','admin','applicant'];
export function createTour(role, storage) {
  const key='momty-tour-v1';
  const timestamp='2026-12-18 12:00 UTC';
  const sellers=demoShops.map((shop,i)=>({id:'tour-seller-'+i,name:shop.name_en,email:'shop'+i+'@example.invalid',state:i?'pending':'approved',shop_slug:'tour-shop-'+i,description:shop.description_en}));
  const products=demoProducts.map((p,i)=>({...p,id:'tour-product-'+i,demo:false,seller:sellers[i<2?0:1].name,seller_id:sellers[i<2?0:1].id,shop_slug:sellers[i<2?0:1].shop_slug,currency:'SYP',stock:i===1?4:18,state:i===2?'draft':'active',review_state:i===2?'pending':'approved',review_revision:1,variants:[],facts:JSON.stringify({material:p.details_en[0],size:p.details_en[1],care:p.details_en[2],age_months:6})}));
  const order=(p,i)=>({id:'tour-order-item-'+i,order_id:'demo-ord-'+i,product_id:p.id,seller_id:p.seller_id,name_en:p.name_en,name_ar:p.name_ar,seller:p.seller,quantity:1,unit_price:p.price,currency:'SYP',buyer_email:'buyer@example.invalid',commission_bps:1000,created_at:timestamp,payment_mode:'request',state:i===0?'requested':'accepted',fulfillment:i===0?'':'shipped',tracking:i===0?'':'DEMO-123'});
  const initial={sellers,products,orders:[order(products[0],0),order(products[1],1)],favorites:[products[0].id],agreements:[{id:'tour-agreement',seller_id:sellers[0].id,seller:sellers[0].name,title:'Example seller agreement',body:'Illustrative marketplace agreement for preview only. Not a legal contract.',created_at:timestamp,signed_at:null}],commission:1000,audit:[{kind:'seller',decision:'approved',actor:'staff@example.invalid',target:sellers[0].id,created_at:timestamp,note:'Example review'}]};
  let state=initial;
  try {const saved=JSON.parse(storage.getItem(key));if(saved?.products&&saved?.sellers&&saved?.orders)state=saved;} catch {}
  state.categories ??= starterCategories.map(item=>({...item}));
  const categories=()=>[...state.categories].sort((a,b)=>a.sort_order-b.sort_order||a.slug.localeCompare(b.slug));
  const persist=()=>{try{storage.setItem(key,JSON.stringify(state));}catch{}};
  const visible=()=>state.products.filter(p=>p.state==='active'&&state.sellers.some(s=>s.id===p.seller_id&&s.state==='approved'));
  const own=()=>state.sellers.find(s=>s.id==='tour-seller-0');
  const audit=(kind,decision,target)=>state.audit.unshift({kind,decision,target,actor:'staff@example.invalid',created_at:timestamp});
  const missing=()=>{throw new Error('not_found')};
  const reject=()=>{throw new Error('forbidden')};
  return async function tourApi(path,method='GET',data={}) {
    const [area,section,id]=path.split('/');
    if (method==='GET') {
      if(path==='me')return {signedIn:true,admin:role==='admin',seller:role==='seller'?own():role==='applicant'?state.sellers.find(s=>s.id==='tour-applicant')||null:null,email:role+'@example.invalid',native:true};
      if(path==='auth/options')return {password:true,google:false,email:false,legacy:false};
      if(path==='categories')return categories().filter(item=>item.active&&(!item.parent_slug||state.categories.some(parent=>parent.slug===item.parent_slug&&parent.active)));
      if(path==='admin/categories'&&role==='admin')return categories();
      if(path==='products')return visible();
      if(area==='products')return visible().find(p=>p.id===section)||missing();
      if(path==='stores')return state.sellers.filter(s=>s.state==='approved').map(s=>({...s,slug:s.shop_slug}));
      if(area==='stores'){const store=state.sellers.find(s=>s.shop_slug===section&&s.state==='approved');if(!store)return missing();return {store:{...store,slug:store.shop_slug},products:visible().filter(p=>p.seller_id===store.id)};}
      if(path==='favorites')return visible().filter(p=>state.favorites.includes(p.id));
      if(path==='orders')return state.orders;
      if(path==='seller/dashboard'&&role==='seller')return {products:state.products.filter(p=>p.seller_id===own().id),orders:state.orders.filter(o=>o.seller_id===own().id),variants:[]};
      if(path==='seller/agreements'&&['seller','applicant'].includes(role))return state.agreements.filter(a=>a.seller_id===(role==='seller'?own().id:'tour-applicant'));
      if(path==='admin'&&role==='admin')return {...state,commission:{commission_bps:state.commission},totals:{orders:state.orders.length,open:state.orders.filter(o=>o.state!=='completed').length,completed:state.orders.filter(o=>o.state==='completed').length,pending_sellers:state.sellers.filter(s=>s.state==='pending').length,pending_products:state.products.filter(p=>p.review_state==='pending').length,pending_agreements:state.agreements.filter(a=>!a.signed_at).length,commission:0}};
      return reject();
    }
    if(path==='checkout/quote'&&role==='buyer'){
      const subtotal=data.items.reduce((sum,item)=>sum+item.quantity*item.price,0);
      return {mode:'test',subtotal,delivery:0,total:subtotal,currency:'SYP'};
    }
    if(path==='orders'&&method==='POST'&&role==='buyer'){
      for(const item of data.items){const p=visible().find(p=>p.id===item.id);if(!p||p.stock<item.quantity||p.price!==item.price)throw new Error('product_unavailable');p.stock-=item.quantity;state.orders.unshift({...order(p,0),id:crypto.randomUUID(),order_id:data.id,quantity:item.quantity,payment_mode:'test'});}
    }else if(area==='favorites'&&role==='buyer'){state.favorites=state.favorites.filter(x=>x!==section);if(data.saved)state.favorites.push(section);}
    else if(area==='orders'&&role==='buyer'&&method==='PATCH'){const o=state.orders.find(o=>o.id===section);if(!o)return missing();if(data.action==='cancel'){o.state='declined';o.fulfillment='cancelled';}else o.return_state='requested';}
    else if(path==='seller/register'&&role==='applicant'){state.sellers.push({id:'tour-applicant',name:data.name,state:'pending',email:'applicant@example.invalid',shop_slug:'tour-applicant',description:''});}
    else if(path==='seller/shop'&&role==='seller'){Object.assign(own(),{name:data.name,description:data.description});}
    else if(area==='seller'&&section==='products'&&role==='seller'){
      if(path.includes('/variants'))throw new Error('tour_only');
      if(method==='POST'){state.products.push({...data,id:crypto.randomUUID(),seller_id:own().id,seller:own().name,shop_slug:own().shop_slug,currency:'SYP',state:'draft',review_state:'none',review_revision:1,facts:JSON.stringify({material:data.material,size:data.size,care:data.care,age_months:data.age_months}),variants:[]});}
      else {const p=state.products.find(p=>p.id===id&&p.seller_id===own().id);if(!p)return missing();if(data.state==='submit'){p.state='draft';p.review_state='pending';p.review_revision++;}else if(data.state==='draft'){p.state='draft';p.review_state='none';}else {const changes=Object.fromEntries(Object.entries(data).filter(([k])=>['name_en','name_ar','description_en','description_ar','photo','category','stock','price'].includes(k)));Object.assign(p,changes);}}
    }else if(area==='seller'&&section==='orders'&&role==='seller'){const o=state.orders.find(o=>o.id===id&&o.seller_id===own().id);if(!o)return missing();if(data.state==='accepted'){o.state='accepted';o.fulfillment='preparing';}else if(data.state==='shipped'){o.fulfillment='shipped';o.tracking=data.tracking;}else if(data.state==='completed'){o.state='completed';o.fulfillment='delivered';}else if(data.state==='declined'){o.state='declined';o.fulfillment='cancelled';}else if(data.state.startsWith('return_'))o.return_state=data.state.slice(7);}
    else if(area==='seller'&&section==='agreements'&&role==='seller'){const a=state.agreements.find(a=>a.id===id&&a.seller_id===own().id);if(!a)return missing();a.signed_at=timestamp;a.signed_name=data.name;}
    else if(area==='admin'&&role==='admin'){
      if(section==='sellers'){const s=state.sellers.find(s=>s.id===id);if(!s)return missing();s.state=data.state;audit('seller',data.state,id);}
      else if(section==='products'){const p=state.products.find(p=>p.id===id);if(!p)return missing();if(data.state==='approve'){p.state='active';p.review_state='approved';}else if(data.state==='reject'){p.state='draft';p.review_state='rejected';p.review_note=data.note;}else p.state=data.state;audit('product',data.state,id);}
      else if(section==='categories'){
        const {name_en,name_ar,sort_order,active,in_navigation}=data;
        const fields={name_en,name_ar,sort_order,active:Number(active),in_navigation:Number(in_navigation)};
        if(method==='POST'){
          if(state.categories.some(item=>item.slug===data.slug)) throw new Error('category_exists');
          state.categories.push({slug:data.slug,parent_slug:data.parent_slug||null,...fields});
        }else{
          const item=state.categories.find(item=>item.slug===id);
          if(!item)return missing();
          Object.assign(item,fields);
        }
      }
      else if(section==='commission')state.commission=data.bps;
      else if(section==='agreements'){if(method==='POST'){const seller=state.sellers.find(s=>s.id===data.seller_id);state.agreements.push({...data,id:crypto.randomUUID(),seller:seller?.name,created_at:timestamp});}else{const a=state.agreements.find(a=>a.id===id);if(!a)return missing();a.withdrawn_at=timestamp;}}
      else return reject();
    }else throw new Error('tour_only');
    persist();return {ok:true};
  };
}

// A guest cart is tab-scoped; account carts are private to a verified account
// and to the catalog environment. Obsolete global cart keys are never loaded.
export const cartEnvironment = me => me.testMode||me.catalogPreview?'test':'live';
export function cartScope(me) {
  return me.signedIn ? (me.cartScope ? 'account:'+cartEnvironment(me)+':'+me.cartScope : null)
    : 'guest:'+cartEnvironment(me);
}
export const cartKey = (scope,field) => 'momty-cart-v3:'+scope+':'+field;
export function mergeCart(account,guest) {
  const items=new Map();
  for(const item of [...account,...guest]) {
    if(!item||typeof item.id!=='string'||!Number.isSafeInteger(item.quantity)||item.quantity<1)continue;
    const key=item.id+':'+(item.variant||'');
    const prior=items.get(key);
    if(prior)prior.quantity=Math.min(20,prior.quantity+item.quantity);
    else if(items.size<20)items.set(key,{...item,quantity:Math.min(20,item.quantity)});
  }
  return [...items.values()];
}

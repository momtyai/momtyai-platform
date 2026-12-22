import { joudClient } from '../server/joud.js';

const transitions = { ready:'picked_up', picked_up:'out_for_delivery', out_for_delivery:'delivered' };

export async function simulateJoudUpdate(shipment,operation) {
  const total=shipment.subtotal+shipment.delivery;
  const state=transitions[shipment.status];
  if (!state) throw new Error('Unsupported Joud demo status');
  const tracking=shipment.carrier_id || 'JOUD-DEMO-'+shipment.id;
  const client=joudClient({login:'demo',password:'demo',db:'demo'},async (url,method,body) => {
    const {params}=JSON.parse(body);
    if (method==='POST' && url.endsWith('/create_order') && params.reference_id===shipment.id && params.paid===false) {
      return {result:{order_id:tracking}};
    }
    if (method==='GET' && url.endsWith('/order') && params.order_ids[0]===tracking) {
      return {result:{status:state, collected:state==='delivered'?total:null}};
    }
    throw new Error('Unexpected Joud demo request');
  });
  let carrierId=shipment.carrier_id;
  if (!carrierId) {
    const address=JSON.parse(shipment.shipping_address);
    const response=await client.createCashOnDeliveryShipment({
      reference:shipment.id,name:address.name,mobile:address.phone,address:address.address,
      area:address.governorate,cost:total/100,orderType:'demo'
    });
    carrierId=response.order_id;
  }
  if (operation==='book') return {carrierId};
  const response=await client.orderStatus(carrierId);
  return {state:response.status,carrierId,collected:response.collected};
}

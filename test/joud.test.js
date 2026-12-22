import test from 'node:test';
import assert from 'node:assert/strict';
import { joudClient } from '../server/joud.js';

test('Joud adapter submits an unpaid shipment with a stable reference and looks it up by provider ID', async () => {
  const calls = [];
  const credentials = {login:'test-user',password:'test-password',db:'test-db'};
  const joud = joudClient(credentials,async (url,method,body) => {
    calls.push({url,method,body:JSON.parse(body)});
    return {result:{order_id:84}};
  });
  const shipment = {
    reference:'order-uuid:seller-id',name:'Test Buyer',mobile:'+963999000123',
    address:'Test Street',area:'Test Area',cost:1500,orderType:'test-type'
  };
  assert.deepEqual(await joud.createCashOnDeliveryShipment(shipment),{order_id:84});
  await joud.orderStatus(84);
  assert.deepEqual(calls,[
    {url:'https://deliveroojoud.olivery.io/create_order',method:'POST',body:{jsonrpc:'2.0',params:{
      ...credentials,reference_id:shipment.reference,customer_name:shipment.name,customer_mobile:shipment.mobile,
      customer_address:shipment.address,customer_area:shipment.area,cost:shipment.cost,order_type_id:shipment.orderType,paid:false
    }}},
    {url:'https://deliveroojoud.olivery.io/order',method:'GET',body:{jsonrpc:'2.0',params:{
      ...credentials,order_ids:['84'],context:{lang:'ar_SY'}
    }}}
  ]);
});

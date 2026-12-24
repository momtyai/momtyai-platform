import test from 'node:test';
import assert from 'node:assert/strict';
import { joudClient } from '../server/joud.js';

test('Joud area lookups and explicit fee responsibility use the documented request fields',async()=>{
  const calls=[];
  const auth={login:'pilot',password:'fixture',db:'test'};
  const client=joudClient(auth,async(url,method,body)=>{
    calls.push({path:new URL(url).pathname,method,params:JSON.parse(body).params});
    return {result:[]};
  });
  await client.areas();
  await client.subAreas();
  assert.deepEqual(calls,[
    {path:'/get_areas',method:'GET',params:auth},
    {path:'/get_sub_areas',method:'GET',params:auth}
  ]);
  const shipment={reference:'fixture',name:'Buyer',mobile:'000',address:'Test',area:'Test',cost:10,orderType:'test'};
  for (const feePayer of ['customer','sender']) {
    await client.createCashOnDeliveryShipment({...shipment,feePayer});
    assert.equal(calls.at(-1).params.delivery_fee_on_customer,feePayer==='customer');
    assert.equal(calls.at(-1).params.delivery_fee_on_sender,feePayer==='sender');
  }
  assert.throws(()=>client.createCashOnDeliveryShipment({...shipment,feePayer:'unknown'}),/invalid_fee_payer/);
});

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

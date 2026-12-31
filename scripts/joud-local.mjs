// In-memory pilot DB only. The injected transport never makes HTTP requests.
import assert from 'node:assert/strict';
import {simulateJoudUpdate} from './joud-demo.mjs';

export async function run(env,call,listings){
  assert.equal(env.MOMTY_DEMO_CARRIER,simulateJoudUpdate);
  const trace=[];
  const mock=(shipment,operation)=>simulateJoudUpdate(shipment,operation,event=>trace.push(event));
  const pick=listings.find(p=>p.role==='seller-a'&&p.price===7600000);
  const items=[{id:pick.id,price:pick.price,quantity:1}];
  // Use production pricing logic against the in-memory DB, then switch to
  // the demo-only dispatch path. Production dispatch is intentionally manual.
  env.VERCEL_ENV='production';
  delete env.MOMTY_DEMO_CARRIER;
  const config=await call('staff','admin/delivery-rates','GET');
  config.zones.forEach(z=>z.enabled=true);
  await call('staff','admin/delivery-rates','PATCH',{...config,confirmed:true});
  const results=[];
  for(const [city,fee] of [['مالكي',25000],['جرمانا',40000],['التل',50000]]){
    const address={name:'Test customer',phone:'+963000000000',address:'Local test only',city,
      governorate:city==='مالكي'?'Damascus':'Rif Dimashq'};
    const quote=await call('buyer','checkout/quote','POST',{address,items});
    assert.equal(quote.delivery,fee*100);
    assert.equal(quote.total,7600000+fee*100);
    const id=crypto.randomUUID();
    const order={address,items,id,mode:quote.mode,fees:quote.fees,delivery:quote.delivery};
    await call('buyer','orders','POST',order);
    await call('buyer','orders','POST',order);
    const shipments=(await call('seller-a','seller/shipments','GET')).filter(sh=>sh.order_id===id);
    assert.equal(shipments.length,1);
    const shipment=shipments[0].id;
    const patch=state=>call('seller-a','seller/shipments/'+shipment,'PATCH',{state});
    await patch('accepted');
    const offset=trace.length;
    delete env.VERCEL_ENV;
    env.MOMTY_DEMO_CARRIER=mock;
    await patch('ready');
    await assert.rejects(patch('ready'),/409/);
    for(const status of ['picked_up','out_for_delivery','delivered']){
      await call('staff','admin/shipments/'+shipment,'PATCH',{state:'demo'});
      const [line]=await call('buyer','orders?ref='+id,'GET');
      assert.equal(line.shipment_status,status);
      if(status==='delivered')assert.equal(line.shipment_collected,quote.total);
    }
    const requests=trace.slice(offset);
    assert.deepEqual(requests.map(r=>r.path),['/create_order','/order','/order','/order']);
    assert.equal(requests[0].reference,shipment);
    assert.equal(requests[0].address,city+'، '+address.address);
    assert.equal(requests[0].cost,quote.total/100);
    results.push({city,id,fee,total:quote.total/100,requests,delivery:'simulated'});
    delete env.MOMTY_DEMO_CARRIER;
    env.VERCEL_ENV='production';
  }
  console.log(JSON.stringify(results));
}

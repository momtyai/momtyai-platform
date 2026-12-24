import { request } from 'node:https';

const endpoint = 'https://deliveroojoud.olivery.io';

function send(url, method, body) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      },
      signal: AbortSignal.timeout(10000)
    }, async response => {
      try {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          throw new Error('joud_http_error');
        }
        let json = '';
        response.setEncoding('utf8');
        for await (const chunk of response) {
          json += chunk;
          if (json.length > 1000000) throw new Error('joud_invalid_response');
        }
        resolve(JSON.parse(json));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
    req.end(body);
  });
}

export function joudClient({ login, password, db }, transport = send) {
  if (!login || !password || !db) throw new Error('joud_credentials_required');
  async function call(path, method, params) {
    const reply = await transport(endpoint + path, method, JSON.stringify({
      jsonrpc: '2.0',
      params: { ...params, login, password, db }
    }));
    if (!reply || reply.error || reply.result == null) throw new Error('joud_invalid_response');
    return reply.result;
  }

  return {
    areas() {
      return call('/get_areas', 'GET', {});
    },
    subAreas() {
      return call('/get_sub_areas', 'GET', {});
    },
    createCashOnDeliveryShipment({ reference, name, mobile, address, area, cost, orderType, feePayer }) {
      if (!reference || !name || !mobile || !address || !area || !orderType ||
          !Number.isFinite(cost) || cost < 0) throw new Error('joud_invalid_shipment');
      if (feePayer !== undefined && !['customer','sender'].includes(feePayer)) {
        throw new Error('joud_invalid_fee_payer');
      }
      return call('/create_order', 'POST', {
        reference_id: reference,
        customer_name: name,
        customer_mobile: mobile,
        customer_address: address,
        customer_area: area,
        cost,
        order_type_id: orderType,
        paid: false,
        ...(feePayer === undefined ? {} : {
          delivery_fee_on_customer: feePayer === 'customer',
          delivery_fee_on_sender: feePayer === 'sender'
        })
      });
    },
    orderStatus(orderId) {
      if (!orderId) throw new Error('joud_order_id_required');
      // The collection specifies GET with a JSON-RPC body.
      return call('/order', 'GET', { order_ids: [String(orderId)], context: { lang: 'ar_SY' } });
    }
  };
}

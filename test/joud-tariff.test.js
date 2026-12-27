import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {joudTariff,joudTariffState,joudDestination,joudOriginSupported,joudEstimate} from '../public/market.js';

const at=Date.parse('2026-12-27T14:00:00Z');
const dummar={governorate:'Damascus',city:'مشروع دمر',address:'Example fixture address'};
const tony={governorate:'Rif Dimashq',city:'جرمانا',address:'Example fixture address'};

test('quoted exact Damascus-origin area groups, whole SYP and endpoint dates',()=>{
  assert.deepEqual(joudTariff.zones.map(z=>[z.code,z.rateSyp,z.areas.length]),[
    ['MD-01',25000,48],['MD-02',40000,12],['MD-03',50000,19]
  ]);
  for(const zone of joudTariff.zones)for(const [ar,en] of zone.areas) {
    assert.deepEqual(joudDestination(zone.governorate,ar),{code:zone.code,rateSyp:zone.rateSyp,area:ar});
    assert.deepEqual(joudDestination(zone.governorate,en),{code:zone.code,rateSyp:zone.rateSyp,area:ar});
  }
  assert.equal(joudTariffState(Date.parse('2026-12-26T20:59:59Z')),'not_started');
  assert.equal(joudTariffState(Date.parse('2026-12-26T21:00:00Z')),'current');
  assert.equal(joudTariffState(Date.parse('2026-12-30T20:59:59Z')),'current');
  assert.equal(joudTariffState(Date.parse('2026-12-30T21:00:00Z')),'expired');
});

test('unknown, reverse and ambiguous pickup routes never fabricate a tariff',()=>{
  assert.equal(joudOriginSupported(dummar),true);
  assert.equal(joudOriginSupported(tony),false);
  assert.equal(joudOriginSupported({...dummar,pickup:'Different warehouse'}),false);
  assert.equal(joudOriginSupported({...dummar,city:'Unlisted district'}),false);
  assert.equal(joudOriginSupported({...dummar,address:''}),false);
  assert.equal(joudDestination('Rif Dimashq','Any town in Rif Dimashq'),null);
  assert.equal(joudDestination('Damascus','Jaramana'),null);
  assert.equal(joudDestination('Damascus','Malki near Jaramana'),null);
  assert.equal(joudDestination('Aleppo','Malki'),null);
  for(const [governorate,area,expected] of [
    ['Damascus','مالكي',2500000], ['Rif Dimashq','جرمانا',4000000], ['Rif Dimashq','التل',5000000]
  ]) assert.equal(joudEstimate(dummar,joudDestination(governorate,area),at).delivery,expected);
  assert.deepEqual(joudEstimate(tony,joudDestination('Damascus','Malki'),at),{delivery:null,reason:'origin_unconfirmed'});
  assert.deepEqual(joudEstimate(dummar,null,at),{delivery:null,reason:'destination_unconfirmed'});
  assert.deepEqual(joudEstimate(dummar,joudDestination('Damascus','Malki'),Date.parse('2026-12-31T00:00:00Z')),{delivery:null,reason:'expired'});
});

// Full source parity: SHA-256 is computed from the exact 79 XLS rows, using
// origin, destination governorate, Arabic district and whole SYP in sorted order.
test('Laith XLS coverage, full canonical source parity and conservative validity',()=>{
  const rows=joudTariff.zones.flatMap(zone=>zone.areas.map(([area])=>['دمشق',zone.governorate==='Damascus'?'دمشق':'ريف دمشق',area,zone.rateSyp].join('|'))).sort();
  assert.equal(rows.length,79);
  assert.equal(new Set(rows).size,79);
  assert.equal(createHash('sha256').update(rows.join('\n')).digest('hex'),'feb03fa13a89ce4115d9cdfbe855a735965a122b315250a11816471caf4c78f3');
  assert.equal(joudTariff.version,'MOMTY-XLS-2026-12-27-feb03fa13a89');
  assert.equal(joudTariff.effectiveDateConfirmed,false);
  assert.equal(joudTariff.validThrough,'2026-12-30');
  assert.equal(joudTariff.validityCapSource,'DJ-Q-2026-002');
  const additions=[['Damascus','زاهرة جديدة',25000],['Damascus','زاهرة قديمة',25000],['Damascus','شارع خالد ابن الوليد',25000],['Damascus','عرنوس',25000],['Rif Dimashq','مساكن الحرس',40000],['Rif Dimashq','قطنا',50000],['Rif Dimashq','دوما',50000]];
  for(const [gov,area,rate] of additions){
    const dest=joudDestination(gov,area);
    assert.equal(dest.rateSyp,rate);
    assert.equal(joudEstimate(dummar,dest,at).delivery,rate*100);
    assert.equal(joudEstimate(tony,dest,at).delivery,null);
  }
  for(const [gov,area] of [['Damascus','زاهرة'],['Damascus','باب شرقي'],['Damascus','حلبوني'],['Rif Dimashq','حي الورود'],['Rif Dimashq','بيت سحم'],['Rif Dimashq','جمرايا']]){
    assert.equal(joudDestination(gov,area),null);
    assert.equal(joudEstimate(dummar,joudDestination(gov,area),at).delivery,null);
  }
  assert.equal(joudDestination('Damascus','جسر أبيض').area,'جسر ابيض');
  assert.equal(joudDestination('Rif Dimashq','السبينة').area,'سبينة');
});

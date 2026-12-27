import test from 'node:test';
import assert from 'node:assert/strict';
import {joudTariff,joudTariffState,joudDestination,joudOriginSupported,joudEstimate} from '../public/market.js';

const at=Date.parse('2026-12-27T14:00:00Z');
const dummar={governorate:'Damascus',city:'مشروع دمر',address:'Example fixture address'};
const tony={governorate:'Rif Dimashq',city:'جرمانا',address:'Example fixture address'};

test('quoted exact Damascus-origin area groups, whole SYP and endpoint dates',()=>{
  assert.deepEqual(joudTariff.zones.map(z=>[z.code,z.rateSyp,z.areas.length]),[
    ['MD-01',25000,47],['MD-02',40000,12],['MD-03',50000,19]
  ]);
  for(const zone of joudTariff.zones)for(const [ar,en] of zone.areas) {
    assert.deepEqual(joudDestination(zone.governorate,ar),{code:zone.code,rateSyp:zone.rateSyp,area:ar});
    assert.deepEqual(joudDestination(zone.governorate,en),{code:zone.code,rateSyp:zone.rateSyp,area:ar});
  }
  assert.equal(joudTariffState(Date.parse('2026-12-24T20:59:59Z')),'not_started');
  assert.equal(joudTariffState(Date.parse('2026-12-24T21:00:00Z')),'current');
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

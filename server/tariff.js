import { deliveryZones, deliveryDistrict, normalizeSearch } from '../public/market.js';

const ratesByZone={'MD-01':25000,'MD-02':40000,'MD-03':50000};
// Laith's owner-approved workbook, قائمة اسعار momty.xls, received 27 Dec 2026.
// Exactly 79 Damascus-origin district rows; no workbook effective/expiry date.
// Retain prior quotation DJ-Q-2026-002's conservative 30 Dec validity cap and
// parcel conditions. Do not infer a new effective date, renewal or reverse route.
export const joudTariff = {
  reference:'DJ-Q-2026-002', issuedOn:'2026-12-25', validThrough:'2026-12-30',
  version:'MOMTY-XLS-2026-12-27-feb03fa13a89', source:'قائمة اسعار momty.xls',
  receivedOn:'2026-12-27', effectiveDateConfirmed:false, validityCapSource:'DJ-Q-2026-002',
  // Joud has not yet labelled the workbook's old/new pound denomination.
  currencyDenomination:null,
  originGovernorate:'Damascus', maxBoxCm:[40,40], warehouseMonthlyUsd:150,
  zones:deliveryZones.map(zone=>({...zone,rateSyp:ratesByZone[zone.code]}))
};

export const joudTariffExpiresAt=()=>Date.parse(joudTariff.validThrough+'T00:00:00+03:00')+86400000;
export function joudTariffState(at=Date.now()) {
  // Do not backdate workbook rows before they were received.
  const start=Date.parse(joudTariff.receivedOn+'T00:00:00+03:00');
  const end=joudTariffExpiresAt();
  return at<start ? 'not_started' : at>=end || !Number.isFinite(at) ? 'expired' : 'current';
}

export function joudDestination(governorate,area) {
  const district=deliveryDistrict(governorate,area);
  return district && {...district,rateSyp:ratesByZone[district.code]};
}

export function customerTariff({status,expiresAt}) {
  return {status,expiresAt};
}

export function joudOriginSupported(contact) {
  if (!contact || contact.governorate!==joudTariff.originGovernorate || typeof contact.city!=='string' ||
      typeof contact.address!=='string' || contact.address.trim().length<5) return false;
  // A distinct free-text pickup address does not establish its governorate.
  if (contact.pickup && normalizeSearch(contact.pickup)!==normalizeSearch(contact.address)) return false;
  return ['damascus','دمشق'].includes(normalizeSearch(contact.city)) ||
    joudDestination('Damascus',contact.city)!==null;
}

export function joudEstimate(contact, destination, at=Date.now()) {
  const validity=joudTariffState(at);
  if (validity!=='current') return {delivery:null,reason:validity};
  if (!destination) return {delivery:null,reason:'destination_unconfirmed'};
  if (!joudOriginSupported(contact)) return {delivery:null,reason:'origin_unconfirmed'};
  return {delivery:destination.rateSyp*100,reason:null,zone:destination.code};
}

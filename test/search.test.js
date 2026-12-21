import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeSearch,requestedFilters,listingReview,listingDraft} from '../public/market.js';

test('Arabic discovery uses explicit age, budget and availability without inferring safety',()=>{
  const filters=requestedFilters('هدية لبيبي ٦ شهور أقل من ١٢٬٠٠٠ وتكون متوفرة');
  assert.deepEqual(filters,{age:6,max:12000,inStock:true,keyword:'',interpreted:true});
  assert.equal(normalizeSearch('الإِطعام'),'الاطعام');
  assert.equal(requestedFilters('مريلة').keyword,'مريلة');
  assert.equal(requestedFilters('مريلة أقل من ١٢٠٠٠').keyword,'مريلة');
  assert.equal(requestedFilters('cotton bib under 1000').keyword,'cotton bib');
});

test('listing assistance uses seller facts and flags claims for review',()=>{
  const draft=listingDraft('Swaddle','لفافة','newborn',{size:'100 cm',material:'cotton'});
  assert.ok(draft.en.includes('100 cm')&&draft.ar.includes('لفافة'));
  assert.deepEqual(listingReview({age_months:0,material:'cotton'},'Guaranteed safe'),{missing:['size','care'],claims:true});
});

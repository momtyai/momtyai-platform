import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeSearch,requestedFilters,catalogFilters,listingReview,listingDraft,recommendationMatch,recommendationMaterialMatch,catalogSearchAliases} from '../public/market.js';

test('Arabic discovery uses explicit age, budget and availability without inferring safety',()=>{
  const filters=requestedFilters('هدية لبيبي ٦ شهور أقل من ١٢٬٠٠٠ وتكون متوفرة');
  assert.deepEqual(filters,{age:6,max:12000,inStock:true,keyword:'',interpreted:true});
  assert.equal(normalizeSearch('الإِطعام'),'الاطعام');
  assert.equal(requestedFilters('مريلة').keyword,'مريلة');
  assert.equal(requestedFilters('مريلة أقل من ١٢٠٠٠').keyword,'مريلة');
  assert.equal(requestedFilters('cotton bib under 1000').keyword,'cotton bib');
});

test('explicit catalog filter edits override inferred search defaults, including empty age/price and unchecked stock',()=>{
  const q='baby aged 6 months under 12000 in stock';
  const inferred=catalogFilters(new URLSearchParams({q}));
  assert.equal(inferred.age,6);assert.equal(inferred.max,12000);assert.equal(inferred.onlyStock,true);
  const cleared=catalogFilters(new URLSearchParams({q,age:'',max:'',stock:'0'}));
  assert.equal(cleared.age,null);assert.equal(cleared.max,null);assert.equal(cleared.onlyStock,false);
  const checked=catalogFilters(new URLSearchParams([['q',q],['age','3'],['max','5000'],['stock','1'],['stock','0']]));
  assert.equal(checked.age,3);assert.equal(checked.max,5000);assert.equal(checked.onlyStock,true);
});
test('listing assistance uses seller facts and flags claims for review',()=>{
  const draft=listingDraft('Swaddle','لفافة','newborn',{size:'100 cm',material:'cotton'});
  assert.ok(draft.en.includes('100 cm')&&draft.ar.includes('لفافة'));
  assert.deepEqual(listingReview({age_months:0,material:'cotton'},'Guaranteed safe'),{missing:['size','care'],claims:true});
});

test('smart recommendations recognize bilingual product types without category fallback',()=>{
  const source={id:'1',category:'feeding',name_en:'Red baby bottle',name_ar:'رضاعة حمراء'};
  const candidate=(name_en,name_ar,category='feeding')=>({id:'2',category,name_en,name_ar});
  assert.equal(recommendationMatch(source,candidate('Green feeding bottle','البيبرونة الخضراء')),'same_type');
  assert.equal(recommendationMatch(source,candidate('BPA-free model','قنينة رضاعة زرقاء')),'same_type');
  assert.equal(recommendationMatch(source,candidate('Baby bottle brush','فرشاة تنظيف رضاعة')),null);
  assert.equal(recommendationMatch(source,candidate('Bowl and spoon','وعاء وملعقة')),null);
  assert.equal(recommendationMatch(source,candidate('Bottle warmer','سخان رضاعة')),null);
  assert.equal(recommendationMatch(source,candidate('Green bottle','رضاعة خضراء','bath')),null);
  const unknown=candidate('Mystery model','نموذج خاص');
  assert.equal(recommendationMatch({...unknown,id:'3'},unknown),'matching_title');
  assert.equal(recommendationMatch({...unknown,id:'3'},candidate('Different model','نموذج مختلف')),null);
});

test('material discovery recognizes bilingual towel and bamboo labels without asserting identical composition',()=>{
  assert.ok(catalogSearchAliases('بشكير').includes('منشفة'));
  assert.ok(catalogSearchAliases('بامبو').includes('bamboo'));
  assert.equal(recommendationMaterialMatch({material:'البامبو'},{material_en:'Bamboo'}),true);
  assert.equal(recommendationMaterialMatch({material:'خيزران'},{material_en:'Cotton'}),false);
  assert.equal(recommendationMaterialMatch({material:'Bamboo'},{name_en:'Bamboo towel'}),false);
});

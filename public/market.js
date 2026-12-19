export const starterCategories = [
  {slug:'newborn',name_en:'Newborn',name_ar:'حديثو الولادة',parent_slug:null,sort_order:10,active:1,in_navigation:1},
  {slug:'feeding',name_en:'Feeding',name_ar:'الإطعام',parent_slug:null,sort_order:20,active:1,in_navigation:1},
  {slug:'bath',name_en:'Bath time',name_ar:'وقت الاستحمام',parent_slug:null,sort_order:30,active:1,in_navigation:1}
];

export const syria = [
 ['Damascus','دمشق'], ['Rif Dimashq','ريف دمشق'], ['Aleppo','حلب'], ['Homs','حمص'], ['Hama','حماة'],
 ['Latakia','اللاذقية'], ['Tartus','طرطوس'], ['Idlib','إدلب'], ['Daraa','درعا'], ['As-Suwayda','السويداء'],
 ['Quneitra','القنيطرة'], ['Deir ez-Zor','دير الزور'], ['Raqqa','الرقة'], ['Al-Hasakah','الحسكة']
];

export function normalizeSearch(value) {
  return String(value).toLowerCase().normalize('NFKC')
    .replace(/[ً-ٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي')
    .replace(/[٠-٩۰-۹]/g,digit=>String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)%10)).trim();
}

export function requestedFilters(query) {
  const plain=normalizeSearch(query);
  const age=plain.match(/(\d{1,3})\s*(?:اشهر|شهور|شهر|months?)/);
  const budget=plain.match(/(?:حدود|ضمن|اقل من|تحت|ميزانية|under|budget|up to)\s*([\d,٬]+)/);
  const general=/هدية|لبيبي|للبيبي|baby gift|baby aged/.test(plain);
  const inStock=/متوفر|متاح|بالمخزون|in stock/.test(plain);
  const structured=age||budget||general||inStock;
  return {age:age?Number(age[1]):null,max:budget?Number(budget[1].replace(/[,٬]/g,'')):null,
    inStock,keyword:structured?'':plain,interpreted:Boolean(structured)};
}

export function listingReview(facts, descriptions) {
  const missing=['material','size','care'].filter(key=>!facts[key]);
  if (facts.age_months===null || facts.age_months===undefined || facts.age_months==='') missing.push('age_months');
  const claims=/\b(hypoallergenic|non-toxic|medical grade|certified|guaranteed safe)\b|مضاد للحساسية|غير سام|طبي|معتمد|آمن تمام/.test(normalizeSearch(descriptions));
  return {missing,claims};
}

export function listingDraft(nameEn,nameAr,category,facts) {
  const labels={
    newborn:['Newborn essentials','مستلزمات حديثي الولادة'],
    feeding:['Feeding essentials','مستلزمات الإطعام'],
    bath:['Bath essentials','مستلزمات الاستحمام']
  };
  const group=labels[category]||['Baby essentials','مستلزمات الأطفال'];
  const size=facts.size?.trim();
  const material=facts.material?.trim();
  const info=(label,value)=>value?' · '+label+' '+value:'';
  return {
    en:nameEn+' · '+group[0]+info('Size',size)+info('Material',material),
    ar:nameAr+' · '+group[1]+info('المقاس',size)+info('الخامة',material)
  };
}

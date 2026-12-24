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
  const general=/هدية|لبيبي|للبيبي|baby gift|baby aged/g;
  const availability=/(?:وتكون\s+)?(?:متوفر[ةه]?|متاح[ةه]?|بالمخزون|in stock)/;
  const stock=plain.match(availability);
  const structured=age||budget||stock||plain.match(general);
  const keyword=[age,budget,stock].filter(Boolean).reduce((value,match)=>value.replace(match[0],' '),plain)
    .replace(general,' ').trim().replace(/\s+/g,' ');
  return {age:age?Number(age[1]):null,max:budget?Number(budget[1].replace(/[,٬]/g,'')):null,
    inStock:Boolean(stock),keyword,interpreted:Boolean(structured)};
}

export function catalogFilters(params) {
  const q = (params.get('q') || '').trim().slice(0,100);
  const interpreted = requestedFilters(q);
  const number = (key, fallback, upper) => {
    const value = normalizeSearch(params.get(key) || '');
    const amount = /^\d+$/.test(value) ? Number(value) : fallback;
    return Number.isSafeInteger(amount) && amount >= 0 && amount <= upper ? amount : null;
  };
  return {
    q, keyword: interpreted.keyword, interpreted: interpreted.interpreted,
    age: number('age',interpreted.age,144),
    max: number('max',interpreted.max,Math.floor(Number.MAX_SAFE_INTEGER/100)),
    onlyStock: params.get('stock')==='1' || interpreted.interpreted
  };
}

export function listingReview(facts, descriptions) {
  const missing=['material','size','care'].filter(key=>!String(facts[key]||'').trim());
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
    en:nameEn+' · '+group[0]+info('Size',facts.size_en?.trim()||size)+info('Material',facts.material_en?.trim()||material),
    ar:nameAr+' · '+group[1]+info('المقاس',size)+info('الخامة',material)
  };
}

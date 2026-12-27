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

// DeliverooJoud quotation DJ-Q-2026-002, issued 25 Dec 2026, valid through
// 30 Dec 2026 Damascus local time. Destination classes are NOT symmetric.
export const joudTariff = {
  reference:'DJ-Q-2026-002', issuedOn:'2026-12-25', validThrough:'2026-12-30',
  originGovernorate:'Damascus', maxBoxCm:[40,40], warehouseMonthlyUsd:150,
  zones:[
    {code:'MD-01', governorate:'Damascus', en:'Damascus', ar:'دمشق', rateSyp:25000, areas:[
      ['أبو رمانة','Abu Rummaneh'],['الحمراء','Al Hamra'],['الدحاديل','Al Dahadil'],['القدم','Al Qadam'],
      ['باب توما','Bab Touma'],['باب مصلى','Bab Musalla'],['برامكة','Baramkeh'],['برزة','Barzeh'],
      ['تجارة','Tijara'],['تضامن','Tadamon'],['جبة','Jubbeh'],['جسر أبيض','Jisr Abyad'],
      ['دف الشوك','Daf Al Shawk'],['دمر','Dummar'],['دويلعة','Dweila'],['ركن الدين','Rukn Al Din'],
      ['روضة','Rawda'],['زاهرة','Zahira'],['زبلطاني','Zablatani'],['ساحة المحافظة','Governorate Square'],
      ['سبع بحرات','Sabaa Bahrat'],['شارع الثورة','Al Thawra Street'],['شارع بغداد','Baghdad Street'],['شعلان','Shaalan'],
      ['شهبندر','Shahbandar'],['صالحية','Salhiyah'],['صناعة','Sinaa'],['عباسيين','Abbasiyeen'],
      ['عدوي','Adawi'],['عفيف','Afif'],['فحامة','Fahhamah'],['قابون','Qaboun'],
      ['قصاع','Qassaa'],['قصور','Qusour'],['كفرسوسة','Kafr Souseh'],['مالكي','Malki'],
      ['مجتهد','Mujtahed'],['مزة','Mezzeh'],['مزرعة','Mazraa'],['مشروع دمر','Mashrou Dummar'],
      ['مهاجرين','Muhajireen'],['ميدان','Midan'],['ميسات','Maysat'],['نهر عيشة','Nahr Aisheh'],
      ['باب شرقي','Bab Sharqi'],['حلبوني','Halbouni'],['مخيم اليرموك','Yarmouk Camp']
    ]},
    {code:'MD-02', governorate:'Rif Dimashq', en:'Near Damascus countryside', ar:'ريف دمشق القريب', rateSyp:40000, areas:[
      ['الهامة','Al Hamah'],['ببيلا','Babbila'],['جديدة عرطوز','Jdeidet Artouz'],['جرمانا','Jaramana'],
      ['زملكا','Zamalka'],['ضاحية قدسيا','Qudsaya Suburb'],['عربين','Arbin'],['عين ترما','Ein Tarma'],
      ['قدسيا','Qudsaya'],['قزاز','Qazzaz'],['حي الورود','Al Wuroud'],['معضمية','Moadamiyah']
    ]},
    {code:'MD-03', governorate:'Rif Dimashq', en:'Far Damascus countryside', ar:'ريف دمشق البعيد', rateSyp:50000, areas:[
      ['التل','Al Tall'],['الكسوة','Al Kiswah'],['بيت سحم','Beit Sahm'],['جمرايا','Jamraya'],
      ['حرستا','Harasta'],['داريا','Darayya'],['ديماس','Dimas'],['سيدة زينب','Sayyida Zaynab'],
      ['صبورة','Saboura'],['صحنايا','Sahnaya'],['ضاحية الشام','Al Sham Suburb'],['قرى الشام','Qura Al Sham'],
      ['كفر بطنا','Kafr Batna'],['معربا','Maaraba'],['مليحة','Mleiha'],['يعفور','Yaafour'],
      ['يلدا','Yalda'],['السبينة','Al Sabineh'],['النشابية','Al Nashabiyah']
    ]}
  ]
};

export const joudTariffExpiresAt=()=>Date.parse(joudTariff.validThrough+'T00:00:00+03:00')+86400000;
export function joudTariffState(at=Date.now()) {
  const start=Date.parse(joudTariff.issuedOn+'T00:00:00+03:00');
  const end=joudTariffExpiresAt();
  return at<start ? 'not_started' : at>=end || !Number.isFinite(at) ? 'expired' : 'current';
}

// Match a precise area name in the quoted governorate. No substring, prefix,
// fuzzy matching, generic Rif or automatic reverse-route pricing.
export function joudDestination(governorate,area) {
  if (typeof area!=='string' || !area.trim()) return null;
  const name=normalizeSearch(area).replace(/\s+/g,' ');
  for (const zone of joudTariff.zones) {
    if (zone.governorate!==governorate) continue;
    const found=zone.areas.find(labels=>labels.some(label=>normalizeSearch(label).replace(/\s+/g,' ')===name));
    if (found) return {code:zone.code,rateSyp:zone.rateSyp,area:found[0]};
  }
  return null;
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

// Use identical selection rules in the initial HTML preload and the rendered image.
export const heroSources='/assets/hero-480.webp 480w, /assets/hero-800.webp 800w, /assets/hero.webp 1400w';
export const heroSizes='(max-width: 700px) calc(100vw - 28px), (max-width: 1348px) 50vw, 630px';

// Seller and staff share one gallery rule; single shop branding images are separate.
export const MIN_LISTING_PHOTOS = 2;
export const MAX_LISTING_PHOTOS = 5;

export const categoryNames = {
 "newborn": [
  "Newborn",
  "حديثو الولادة",
  "Swaddles & newborn sets",
  "لفّات وأطقم المواليد"
 ],
 "feeding": [
  "Feeding",
  "الرضاعة والإطعام",
  "Bottles & tableware",
  "رضّاعات وأدوات طعام"
 ],
 "bath": [
  "Bath time",
  "الاستحمام والعناية",
  "Tubs & towels",
  "أحواض ومناشف"
 ],
 "clothing": [
  "Clothing",
  "الملابس والإكسسوارات",
  "Clothes, hats & shoes",
  "ملابس وقبعات وأحذية"
 ],
 "diapering": [
  "Diapering",
  "الحفاضات والتغيير",
  "Diapers & changing mats",
  "حفاضات وفرش تغيير"
 ],
 "nursery": [
  "Nursery",
  "النوم وغرفة الطفل",
  "Beds & furniture",
  "أسرّة وأثاث"
 ],
 "travel": [
  "Travel",
  "العربات والتنقل",
  "Strollers & carriers",
  "عربات وحمّالات"
 ],
 "car_seats": [
  "Car seats",
  "مقاعد السيارة",
  "Seats & accessories",
  "مقاعد وإكسسواراتها"
 ],
 "toys": [
  "Toys",
  "الألعاب والتعلّم",
  "Toys & books",
  "ألعاب وكتب"
 ],
 "safety": [
  "Health & safety",
  "الصحة والسلامة",
  "Monitors & safety gates",
  "أجهزة مراقبة وبوابات حماية"
 ],
 "maternity": [
  "Maternity",
  "مستلزمات الأم",
  "Maternity wear & nursing",
  "ملابس الحمل ومستلزمات الأم المرضعة"
 ],
 "cosmetics": [
  "Cosmetics",
  "مستحضرات التجميل",
  "Beauty & cosmetic care",
  "مستحضرات التجميل والعناية"
 ]
};

// Shop taxonomy is separate from the service directory; this keeps historical
// category labels readable without offering retired categories to new sellers.
export const productDepartments = [
  {key:'newborn',en:'Newborn',ar:'حديثو الولادة',categories:['newborn']},
  {key:'feeding',en:'Feeding',ar:'الرضاعة والإطعام',categories:['feeding']},
  {key:'care',en:'Care',ar:'العناية',categories:['bath','diapering','safety']},
  {key:'clothing',en:'Clothing',ar:'الملابس',categories:['clothing']},
  {key:'toys',en:'Toys',ar:'الألعاب',categories:['toys']},
  {key:'gear',en:'Gear',ar:'التجهيزات',categories:['nursery','travel','car_seats']},
  {key:'maternity',en:'For mum',ar:'الأم',categories:['maternity']}
];
export const productCategoryKeys = productDepartments.flatMap(department=>department.categories);

export const eventCategories = {
  'gender-reveal':['Gender reveal','كشف جنس المولود'],
  'baby-shower':['Baby shower','حفلة ما قبل الولادة'],
  'newborn-welcome':['Newborn welcome','استقبال المولود'],
  'first-birthday':['First birthday','عيد الميلاد الأول'],
  'aqiqah':['Aqiqah','العقيقة']
};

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
    const amount = /^\d+$/.test(value) ? Number(value) : params.has(key) ? null : fallback;
    return Number.isSafeInteger(amount) && amount >= 0 && amount <= upper ? amount : null;
  };
  return {
    q, keyword: interpreted.keyword, interpreted: interpreted.interpreted,
    age: number('age',interpreted.age,144),
    max: number('max',interpreted.max,Math.floor(Number.MAX_SAFE_INTEGER/100)),
    onlyStock: params.get('stock')==='1' || (!params.has('stock') && interpreted.interpreted)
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
    bath:['Bath essentials','مستلزمات الاستحمام'],
    cosmetics:['Cosmetics','مستحضرات التجميل']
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

// Block obvious placeholders at submission and again at moderation.
export function placeholderListing(item) {
  if (['name_ar','description_ar'].some(key=>!/[ء-ي]/u.test(String(item[key]??''))) ||
      ['name_en','description_en'].some(key=>!/[A-Za-z]/.test(String(item[key]??'')))) return true;
  return ['name_en','name_ar','description_en','description_ar'].some(key=>{
    const value=String(item[key]??'').trim().normalize('NFKC');
    return !/\p{L}/u.test(value) || /^(?:test|demo|sample|placeholder|lorem ipsum|تجربة|اختبار|منتج تجريبي)[\s\d._-]*$/iu.test(value)
      || /^(.)\1{3,}$/iu.test(value);
  });
}

export const deliveryZones = [
    {code:'MD-01', governorate:'Damascus', en:'Damascus', ar:'دمشق', areas:[
      ['قصور','Qusour'],['زبلطاني','Zablatani'],['قصاع','Qassaa'],['عباسيين','Abbasiyeen'],
      ['باب توما','Bab Touma'],['صناعة','Sinaa'],['تجارة','Tijara'],['عدوي','Adawi'],
      ['برزة','Barzeh'],['ميسات','Maysat'],['قابون','Qaboun'],['شارع بغداد','Baghdad Street'],
      ['شارع الثورة','Al Thawra Street'],['مزرعة','Mazraa'],['روضة','Rawda'],['أبو رمانة','Abu Rummaneh'],
      ['صالحية','Salhiyah'],['ساحة المحافظة','Governorate Square'],['شهبندر','Shahbandar'],['جبة','Jubbeh'],
      ['جسر ابيض','Jisr Abyad'],['فحامة','Fahhamah'],['سبع بحرات','Sabaa Bahrat'],['عفيف','Afif'],
      ['زاهرة جديدة','New Zahira'],['ميدان','Midan'],['مالكي','Malki'],['الحمراء','Al Hamra'],
      ['شعلان','Shaalan'],['برامكة','Baramkeh'],['باب مصلى','Bab Musalla'],['مجتهد','Mujtahed'],
      ['ركن الدين','Rukn Al Din'],['القدم','Al Qadam'],['الدحاديل','Al Dahadil'],['تضامن','Tadamon'],
      ['دف الشوك','Daf Al Shawk'],['دويلعة','Dweila'],['مزة','Mezzeh'],['كفرسوسة','Kafr Souseh'],
      ['مهاجرين','Muhajireen'],['مشروع دمر','Mashrou Dummar'],['دمر','Dummar'],['مخيم اليرموك','Yarmouk Camp'],
      ['زاهرة قديمة','Old Zahira'],['شارع خالد ابن الوليد','Khalid Ibn Al Walid Street'],['نهر عيشة','Nahr Aisheh'],['عرنوس','Arnous']
    ]},
    {code:'MD-02', governorate:'Rif Dimashq', en:'Near Damascus countryside', ar:'ريف دمشق القريب', areas:[
      ['قزاز','Qazzaz'],['جرمانا','Jaramana'],['ببيلا','Babbila'],['عين ترما','Ein Tarma'],
      ['زملكا','Zamalka'],['عربين','Arbin'],['قدسيا','Qudsaya'],['ضاحية قدسيا','Qudsaya Suburb'],
      ['مساكن الحرس','Masaken Al Haras'],['الهامة','Al Hamah'],['جديدة عرطوز','Jdeidet Artouz'],['معضمية','Moadamiyah']
    ]},
    {code:'MD-03', governorate:'Rif Dimashq', en:'Far Damascus countryside', ar:'ريف دمشق البعيد', areas:[
      ['معربا','Maaraba'],['ضاحية الشام','Al Sham Suburb'],['صحنايا','Sahnaya'],['قرى الشام','Qura Al Sham'],
      ['ديماس','Dimas'],['صبورة','Saboura'],['حرستا','Harasta'],['التل','Al Tall'],
      ['الكسوة','Al Kiswah'],['يعفور','Yaafour'],['سيدة زينب','Sayyida Zaynab'],['كفر بطنا','Kafr Batna'],
      ['قطنا','Qatana'],['داريا','Darayya'],['مليحة','Mleiha'],['دوما','Douma'],
      ['النشابية','Al Nashabiyah'],['سبينة','Al Sabineh','السبينة'],['يلدا','Yalda']
    ]}
  ];

// Match a precise area name in the quoted governorate. No substring, prefix,
// fuzzy matching, generic Rif or automatic reverse-route pricing.
export function deliveryDistrict(governorate,area) {
  if (typeof area!=='string' || !area.trim()) return null;
  const name=normalizeSearch(area).replace(/\s+/g,' ');
  for (const zone of deliveryZones) {
    if (zone.governorate!==governorate) continue;
    const found=zone.areas.find(labels=>labels.some(label=>normalizeSearch(label).replace(/\s+/g,' ')===name));
    if (found) return {code:zone.code,area:found[0]};
  }
  return null;
}

// Recommendation matching is intentionally conservative. A shared department
// is not evidence of a substitute. Use title phrases (not descriptions, which
// often mention accessories) and recognize overlapping accessory phrases
// before their parent product. Titles with competing types are ambiguous.
const recommendationFamilies = {
  feeding: {
    bottle:['baby bottle','feeding bottle','bottles','bottle','رضاعة','رضاعات','رضاعه','زجاجة رضاعة','زجاجات رضاعة','قنينة رضاعة','بيبرونة','بيبرونات','ببرونة','ممية','مميات'],
    teat:['bottle nipple','bottle nipples','bottle teat','bottle teats','nipple','nipples','teat','teats','حلمة رضاعة','حلمات رضاعة','حلمة','حلمات'],
    bottle_brush:['bottle brush','bottle brushes','bottle cleaning brush','فرشاة رضاعة','فرشاة تنظيف رضاعة','فرشاة زجاجات'],
    bottle_warmer:['bottle warmer','bottle warmers','مسخن رضاعة','سخان رضاعة','جهاز تسخين رضاعة'],
    sterilizer:['bottle sterilizer','sterilizer','sterilisers','steriliser','معقم رضاعات','معقم رضاعة','معقم'],
    pacifier:['pacifier','pacifiers','soother','soothers','لهاية','لهايات','مصاصة','مصاصات'],
    bib:['bib','bibs','bandana bib','مريلة','مرايل','مريلات','ميدعة'],
    bowl:['bowl','bowls','وعاء','اوعية','زبدية','زبديات'],
    plate:['plate','plates','طبق','اطباق','صحن','صحون'],
    cup:['sippy cup','sippy cups','training cup','cups','cup','كوب تدريب','كوب','اكواب','كاسة'],
    spoon:['spoon','spoons','ملعقة','ملاعق'],
    pump:['breast pump','breast pumps','مضخة حليب','شفاط حليب','شفاطة حليب'],
    milk_bag:['milk storage bag','milk storage bags','breast milk bag','اكياس حفظ الحليب','كيس حفظ الحليب'],
    high_chair:['high chair','highchair','feeding chair','كرسي اطعام','كرسي طعام']
  },
  newborn:{
    swaddle:['swaddle','swaddles','swaddling wrap','لفافة','لفافات','قماط','اقمطة','لفافه','لفه'],
    blanket:['blanket','blankets','بطانية','بطانيات','حرام'],
    sleep_sack:['sleep sack','sleeping bag','sleep sacks','كيس نوم','اكياس نوم']
  },
  bath:{
    towel:['towel','towels','منشفة','مناشف','بشكير'],
    tub:['bathtub','bathtubs','bath tub','bath tubs','حوض استحمام','احواض استحمام','بانيو'],
    washcloth:['washcloth','washcloths','wash cloth','ليفة','ليف']
  },
  diapering:{
    diaper:['diaper','diapers','nappy','nappies','حفاض','حفاضات','بامبرز'],
    wipes:['wet wipes','baby wipes','wipes','مناديل مبللة','مناديل'],
    changing_mat:['changing mat','changing mats','changing pad','فرشة تغيير','فرش تغيير','مفرش تغيير'],
    diaper_bag:['diaper bag','diaper bags','nappy bag','حقيبة حفاضات','شنطة حفاضات']
  },
  clothing:{
    bodysuit:['bodysuit','bodysuits','onesie','onesies','بودي','سالوبت'],
    pajamas:['pajamas','pyjamas','بيجامة','بيجامات'],
    dress:['dress','dresses','فستان','فساتين'],
    hat:['hat','hats','cap','caps','قبعة','قبعات','طاقية'],
    shoes:['shoes','shoe','حذاء','احذية'],
    socks:['socks','sock','جوارب','جورب','كلسات'],
    shirt:['shirt','shirts','t shirt','تيشيرت','قميص','قمصان']
  },
  nursery:{blanket:['blanket','blankets','بطانية','بطانيات','حرام'],crib:['crib','cribs','cot','cots','سرير طفل','سرير اطفال','مهد','اسرة'],
    mattress:['mattress','mattresses','مرتبة','مراتب','فرشة سرير'],
    bassinet:['bassinet','bassinets','سلة نوم','سرير متنقل']},
  travel:{stroller:['stroller','strollers','pushchair','pushchairs','عربة اطفال','عربات اطفال','عربة طفل'],
    carrier:['baby carrier','baby carriers','حمالة طفل','حمالة اطفال','حمالة بيبي']},
  car_seats:{car_seat:['car seat','car seats','كرسي سيارة','مقعد سيارة']},
  toys:{rattle:['rattle','rattles','خشخيشة','خشخيشات'],teether:['teether','teethers','عضاضة','عضاضات'],
    book:['book','books','كتاب','كتب'],blocks:['building blocks','blocks','مكعبات']},
  safety:{monitor:['baby monitor','baby monitors','جهاز مراقبة الطفل','كاميرا مراقبة الطفل'],
    gate:['safety gate','baby gate','بوابة امان','حاجز امان']},
  maternity:{pump:['breast pump','breast pumps','مضخة حليب','شفاط حليب','شفاطة حليب'],
    nursing_bra:['nursing bra','nursing bras','حمالة صدر رضاعة','حمالة رضاعة'],
    nursing_pillow:['nursing pillow','nursing pillows','وسادة رضاعة','مخدة رضاعة']}
};
const recTokens = value => normalizeSearch(value??'').replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/)
  .filter(Boolean).map(token=>token.startsWith('ال')&&token.length>4?token.slice(2):token);

// Match explicitly listed materials across Arabic and English, not marketing claims.
const materialAliases = [
  ['bamboo','بامبو','خيزران'],
  ['cotton','قطن','قطني','قطنية'],
  ['linen','كتان'],
  ['silicone','سيليكون','سليكون'],
  ['wool','صوف'],
  ['polyester','بوليستر']
];
export function recommendationMaterialMatch(source,candidate) {
  const values = item => [item.material,item.material_en].filter(Boolean).map(value=>recTokens(value).join(' '));
  const a=values(source),b=values(candidate);
  if(a.some(value=>value&&b.includes(value)))return true;
  const groups=labels=>materialAliases.filter(aliases=>labels.some(label=>aliases.some(alias=>(' '+label+' ').includes(' '+recTokens(alias).join(' ')+' '))));
  const left=groups(a),right=groups(b);
  return left.some(group=>right.includes(group));
}
const discoveryAliases=[...materialAliases,['towel','towels','بشكير','بشاكير','منشفة','مناشف']];
export function catalogSearchAliases(term) {
  const normalized=recTokens(term).join(' ');
  const aliases=discoveryAliases.find(group=>group.some(alias=>recTokens(alias).join(' ')===normalized));
  return [...new Set([term,...(aliases||[]).map(normalizeSearch)])];
}

export function recommendationProfile(product) {
  const titles=[recTokens(product.name_en),recTokens(product.name_ar)];
  const families=recommendationFamilies[product.category]||{};
  const found=new Set();
  for (const title of titles) {
    const spans=[];
    for(const [type,aliases] of Object.entries(families))for(const alias of aliases){
      const words=recTokens(alias);
      for(let start=0;start+words.length<=title.length;start++)if(words.every((word,i)=>title[start+i]===word))
        spans.push({type,start,end:start+words.length});
    }
    for(const span of spans)if(!spans.some(other=>other.start<=span.start&&other.end>=span.end&&other.end-other.start>span.end-span.start))
      found.add(span.type);
  }
  const type=found.size===1?[...found][0]:null;
  const exact=titles.map(tokens=>tokens.join(' '));
  const terms=type?families[type].map(alias=>recTokens(alias).sort((a,b)=>b.length-a.length)[0]):
    titles.map(tokens=>tokens.slice().sort((a,b)=>b.length-a.length)[0]);
  return {type,ambiguous:found.size>1,exact,terms:[...new Set(terms.filter(Boolean))]};
}

// Exact bilingual titles are a conservative fallback for unclassified titles.
// Otherwise require a single recognized shared type, never a category fallback.
export function recommendationMatch(source,candidate) {
  if(source.category!==candidate.category||source.id===candidate.id)return null;
  const a=recommendationProfile(source),b=recommendationProfile(candidate);
  const exact=a.exact.every((title,i)=>title&&title===b.exact[i]&&title.split(' ').length>=2);
  if(exact)return 'matching_title';
  return a.type&&a.type===b.type?'same_type':null;
}

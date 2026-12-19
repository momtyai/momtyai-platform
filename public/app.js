import { syria, normalizeSearch, requestedFilters, listingReview, listingDraft, starterCategories } from './market.js';
import { demoProducts, demoShops } from './demo-catalog.js';
import { createTour, tourRoles } from './tour.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
const pageUrl = new URL(location.href);
const tour = tourRoles.includes(pageUrl.searchParams.get('tour')) ? pageUrl.searchParams.get('tour') : '';
const tourApi = tour ? createTour(tour, sessionStorage) : null;
const tourPath = path => {
  if (!tour || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/api/') || path==='/tour') return path;
  const url = new URL(path,location.origin);
  url.searchParams.set('tour',tour);
  return url.pathname+url.search+url.hash;
};
const route = pageUrl.pathname.replace(/\/$/, '') || '/';
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const read = (key, fallback) => {
  try { return JSON.parse((tour ? sessionStorage : localStorage).getItem(tour?'tour-'+key:key)) ?? fallback; }
  catch { return fallback; }
};
const write = (key, value) => {
  try { (tour ? sessionStorage : localStorage).setItem(tour?'tour-'+key:key, JSON.stringify(value)); } catch { /* Browser storage can be disabled. */ }
};
const lang = pageUrl.searchParams.get('lang') === 'ar' || (!pageUrl.searchParams.has('lang') && read('momty-lang', 'ar') === 'ar') ? 'ar' : 'en';
write('momty-lang', lang);
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
const t = (en, ar) => lang === 'ar' ? ar : en;
const localized = (item, field = 'name') => html(item[field + '_' + lang]);
const money = (price, currency = 'SYP') => new Intl.NumberFormat(t('en-TR', 'ar'), { style: 'currency', currency }).format(price / 100);
let categories = starterCategories;
const roots = () => categories.filter(item => !item.parent_slug);
const children = slug => categories.filter(item => item.parent_slug === slug);
const categoryLabel = key => (categories.find(item => item.slug === key) || starterCategories.find(item => item.slug === key))?.['name_' + lang] || key;
const category = key => html(categoryLabel(key));
const categoryPath = slug => '/shop?category=' + encodeURIComponent(slug);
const states = {
  preparing:['Preparing','قيد التجهيز'], shipped:['Dispatched','تم الشحن'], delivered:['Delivered','تم التسليم'],
  delivery_failed:['Delivery failed','تعذّر التسليم'],
  cancelled:['Cancelled','ملغاة'], return_requested:['Return requested','طُلب الإرجاع'],
  return_approved:['Return approved','تمت الموافقة على الإرجاع'], return_rejected:['Return declined','رُفض الإرجاع'],
  review: ['In review','قيد المراجعة'], rejected: ['Rejected','مرفوض'], pending: ['Pending approval','بانتظار الموافقة'], approved: ['Approved','معتمد'], suspended: ['Suspended','موقوف'],
  draft: ['Draft','مسودة'], active: ['Published','منشور'], hidden: ['Hidden by Momty','مخفي من مومتي'],
  requested: ['Requested','قيد المراجعة'], accepted: ['Accepted','مقبول'], completed: ['Completed','مكتمل'], declined: ['Declined','مرفوض']
};
const status = value => '<span class="status">' + (states[value] ? t(...states[value]) : '') + '</span>';
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ({
  bag: '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  account: '<circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  heart: '<path d="M12 20S3 15 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 6-9 11-9 11Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  newborn: '<path d="M17 11c0 4-5 7.5-5 7.5S7 15 7 11a2.7 2.7 0 0 1 5-1 2.7 2.7 0 0 1 5 1Z"/><circle cx="12" cy="12" r="9"/>',
  feeding: '<path d="M5 3v5a3 3 0 0 0 6 0V3M8 3v17m10-17c-2 3-3 5-3 8h4m0-8v17"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm4 7-1 2m11-2 1 2M6 12V6a3 3 0 0 1 6 0"/>'
})[name] + '</svg>';
const brand = '<a class="brand" href="/" aria-label="Momty"><img src="/assets/mark.png" alt=""><img src="/assets/word.png" alt="Momty"></a>';
let me = { signedIn: false };
let bag = read('momty-market-bag', []);
if (!Array.isArray(bag)) bag = [];
let toastTimer;
let catalog = [];
const currentPath = pageUrl.pathname + pageUrl.search;
const withLang = path => path + '?lang=' + lang;
const signin = (returnTo = currentPath) => '/signin-with-chatgpt?return_to=' + encodeURIComponent(returnTo);
const signout = (returnTo = withLang('/')) => '/signout-with-chatgpt?return_to=' + encodeURIComponent(returnTo);
const sampleLabel = () => t('Sample listing','منتج تجريبي');
const button = (label, path, primary = false, extra = '') => `<a class="btn ${primary ? 'primary' : ''}" href="${html(path)}" ${extra}>${label}</a>`;
const productPath = product => '/product/' + encodeURIComponent(product.id);
const storePath = slug => '/store/' + encodeURIComponent(slug);
const storeName = store => store.name_en ? localized(store) : html(store.name);
const sellerName = product => product.demo ? localized(product,'seller') : html(product.seller);

function errorText(code) {
  const messages = {
    tour_only: ['This action is not simulated in the walkthrough. No live data was submitted.','هذه العملية غير متاحة في الجولة. لم تُرسل بيانات حقيقية.'],
    invalid_credentials:['Incorrect email or password.','البريد الإلكتروني أو كلمة المرور غير صحيحة.'],
    email_not_confirmed:['Verify your email first, then sign in.','أكّد بريدك الإلكتروني أولاً ثم سجّل الدخول.'],
    weak_password:['Use 8–72 characters for your password.','استخدم ٨–٧٢ حرفًا لكلمة المرور.'],
    auth_request_failed:['The request could not be completed. Try again or contact support.','تعذّر إكمال الطلب. حاول مجدداً أو تواصل مع الدعم.'],
    sign_in_required: ['Sign in to continue.', 'سجّل الدخول للمتابعة.'],
    category_exists: ['That category URL already exists.','رابط هذا القسم مستخدم بالفعل.'],
    invalid_category_parent: ['Choose a main category as the parent.','اختر قسماً رئيسياً كقسم أعلى.'],
    category_unavailable: ['This category is no longer available. Refresh and choose another.','هذا القسم غير متاح. حدّث الصفحة واختر قسماً آخر.'],
    invalid_fields: ['Check the fields and try again.', 'تحقّق من الحقول وحاول مجددًا.'],
    store_exists: ['Your seller account already exists.', 'لديك حساب بائع بالفعل.'],
    store_approval_required: ['Your store needs Momty approval.', 'يحتاج متجرك إلى موافقة مومتي.'],
    product_unavailable: ['A price or availability changed. Refresh your bag and review the items.', 'تغيّر السعر أو التوفّر. حدّث سلتك وراجع المنتجات.'],
    listing_changed: ['This listing or its stock changed. Reload before saving again.', 'تغيّر هذا المنتج أو مخزونه. أعد تحميل الصفحة قبل الحفظ.'],
    order_changed: ['The order already changed. Refresh to check its status.', 'تغيّرت حالة الطلب بالفعل. حدّث الصفحة لمراجعتها.'],
    agreement_pending: ['Ask the seller to sign their outstanding agreements first.', 'اطلب من البائع توقيع الاتفاقيات أولًا.'],
    agreement_changed: ['This agreement has already changed. Refresh the page.', 'تغيّرت الاتفاقية. حدّث الصفحة.'],
    too_many_attempts: ['Too many requests. Try again in 15 minutes.', 'طلبات كثيرة. حاول مجددًا بعد ١٥ دقيقة.'],
    invalid_link: ['The link has expired or was already used. Request a new link.', 'انتهت صلاحية الرابط أو استُخدم. اطلب رابطًا جديدًا.'],
    email_unavailable: ['We couldn’t send the email. Try again later.', 'تعذّر إرسال البريد الإلكتروني. حاول لاحقًا.'],
    auth_unavailable: ['This sign-in method is currently unavailable.', 'طريقة تسجيل الدخول غير متاحة حاليًا.'],
    outside_delivery_area: ['This address is outside Momty’s pilot delivery area.', 'هذا العنوان خارج منطقة التوصيل التجريبية لمومتي.'],
    checkout_conflict: ['An order already exists for this attempt. Check My orders before starting another checkout.', 'يوجد طلب لهذه المحاولة. راجع طلباتك قبل البدء بطلب جديد.'],
    quote_changed:['Delivery terms changed. Review the total again.','تغيّرت تفاصيل التوصيل. راجع الإجمالي مرة ثانية.'],
    photo_invalid:['Choose a JPG, PNG or WebP image under 150 KB.','اختر صورة JPG أو PNG أو WebP أصغر من ١٥٠ كيلوبايت.'],
    forbidden: ['You do not have access to this action.', 'ليست لديك صلاحية لهذا الإجراء.'],
    not_found: ['This item is unavailable.', 'هذا العنصر غير متاح.'],
    catalog_unavailable: ['The catalog couldn’t load. Try again.', 'تعذّر تحميل المنتجات. حاول مجددًا.']
  };
  return t(...(messages[code] || ['Something went wrong. Please try again.', 'حدث خطأ. يُرجى المحاولة مجددًا.']));
}

async function api(path, method = 'GET', data) {
  if (tourApi) return tourApi(path,method,data);
  const options = { method };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  const response = await fetch('/api/' + path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4200);
}

function scopeTourLinks(root) {
  if (!tour) return;
  for (const a of root.querySelectorAll('a[href]')) {
    if (a.hasAttribute('data-exit-tour')) continue;
    a.setAttribute('href',tourPath(a.getAttribute('href')));
  }
  for (const form of root.querySelectorAll('form[method=get]')) {
    if(!form.querySelector('[name=tour]')) {const input=document.createElement('input');input.type='hidden';input.name='tour';input.value=tour;form.append(input);}
  }
}
const header = $('#header');
header.addEventListener('keydown',event=>{
  if (event.key !== 'Escape') return;
  const details = event.target.closest('details[open]');
  if (details) {
    details.open = false;
    details.querySelector('summary').focus();
  }
});
document.addEventListener('click',event=>{
  header.querySelectorAll('details[open]').forEach(menu=>{
    if (!menu.contains(event.target)) menu.open = false;
  });
});

function shell() {
  const languageUrl = new URL(location.href);
  languageUrl.searchParams.set('lang', t('ar', 'en'));
  $('.skip').textContent = t('Skip to content','انتقل إلى المحتوى');
  $('#top').hidden = !tour;
  $('#top').textContent = tour ? t('DEMO · Example data only. No live transactions.','جولة تجريبية · بيانات نموذجية فقط، دون معاملات حقيقية.') : '';
  const navigation = `<a href="/shop">${t('Shop all','تسوّق الكل')}</a>${roots().filter(item=>item.in_navigation).map(item=>{
    const subcategories = children(item.slug).filter(child=>child.in_navigation);
    if (!subcategories.length) return `<a href="${categoryPath(item.slug)}">${category(item.slug)}</a>`;
    return `<details class="nav-group"><summary>${category(item.slug)}</summary><div class="nav-dropdown">
      <a href="${categoryPath(item.slug)}">${t('View all','عرض الكل')} · ${category(item.slug)}</a>
      ${subcategories.map(child=>`<a href="${categoryPath(child.slug)}">${category(child.slug)}</a>`).join('')}
    </div></details>`;
  }).join('')}<a href="/stores">${t('Shops','المتاجر')}</a>`;
  const navLabel = t('Shop categories','أقسام التسوّق');
  const searchText = t('Search products','ابحث عن المنتجات');
  const language = t('العربية','English');
  const languageCode = t('ar','en');
  $('#header').innerHTML = `${brand}
    <form class="header-search" action="/shop" method="get" role="search">
      <input type="hidden" name="lang" value="${lang}">
      <input type="search" name="q" aria-label="${searchText}" placeholder="${searchText}" maxlength="100" value="${html(route==='/shop' ? pageUrl.searchParams.get('q') : '')}">
      <button class="icon-btn" aria-label="${t('Search','بحث')}">${icon('search')}</button>
    </form>
    <div class="tools">
      <a class="plain header-language" href="${html(languageUrl.pathname + languageUrl.search)}" lang="${languageCode}" aria-label="${language}">${languageCode.toUpperCase()}</a>
      <a class="icon-btn" href="${me.signedIn ? '/account' : withLang('/login')}" aria-label="${me.signedIn?t('My account','حسابي'):t('Sign in','دخول')}">${icon('account')}</a>
      <a class="icon-btn" href="/favorites" aria-label="${t('Favorites','المفضلة')}">${icon('heart')}</a>
      <a class="icon-btn" href="/bag" aria-label="${t('Shopping bag','سلة التسوق')}">${icon('bag')}<span class="count">${bag.reduce((total,item) => total + item.quantity, 0)}</span></a>
    </div>
    <nav class="nav desktop-nav" aria-label="${navLabel}">${navigation}</nav>
    <details class="mobile-nav">
      <summary class="icon-btn" aria-label="${navLabel}">${icon('menu')}</summary>
      <nav class="mobile-nav-panel" aria-label="${navLabel}">${navigation}</nav>
    </details>`;
  $('#footer').innerHTML = `${brand}<nav class="nav" aria-label="${t('Help and account links','روابط المساعدة والحساب')}">
    <a href="/stores">${t('Our shops','متاجرنا')}</a>
    <a href="/orders">${t('My orders','طلباتي')}</a>
    <a href="${me.seller?'/seller':'/seller/signup'}">${me.seller?t('Seller center','مركز البائع'):t('Sell on Momty','بِع على مومتي')}</a>
    ${me.signedIn ? `<a href="/account">${t('My account','حسابي')}</a><button class="btn small" data-logout>${t('Sign out','تسجيل الخروج')}</button>` : `<a href="/login">${t('Sign in','دخول')}</a><a href="/signup">${t('Create account','إنشاء حساب')}</a>`}
    ${me.admin ? `<a href="/admin">${t('Staff workspace','مساحة فريق مومتي')}</a>` : ''}
  </nav>`;
  scopeTourLinks($('#header'));scopeTourLinks($('#footer'));
}

function categoryOptions(selected, all = false) {
  const first = all ? t('All categories','كل الأقسام') : t('Choose a category','اختر قسماً');
  const option = (slug,label) => `<option value="${html(slug)}" ${selected === slug ? 'selected' : ''}>${label}</option>`;
  return option('',first)
    + roots().flatMap(item => [option(item.slug,category(item.slug)), ...children(item.slug)
      .map(child=>option(child.slug,category(item.slug)+' / '+category(child.slug)))]).join('')
    + (selected && !categories.some(item=>item.slug===selected) ? option(selected,category(selected)) : '');
}
const empty = text => `<p class="empty">${text}</p>`;
function cards(products) {
  if (!products.length) return empty(t('No products match this search.','لا توجد منتجات تطابق البحث.'));
  return '<div class="grid">' + products.map(product => `<article class="card">
    <a class="card-product" href="${productPath(product)}">
      <img src="${html(product.photo)}" alt="${localized(product)}" loading="lazy">
      <span class="meta">${category(product.category)}${product.demo ? ' · ' + sampleLabel() : ''}</span>
      <h3>${localized(product)}</h3>
      <strong>${product.demo ? t('Example price','سعر تجريبي') + ' · ' : ''}${money(product.price, product.currency)}</strong>
    </a>
    ${product.shop_slug ? `<a class="card-shop link" href="${storePath(product.shop_slug)}">${sellerName(product)}</a>` : ''}
  </article>`).join('') + '</div>';
}

function sampleCatalog(products) {
  if (!products.length) return '';
  return `<section class="sample-catalog" aria-labelledby="sample-title">
    <div class="heading-row"><div><h2 id="sample-title">${t('Sample products','منتجات تجريبية')}</h2>
      <p class="muted">${t('Explore example products and shops. Samples are for browsing only.','تصفّح نماذج من المنتجات والمتاجر. هذه النماذج للعرض فقط.')}</p></div></div>
    ${cards(products)}
  </section>`;
}

function storeHeader(store, demo) {
  return `<section class="store-header">
    ${demo ? `<span class="status">${t('Sample shop','متجر تجريبي')}</span>` : ''}
    <h1>${storeName(store)}</h1>
    ${demo ? `<p class="muted">${localized(store,'description')}</p>` : store.description ? `<p class="muted">${html(store.description)}</p>` : ''}
  </section>`;
}

async function storesPage() {
  const stores = await api('stores');
  const directory = shops => '<div class="store-grid">' + shops.map(shop => `<a class="panel store-tile" href="${storePath(shop.slug)}">
    <h3>${storeName(shop)}</h3>
    ${shop.description_en ? `<p class="muted">${localized(shop,'description')}</p>` : ''}
    <span class="link">${t('Visit shop','زيارة المتجر')}</span>
  </a>`).join('') + '</div>';
  return workspace(t('Shops on Momty','متاجر مومتي'),t('Browse shops and see what each seller lists.','تصفّح المتاجر واكتشف منتجات كل بائع.'),
    `<h2>${t('Seller shops','متاجر البائعين')}</h2>${stores.length ? directory(stores) : empty(t('Seller shops will appear after Momty approves them.','تظهر متاجر البائعين بعد موافقة مومتي.'))}
    <section class="sample-catalog"><h2>${t('Sample shops','متاجر تجريبية')}</h2>${directory(demoShops)}</section>`);
}

async function storePage(slug) {
  const sample = demoShops.find(shop => shop.slug === slug);
  const { store, products } = sample
    ? { store: sample, products: demoProducts.filter(product => product.shop_slug === slug) }
    : await api('stores/' + encodeURIComponent(slug));
  return `<div class="crumb"><a href="/stores">${t('Shops','المتاجر')}</a></div>
    ${storeHeader(store, Boolean(sample))}
    <section class="section"><div class="heading-row"><h2>${sample ? t('Sample products','منتجات تجريبية') : t('Products','المنتجات')}</h2></div>
    ${products.length ? cards(products) : empty(t('This shop has no published listings yet.','لم ينشر هذا المتجر أي منتجات بعد.'))}</section>`;
}

async function loadCatalog() {
  catalog = await api('products');
}

function home() {
  return `<section class="hero"><div class="hero-copy"><div class="eyebrow">${t('Baby essentials from Syrian sellers','مستلزمات الأطفال من بائعين سوريين')}</div>
    <h1>${t('Little things.','أشياء صغيرة.') }<br><em>${t('Big love.','حبّ كبير.')}</em></h1>
    <p>${t('Soft layers, first-meal favorites and bath-time essentials for the little moments you’ll remember.','لفافات ناعمة، وأدوات للوجبات الأولى، ومستلزمات للاستحمام. تفاصيل صغيرة ترافق ذكرياتكم الكبيرة.')}</p>
    <div class="actions">${button(t('Browse products','تصفّح المنتجات'), '/shop', true)}
      ${button(t('Open a shop','افتح متجرك'), '/seller/signup')}</div></div>
    <div class="hero-media"><img src="/assets/hero.webp" alt="${t('A mother holding her smiling baby','أم تحمل طفلها المبتسم')}" fetchpriority="high"></div>
  </section><nav class="categories" aria-label="${t('Shop by category','تسوّق حسب القسم')}">
    ${roots().filter(item=>item.in_navigation).map(item => `<a class="category" href="${categoryPath(item.slug)}">${category(item.slug)}</a>`).join('')}
  </nav><section class="section">
    <div class="heading-row"><div><div class="eyebrow">${t('The everyday edit','مختارات لكل يوم')}</div>
    <h2>${t('Baby essentials','مستلزمات الأطفال')}</h2></div>${button(t('View all','عرض الكل'),'/shop')}</div>
    ${catalog.length ? cards(catalog.slice(0, 8)) : empty(t('Products from approved sellers will appear here as their shops publish them.','تظهر هنا منتجات البائعين المعتمدين عندما تنشرها متاجرهم.'))}
    ${sampleCatalog(demoProducts)}</section>`;
}

function shop() {
  const selected = pageUrl.searchParams.get('category') || '';
  const selectedCategories = new Set([selected,...children(selected).map(item=>item.slug)]);
  const q = (pageUrl.searchParams.get('q') || '').trim().slice(0,100);
  const interpreted=requestedFilters(q);
  const selectedAge=pageUrl.searchParams.get('age')||'';
  const selectedMax=pageUrl.searchParams.get('max')||'';
  const age=selectedAge?Number(selectedAge):interpreted.age;
  const max=selectedMax?Number(selectedMax):interpreted.max;
  const onlyStock=pageUrl.searchParams.get('stock')==='1'||interpreted.inStock||interpreted.interpreted;
  const matchesSearch=item=>{
    const facts=readFacts(item);
    const search=normalizeSearch([item.name_en,item.name_ar,item.description_en,item.description_ar,item.seller,item.seller_en,item.seller_ar,categoryLabel(item.category)].join(' '));
    return (!selected||selectedCategories.has(item.category)) && search.includes(interpreted.keyword) &&
      (age===null||facts.age_months===age) && (max===null||(item.currency==='SYP'&&item.price<=max*100)) &&
      (!onlyStock||item.stock>0);
  };
  const matches = catalog.filter(matchesSearch);
  const samples = demoProducts.filter(matchesSearch);
  return `<section class="section"><div class="heading-row"><h2>${t('Shop baby essentials','تسوّق مستلزمات الأطفال')}</h2></div>
    <form class="filter" action="/shop" method="get" id="search">
      <input type="hidden" name="lang" value="${lang}">
      <input type="search" name="q" value="${html(q)}" maxlength="100" placeholder="${t('Search baby essentials','ابحث عن مستلزمات الأطفال')}" aria-label="${t('Search products','ابحث عن المنتجات')}">
      <select name="category" aria-label="${t('Category','القسم')}">${categoryOptions(selected,true)}</select>
      <label>${t('Age in months','العمر بالأشهر')}<input name="age" type="number" min="0" max="144" value="${html(age)}"></label>
      <label>${t('Max price (SYP)','أعلى سعر بالليرة السورية')}<input name="max" type="number" min="0" value="${html(max)}"></label>
      <label class="check"><input name="stock" type="checkbox" value="1" ${onlyStock?'checked':''}>${t('In stock','متوفر')}</label>
      <button class="btn primary">${t('Search','بحث')}</button>
    </form>${interpreted.interpreted?'<p class="notice">'+t('Applied filters from your search.','طُبّقت الفلاتر المستخرجة من بحثك.')+'</p>':''}${catalog.length ? cards(matches) : empty(t('Products from approved sellers will appear here as their shops publish them.','تظهر هنا منتجات البائعين المعتمدين عندما تنشرها متاجرهم.'))}
    ${sampleCatalog(samples)}${!matches.length && !samples.length && !catalog.length && (q || selected) ? empty(t('No samples match your search.','لا توجد منتجات تجريبية تطابق بحثك.')) : ''}
    </section>`;
}

function details(product) {
  const facts=readFacts(product);
  const options=product.variants || [];
  const selected=options.find(item=>item.stock>0);
  const seller = product.shop_slug
    ? `<a class="link" href="${storePath(product.shop_slug)}">${sellerName(product)}</a>`
    : sellerName(product);
  return `<div class="crumb"><a href="/shop">${t('Shop','التسوّق')}</a><span>/</span><a href="/shop?category=${html(product.category)}">${category(product.category)}</a></div>
    <article class="detail"><div class="detail-visual"><img src="${html(product.photo)}" alt="${localized(product)}"></div>
    <div class="detail-copy"><div class="eyebrow">${category(product.category)}</div>
    ${product.demo ? `<span class="status product-status">${sampleLabel()}</span>` : ''}
    <h1>${localized(product)}</h1>
    <p class="product-seller">${t('Sold by','البائع')} <b>${seller}</b></p>
    <p class="price" id="product-price">${product.demo ? t('Example price','سعر تجريبي') + ' · ' : ''}${money(selected?.price ?? product.price, product.currency)}</p>
    ${product.demo ? `<p class="notice">${t('This is a sample product for browsing.','هذا منتج تجريبي للعرض فقط.')}</p>`
      : product.currency!=='SYP' ? `<p class="notice">${t('Awaiting Syrian pricing','بانتظار التسعير بالليرة السورية')}</p>`
      : product.stock ? `<form class="actions" data-form="bag-add">
        ${options.length?`<label>${t('Size or color','المقاس أو اللون')}<select name="variant">${options.map(item=>`<option value="${item.id}" ${item.stock ? '' : 'disabled'} ${item.id===selected?.id ? 'selected' : ''}>${html(item.label)} · ${money(item.price)} · ${item.stock || t('Out of stock','نفدت الكمية')}</option>`).join('')}</select></label>`:''}
        <label for="qty">${t('Quantity','الكمية')}</label><input id="qty" type="number" name="quantity" min="1" max="${Math.min(selected?.stock ?? product.stock,20)}" value="1" required>
        <button class="btn primary">${t('Add to bag','أضف إلى السلة')}</button></form>`
        : `<p class="notice">${t('Out of stock','نفدت الكمية')}</p>`}
    ${product.demo?'':`<p class="stock-line">${product.stock>0?t('Available stock','الكمية المتوفرة')+': '+product.stock:t('Currently unavailable','غير متوفر حالياً')}</p>`}
    ${product.demo ? '' : `<div class="actions favorite-action">${me.signedIn
      ? `<button class="btn small" data-favorite="${product.id}" data-saved="${Boolean(product.saved)}">${product.saved ? t('Remove from favorites','أزل من المفضّلة') : t('Save to favorites','احفظ في المفضّلة')}</button>`
      : signInPanel(withLang(productPath(product)),t('Sign in to save','سجّل الدخول للحفظ'))}</div>`}
    ${product.demo?'':`<p class="notice">${t('Delivery in Syria is confirmed during checkout. After delivery, request a return from your orders.','يُؤكّد التوصيل داخل سوريا عند الطلب. بعد التسليم يمكنك طلب الإرجاع من سجل الطلبات.')}</p>`}
    <section class="product-description" aria-labelledby="description-heading">
      <h2 id="description-heading">${t('Description','الوصف')}</h2>
      <p class="description">${localized(product,'description')}</p>
      ${product.demo ? '<ul class="product-specs">' + product['details_' + lang].map(detail => '<li>' + html(detail) + '</li>').join('') + '</ul>' : `<ul class="product-specs">${[
        [t('Material','الخامة'),facts.material],[t('Size','المقاس'),facts.size],[t('Care','العناية'),facts.care],
        [t('Age in months','العمر بالأشهر'),facts.age_months]].filter(([,value])=>value!==undefined&&value!==null&&value!=='')
          .map(([label,value])=>'<li>'+label+' · '+html(value)+'</li>').join('')}</ul>`}
    </section>
    ${product.demo ? '' : `<div class="trust">${t('Request this item through Momty. The seller confirms fulfilment.','اطلب المنتج عبر مومتي، ويؤكّد البائع إمكانية تجهيز الطلب.')}</div>`}
    </div></article>`;
}

function workspace(title, copy, content) {
  return `<section class="workspace"><h1>${title}</h1><p class="muted">${copy}</p>${content}</section>`;
}

const signInPanel = (returnTo = withLang('/account'), label = t('Sign in','سجّل الدخول')) =>
  button(label, '/login?lang=' + lang + '&next=' + encodeURIComponent(returnTo), true);

async function loginPage(signup = false) {
  const opts = await api('auth/options');
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  const next = pageUrl.searchParams.get('next') || withLang('/account');
  const destination = /^\/(account|favorites|orders|bag|seller(?:\/signup)?|admin|product\/[a-f0-9-]+)(?:\?lang=(?:en|ar))?$/.test(next) ? next : withLang('/account');
  const title = signup ? t('Create a Momty account','أنشئ حساب مومتي') : t('Sign in to Momty','سجّل الدخول إلى مومتي');
  if (token && /^[\w-]{43}$/.test(token)) return workspace(title,t('Confirm to sign in.','أكّد تسجيل الدخول.'),
    panel(t('Verify your email','تحقّق من بريدك الإلكتروني'),`<form data-form="verify-auth" data-token="${html(token)}"><button class="btn primary">${t('Confirm sign-in','أكّد تسجيل الدخول')}</button></form>`));
  const recovery = pageUrl.searchParams.has('recover');
  const fragment = new URLSearchParams(location.hash.slice(1));
  const recoveryToken = fragment.get('type')==='recovery' ? fragment.get('access_token') : null;
  const link = signup ? '/login' : '/signup';
  const authLink = link+'?lang='+lang+'&next='+encodeURIComponent(destination);
  const form = recoveryToken ? `<form data-form="password-reset"><label class="field">${t('New password','كلمة مرور جديدة')}<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><label class="field">${t('Confirm password','أكّد كلمة المرور')}<input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><button class="btn primary">${t('Reset password','إعادة تعيين كلمة المرور')}</button></form>` :
    recovery ? `<form data-form="password-recover"><label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label><button class="btn primary">${t('Send recovery email','أرسل رسالة الاستعادة')}</button></form>` :
    `<form data-form="${signup?'password-signup':'password-login'}" data-next="${html(destination)}">
      <label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label class="field">${t('Password','كلمة المرور')}<input name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" minlength="8" maxlength="72" required></label>
      ${signup?`<label class="field">${t('Confirm password','أكّد كلمة المرور')}<input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><p class="muted">${t('Verify your email before your first sign-in.','أكّد بريدك الإلكتروني قبل تسجيل دخولك الأول.')}</p>`:''}
      <button class="btn primary auth-submit">${signup?t('Create account','إنشاء حساب'):t('Sign in','تسجيل الدخول')}</button>
      ${signup?'':`<a class="link" href="/login?recover=1&lang=${lang}">${t('Forgot password?','نسيت كلمة المرور؟')}</a>`}
    </form>`;
  const email = opts.email ? `<form data-form="email-auth" data-next="${html(destination)}">
    <label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
    <button class="btn">${t('Email me a sign-in link','أرسل رابط الدخول إلى بريدي')}</button></form>` : '';
  const google = opts.google ? button(t('Continue with Google','المتابعة بحساب Google'),'/api/auth/google?next='+encodeURIComponent(destination)) : '';
  const legacy = opts.legacy ? button(t('Use existing ChatGPT access','استخدم دخول ChatGPT الحالي'),signin(destination),false,'target="_top"') : '';
  const error = pageUrl.searchParams.has('auth_error') ? '<p class="notice">'+t('Google sign-in did not finish. Try again or use your email.','لم يكتمل تسجيل الدخول بحساب Google. حاول مجددًا أو استخدم بريدك.')+'</p>' : '';
  const verification = fragment.get('type')==='signup' ? '<p class="notice">'+t('Email confirmation returned. Sign in with your password.','تم تأكيد البريد. سجّل الدخول بكلمة المرور.')+'</p>' : '';
  return `<section class="auth-layout"><div class="auth-image"><img src="/assets/hero.webp" alt=""><div><h2>${t('Welcome to Momty','أهلاً بك في مومتي')}</h2><p>${t('A place for parents, little ones and local sellers.','مكان للأهل والصغار والبائعين المحليين.')}</p></div></div><div class="auth-card">
    <h1>${recoveryToken?t('Choose a new password','اختر كلمة مرور جديدة'):recovery?t('Recover your account','استعد حسابك'):title}</h1>
    ${error}${verification}${opts.password?form:'<p class="notice">'+t('Email and password registration is not available in this deployment yet.','التسجيل بالبريد وكلمة المرور غير متاح في هذه النسخة بعد.')+'</p>'}
    <div class="actions auth-actions">${!recovery&&!recoveryToken?google+legacy:''}</div>${!recovery&&!recoveryToken?email:''}
    <p>${recovery||recoveryToken?button(t('Back to sign in','العودة لتسجيل الدخول'),'/login'):signup?t('Already have an account?','لديك حساب بالفعل؟')+' <a class="link" href="'+html(authLink)+'">'+t('Sign in','سجّل الدخول')+'</a>':t('New to Momty?','جديد على مومتي؟')+' <a class="link" href="'+html(authLink)+'">'+t('Create an account','أنشئ حسابًا')+'</a>'}</p>
    <a class="link" href="/seller/signup">${t('Interested in selling?','هل تريد البيع؟')}</a>
  </div></section>`;

}

function buyerAccount() {
  if (!me.signedIn) return workspace(t('My account','حسابي'),
    t('Sign in to manage your Momty account.','سجّل الدخول لإدارة حسابك على مومتي.'),
    `<div class="actions">${signInPanel(withLang('/account'))}${button(t('Create a buyer account','أنشئ حساب مشتري'),'/signup')}</div>`);
  const tiles=[
    [t('My orders','طلباتي'),t('Track requests, delivery and returns.','تابع الطلبات والتوصيل والإرجاع.'),'/orders'],
    [t('Favorites','المفضّلة'),t('Revisit your saved products.','راجع المنتجات المحفوظة.'),'/favorites'],
    [t('Shopping bag','سلة التسوق'),t('Review items and submit your request.','راجع المنتجات وأرسل طلبك.'),'/bag'],
    [me.seller?t('Seller center','مركز البائع'):t('Become a seller','كن بائعًا'),me.seller?t('Manage products and orders.','أدر المنتجات والطلبات.'):t('Apply to open your shop.','قدّم طلب فتح متجرك.'),me.seller?'/seller':'/seller/signup']
  ];
  if(me.admin)tiles.push([t('Staff workspace','مساحة الإدارة'),t('Review marketplace operations.','راجع عمليات السوق.'),'/admin']);
  return workspace(t('My account','حسابي'),html(me.email||t('You’re signed in','تم تسجيل الدخول')),
    '<div class="account-grid">'+tiles.map(([title,copy,path])=>`<a class="panel account-tile" href="${path}"><h2>${title}</h2><p>${copy}</p><span class="link">${t('Open','افتح')} →</span></a>`).join('')+'</div><button class="btn" data-logout>'+t('Sign out','تسجيل الخروج')+'</button>');

}

const action = (label, route, state, revision) => `<button type="button" class="btn small" data-action="${html(route)}" data-state="${state}"${revision ? ' data-revision="'+revision+'"' : ''}>${label}</button>`;
const readFacts=item=>JSON.parse(item?.facts||'{}');
const orderLabel = item => localized(item) + ' × ' + item.quantity;
const list = items => items.length ? '<ul class="items">' + items.join('') + '</ul>' : empty(t('Nothing here yet.','لا توجد بيانات بعد.'));

function pilotOrderActions(item) {
  const review=item.return_state==='requested';
  const moves=review ? [['refund',t('Record inspected return and simulated refund','سجّل فحص المرتجع والاسترداد التجريبي')],['reject',t('Reject return','ارفض الإرجاع')]]
    : item.fulfillment==='shipped' ? [['failed',t('Record failed delivery','سجّل تعذّر التسليم')]]
    : item.fulfillment==='delivery_failed' ? [['retry',t('Retry delivery','أعد محاولة التوصيل')],['returned',t('Confirm returned to seller','أكّد عودة الشحنة للبائع')]] : [];
  if (!moves.length) return '';
  return `<form data-form="pilot-order" data-id="${item.id}">
    <label class="field">${t('Action','الإجراء')}<select name="state">${moves.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>
    <label class="field">${t('Inspection or delivery note','ملاحظة الفحص أو التوصيل')}<input name="note" required minlength="3" maxlength="300"></label>
    ${review?`<label class="check"><input type="checkbox" name="restock" value="yes">${t('Inspection passed. Return item to stock.','نجح الفحص. أعد المنتج إلى المخزون.')}</label>`:''}
    <button class="btn small">${t('Save decision','احفظ القرار')}</button>
  </form>`;
}

function pilotBalances(orders) {
  const balances=new Map();
  for (const item of orders) {
    if (item.payment_mode!=='test'||item.state!=='completed') continue;
    const summary=balances.get(item.seller_id)||{name:item.seller,gross:0,refunds:0,fees:0,commission:0};
    const gross=item.quantity*item.unit_price;
    summary.gross+=gross;
    summary.refunds+=item.refund_amount||0;
    summary.fees+=item.delivery_fee;
    if (item.return_state!=='approved') summary.commission+=Math.round(gross*item.commission_bps/10000);
    balances.set(item.seller_id,summary);
  }
  if (!balances.size) return '';
  return panel(t('Simulated reconciliation for listed orders','التسوية التجريبية للطلبات المعروضة'),list([...balances.values()].map(summary=>`<li><div><strong>${html(summary.name)}</strong>
    <small>${t('Products','المنتجات')} · ${money(summary.gross)} · ${t('Refunds','الاستردادات')} · ${money(summary.refunds)}</small>
    <small>${t('Delivery retained','رسوم التوصيل المحصّلة')} · ${money(summary.fees)} · ${t('Commission','العمولة')} · ${money(summary.commission)}</small>
    <small>${t('Seller net','صافي البائع')} · ${money(summary.gross-summary.refunds-summary.commission)}</small>
    </div></li>`)));
}

function orderRows(orders, mode) {
  return list(orders.map(item => {
    const path = 'seller/orders/' + item.id;
    const shipping=item.shipping_address ? JSON.parse(item.shipping_address) : null;
    const shipForm = `<form class="actions" data-form="ship" data-id="${item.id}">
      <label>${t('Tracking reference','رقم التتبّع')}<input name="tracking" required minlength="2" maxlength="100"></label>
      <button class="btn small">${t('Dispatch','اشحن')}</button></form>`;
    const controls = mode === 'seller' ? [
      item.state === 'requested' ? action(t('Accept and prepare','اقبل وجهّز'),path,'accepted') : '',
      item.fulfillment === 'preparing' ? shipForm : '',
      item.state==='accepted' && (!item.fulfillment || item.fulfillment==='shipped') ? action(t('Mark delivered','سجّل التسليم'),path,'completed') : '',
      ['requested','accepted'].includes(item.state) && !['shipped','delivery_failed'].includes(item.fulfillment) ? action(t('Cancel','إلغاء'),path,'declined') : '',
      item.return_state==='requested' && (item.payment_mode!=='test'||tour) ? action(t('Approve return','وافق على الإرجاع'),path,'return_approved') + action(t('Reject return','ارفض الإرجاع'),path,'return_rejected') : ''
    ].join('') : mode === 'buyer' ? [
      item.state==='requested' ? action(t('Cancel item','ألغِ المنتج'),'orders/'+item.id,'cancel') : '',
      item.fulfillment==='delivered' && !item.return_state ? action(t('Request return','اطلب الإرجاع'),'orders/'+item.id,'return') : ''
    ].join('') : item.payment_mode==='test'&&!tour ? pilotOrderActions(item) : '';
    const gross=item.unit_price*item.quantity;
    const net=item.return_state==='approved' ? 0 : gross-Math.round(gross*item.commission_bps/10000);
    const state=item.return_state ? 'return_'+item.return_state : item.fulfillment || item.state;
    const governorate = shipping && syria.find(([key])=>key===shipping.governorate);
    return `<li><div><strong>${orderLabel(item)}${item.variant_label?' · '+html(item.variant_label):''}</strong>
      <small>${money(gross,item.currency)} · ${html(item.buyer_email || item.seller || '')}</small>
      <small>${html(item.order_id.slice(0,8))} · ${html(item.created_at)}</small>
      ${item.payment_mode==='test'?'<small>'+t('Test payment','دفع تجريبي')+'</small>':''}
      ${item.delivery_fee?'<small>'+t('Delivery','التوصيل')+' · '+money(item.delivery_fee,item.currency)+'</small>':''}
      ${item.refund_recorded_at?`<small>${t('Simulated refund','استرداد تجريبي')} · ${money(item.refund_amount,item.currency)} · ${html(item.refund_recorded_at)}</small>`:''}
      ${item.tracking?'<small>'+t('Tracking','التتبّع')+' · '+html(item.tracking)+'</small>':''}
      ${shipping?'<small>'+html([governorate?.[lang==='ar'?1:0],shipping.city,shipping.address,shipping.phone].join(' · '))+'</small>':''}
      ${mode!=='buyer'&&item.state==='completed'?'<small>'+t('Calculated seller net','صافي البائع المحسوب')+' · '+money(net,item.currency)+'</small>':''}
      </div><div class="actions">${status(state)}${controls}</div></li>`;
  }));
}

let checkoutQuote=null;
let checkoutAddress=null;
const bagKey=item=>item.id+':'+(item.variant||'');
const bagPayload=()=>bag.map(({id,variant,quantity,price})=>({id,variant,quantity,price}));

function bagPage() {
  const total=bag.reduce((sum,item)=>sum+item.price*item.quantity,0);
  const lines=list(bag.map(item=>`<li><div><strong><a class="link" href="${productPath(item)}">${orderLabel(item)}</a></strong>
    <small>${item.variant_label?html(item.variant_label)+' · ':''}${money(item.price*item.quantity)}</small></div>
    <form class="actions" data-form="bag-quantity" data-key="${html(bagKey(item))}"><label>${t('Quantity','الكمية')} <input class="bag-quantity" name="quantity" type="number" required min="1" max="20" value="${item.quantity}"></label><button class="btn small">${t('Update','حدّث')}</button></form>
    <button class="btn small" data-remove="${html(bagKey(item))}">${t('Remove','إزالة')}</button></li>`));
  const address=checkoutAddress||{};
  const governorates=syria.map(([key,ar])=>`<option value="${key}" ${key===address.governorate?'selected':''}>${t(key,ar)}</option>`).join('');
  const checkout=me.signedIn?`<form data-form="quote"><h3>${t('Delivery address in Syria','عنوان التوصيل في سوريا')}</h3>
    <div class="fields">
      <label>${t('Governorate','المحافظة')}<select name="governorate" required><option value="">${t('Select','اختر')}</option>${governorates}</select></label>
      <label>${t('City or town','المدينة أو البلدة')}<input name="city" maxlength="100" value="${html(address.city)}" required></label>
      <label>${t('Street and building','الشارع والبناء')}<input name="address" maxlength="250" value="${html(address.address)}" required></label>
      <label>${t('Syrian phone number','رقم الهاتف السوري')}<input name="phone" type="tel" maxlength="20" value="${html(address.phone)}" required></label>
    </div>
    <button class="btn primary">${t('Review delivery and total','راجع التوصيل والإجمالي')}</button>
    <button type="button" class="btn" id="refresh-bag">${t('Refresh stock and prices','حدّث المخزون والأسعار')}</button>
  </form>` : signInPanel(withLang('/bag'));
  const shipmentQuotes=(checkoutQuote?.shipments || []).map(shipment=>`<li><span>${html(shipment.seller)}</span><b>${money(shipment.delivery)}</b></li>`).join('');
  const confirmation=checkoutQuote?`<form class="panel" data-form="checkout">
    <p>${t('Confirmed address','العنوان المُراجع')} · ${html(checkoutAddress.city)} · ${html(checkoutAddress.address)}</p>
    <p>${t('Delivery','التوصيل')} · ${checkoutQuote.mode==='test'?money(checkoutQuote.delivery):t('To be confirmed by the seller','يؤكّده البائع')}</p>
    ${shipmentQuotes?'<ul class="items">'+shipmentQuotes+'</ul>':''}
    <p><b>${checkoutQuote.mode==='test'?t('Test total','الإجمالي التجريبي'):t('Product total','إجمالي المنتجات')} · ${money(checkoutQuote.total)}</b></p>
    <p>${checkoutQuote.mode==='test'?t('Simulation. No money will be charged.','محاكاة. لن يُخصم أي مبلغ.'):t('The seller will contact you to confirm delivery and payment.','يتواصل البائع معك لتأكيد التوصيل والدفع.')}</p>
    <button class="btn primary">${checkoutQuote.mode==='test'?t('Confirm test order','أكّد الطلب التجريبي'):t('Send order request','أرسل طلب الشراء')}</button>
  </form>`:'';
  return workspace(t('Your bag','سلتك'),t('Review items and delivery in Syria.','راجع المنتجات والتوصيل في سوريا.'),
    '<div class="panel">'+lines+(bag.length?`<p><b>${t('Items','المنتجات')} · ${money(total)}</b></p>${checkout}${confirmation}`
      :button(t('Browse products','تصفّح المنتجات'),'/shop',true))+'</div>');
}

function productForm(item) {
  const facts=readFacts(item);
  const details=[['material',t('Material','الخامة'),120],['size',t('Size','المقاس'),100],['care',t('Care instructions','تعليمات العناية'),240]];
  const field = (key, label, max, long = false) => `<label>${label}${long
    ? `<textarea name="${key}" required minlength="10" maxlength="${max}">${html(item?.[key])}</textarea>`
    : `<input name="${key}" required minlength="2" maxlength="${max}" value="${html(item?.[key])}">`}</label>`;
  return `<div class="panel" id="product-editor"><h3>${item ? t('Edit listing','تعديل المنتج') : t('Create a listing','إنشاء منتج')}</h3>
    <form data-form="product" ${item ? `data-id="${item.id}" data-stock="${item.stock}" data-price="${item.price}"` : ''}>
    <div class="fields">
      ${field('name_en',t('Product name in English','اسم المنتج بالإنجليزية'),120)}
      ${field('name_ar',t('Product name in Arabic','اسم المنتج بالعربية'),120)}
      ${field('description_en',t('Description in English','الوصف بالإنجليزية'),2400,true)}
      ${field('description_ar',t('Description in Arabic','الوصف بالعربية'),2400,true)}
      <label>${t('Category','القسم')}<select name="category" required>${categoryOptions(item?.category)}</select></label>
      <label>${t('Upload product photo','ارفع صورة المنتج')}<input name="upload" type="file" accept="image/jpeg,image/png,image/webp"></label>
      <label>${t('Or use an HTTPS image URL','أو استخدم رابط صورة HTTPS')}<input name="photo" type="url" maxlength="900" value="${item?.photo.startsWith('https:')?html(item.photo):''}"></label>
      ${item?.photo.startsWith('data:')?`<input name="old_photo" type="hidden" value="${html(item.photo)}">`:''}
      ${details.map(([key,label,max])=>`<label>${label}<input name="${key}" maxlength="${max}" value="${html(facts[key])}"></label>`).join('')}
      <label>${t('Age in months','العمر بالأشهر')}<input name="age_months" type="number" min="0" max="144" value="${html(facts.age_months)}"></label>
      <label>${t('Price','السعر')} (${item?.currency||'SYP'})<input name="price" type="number" min=".01" max="10000000" step=".01" required value="${item ? item.price / 100 : ''}"></label>
      <label>${t('Stock on hand','الكمية المتوفرة')}<input name="stock" type="number" min="0" max="100000" required value="${item ? item.stock : ''}"></label>
    </div><div class="actions"><button class="btn primary">${t('Save listing','حفظ المنتج')}</button>
    <button type="button" class="btn" data-draft>${t('Draft bilingual descriptions','جهّز وصفًا باللغتين')}</button></div>
    <p role="status" class="muted" data-draft-status></p>
    ${item ? button(t('Cancel editing','إلغاء التعديل'),tabLink('/seller','listings')) : ''}</form></div>`;
}

function sellerSignup() {
  if (me.seller) return workspace(t('Your seller account','حساب البائع'),
    t('Your shop application is available in the seller center.','يمكنك متابعة طلب متجرك في مركز البائعين.'),
    button(t('Go to seller center','انتقل إلى مركز البائعين'),'/seller',true));
  const title = t('Open a shop on Momty','افتح متجرًا على مومتي');
  const copy = t('Momty welcomes Syrian sellers. Apply for a shop and Momty will review your application before you can publish products.','ترحّب مومتي بالبائعين السوريين. قدّم طلب فتح متجر لتراجعه مومتي قبل أن تتمكّن من نشر المنتجات.');
  if (!me.signedIn) return workspace(title,copy,
    `<div class="panel"><h2>${t('Start your seller application','ابدأ طلب البيع')}</h2><div class="actions">${button(t('Create a seller account','أنشئ حساب بائع'),'/signup?next='+encodeURIComponent(withLang('/seller/signup')),true)}${signInPanel(withLang('/seller/signup'),t('Already registered? Sign in','لديك حساب؟ سجّل الدخول'))}</div></div>`);
  return workspace(title,copy,
    `<div class="panel"><form data-form="register">
      <label class="field">${t('Store name','اسم المتجر')}<input name="name" minlength="2" maxlength="100" required></label>
      <label class="field">${t('Business description and location','وصف النشاط وموقعه')}<textarea name="description" maxlength="800" required minlength="10" placeholder="${t('Tell us what you sell and where your shop is based.','أخبرنا بما تبيعه وأين يقع متجرك.')}"></textarea></label><p class="muted">${t('Account email:','بريد الحساب:')} ${html(me.email)}</p><div class="notice">${t('After submission, review your application status and any agreements in Seller Center. Listing publication requires approval.','بعد الإرسال، تابع حالة الطلب والاتفاقيات في مركز البائع. يتطلب نشر المنتجات الموافقة.')}</div>
      <button class="btn primary">${t('Submit application','أرسل الطلب')}</button>
    </form></div>`);
}

function tabLink(base,key) {
  return base + '?lang=' + lang + '&tab=' + encodeURIComponent(key);
}

function tabs(base, labels, selected) {
  return '<nav class="dashboard-tabs" aria-label="' + t('Workspace sections','أقسام لوحة التحكم') + '">' +
    Object.entries(labels).map(([key,label]) => `<a class="btn small" href="${tabLink(base,key)}"${selected === key ? ' aria-current="page"' : ''}>${label}</a>`).join('') + '</nav>';
}

function metrics(entries) {
  return '<div class="metrics">' + entries.map(([label,value]) => `<div class="metric"><strong>${value}</strong>${label}</div>`).join('') + '</div>';
}

function panel(title,content) {
  return `<section class="panel"><h2>${title}</h2>${content}</section>`;
}

function listingStatus(item) {
  if (item.state === 'hidden') return status('hidden');
  if (item.review_state === 'pending') return status('review');
  if (item.review_state === 'rejected') return status('rejected');
  return status(item.state);
}

function agreementsList(agreements, admin = false) {
  return list(agreements.map(record => `<li class="agreement"><div>
    <strong>${html(record.title)}</strong>
    ${admin ? `<small>${html(record.seller)}</small>` : ''}
    <small>${html(record.created_at)}</small>
    <details ${!admin && !record.signed_at ? 'open' : ''}><summary>${t('Read agreement','قراءة الاتفاقية')}</summary>
      <p class="agreement-text">${html(record.body)}</p>
    </details>
    ${record.withdrawn_at ? `<p>${t('Withdrawn','مسحوبة')} · ${html(record.withdrawn_at)}</p>` : record.signed_at ? `<p>${t('Signed by','وقّعها')} ${html(record.signed_name)} · ${html(record.signed_at)}</p>`
      : admin ? `<span class="status">${t('Awaiting signature','بانتظار التوقيع')}</span>
        ${action(t('Withdraw request','اسحب الطلب'),'admin/agreements/'+record.id,'withdraw')}` : `<form data-form="sign" data-id="${html(record.id)}">
        <label class="field">${t('Full name','الاسم الكامل')}<input required name="name" minlength="2" maxlength="140" autocomplete="name"></label>
        <label class="check"><input required type="checkbox" name="consent"> ${t('I have read this agreement and agree to sign it electronically.','قرأت هذه الاتفاقية وأوافق على توقيعها إلكترونيًا.')}</label>
        <button class="btn primary">${t('Sign agreement','وقّع الاتفاقية')}</button></form>`}
    </div></li>`));
}

async function sellerPage() {
  const title = t('Seller control center','مركز تحكّم البائع');
  if (!me.signedIn) return workspace(title,t('Sign in to manage your shop, products and order requests.','سجّل الدخول لإدارة متجرك ومنتجاتك وطلبات الشراء.'),
    panel(t('Seller account','حساب البائع'),`<div class="actions">
      ${signInPanel(withLang('/seller'),t('Seller sign-in','دخول البائع'))}
      ${button(t('Apply for a shop','قدّم طلب فتح متجر'),'/seller/signup')}
    </div>`));
  if (!me.seller) return workspace(title,t('Apply to open your shop. Momty reviews each application.','قدّم طلب فتح متجرك. تراجع مومتي كل طلب.'),
    button(t('Apply for a shop','قدّم طلب فتح متجر'),'/seller/signup',true));
  const approved = me.seller.state === 'approved';
  const labels = {overview:t('Overview','نظرة عامة'),agreements:t('Agreements','الاتفاقيات')};
  if (approved) Object.assign(labels,{
    shop:t('My shop','متجري'),listings:t('Listings','المنتجات'),new:t('New listing','منتج جديد'),inventory:t('Inventory & prices','المخزون والأسعار'),orders:t('Orders','الطلبات')
  });
  const requested = pageUrl.searchParams.get('tab');
  const selected = Object.hasOwn(labels,requested) ? requested : 'overview';
  let content;
  if (selected === 'agreements') {
    content = panel(labels.agreements, agreementsList(await api('seller/agreements')));
  } else if (!approved) {
    content = panel(t('Shop application','طلب فتح متجر'),status(me.seller.state) +
      '<p class="notice">' + t('Your store needs Momty approval. Check Agreements for any signature requests.','يحتاج متجرك إلى موافقة مومتي. راجع الاتفاقيات لمعرفة ما يتطلّب توقيعك.') + '</p>');
  } else if (selected === 'shop') {
    content = panel(labels.shop,`<form data-form="shop">
      <label class="field">${t('Shop name','اسم المتجر')}<input required name="name" minlength="2" maxlength="100" value="${html(me.seller.name)}"></label>
      <label class="field">${t('Public shop description','وصف المتجر للزوار')}<textarea name="description" maxlength="800">${html(me.seller.description)}</textarea></label>
      <button class="btn primary">${t('Save shop profile','احفظ ملف المتجر')}</button>
      ${button(t('View public shop','عرض صفحة المتجر'),storePath(me.seller.shop_slug))}
    </form>`);
  } else {
    const {products,orders,variants} = await api('seller/dashboard');
    if (selected === 'new') {content=productForm();}
    else if (selected === 'listings') {
      const edit = products.find(item => item.id === pageUrl.searchParams.get('edit') && item.state !== 'hidden');
      content = (edit?productForm(edit):button(t('Create listing','إنشاء منتج'),tabLink('/seller','new'),true)) + panel(labels.listings,list(products.map(item => {
        const path = 'seller/products/' + item.id;
        const buttons = item.state === 'hidden' ? '' : button(t('Edit','تعديل'),tabLink('/seller','listings') + '&edit='+item.id+'#product-editor') +
          (item.state === 'active' || item.review_state === 'pending' ? action(t('Move to draft','أعد إلى المسودة'),path,'draft')
            : action(t('Submit for approval','أرسل للمراجعة'),path,'submit'));
        return `<li><div><strong>${localized(item)}</strong><small>${money(item.price,item.currency)} · ${item.stock} ${t('in stock','في المخزون')}</small>${item.review_note ? '<small>'+html(item.review_note)+'</small>' : ''}</div>
          <div class="actions">${listingStatus(item)}${buttons}</div></li>`;
      })));
    } else if (selected === 'inventory') {
      content = panel(labels.inventory,list(products.filter(item=>item.state!=='hidden').map(item=>{
        const options=variants.filter(option=>option.product_id===item.id);
        const form=(entry,variant='')=>`<form class="inventory-form" data-form="${variant?'variant':'inventory'}" data-id="${item.id}" data-variant="${variant}" data-stock="${entry.stock}" data-price="${entry.price}">
          <label>${t('Stock','المخزون')}<input type="number" name="stock" min="0" max="100000" value="${entry.stock}" required></label>
          <label>${t('Price','السعر')} (${item.currency})<input type="number" name="price" min=".01" max="10000000" step=".01" value="${entry.price/100}" required></label>
          <button class="btn small">${t('Save','احفظ')}</button></form>`;
        const optionsList=options.length ? options.map(option=>`<div><strong>${html(option.label)}</strong>
          ${option.stock<=5?'<small>'+t('Low stock','المخزون منخفض')+'</small>':''}${form(option,option.id)}</div>`).join('') : form(item);
        const add=item.currency==='SYP'&&item.state==='draft'&&item.review_state!=='pending'?`<form class="inventory-form" data-form="variant" data-id="${item.id}">
          <label>${t('Size or color','المقاس أو اللون')}<input name="label" maxlength="80" required></label>
          <label>${t('Stock','المخزون')}<input name="stock" type="number" min="0" max="100000" required></label>
          <label>${t('Price (SYP)','السعر بالليرة السورية')}<input name="price" type="number" min=".01" max="10000000" step=".01" required></label>
          <button class="btn small">${t('Add variant','أضف خيارًا')}</button></form>`:'';
        return `<li><div><strong>${localized(item)}</strong>${optionsList}${add}</div></li>`;
      })));
    } else if (selected === 'orders') {
      content = panel(labels.orders,orders.length ? orderRows(orders,'seller') : `<div class="empty-state"><p>${t('No orders for your shop yet. New buyer requests will appear here.','لا توجد طلبات لمتجرك بعد. ستظهر هنا طلبات المشترين الجديدة.')}</p>${button(t('Review your listings','راجع منتجاتك'),tabLink('/seller','listings'),true)}</div>`);
    } else {
      content = metrics([
        [t('Published listings','المنتجات المنشورة'),products.filter(item=>item.state==='active').length],
        [t('Low stock (0–5)','مخزون منخفض (٠–٥)'),products.filter(item=>item.state==='active'&&item.stock<=5).length],
        [t('New order items','عناصر الطلبات الجديدة'),orders.filter(item=>item.state==='requested').length]
      ]);
    }
  }
  return workspace(title,html(me.seller.name),tabs('/seller',labels,selected) + content + (selected==='overview'&&approved?'<div class="actions">'+button(t('Create product','أنشئ منتجًا'),tabLink('/seller','new'),true)+button(t('Manage orders','أدر الطلبات'),tabLink('/seller','orders'))+button(t('View my shop','عرض متجري'),storePath(me.seller.shop_slug))+'</div>':''));
}

function categoryManager(items) {
  const fields = item => `<div class="fields">
    <label>${t('English name','الاسم بالإنجليزية')}<input name="name_en" lang="en" dir="ltr" minlength="2" maxlength="80" value="${html(item.name_en)}" required></label>
    <label>${t('Arabic name','الاسم بالعربية')}<input name="name_ar" lang="ar" dir="rtl" minlength="2" maxlength="80" value="${html(item.name_ar)}" required></label>
    <label>${t('Sort order','الترتيب')}<input type="number" name="sort_order" min="0" max="9999" value="${item.sort_order ?? 0}" required></label>
  </div><div class="actions">
    <label class="check"><input type="checkbox" name="active" ${item.active ? 'checked' : ''}>${t('Active','مفعّل')}</label>
    <label class="check"><input type="checkbox" name="in_navigation" ${item.in_navigation ? 'checked' : ''}>${t('Show in storefront menu','أظهره في قائمة المتجر')}</label>
  </div>`;
  const name = item => localized(item);
  const add = `<form data-form="category"><div class="fields">
    <label>${t('URL slug','معرّف الرابط')}<input name="slug" dir="ltr" autocapitalize="off" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxlength="64" placeholder="bottles" required></label>
    <label>${t('Parent category','القسم الأعلى')}<select name="parent_slug"><option value="">${t('None (main category)','بدون (قسم رئيسي)')}</option>
       ${items.filter(item=>!item.parent_slug).map(item=>`<option value="${html(item.slug)}">${name(item)}</option>`).join('')}
    </select></label></div>${fields({active:1,in_navigation:1,sort_order:10})}
    <button class="btn primary">${t('Create category','أنشئ قسماً')}</button></form>`;
  const existing = items.map(item=>{
    const parent = items.find(option=>option.slug===item.parent_slug);
    const title = parent ? name(parent)+' / '+name(item) : name(item);
    return `<details class="category-editor"><summary>${title} <span class="status">${item.active && (!parent || parent.active) ? t('Active','مفعّل') : t('Inactive','غير مفعّل')}</span></summary>
      <form data-form="category" data-slug="${html(item.slug)}">${fields(item)}
      <button class="btn primary">${t('Save category','احفظ القسم')}</button></form></details>`;
  }).join('');
  return panel(t('Add a category','إضافة قسم'),add) + panel(t('Manage categories','إدارة الأقسام'),
    `<p class="muted">${t('Inactive categories disappear from navigation and new listing choices. Existing products stay published and can be reassigned.','الأقسام غير المفعّلة تختفي من القائمة ومن خيارات المنتجات الجديدة. تظلّ منتجاتها المنشورة متاحة ويمكن نقلها لقسم آخر.')}</p>`+existing);
}

async function adminPage() {
  const title = t('Admin dashboard','لوحة الإدارة');
  const hint = t('Sign in with the email configured for Momty admin access.','سجّل الدخول بالبريد الإلكتروني المخصّص لإدارة مومتي.');
  if (!me.signedIn) return workspace(title,hint,signInPanel(withLang('/admin')));
  if (!me.admin) return workspace(title,hint,`<button class="btn primary" data-logout>${t('Sign out to switch account','سجّل الخروج لتبديل الحساب')}</button>`);
  const labels = {overview:t('Overview','نظرة عامة'),sellers:t('Seller applications','طلبات البائعين'),
    products:t('Product approvals','مراجعة المنتجات'),categories:t('Product categories','أقسام المنتجات'),orders:t('Orders','الطلبات'),
    agreements:t('E-signatures','التوقيعات الإلكترونية'),commission:t('Commission','العمولة'),audit:t('Audit history','سجل القرارات')};
  const requested = pageUrl.searchParams.get('tab');
  const selected = Object.hasOwn(labels,requested) ? requested : 'overview';
  if (selected === 'categories') {
    const items = await api('admin/categories');
    return workspace(title,'',tabs('/admin',labels,selected)+categoryManager(items));
  }
  const {sellers,products,orders,agreements,commission,totals,audit} = await api('admin');
  let content;
  if (selected === 'sellers') {
    const queue = sellers.length ? list(sellers.map(seller => {
      const path = 'admin/sellers/' + encodeURIComponent(seller.id);
      return `<li><div><strong>${html(seller.name)}</strong><small>${html(seller.email)}</small></div>
        <div class="actions">${status(seller.state)}${seller.state === 'approved' ? action(t('Suspend','إيقاف'),path,'suspended')
          : action(t('Approve','موافقة'),path,'approved')}</div></li>`;
    })) : `<div class="empty-state"><p>${t('No seller applications yet. New Syrian sellers appear here after they submit the shop form.','لا توجد طلبات متاجر بعد. ستظهر هنا طلبات البائعين السوريين بعد إرسال نموذج فتح المتجر.')}</p>${button(t('Open seller sign-up','عرض تسجيل البائعين'),'/seller/signup',true)}</div>`;
    content = panel(labels.sellers,queue);
  } else if (selected === 'products') {
    const queue = products.length ? list(products.map(item => {
      const path='admin/products/'+item.id;
      const pending = item.state === 'draft' && item.review_state === 'pending';
      const warning=listingReview(readFacts(item),item.description_en+' '+item.description_ar);
      const fieldLabels={material:t('material','الخامة'),size:t('size','المقاس'),care:t('care','العناية'),age_months:t('age','العمر')};
      return `<li class="moderation-item"><div><strong>${localized(item)}</strong><small>${html(item.seller)} · ${money(item.price,item.currency)} · ${item.stock} ${t('in stock','في المخزون')}</small>
        <details><summary>${t('Review listing details','راجع تفاصيل المنتج')}</summary>
          <img class="review-photo" src="${html(item.photo)}" alt="${localized(item)}" loading="lazy">
          ${warning.missing.length?'<p class="notice">'+t('Missing facts','مواصفات ناقصة')+' · '+warning.missing.map(key=>fieldLabels[key]).join(', ')+'</p>':''}
          ${warning.claims?'<p class="notice">'+t('Review evidence for the product claims.','راجع أدلّة الادعاءات الواردة في الوصف.')+'</p>':''}
          <p>${html(item.name_en)} · ${html(item.name_ar)}</p><p>${html(item.description_en)}</p><p lang="ar" dir="rtl">${html(item.description_ar)}</p>
        </details></div><div class="actions">${listingStatus(item)}
        ${pending ? action(t('Approve and publish','وافق وانشر'),path,'approve',item.review_revision) : ''}
        ${item.state === 'hidden' ? action(t('Restore to draft','أعد إلى المسودة'),path,'draft') : action(t('Hide','أخفِ'),path,'hidden')}</div>
        ${pending ? `<form data-form="reject" data-id="${item.id}" data-revision="${item.review_revision}"><label class="field">${t('Reason for rejection','سبب الرفض')}<input required name="note" minlength="3" maxlength="500"></label>
          <button class="btn small">${t('Reject listing','ارفض المنتج')}</button></form>` : ''}</li>`;
    })) : `<div class="empty-state"><p>${t('No product submissions yet. Approved sellers can create listings and submit them here for review.','لا توجد منتجات مرسلة بعد. يمكن للبائعين المعتمدين إنشاء المنتجات وإرسالها للمراجعة هنا.')}</p>${button(t('Review seller applications','راجع طلبات البائعين'),tabLink('/admin','sellers'),true)}</div>`;
    content = panel(labels.products,queue);
  } else if (selected === 'orders') {
    content = metrics([[t('Total orders','إجمالي الطلبات'),totals.orders],[t('Open orders','الطلبات المفتوحة'),totals.open],
      [t('Fully completed','المكتملة بالكامل'),totals.completed]]) + panel(t('Order items by seller','عناصر الطلبات حسب البائع'),orders.length ? orderRows(orders,'admin') : `<div class="empty-state"><p>${t('No orders yet. Orders appear after a buyer submits a request from the bag.','لا توجد طلبات بعد. ستظهر الطلبات بعد أن يرسل المشتري طلبه من السلة.')}</p>${button(t('View product approvals','مراجعة المنتجات'),tabLink('/admin','products'))}</div>`) + pilotBalances(orders);
  } else if (selected === 'agreements') {
    content = panel(t('Request a seller signature','اطلب توقيع البائع'),sellers.length ? `<form data-form="agreement">
      <label class="field">${t('Seller','البائع')}<select name="seller_id" required>${sellers.map(seller=>`<option value="${html(seller.id)}">${html(seller.name)} · ${html(seller.email)}</option>`).join('')}</select></label>
      <label class="field">${t('Agreement title','عنوان الاتفاقية')}<input name="title" required minlength="3" maxlength="120"></label>
      <label class="field">${t('Agreement text','نص الاتفاقية')}<textarea name="body" required minlength="20" maxlength="6000"></textarea></label>
      <button class="btn primary">${t('Request signature','اطلب التوقيع')}</button>
    </form>` : empty(t('Seller applications will appear here and can be sent agreements.','تظهر هنا طلبات البائعين لإرسال الاتفاقيات إليهم.'))) +
      panel(t('Signature records','سجل التوقيعات'),agreementsList(agreements,true));
  } else if (selected === 'audit') {
    content=panel(labels.audit,list(audit.map(item=>`<li><div><strong>${html(item.kind)} · ${html(item.decision)}</strong>
      <small>${html(item.actor)} · ${html(item.created_at)}</small><small>${html(item.target)} ${html(item.note)}</small></div></li>`)));
  } else if (selected === 'commission') {
    content = panel(labels.commission,`<p>${t('The rate applies to new order items. Totals use each item’s saved rate.','تُطبّق النسبة على عناصر الطلبات الجديدة ويُحسب الإجمالي بحسب النسبة المحفوظة لكل عنصر.')}</p>
      <form data-form="commission"><label class="field">${t('Commission %','نسبة العمولة %')}<input required type="number" name="rate" min="0" max="100" step=".01" value="${commission.commission_bps/100}"></label>
      <button class="btn primary">${t('Save rate','احفظ النسبة')}</button></form>
      <p class="notice">${t('Calculated commission on completed items','العمولة المحسوبة للعناصر المكتملة')} · ${money(totals.commission)}</p>`);
  } else {
    content = metrics([[t('Pending shop applications','طلبات المتاجر المعلّقة'),totals.pending_sellers],
      [t('Listings awaiting review','منتجات بانتظار المراجعة'),totals.pending_products],
      [t('Orders placed','الطلبات المسجّلة'),totals.orders],[t('Signatures outstanding','توقيعات مطلوبة'),totals.pending_agreements]])+'<div class="actions">'+button(t('Review applications','راجع الطلبات'),tabLink('/admin','sellers'),true)+button(t('Review products','راجع المنتجات'),tabLink('/admin','products'))+button(t('Open orders','افتح الطلبات'),tabLink('/admin','orders'))+'</div>';
  }
  return workspace(title,t('Manage the Momty marketplace.','أدر سوق مومتي.'),tabs('/admin',labels,selected)+content);
}

async function favoritesPage() {
  const title = t('Favorites','المفضّلة');
  const copy = t('Keep the products you want to revisit in one place.','احتفظ بالمنتجات التي تريد الرجوع إليها في مكان واحد.');
  if (!me.signedIn) return workspace(title,copy,signInPanel(withLang('/favorites')));
  const saved = await api('favorites');
  return workspace(title,copy,saved.length ? cards(saved) : `<div class="empty-state"><p>${t('You have not saved any products yet. Use the heart on a product page to keep it here.','لم تحفظ أي منتجات بعد. استخدم زر المفضّلة في صفحة المنتج لإضافته هنا.')}</p>${button(t('Explore the catalog','استكشف المنتجات'),'/shop',true)}</div>`);
}

async function myOrders() {
  const title = t('Purchase history','سجل المشتريات');
  const copy = t('See your order requests and each seller’s progress.','تابع طلبات الشراء وحالة كل بائع.');
  if (!me.signedIn) return workspace(title,copy,signInPanel(withLang('/orders')));
  const orders = await api('orders');
  const groups = new Map();
  for (const item of orders) {
    if (!groups.has(item.order_id)) groups.set(item.order_id,[]);
    groups.get(item.order_id).push(item);
  }
  const history = [...groups.entries()].map(([id,items]) => {
    const shipments=new Map();
    for (const item of items) {
      if (!shipments.has(item.seller_id)) shipments.set(item.seller_id,[]);
      shipments.get(item.seller_id).push(item);
    }
    const content=[...shipments.values()].map(lines=>`<section class="order-shipment">
      <h3>${t('Shipment from','شحنة من')} ${html(lines[0].seller)}</h3>${orderRows(lines,'buyer')}</section>`).join('');
    return panel(t('Order','الطلب')+' #'+html(id.slice(0,8)),content);
  }).join('');
  return workspace(title,copy,history || `<div class="empty-state"><p>${t('Your purchase history is empty. When you place an order request, its status and each seller’s updates will appear here.','سجل مشترياتك فارغ. عند إرسال طلب شراء، ستظهر حالته وتحديثات كل بائع هنا.')}</p>${button(t('Browse products','تصفّح المنتجات'),'/shop',true)} ${button(t('View your bag','عرض السلة'),'/bag')}</div>`);
}

let currentProduct;
async function render() {
  shell();
  let content;
  if (route === '/tour') content = workspace(t('Explore Momty','استكشف مومتي'),t('Walk through the actual marketplace screens with fictional data. Nothing here touches the live database.','تصفّح شاشات السوق الفعلية ببيانات نموذجية لا تؤثر على قاعدة البيانات.'),'<div class="account-grid">'+[
    ['buyer','/account',t('Buyer experience','تجربة المشتري'),t('Account, products, bag, checkout and orders.','الحساب والمنتجات والسلة والطلبات.')],
    ['applicant','/seller/signup',t('Seller application','طلب البائع'),t('Apply for a shop and see the review state.','قدّم طلباً وتابع حالة المراجعة.')],
    ['seller','/seller',t('Seller center','مركز البائع'),t('Listings, stock, sales and agreements.','المنتجات والمخزون والمبيعات والاتفاقيات.')],
    ['admin','/admin',t('Staff workspace','مساحة الإدارة'),t('Applications, review, commission and operations.','الطلبات والمراجعة والعمولة والعمليات.')]
  ].map(([role,path,title,copy])=>`<a class="panel account-tile" href="${path}?tour=${role}&lang=${lang}" data-exit-tour><h2>${title}</h2><p>${copy}</p><span class="link">${t('Explore','استكشف')} →</span></a>`).join('')+'</div>');
  else if (route === '/') content = home();
  else if (route === '/shop') content = shop();
  else if (route === '/bag') content = bagPage();
  else if (route === '/stores') content = await storesPage();
  else if (route.startsWith('/store/')) {
    try { content = await storePage(route.split('/')[2]); }
    catch (error) { if (error.message !== 'not_found') throw error; }
  }
  else if (route === '/signup' || route === '/login') content = await loginPage(route === '/signup');
  else if (route === '/favorites') content = await favoritesPage();
  else if (route === '/account') content = buyerAccount();
  else if (route === '/seller/signup') content = sellerSignup();
  else if (route === '/seller') content = await sellerPage();
  else if (route === '/admin') content = await adminPage();
  else if (route === '/orders') content = await myOrders();
  else if (route.startsWith('/product/')) {
    const id = route.split('/')[2];
    currentProduct = demoProducts.find(product => product.id === id);
    if (!currentProduct) {
      try { currentProduct = await api('products/' + encodeURIComponent(id)); }
      catch (error) {
        if (error.message !== 'not_found') throw error;
        currentProduct = null;
      }
    }
    if (currentProduct) {
      if (me.signedIn && !currentProduct.demo) currentProduct.saved = (await api('favorites')).some(item=>item.id===id);
      const related = currentProduct.demo ? demoProducts : await api('products');
      const similar=related.filter(p=>p.id!==id).sort((a,b)=>Number(b.category===currentProduct.category)-Number(a.category===currentProduct.category)).slice(0,4);
      content = details(currentProduct)+(similar.length?'<section class="section"><h2>'+t('You may also like','قد يعجبك أيضاً')+'</h2>'+cards(similar)+'</section>':'');
      document.title = currentProduct['name_' + lang] + ' | Momty';
    }
  }
  main.innerHTML = content || workspace(t('Page unavailable','الصفحة غير متاحة'),'',button(t('Browse products','تصفّح المنتجات'),'/shop'));
  if (tour) {
    main.insertAdjacentHTML('afterbegin',`<div class="tour-banner"><strong>${t('Example workspace','مساحة تجريبية')} · ${html(tour)}</strong><span>${t('Changes are local to this tab only. Use sample information, not real personal data.','التغييرات محلية في هذه الصفحة. استخدم معلومات نموذجية فقط.')}</span><a class="link" href="/tour" data-exit-tour>${t('Switch preview role','بدّل الدور التجريبي')}</a><a class="link" href="/" data-exit-tour>${t('Exit preview','اخرج من الجولة')}</a></div>`);
    scopeTourLinks(main);
  }
  main.setAttribute('aria-busy','false');
}

let requestId = read('momty-request-id', null);
function saveBag() {
  write('momty-market-bag',bag);
  requestId = null;
  checkoutQuote = null;
  write('momty-request-id',null);
}

async function update(control, task) {
  if (control) control.disabled = true;
  try { await task(); }
  catch (error) { toast(errorText(error.message)); }
  finally { if (control) control.disabled = false; }
}

main.addEventListener('change',event=>{
  const form = event.target.closest('[data-form="bag-add"]');
  if (!form || event.target.name !== 'variant') return;
  const variant = currentProduct.variants.find(item=>item.id===event.target.value);
  if (!variant?.stock) return;
  const quantity = form.elements.quantity;
  quantity.max = Math.min(variant.stock,20);
  quantity.value = Math.min(Number(quantity.value) || 1,Number(quantity.max));
  $('#product-price').textContent = money(variant.price,currentProduct.currency);
});

main.addEventListener('input',event=>{
  if (checkoutQuote&&event.target.closest('[data-form="quote"]')) {
    checkoutQuote=null;
    main.querySelector('[data-form="checkout"]')?.remove();
  }
});

main.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  const control = form.querySelector('button[type=submit],button:not([type])');
  update(control, async () => {
    switch (form.dataset.form) {
      case 'bag-add': {
        const product=currentProduct;
        if (!product || product.demo || product.currency!=='SYP') throw new Error('product_unavailable');
        const variant=(product.variants||[]).find(item=>item.id===fields.variant);
        if (product.variants?.length&&!variant) throw new Error('product_unavailable');
        const quantity=Number(fields.quantity);
        const existing=bag.find(item=>item.id===product.id&&(item.variant||'')===(variant?.id||''));
        const next=(existing?.quantity||0)+quantity;
        if (!Number.isSafeInteger(quantity)||quantity<1||next>Math.min(variant?.stock??product.stock,20)||(!existing&&bag.length>=20)) throw new Error('product_unavailable');
        const price=variant?.price??product.price;
        if (existing) Object.assign(existing,{quantity:next,price});
        else bag.push({id:product.id,name_en:product.name_en,name_ar:product.name_ar,price,quantity,variant:variant?.id,variant_label:variant?.label});
        saveBag();
        shell();
        toast(t('Added to your bag.','أُضيف إلى سلتك.'));
        return;
      }
      case 'bag-quantity': {
        const item=bag.find(line=>bagKey(line)===form.dataset.key);
        if (!item) return;
        const product=await api('products/'+item.id);
        const sku=item.variant ? product.variants?.find(variant=>variant.id===item.variant) : product;
        const quantity=Number(fields.quantity);
        if (product.currency!=='SYP'||!sku||!Number.isSafeInteger(quantity)||quantity<1||quantity>Math.min(sku.stock,20)) throw new Error('product_unavailable');
        Object.assign(item,{quantity,price:sku.price});
        saveBag();
        await render();
        return;
      }
      case 'quote': {
        checkoutQuote=null;
        main.querySelector('[data-form="checkout"]')?.remove();
        const quotedItems=bagPayload();
        const quote=await api('checkout/quote','POST',{items:quotedItems,address:fields});
        const latest=Object.fromEntries(new FormData(form));
        if (JSON.stringify(latest)!==JSON.stringify(fields)||!form.isConnected||JSON.stringify(quotedItems)!==JSON.stringify(bagPayload())) return;
        checkoutAddress=fields;
        checkoutQuote=quote;
        await render();
        return;
      }
      case 'checkout': {
        if (!checkoutQuote) return;
        requestId ||= crypto.randomUUID();
        write('momty-request-id',requestId);
        await api('orders','POST',{id:requestId,items:bagPayload(),address:checkoutAddress,delivery:checkoutQuote.delivery,mode:checkoutQuote.mode});
        bag=[];
        saveBag();
        location.assign(tourPath(withLang('/orders')));
        return;
      }
      case 'pilot-order':
        await api('admin/orders/'+form.dataset.id,'PATCH',{state:fields.state,note:fields.note,restock:fields.restock==='yes'});
        break;
      case 'ship':
        await api('seller/orders/'+form.dataset.id,'PATCH',{state:'shipped',tracking:fields.tracking});
        break;
      case 'variant':
        await api('seller/products/'+form.dataset.id+'/variants'+(form.dataset.variant?'/'+form.dataset.variant:''),
          form.dataset.variant?'PATCH':'POST',{label:fields.label,price:Math.round(Number(fields.price)*100),stock:Number(fields.stock),
          expected_stock:Number(form.dataset.stock),expected_price:Number(form.dataset.price)});
        break;
      case 'register':
        await api('seller/register','POST',{ name:fields.name,description:fields.description });
        location.assign(tourPath(withLang('/seller')));
        return;
      case 'product': {
        if (fields.upload?.size) {
          if (fields.upload.size>150000 || !['image/jpeg','image/png','image/webp'].includes(fields.upload.type)) throw new Error('photo_invalid');
          const bytes=new Uint8Array(await fields.upload.arrayBuffer());
          let binary='';
          for (const byte of bytes) binary+=String.fromCharCode(byte);
          fields.photo='data:'+fields.upload.type+';base64,'+btoa(binary);
        } else {
          fields.photo=fields.photo||fields.old_photo;
        }
        delete fields.upload;
        delete fields.old_photo;
        fields.price = Math.round(Number(fields.price) * 100);
        fields.stock = Number(fields.stock);
        if (form.dataset.id) {
          fields.expected_stock = Number(form.dataset.stock);
          fields.expected_price = Number(form.dataset.price);
        }
        await api('seller/products' + (form.dataset.id ? '/' + form.dataset.id : ''),form.dataset.id ? 'PATCH' : 'POST',fields);
        location.assign(tourPath(tabLink('/seller','listings')));
        return;
      }
      case 'inventory':
        await api('seller/products/'+form.dataset.id,'PATCH',{inventory:true,price:Math.round(Number(fields.price)*100),
          stock:Number(fields.stock),expected_stock:Number(form.dataset.stock),expected_price:Number(form.dataset.price)});
        break;
      case 'shop':
        await api('seller/shop','PATCH',fields);
        me = await api('me');
        break;
      case 'sign':
        await api('seller/agreements/'+form.dataset.id,'PATCH',{name:fields.name,consent:fields.consent==='on'});
        break;
      case 'agreement':
        await api('admin/agreements','POST',fields);
        break;
      case 'reject':
        await api('admin/products/'+form.dataset.id,'PATCH',{state:'reject',note:fields.note,revision:Number(form.dataset.revision)});
        break;
      case 'category': {
        const slug = form.dataset.slug;
        await api('admin/categories'+(slug ? '/'+encodeURIComponent(slug) : ''),slug ? 'PATCH' : 'POST',{
          ...fields,sort_order:Number(fields.sort_order),active:fields.active==='on',in_navigation:fields.in_navigation==='on'
        });
        categories = await api('categories');
        break;
      }
      case 'commission':
        await api('admin/commission','PATCH',{bps:Math.round(Number(fields.rate)*100)});
        break;
      case 'password-signup':
      case 'password-login':
      case 'password-recover':
      case 'password-reset': {
        const kind=form.dataset.form.slice('password-'.length);
        if(fields.confirm!==undefined && fields.confirm!==fields.password){toast(t('Passwords do not match.','كلمتا المرور غير متطابقتين.'));return;}
        const token=kind==='reset'?new URLSearchParams(location.hash.slice(1)).get('access_token'):undefined;
        const result=await api('auth/password/'+kind,'POST',{email:fields.email,password:fields.password,next:form.dataset.next,token});
        if(kind==='login'){location.replace(result.next);return;}
        if(kind==='reset'){history.replaceState(null,'','/login');location.replace('/login');return;}
        const message=kind==='signup'?t('Check your inbox to confirm your address. Then return to Momty and sign in with your password.','تحقّق من بريدك لتأكيد عنوانك ثم عد إلى مومتي وسجّل الدخول بكلمة المرور.'):t('If your account exists, check your inbox for recovery instructions.','إذا كان حسابك موجودًا، تحقّق من بريدك لتعليمات الاستعادة.');
        form.replaceWith(Object.assign(document.createElement('p'),{className:'notice',textContent:message}));return;
      }
      case 'email-auth':
        await api('auth/email','POST',{email:fields.email,next:form.dataset.next});
        form.replaceWith(Object.assign(document.createElement('p'),{textContent:t('Check your inbox for your Momty sign-in link.','تحقّق من بريدك الإلكتروني للحصول على رابط الدخول إلى مومتي.')}));
        return;
      case 'verify-auth': {
        const result = await api('auth/verify','POST',{token:form.dataset.token});
        location.replace(result.next);
        return;
      }
    }
    await render();
    toast(t('Saved.','تم الحفظ.'));
  });
});

document.addEventListener('click', event => {
  const draft=event.target.closest('[data-draft]');
  if (draft) {
    const form=draft.closest('form');
    const fields=Object.fromEntries(new FormData(form));
    const message=form.querySelector('[data-draft-status]');
    if (!fields.name_en.trim()||!fields.name_ar.trim()) {
      message.textContent=t('Add both product names first.','أدخل اسم المنتج باللغتين أولًا.');
      return;
    }
    const generated=listingDraft(fields.name_en.trim(),fields.name_ar.trim(),fields.category,fields);
    if (!fields.description_en.trim()) form.elements.description_en.value=generated.en;
    if (!fields.description_ar.trim()) form.elements.description_ar.value=generated.ar;
    message.textContent=t('Empty descriptions were drafted from your facts. Review and edit before saving.','تمت تعبئة الأوصاف الفارغة من بياناتك. راجعها وعدّلها قبل الحفظ.');
    return;
  }
  const control = event.target.closest('[data-action],[data-remove],[data-favorite],[data-logout],#refresh-bag');
  if (!control) return;
  update(control, async () => {
    if (control.hasAttribute('data-logout')) {
      if(tour){location.assign('/tour');return;}
      const result = await api('auth/logout','POST',{});
      const next = route === '/admin' ? withLang('/admin') : withLang('/');
      location.assign(result.legacy ? signout(next) : next);
    } else if (control.dataset.favorite) {
      await api('favorites/'+control.dataset.favorite,'PATCH',{saved:control.dataset.saved!=='true'});
      await render();
    } else if (control.dataset.action) {
      await api(control.dataset.action,'PATCH',{state:control.dataset.state,action:control.dataset.state,revision:Number(control.dataset.revision) || undefined});
      await render();
      toast(t('Updated.','تم التحديث.'));
    } else if (control.dataset.remove) {
      bag = bag.filter(item => bagKey(item) !== control.dataset.remove);
      saveBag();
      await render();
    } else {
      const products = await Promise.all(bag.map(async item => {
        try { return await api('products/' + item.id); }
        catch (error) { if (error.message !== 'not_found') throw error; return null; }
      }));
      bag = bag.flatMap((item,index) => {
        const product = products[index];
        const entry=item.variant?product?.variants.find(variant=>variant.id===item.variant):product;
        return product?.currency==='SYP'&&entry?.stock ? [{...item,price:entry.price,quantity:Math.min(item.quantity,entry.stock)}] : [];
      });
      saveBag();
      await render();
      toast(t('Bag updated.','تم تحديث السلة.'));
    }
  });
});

async function start() {
  shell();
  main.innerHTML = `<p class="notice">${t('Loading…','جارٍ التحميل…')}</p>`;
  try {
    const tasks = [
      api('me').then(value => { me = value; }).catch(() => {}),
      api('categories').then(value => { categories = value; }).catch(() => {})
    ];
    if (route === '/' || route === '/shop') tasks.push(loadCatalog().catch(() => {
      throw new Error('catalog_unavailable');
    }));
    await Promise.all(tasks);
    await render();
    if (location.hash === '#search') $('#search input[type=search]')?.focus();
    if (location.hash === '#product-editor') $('#product-editor')?.scrollIntoView();
  } catch (error) {
    main.removeAttribute('aria-busy');
    const recovery = error.message === 'catalog_unavailable'
      ? button(t('Try again','حاول مجددًا'), pageUrl.pathname + pageUrl.search, true)
      : button(t('Return to the shop','العودة إلى المتجر'),'/shop');
    main.innerHTML = workspace(t('Momty','مومتي'), errorText(error.message), recovery);
  }
}
start();

const $ = selector => document.querySelector(selector);
const main = $('#main');
const pageUrl = new URL(location.href);
const route = pageUrl.pathname.replace(/\/$/, '') || '/';
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Browser storage can be disabled. */ }
};
const lang = pageUrl.searchParams.get('lang') === 'ar' || (!pageUrl.searchParams.has('lang') && read('momty-lang', 'en') === 'ar') ? 'ar' : 'en';
write('momty-lang', lang);
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
const t = (en, ar) => lang === 'ar' ? ar : en;
const localized = (item, field = 'name') => html(item[field + '_' + lang]);
const money = price => new Intl.NumberFormat(t('en-TR', 'ar'), { style: 'currency', currency: 'TRY' }).format(price / 100);
const categoryNames = { newborn: ['Newborn','حديثو الولادة'], feeding: ['Feeding','الإطعام'], bath: ['Bath time','وقت الاستحمام'] };
const category = key => categoryNames[key] ? t(...categoryNames[key]) : '';
const states = {
  pending: ['Pending approval','بانتظار الموافقة'], approved: ['Approved','معتمد'], suspended: ['Suspended','موقوف'],
  draft: ['Draft','مسودة'], active: ['Published','منشور'], hidden: ['Hidden by Momty','مخفي من مومتي'],
  requested: ['Requested','قيد المراجعة'], accepted: ['Accepted','مقبول'], completed: ['Completed','مكتمل'], declined: ['Declined','مرفوض']
};
const status = value => '<span class="status">' + (states[value] ? t(...states[value]) : '') + '</span>';
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ({
  bag: '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  newborn: '<path d="M17 11c0 4-5 7.5-5 7.5S7 15 7 11a2.7 2.7 0 0 1 5-1 2.7 2.7 0 0 1 5 1Z"/><circle cx="12" cy="12" r="9"/>',
  feeding: '<path d="M5 3v5a3 3 0 0 0 6 0V3M8 3v17m10-17c-2 3-3 5-3 8h4m0-8v17"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm4 7-1 2m11-2 1 2M6 12V6a3 3 0 0 1 6 0"/>'
})[name] + '</svg>';
const brand = '<a class="brand" href="/" aria-label="Momty"><img src="/assets/mark.png" alt=""><img src="/assets/word.png" alt="Momty"></a>';
const sample = [
  {
    id: 'cotton-muslin-swaddle', category: 'newborn', photo: '/assets/swaddle.webp', supplier: '1005007010647074',
    name_en: 'Cotton Muslin Swaddle', name_ar: 'لفافة موسلين قطنية',
    description_en: 'A printed cotton muslin receiving blanket. Check the supplier listing for available prints and sizes.',
    description_ar: 'لفافة أطفال من الموسلين القطني المطبوع. يمكنك الاطلاع على النقشات والمقاسات لدى المورّد.',
    note_en: 'AliExpress showed this item as unavailable in Türkiye when checked.',
    note_ar: 'عند التحقق، عرض AliExpress هذا المنتج على أنه غير متاح في تركيا.'
  },
  {
    id: 'silicone-first-meals-set', category: 'feeding', photo: '/assets/feeding.webp', supplier: '1005009595348306',
    name_en: 'Silicone First Meals Set', name_ar: 'طقم سيليكون للوجبات الأولى',
    description_en: 'A four-piece silicone feeding set with a suction plate, bowl, spoon and fork. See the supplier for colors and care instructions.',
    description_ar: 'طقم إطعام سيليكون من أربع قطع، يضم طبقًا بقاعدة شفط ووعاءً وملعقة وشوكة. راجع صفحة المورّد للألوان وتعليمات العناية.'
  },
  {
    id: 'cotton-hooded-bath-towel', category: 'bath', photo: '/assets/towel.webp', supplier: '1005009137205159',
    name_en: 'Cotton Hooded Bath Towel', name_ar: 'منشفة حمّام قطنية بقلنسوة',
    description_en: 'A cotton gauze towel with a hood for wrapping up after bath time. Check the supplier listing for prints and dimensions.',
    description_ar: 'منشفة من الشاش القطني بقلنسوة للفّ طفلك بعد الاستحمام. تتوفر تفاصيل المقاسات والنقشات على صفحة المورّد.'
  },
  {
    id: 'everyday-cotton-bib', category: 'feeding', photo: '/assets/bib.webp', supplier: '1005007011410888',
    name_en: 'Everyday Cotton Bib', name_ar: 'مريلة قطنية للاستخدام اليومي',
    description_en: 'A single solid-color cotton bib for everyday use. Check the supplier listing for color and fastening options.',
    description_ar: 'مريلة قطنية بلون موحّد للاستخدام اليومي. راجع صفحة المورّد لمعرفة الألوان وخيارات الإغلاق.'
  }
];

let me = { signedIn: false };
let bag = read('momty-market-bag', []);
if (!Array.isArray(bag)) bag = [];
let toastTimer;
let catalog = [];
const signin = () => '/signin-with-chatgpt?return_to=' + encodeURIComponent(location.pathname + location.search);
const signout = () => '/signout-with-chatgpt?return_to=' + encodeURIComponent('/?lang=' + lang);
const button = (label, path, primary = false, extra = '') => `<a class="btn ${primary ? 'primary' : ''}" href="${html(path)}" ${extra}>${label}</a>`;
const productPath = product => '/product/' + encodeURIComponent(product.id);

function errorText(code) {
  const messages = {
    sign_in_required: ['Sign in to continue.', 'سجّل الدخول للمتابعة.'],
    invalid_fields: ['Check the fields and try again.', 'تحقّق من الحقول وحاول مجددًا.'],
    store_exists: ['Your seller account already exists.', 'لديك حساب بائع بالفعل.'],
    store_approval_required: ['Your store needs Momty approval.', 'يحتاج متجرك إلى موافقة مومتي.'],
    product_unavailable: ['A price or availability changed. Refresh your bag and review the items.', 'تغيّر السعر أو التوفّر. حدّث سلتك وراجع المنتجات.'],
    listing_changed: ['This listing or its stock changed. Reload before saving again.', 'تغيّر هذا المنتج أو مخزونه. أعد تحميل الصفحة قبل الحفظ.'],
    order_changed: ['The order already changed. Refresh to check its status.', 'تغيّرت حالة الطلب بالفعل. حدّث الصفحة لمراجعتها.'],
    forbidden: ['You do not have access to this action.', 'ليست لديك صلاحية لهذا الإجراء.'],
    not_found: ['This item is unavailable.', 'هذا العنصر غير متاح.']
  };
  return t(...(messages[code] || ['Something went wrong. Please try again.', 'حدث خطأ. يُرجى المحاولة مجددًا.']));
}

async function api(path, method = 'GET', data) {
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

function shell() {
  const languageUrl = new URL(location.href);
  languageUrl.searchParams.set('lang', t('ar', 'en'));
  $('.skip').textContent = t('Skip to content','انتقل إلى المحتوى');
  $('#top').textContent = t('Baby essentials for the moments that matter','مستلزمات طفلك لكل لحظة تهمّك');
  $('#header').innerHTML = `${brand}<nav class="nav" aria-label="${t('Shop categories','أقسام التسوّق')}">
    <a href="/shop">${t('Shop all','تسوّق الكل')}</a>
    ${Object.keys(categoryNames).map(key => `<a href="/shop?category=${key}">${category(key)}</a>`).join('')}
  </nav><div class="tools">
    <a class="plain" href="${html(languageUrl.pathname + languageUrl.search)}" lang="${t('ar','en')}">${t('العربية','English')}</a>
    <a class="icon-btn" href="/shop#search" aria-label="${t('Search','بحث')}">${icon('search')}</a>
    <a class="icon-btn" href="/bag" aria-label="${t('Shopping bag','سلة التسوق')}">${icon('bag')}<span class="count">${bag.reduce((total,item) => total + item.quantity, 0)}</span></a>
  </div>`;
  $('#footer').innerHTML = `${brand}<nav class="nav" aria-label="${t('Marketplace links','روابط السوق')}">
    <a href="/seller">${t('Sell on Momty','بع على مومتي')}</a>
    <a href="/orders">${t('My orders','طلباتي')}</a>
    ${me.admin ? `<a href="/admin">${t('Momty admin','إدارة مومتي')}</a>` : ''}
    ${me.signedIn ? `<a target="_top" href="${signout()}">${t('Sign out','تسجيل الخروج')}</a>` : ''}
  </nav>`;
}

const categoryOptions = (selected, all = false) => (all ? '<option value="">' + t('All categories','كل الأقسام') + '</option>' : '') + Object.keys(categoryNames)
  .map(key => `<option value="${key}" ${selected === key ? 'selected' : ''}>${category(key)}</option>`).join('');
const priceLabel = product => product.supplier ? t('View supplier price','عرض سعر المورّد') : money(product.price);
const empty = text => `<p class="empty">${text}</p>`;
function cards(products) {
  if (!products.length) return empty(t('No matching products. Try a different search or category.','لا توجد منتجات مطابقة. جرّب بحثًا أو قسمًا آخر.'));
  return '<div class="grid">' + products.map(product => `<a class="card" href="${productPath(product)}">
    <img src="${html(product.photo)}" alt="${localized(product)}" loading="lazy">
    <span class="meta">${category(product.category)} · ${product.supplier ? 'AliExpress' : html(product.seller)}</span>
    <h3>${localized(product)}</h3><strong>${priceLabel(product)}</strong></a>`).join('') + '</div>';
}

async function loadCatalog() {
  try { catalog = [...await api('products'), ...sample]; }
  catch { catalog = sample; }
}

function home() {
  return `<section class="hero"><div class="hero-copy"><div class="eyebrow">${t('The Momty baby shop','متجر مومتي للأطفال')}</div>
    <h1>${t('Little things.','أشياء صغيرة.') }<br><em>${t('Big love.','حبّ كبير.')}</em></h1>
    <p>${t('Soft layers, first-meal favorites and bath-time essentials for the little moments you’ll remember.','لفافات ناعمة، وأدوات للوجبات الأولى، ومستلزمات للاستحمام. تفاصيل صغيرة ترافق ذكرياتكم الكبيرة.')}</p>
    ${button(t('Shop baby essentials','تسوّق مستلزمات الأطفال'), '/shop', true)}</div>
    <div class="hero-media"><img src="/assets/hero.webp" alt="${t('A mother holding her smiling baby','أم تحمل طفلها المبتسم')}" fetchpriority="high"></div>
  </section><nav class="categories" aria-label="${t('Shop by category','تسوّق حسب القسم')}">
    ${Object.keys(categoryNames).map(key => `<a class="category" href="/shop?category=${key}">${icon(key)}${category(key)}</a>`).join('')}
  </nav><section class="section">
    <div class="heading-row"><div><div class="eyebrow">${t('The everyday edit','مختارات لكل يوم')}</div>
    <h2>${t('Baby essentials','مستلزمات الأطفال')}</h2></div>${button(t('View all','عرض الكل'),'/shop')}</div>
    ${cards(catalog.slice(0, 8))}</section>`;
}

function shop() {
  const selected = pageUrl.searchParams.get('category') || '';
  const q = (pageUrl.searchParams.get('q') || '').trim().slice(0,100);
  const matches = catalog.filter(item => (!selected || selected === item.category) &&
    [item.name_en, item.name_ar, item.seller, category(item.category)].join(' ').toLowerCase().includes(q.toLowerCase()));
  return `<section class="section"><div class="heading-row"><h2>${t('Shop baby essentials','تسوّق مستلزمات الأطفال')}</h2></div>
    <form class="filter" action="/shop" method="get" id="search">
      <input type="hidden" name="lang" value="${lang}">
      <input type="search" name="q" value="${html(q)}" maxlength="100" placeholder="${t('Search baby essentials','ابحث عن مستلزمات الأطفال')}" aria-label="${t('Search products','ابحث عن المنتجات')}">
      <select name="category" aria-label="${t('Category','القسم')}">${categoryOptions(selected,true)}</select>
      <button class="btn primary">${t('Search','بحث')}</button>
    </form>${cards(matches)}</section>`;
}

function details(product) {
  const supplier = product.supplier && 'https://www.aliexpress.com/item/' + product.supplier + '.html';
  return `<div class="crumb"><a href="/shop">${t('Shop','المتجر')}</a><span>/</span><a href="/shop?category=${product.category}">${category(product.category)}</a></div>
    <article class="detail"><div class="detail-visual"><img src="${html(product.photo)}" alt="${localized(product)}"></div>
    <div class="detail-copy"><div class="eyebrow">${category(product.category)}</div><h1>${localized(product)}</h1>
    <p class="description">${localized(product,'description')}</p>
    <p class="price">${priceLabel(product)}</p>
    ${supplier ? button(t('View on AliExpress','عرض على AliExpress'),supplier,true,'target="_blank" rel="noopener noreferrer"') :
      product.stock ? `<form class="actions" data-form="bag-add">
        <label for="qty">${t('Quantity','الكمية')}</label><input id="qty" type="number" name="quantity" min="1" max="${Math.min(product.stock,20)}" value="1" required>
        <button class="btn primary">${t('Add to bag','أضف إلى السلة')}</button></form>`
        : `<p class="notice">${t('Out of stock','نفدت الكمية')}</p>`}
    ${product.note_en ? `<p class="notice">${localized(product,'note')}</p>` : ''}
    <div class="trust"><div>${icon('bag')}<span>${supplier ? t('Price and shipping are set by AliExpress.','يحدّد AliExpress السعر وخيارات الشحن.') :
      t('Sold by','البائع') + ' <b>' + html(product.seller) + '</b>'}</span></div>
    ${supplier ? '' : `<div>${t('Request this item through Momty. The seller confirms fulfilment.','اطلب المنتج عبر مومتي، ويؤكّد البائع إمكانية تجهيز الطلب.')}</div>`}
    </div></div></article>`;
}

function workspace(title, copy, content) {
  return `<section class="workspace"><h1>${title}</h1><p class="muted">${copy}</p>${content}</section>`;
}

const signInPanel = () => button(t('Continue with ChatGPT','المتابعة عبر ChatGPT'), signin(), true, 'target="_top"');
const action = (label, route, state) => `<button type="button" class="btn small" data-action="${html(route)}" data-state="${state}">${label}</button>`;
const orderLabel = item => localized(item) + ' × ' + item.quantity;
const list = items => items.length ? '<ul class="items">' + items.join('') + '</ul>' : empty(t('Nothing here yet.','لا توجد بيانات بعد.'));

function orderRows(orders, mode) {
  return list(orders.map(item => {
    const path = 'seller/orders/' + item.id;
    const controls = mode === 'seller' ? [
      item.state === 'requested' ? action(t('Accept','قبول'),path,'accepted') : '',
      item.state === 'accepted' ? action(t('Complete','إكمال'),path,'completed') : '',
      ['requested','accepted'].includes(item.state) ? action(t('Decline','رفض'),path,'declined') : ''
    ].join('') : '';
    return `<li><div><strong>${orderLabel(item)}</strong><small>${money(item.unit_price * item.quantity)} · ${html(item.buyer_email || item.seller || '')}</small>
      <small>${html(item.order_id.slice(0,8))} · ${html(item.created_at)}</small></div><div class="actions">${status(item.state)}${controls}</div></li>`;
  }));
}

function bagPage() {
  const total = bag.reduce((sum,item) => sum + item.price * item.quantity, 0);
  const lines = list(bag.map(item => `<li><div><strong><a class="link" href="${productPath(item)}">${orderLabel(item)}</a></strong>
    <small>${money(item.price * item.quantity)}</small></div><button class="btn small" data-remove="${html(item.id)}">${t('Remove','إزالة')}</button></li>`));
  const checkout = me.signedIn ? `<form class="actions" data-form="checkout"><button class="btn primary">${t('Submit order request','إرسال طلب الشراء')}</button>
      <button type="button" class="btn" id="refresh-bag">${t('Refresh prices and stock','تحديث الأسعار والمخزون')}</button></form>` : signInPanel();
  return workspace(t('Your bag','سلتك'),t('Review items from Momty sellers.','راجع المنتجات من بائعي مومتي.'),
    '<div class="panel">' + lines + (bag.length
      ? `<p class="price"><b>${t('Item total','إجمالي المنتجات')} · ${money(total)}</b></p>
        <p class="notice">${t('Submitting a request reserves stock and shares your account email with the seller so they can arrange fulfilment. Payment and shipping are arranged separately.','يؤدي إرسال الطلب إلى حجز المخزون ومشاركة بريد حسابك مع البائع لترتيب تجهيز الطلب. يُرتّب الدفع والشحن بشكل منفصل.')}</p>${checkout}`
      : button(t('Browse products','تصفّح المنتجات'),'/shop',true)) + '</div>');
}

function productForm(item) {
  const field = (key, label, max, long = false) => `<label>${label}${long
    ? `<textarea name="${key}" required minlength="10" maxlength="${max}">${html(item?.[key])}</textarea>`
    : `<input name="${key}" required minlength="2" maxlength="${max}" value="${html(item?.[key])}">`}</label>`;
  return `<div class="panel" id="product-editor"><h3>${item ? t('Edit listing','تعديل المنتج') : t('Create a listing','إنشاء منتج')}</h3>
    <form data-form="product" ${item ? `data-id="${item.id}" data-stock="${item.stock}"` : ''}>
    <div class="fields">
      ${field('name_en',t('Product name in English','اسم المنتج بالإنجليزية'),120)}
      ${field('name_ar',t('Product name in Arabic','اسم المنتج بالعربية'),120)}
      ${field('description_en',t('Description in English','الوصف بالإنجليزية'),2400,true)}
      ${field('description_ar',t('Description in Arabic','الوصف بالعربية'),2400,true)}
      <label>${t('Category','القسم')}<select name="category">${categoryOptions(item?.category)}</select></label>
      <label>${t('Photo URL (HTTPS)','رابط الصورة (HTTPS)')}<input name="photo" type="url" maxlength="900" required value="${html(item?.photo)}"></label>
      <label>${t('Price in TRY','السعر بالليرة التركية')}<input name="price" type="number" min=".01" max="100000" step=".01" required value="${item ? item.price / 100 : ''}"></label>
      <label>${t('Stock on hand','الكمية المتوفرة')}<input name="stock" type="number" min="0" max="100000" required value="${item ? item.stock : ''}"></label>
    </div><button class="btn primary">${t('Save listing','حفظ المنتج')}</button>
    ${item ? button(t('Cancel editing','إلغاء التعديل'),'/seller') : ''}</form></div>`;
}

async function sellerPage() {
  const title = t('Seller center','مركز البائعين');
  if (!me.signedIn) return workspace(title,t('Sign in to apply for a store and manage your baby essentials business.','سجّل الدخول للتقدّم بطلب فتح متجر وإدارة نشاطك.'),signInPanel());
  if (!me.seller) return workspace(title,t('Create your seller account. Momty reviews each store before it can publish products.','أنشئ حساب البائع. تراجع مومتي كل متجر قبل أن يتمكّن من نشر منتجاته.'),
    `<div class="panel"><h3>${t('Open a store','افتح متجرًا')}</h3><form data-form="register">
    <label class="field">${t('Store name','اسم المتجر')}<input name="name" minlength="2" maxlength="100" required></label>
    <button class="btn primary">${t('Submit application','أرسل الطلب')}</button></form></div>`);
  if (me.seller.state !== 'approved') return workspace(title,html(me.seller.name),'<div class="panel">' + status(me.seller.state) +
    '<p class="notice">' + t('Your store needs Momty approval to publish products and manage orders.','يحتاج متجرك إلى موافقة مومتي لنشر المنتجات وإدارة الطلبات.') + '</p></div>');
  const { products, orders } = await api('seller/dashboard');
  const edit = products.find(item => item.id === pageUrl.searchParams.get('edit') && item.state !== 'hidden');
  const metrics = [
    [products.length,t('Listings','المنتجات')],
    [products.filter(item => item.state === 'active').length,t('Published','المنشورة')],
    [orders.filter(item => item.state === 'requested').length,t('New requests','طلبات جديدة')]
  ].map(([count,label]) => `<div class="metric"><strong>${count}</strong>${label}</div>`).join('');
  const listings = products.map(item => {
    const path = 'seller/products/' + item.id;
    return `<li><div><strong>${localized(item)}</strong><small>${money(item.price)} · ${item.stock} ${t('in stock','في المخزون')}</small></div>
      <div class="actions">${status(item.state)}${item.state === 'hidden' ? '' :
        button(t('Edit','تعديل'),'/seller?edit=' + item.id + '#product-editor') +
        (item.state === 'active' ? action(t('Unpublish','إلغاء النشر'),path,'draft') : action(t('Publish','انشر'),path,'active'))}</div></li>`;
  });
  return workspace(title,html(me.seller.name),`<div class="metrics">${metrics}</div>${productForm(edit)}
    <div class="panel"><h3>${t('Your listings','منتجاتك')}</h3>${list(listings)}</div>
    <div class="panel"><h3>${t('Incoming orders','الطلبات الواردة')}</h3>${orderRows(orders,'seller')}</div>`);
}

async function adminPage() {
  const title = t('Momty admin','إدارة مومتي');
  if (!me.signedIn) return workspace(title,t('Sign in with the Momty admin account.','سجّل الدخول بحساب إدارة مومتي.'),signInPanel());
  if (!me.admin) return workspace(title,errorText('forbidden'),'');
  const { sellers, products, orders } = await api('admin');
  return workspace(title,t('Manage sellers, listings and order requests.','أدر المتاجر والمنتجات وطلبات الشراء.'),`
    <div class="panel"><h3>${t('Seller applications and stores','طلبات البائعين والمتاجر')}</h3>${list(sellers.map(seller => {
      const path = 'admin/sellers/' + encodeURIComponent(seller.id);
      return `<li><div><strong>${html(seller.name)}</strong><small>${html(seller.email)}</small></div><div class="actions">${status(seller.state)}
      ${seller.state === 'approved' ? action(t('Suspend','إيقاف'),path,'suspended') :
        action(t('Approve','موافقة'),path,'approved') + (seller.state === 'pending' ? action(t('Suspend','إيقاف'),path,'suspended') : '')}</div></li>`;
    }))}</div>
    <div class="panel"><h3>${t('Listing moderation','مراجعة المنتجات')}</h3>${list(products.map(item => {
      const path = 'admin/products/' + item.id;
      return `<li><div><strong>${localized(item)}</strong><small>${html(item.seller)}</small></div><div class="actions">${status(item.state)}
        ${item.state === 'hidden' ? action(t('Restore to draft','إعادة إلى المسودة'),path,'draft') : action(t('Hide','إخفاء'),path,'hidden')}</div></li>`;
    }))}</div>
    <div class="panel"><h3>${t('Marketplace orders','طلبات السوق')}</h3>${orderRows(orders,'admin')}</div>`);
}

async function myOrders() {
  return workspace(t('My orders','طلباتي'),t('Track your requests and seller confirmations.','تابع طلباتك وتأكيدات البائعين.'),
    me.signedIn ? `<div class="panel">${orderRows(await api('orders'),'buyer')}</div>` : signInPanel());
}

let currentProduct;
async function render() {
  shell();
  let content;
  if (route === '/') content = home();
  else if (route === '/shop') content = shop();
  else if (route === '/bag') content = bagPage();
  else if (route === '/seller') content = await sellerPage();
  else if (route === '/admin') content = await adminPage();
  else if (route === '/orders') content = await myOrders();
  else if (route.startsWith('/product/')) {
    const id = route.split('/')[2];
    currentProduct = sample.find(item => item.id === id);
    if (!currentProduct) {
      try { currentProduct = await api('products/' + id); }
      catch (error) { if (error.message !== 'not_found') throw error; }
    }
    if (currentProduct) {
      content = details(currentProduct);
      document.title = currentProduct['name_' + lang] + ' | Momty';
    }
  }
  main.innerHTML = content || workspace(t('Page unavailable','الصفحة غير متاحة'),'',button(t('Browse products','تصفّح المنتجات'),'/shop'));
  main.setAttribute('aria-busy','false');
}

let requestId = read('momty-request-id', null);
function saveBag() {
  write('momty-market-bag',bag);
  requestId = null;
  write('momty-request-id',null);
}

async function update(control, task) {
  if (control) control.disabled = true;
  try { await task(); }
  catch (error) { toast(errorText(error.message)); }
  finally { if (control) control.disabled = false; }
}

main.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  const control = form.querySelector('button[type=submit],button:not([type])');
  update(control, async () => {
    switch (form.dataset.form) {
      case 'bag-add': {
        const product = currentProduct;
        const quantity = Number(fields.quantity);
        const existing = bag.find(item => item.id === product.id);
        const next = (existing?.quantity || 0) + quantity;
        if (next > Math.min(product.stock,20) || (!existing && bag.length >= 20)) throw new Error('product_unavailable');
        if (existing) Object.assign(existing, { quantity: next, price: product.price });
        else bag.push({ id: product.id, name_en: product.name_en, name_ar: product.name_ar, price: product.price, quantity });
        saveBag();
        shell();
        toast(t('Added to your bag.','أُضيف إلى سلتك.'));
        break;
      }
      case 'checkout': {
        requestId ||= crypto.randomUUID();
        write('momty-request-id',requestId);
        await api('orders','POST',{ id:requestId, items:bag.map(({ id,quantity,price }) => ({ id,quantity,price })) });
        bag = [];
        saveBag();
        location.assign('/orders');
        break;
      }
      case 'register':
        await api('seller/register','POST',{ name:fields.name });
        location.assign('/seller');
        break;
      case 'product':
        fields.price = Math.round(Number(fields.price) * 100);
        fields.stock = Number(fields.stock);
        if (form.dataset.id) fields.expected_stock = Number(form.dataset.stock);
        await api('seller/products' + (form.dataset.id ? '/' + form.dataset.id : ''),form.dataset.id ? 'PATCH' : 'POST',fields);
        location.assign('/seller');
        break;
    }
  });
});

main.addEventListener('click', event => {
  const control = event.target.closest('[data-action],[data-remove],#refresh-bag');
  if (!control) return;
  update(control, async () => {
    if (control.dataset.action) {
      await api(control.dataset.action,'PATCH',{ state:control.dataset.state });
      await render();
      toast(t('Updated.','تم التحديث.'));
    } else if (control.dataset.remove) {
      bag = bag.filter(item => item.id !== control.dataset.remove);
      saveBag();
      await render();
    } else {
      const products = await Promise.all(bag.map(async item => {
        try { return await api('products/' + item.id); }
        catch (error) { if (error.message !== 'not_found') throw error; return null; }
      }));
      bag = bag.flatMap((item,index) => {
        const product = products[index];
        return product?.stock ? [{ ...item, price:product.price, quantity:Math.min(item.quantity,product.stock) }] : [];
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
    const tasks = [api('me').then(value => { me = value; }).catch(() => {})];
    if (route === '/' || route === '/shop') tasks.push(loadCatalog());
    await Promise.all(tasks);
    await render();
    if (location.hash === '#search') $('#search input[type=search]')?.focus();
    if (location.hash === '#product-editor') $('#product-editor')?.scrollIntoView();
  } catch (error) {
    main.removeAttribute('aria-busy');
    main.innerHTML = workspace(t('Momty','مومتي'),errorText(error.message),button(t('Return to the shop','العودة إلى المتجر'),'/'));
  }
}
start();

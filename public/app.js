import { cartEnvironment, cartScope, cartKey, mergeCart } from './cart-scope.js';
import { deliveryUI } from './delivery-ui.js';
import { visibleFeaturedDepartments, addressReturnPath } from './storefront-ux.js';
import { validSchedule, workingWindows, timeLeft } from './deadlines.js';
import { heroSources, heroSizes, MIN_LISTING_PHOTOS, MAX_LISTING_PHOTOS, syria, categoryNames, productDepartments, productCategoryKeys, eventCategories, normalizeSearch, catalogFilters, listingReview, listingDraft, placeholderListing, deliveryZones, deliveryDistrict } from './market.js';
import { attachListingPhotoFeedback, normalizeListingPhoto } from './listing-photos.js';
import { normalizeSellerRate, calculateSellerSyp, sellerRateStatus } from './seller-price-calculator.js';

const $ = selector => document.querySelector(selector);
const main = $('#main');
// Supabase can fall back to the production site root instead of /login.
// Keep recovery credentials in memory only, never in history or outbound links.
const callback = new URLSearchParams(location.hash.slice(1));
const callbackType = callback.get('type');
const callbackFailed = callback.has('error') || callback.has('error_code');
const callbackSuccess = ['signup','recovery'].includes(callbackType) && callback.has('access_token') && !callbackFailed;
const recoveryToken = callbackSuccess && callbackType==='recovery' ? callback.get('access_token') : null;
const productionAlias = location.hostname==='momtyai-platform-momtyai3-5302.vercel.app';
const loginOrigin = productionAlias ? 'https://momtyai-platform.vercel.app' : '';
if (callbackSuccess || callbackFailed) {
  history.replaceState(null,'','/login');
  if (productionAlias && !recoveryToken) location.replace(loginOrigin+'/login?notice='+(callbackFailed?'expired':'confirmed'));
}
const pageUrl = new URL(location.href);
const publicDemos = document.querySelector('meta[name="momty-demos"]')?.content==='true';
const hostedPilot=document.querySelector('meta[name="momty-pilot"]')?.content==='true';
const deliveryDemo=!hostedPilot && pageUrl.searchParams.get('delivery-demo')==='1';
// Keep fixture code off the normal shopping path.
const {demoProducts,demoShops}=publicDemos ? await import('./demo-catalog.js') : {};
const {createTour,tourRoles}=publicDemos && pageUrl.searchParams.has('tour') ? await import('./tour.js') : {tourRoles:[]};
const {deliveryDemoApi,deliveryDemoProducts}=deliveryDemo ? await import('./delivery-demo.js') : {};
const tour = !deliveryDemo && publicDemos && tourRoles.includes(pageUrl.searchParams.get('tour')) ? pageUrl.searchParams.get('tour') : '';
const tourApi = tour ? createTour(tour, sessionStorage) : null;
const tourPath = path => {
  if ((!tour&&!deliveryDemo) || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/api/') || path==='/tour') return path;
  const url = new URL(path,location.origin);
  if (deliveryDemo) url.searchParams.set('delivery-demo','1');
  else url.searchParams.set('tour',tour);
  return url.pathname+url.search+url.hash;
};
const route = pageUrl.pathname.replace(/\/$/, '') || '/';
const eventServicesEnabled = document.querySelector('meta[name="momty-event-services"]')?.content==='true';
const eventKey = route.startsWith('/services/') ? route.slice('/services/'.length) : '';
const isEventPage = eventServicesEnabled && !tour && !deliveryDemo && (route==='/services'||Object.hasOwn(eventCategories,eventKey));
const ownTab=route==='/admin'&&!tour&&!deliveryDemo&&/^own-(listings|inventory|orders|new|finance|bundles)$/.test(pageUrl.searchParams.get('tab')||'');
const authPage = route === '/login' || route === '/signup';
const requestedDestination = pageUrl.searchParams.get('next') || '';
const authDestination = /^\/(shop|account|favorites|orders|notifications|bag|seller(?:\/(?:signup|notifications))?|admin(?:\/notifications)?|product\/[a-f0-9-]+)(?:\?lang=(?:en|ar))?$/.test(requestedDestination) ? requestedDestination : '';
const workspaceRoute = (authPage ? authDestination : route).split('?')[0];
const workspacePath = ['/admin','/admin/notifications'].includes(workspaceRoute) ? '/admin'
  : ['/seller','/seller/signup','/seller/notifications'].includes(workspaceRoute) ? '/seller' : '';
const notificationArea = workspacePath.slice(1) || 'buyer';
const notificationPath = workspacePath + '/notifications';
const notificationRoute = route === notificationPath;
const notificationApi = 'notifications?workspace=' + notificationArea;
const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const read = (key, fallback) => {
  try { return JSON.parse(((tour||deliveryDemo) ? sessionStorage : localStorage).getItem(deliveryDemo?'delivery-demo-'+key:tour?'tour-'+key:key)) ?? fallback; }
  catch { return fallback; }
};
const write = (key, value) => {
  try { ((tour||deliveryDemo) ? sessionStorage : localStorage).setItem(deliveryDemo?'delivery-demo-'+key:tour?'tour-'+key:key, JSON.stringify(value)); } catch { /* Browser storage can be disabled. */ }
};
const lang = pageUrl.searchParams.get('lang') === 'ar' || (!pageUrl.searchParams.has('lang') && read('momty-lang', 'ar') === 'ar') ? 'ar' : 'en';
write('momty-lang', lang);
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
const t = (en, ar) => lang === 'ar' ? ar : en;
const localized = (item, field = 'name') => html(item[field + '_' + lang]);
const missingProductPhoto = '/assets/mark.png';
const productPhotoSrc = photo => html(photo || missingProductPhoto);
const missingProductPhotoLabel = t('Product photo unavailable','صورة المنتج غير متاحة');
main.addEventListener('error', event => {
  const image = event.target;
  if (!image.matches('img[data-product-photo]') || image.getAttribute('src') === missingProductPhoto) return;
  if (image.alt) image.alt = missingProductPhotoLabel;
  image.src = missingProductPhoto;
}, true);
const money = (price, currency = 'SYP') => new Intl.NumberFormat(t('en-TR', 'ar'), { style: 'currency', currency }).format(price / 100);

const category = key => { const active=taxonomyRows?.find(row=>row.key===key);return active?html(t(active.name_en,active.name_ar)):categoryNames[key]?t(...categoryNames[key]):html(key); };
const states = {
  preparing:['Preparing','قيد التجهيز'], shipped:['Dispatched','تم الشحن'], delivered:['Delivered','تم التسليم'],
  delivery_failed:['Delivery failed','تعذّر التسليم'],
  cancelled:['Cancelled','ملغاة'], return_requested:['Return requested','طُلب الإرجاع'],
  return_pickup_scheduled:['Return pickup scheduled','تم تحديد موعد استلام المرتجع'],
  return_pickup_failed:['Return pickup failed','تعذّر استلام المرتجع'],
  return_picked_up:['Return picked up','تم استلام المرتجع'],
  return_in_transit:['Return in transit to seller','المرتجع في طريقه إلى البائع'],
  return_pickup_approved:['Return pickup approved','تمت الموافقة على استلام المرتجع'], return_received:['Return received by seller','وصل المرتجع إلى البائع'], return_approved:['Return approved','تمت الموافقة على الإرجاع'], return_rejected:['Return declined','رُفض الإرجاع'],
  review: ['In review','قيد المراجعة'], rejected: ['Rejected','مرفوض'], pending: ['Pending approval','بانتظار الموافقة'], approved: ['Approved','معتمد'], suspended: ['Suspended','موقوف'],
  resubmitted: ['Resubmitted','أُعيد تقديمه'],
  draft: ['Draft','مسودة'], active: ['Published','منشور'], hidden: ['Hidden by Momty','مخفي من مومتي'],
  requested: ['Awaiting seller confirmation','بانتظار قبول البائع'], accepted: ['Accepted','مقبول'], completed: ['Completed','مكتمل'], declined: ['Declined','مرفوض']
};
const status = value => '<span class="status">' + (states[value] ? t(...states[value]) : '') + '</span>';
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ({
  bag: '<path d="M5 8h14l1 13H4L5 8Z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  account: '<circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  heart: '<path d="M12 20.5 4.2 13a4.8 4.8 0 0 1 6.8-6.8l1 1 1-1a4.8 4.8 0 0 1 6.8 6.8Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  newborn: '<path d="M17 11c0 4-5 7.5-5 7.5S7 15 7 11a2.7 2.7 0 0 1 5-1 2.7 2.7 0 0 1 5 1Z"/><circle cx="12" cy="12" r="9"/>',
  feeding: '<path d="M5 3v5a3 3 0 0 0 6 0V3M8 3v17m10-17c-2 3-3 5-3 8h4m0-8v17"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm4 7-1 2m11-2 1 2M6 12V6a3 3 0 0 1 6 0"/>'
})[name] + '</svg>';
const brand = (href = '/') => `<a class="brand" href="${href}" aria-label="Momty"><img src="/assets/mark.png" alt=""><img src="/assets/word.png" alt="Momty"></a>`;
let me = { signedIn: false };
let authPending = true;
let authUnavailable = false;
let unreadNotifications = 0;
const favoriteIds = new Set();
let reviewData;
let reviewPage = 1;
let bag = tour||deliveryDemo?read('momty-market-bag',deliveryDemo?[{...deliveryDemoProducts[0],quantity:1}]:[]):[];
if (!Array.isArray(bag)) bag = [];
let toastTimer;
let taxonomyRows = tour||deliveryDemo ? productDepartments.flatMap(group=>group.categories.map((key,index)=>({key,department:group.key,name_en:categoryNames[key][0],name_ar:categoryNames[key][1],sort_order:index*10}))) : null;
let taxonomyUnavailable=false;
const activeTaxonomy=()=>taxonomyRows||[];
const activeCategoryKeys=()=>activeTaxonomy().map(row=>row.key);
let catalog = [];
let catalogPending = route==='/' || route==='/shop';
let catalogUnavailable = false;
let initialProductRequest, initialReviewsRequest, initialRecommendationsRequest;
let selectedProductVariantId;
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
    invalid_schedule:['Check opening hours, days off, deadlines and holiday dates.','تحقق من الدوام والعطل والمُهل والتواريخ.'],
    return_transport_changed:['The return changed. Refresh its timeline before saving another update.','تغيّرت حالة المرتجع. حدّث سجلّه قبل حفظ تحديث آخر.'],
    return_reason_required:['Choose who is responsible for the return before approval.','حدّد سبب الإرجاع قبل الموافقة.'],
    basket_minimum:['Check the minimum for each shop before ordering.','راجعي المبلغ المتبقي لكل متجر قبل الطلب.'],
    basket_rule_changed:['The shop minimum changed. Review the new setting.','تغيّر الحد الأدنى للمتجر. راجع الإعداد الجديد.'],
    checkout_paused:['Ordering is paused. Save items for later.','الطلبات متوقفة مؤقتًا. يمكنك حفظ المنتجات لوقت لاحق.'],
    tour_only: ['This action is not simulated in the walkthrough. No live data was submitted.','هذه العملية غير متاحة في الجولة. لم تُرسل بيانات حقيقية.'],
    invalid_credentials:['Incorrect email or password.','البريد الإلكتروني أو كلمة المرور غير صحيحة.'],
    email_not_confirmed:['Verify your email first, then sign in.','أكّد بريدك الإلكتروني أولاً ثم سجّل الدخول.'],
    weak_password:['Use 8–72 characters for your password.','استخدم ٨–٧٢ حرفًا لكلمة المرور.'],
    auth_request_failed:['The request could not be completed. Try again or contact support.','تعذّر إكمال الطلب. حاول مجدداً أو تواصل مع الدعم.'],
    sign_in_required: ['Sign in to continue.', 'سجّل الدخول للمتابعة.'],
    stale_revision: ['This listing has changed. Refresh and review the latest version.', 'تغيّرت الخدمة. حدّث الصفحة وراجع النسخة الأحدث.'],
    invalid_fields: ['Check the fields and try again.', 'تحقّق من الحقول وحاول مجددًا.'],
    store_exists: ['Your seller account already exists.', 'لديك حساب بائع بالفعل.'],
    store_approval_required: ['Your store needs Momty approval.', 'يحتاج متجرك إلى موافقة مومتي.'],
    product_unavailable: ['A price or availability changed. Refresh your bag and review the items.', 'تغيّر السعر أو التوفّر. حدّث سلتك وراجع المنتجات.'],
    listing_changed: ['This listing or its stock changed. Reload before saving again.', 'تغيّر هذا المنتج أو مخزونه. أعد تحميل الصفحة قبل الحفظ.'],
    order_changed: ['The order already changed. Refresh to check its status.', 'تغيّرت حالة الطلب بالفعل. حدّث الصفحة لمراجعتها.'],
    agreement_pending: ['Ask the seller to sign their outstanding agreements first.', 'اطلب من البائع توقيع الاتفاقيات أولًا.'],
    agreement_required: ['A signed Momty seller agreement is required before your shop can operate.','يجب توقيع اتفاقية البائع مع مومتي قبل تشغيل المتجر.'],
    category_unavailable:['Category unavailable. Refresh the categories and try again.','القسم غير متاح. حدّث الأقسام وحاول مجدداً.'],
    category_changed:['Category or request changed. Refresh before trying again.','تغيّر القسم أو الطلب. حدّث الصفحة قبل المحاولة.'],
    category_duplicate:['A category already uses that name or identifier. Map the existing category instead.','يوجد قسم بهذا الاسم أو المعرف. اختر القسم الموجود بدلاً من ذلك.'],
    category_request_first:['Send your category request and wait for approval, or choose an available category.','أرسل طلب القسم وانتظر الموافقة أو اختر قسماً متاحاً.'],
    listing_category_retired:['Choose an active product category before submitting this listing.','اختر قسماً متاحاً قبل إرسال المنتج للمراجعة.'],
    zone_empty:['Keep at least one town in each group.','خلّي بلدة واحدة على الأقل بكل مجموعة.'],
    zone_overlap:['This area already belongs to another zone.','هذه البلدة مشمولة بمنطقة أخرى.'],
    zones_changed:['Rates changed. Reload the page before saving.','تغيّرت الأسعار. حدّث الصفحة قبل الحفظ.'],
    zone_price_required:['Enter a fee for each active zone.','أدخل أجرة لكل منطقة نشطة.'],
    policies_required: ['Read and accept the current terms and privacy notice, then request a fresh order review.','اقرأ الشروط وإشعار الخصوصية الحاليين ووافق عليهما، ثم أعد مراجعة الطلب.'],
    listing_placeholder: ['Enter real product names and descriptions in both languages.','أدخل اسم المنتج ووصفه الفعلي باللغتين.'],
    listing_facts_required: ['Add material, size, care instructions and age range before submitting this listing for approval.','أضف الخامة والمقاس وتعليمات العناية والعمر قبل إرسال المنتج للموافقة.'],
    request_timeout: ['This section took too long to respond. No change was confirmed. Please retry.','استغرق هذا القسم وقتاً طويلاً في الاستجابة. لم يتم تأكيد أي تغيير. حاول مجدداً.'],
    agreement_changed: ['This agreement has already changed. Refresh the page.', 'تغيّرت الاتفاقية. حدّث الصفحة.'],
    too_many_attempts: ['Too many requests. Try again in 15 minutes.', 'طلبات كثيرة. حاول مجددًا بعد ١٥ دقيقة.'],
    invalid_link: ['The link has expired or was already used. Request a new link.', 'انتهت صلاحية الرابط أو استُخدم. اطلب رابطًا جديدًا.'],
    email_unavailable: ['We couldn’t send the email. Try again later.', 'تعذّر إرسال البريد الإلكتروني. حاول لاحقًا.'],
    auth_unavailable: ['This sign-in method is currently unavailable.', 'طريقة تسجيل الدخول غير متاحة حاليًا.'],
    outside_delivery_area: ['Delivery is unavailable for this address.', 'التوصيل غير متاح لهذا العنوان.'],
    checkout_conflict: ['An order already exists for this attempt. Check My orders before starting another checkout.', 'يوجد طلب لهذه المحاولة. راجع طلباتك قبل البدء بطلب جديد.'],
    pickup_activation_required:['Record Joud’s confirmation that this exact pickup address is active first.','سجّل أولاً تأكيد جود بتفعيل عنوان الاستلام المحدد.'],
    pickup_address_unverified:['The shop needs an exact supported pickup district and address. Correct the shop details first.','يحتاج المتجر إلى منطقة وعنوان استلام محددين ومدعومين. صحّح بيانات المتجر أولاً.'],
    delivery_account_changed:['The shop delivery account changed. Refresh and review before continuing.','تغيّر حساب توصيل المتجر. حدّث الصفحة وراجعه.'],
    delivery_account_duplicate:['This Joud sender ID is already assigned to another shop.','معرّف المرسل في جود مرتبط بمتجر آخر.'],
    delivery_account_ineligible:['Approve the shop and sign all its active agreements first.','اعتمد المتجر ووقّع اتفاقياته السارية أولاً.'],
    collection_separate:['Record delivery first, then confirm cash separately.','سجّل التسليم أولاً، ثم أكّد التحصيل بشكل منفصل.'],
    collection_unavailable:['Cash confirmation is not available for this shipment or amount.','تأكيد التحصيل غير متاح لهذه الشحنة أو المبلغ.'],
    collection_conflict:['Cash evidence was already recorded. Review it; it cannot be overwritten.','تم تسجيل دليل التحصيل مسبقاً. راجعه؛ لا يمكن الكتابة فوقه.'],
    shipment_changed:['The shipment changed. Reload its status and try again.','تغيّرت حالة الشحنة. حدّث الصفحة وراجع حالتها.'],
    carrier_remittance_outside_collection:['Enter an amount within the unremitted collection for this delivered shipment.','أدخل مبلغًا ضمن المتبقي من تحصيل هذه الشحنة المسلّمة.'],
    remittance_reference_conflict:['This receipt reference already has a different amount for this shipment.','مرجع الإيصال هذا مسجّل بمبلغ مختلف لهذه الشحنة.'],
    carrier_receipt_required:['Register the actual carrier receipt before allocating it.','سجّل إيصال شركة التوصيل الفعلي قبل تخصيصه للشحنات.'],
    carrier_receipt_exhausted:['This allocation exceeds the unallocated carrier receipt balance.','يتجاوز التخصيص الرصيد المتبقي من الإيصال.'],
    carrier_receipt_conflict:['This receipt already has a different confirmed total or date.','تم تسجيل الإيصال سابقاً بمجموع أو تاريخ مختلف.'],
    carrier_receipt_legacy_reference:['This reference has historical allocations. Finance must reconcile them separately before using it again.','لهذا المرجع تخصيصات قديمة. يجب على المالية مطابقتها بشكل منفصل قبل إعادة استخدامه.'],
    payout_outside_remittance:['The allocated payout exceeds confirmed remittance for this delivered shipment.','يتجاوز المبلغ المخصّص للدفع التحويل المؤكد لهذه الشحنة المسلّمة.'],
    payout_reference_conflict:['This payout reference already has a different amount or date for this shipment.','مرجع الدفعة هذا مسجّل بمبلغ أو تاريخ مختلف لهذه الشحنة.'],
    delivery_quote_unavailable:['Delivery pricing is unavailable for this address and bag.','أجرة التوصيل غير متاحة لهذا العنوان والمنتجات الموجودة بالسلة.'],
    bundle_reserved:['Release reserved bundles before lowering stock.','أوقف الحجز في العرض قبل تخفيض المخزون.'],
    bundle_in_bag:['Already in a bundle. Review your bag.','القطعة ضمن عرض في سلّتك. راجع السلّة.'],
    quote_changed:['Price or delivery changed. Review the total again.','تغيّر السعر أو التوصيل. راجع الإجمالي مرة ثانية.'],
    invalid_otp:['This code is invalid or expired. Request a new one.','الرمز غير صالح أو انتهت صلاحيته. اطلب رمزاً جديداً.'],
    listing_photo_count:['Add 2–5 different, usable product photos.','أضف من صورتين إلى خمس صور مختلفة وصالحة للمنتج.'],
    three_photos_required:['Add 2–5 different, usable product photos.','أضف من صورتين إلى خمس صور مختلفة وصالحة للمنتج.'],
    review_purchase_required:['You can review this product after receiving it.','يمكنك تقييم هذا المنتج بعد استلامه.'],
    option_attributes_required:['Enter at least a size or a color for each option.','أدخل المقاس أو اللون على الأقل لكل خيار.'],
    option_length:['Use up to 77 characters across both option labels.','اختصر اسمي الخيار إلى ٧٧ حرفاً للغتين معاً.'],
    campaign_terms:['Check commission, campaign dates and prices.','راجع العمولة ومواعيد الحملة والأسعار.'],
    campaign_overlap:['Another campaign overlaps these dates.','توجد حملة أخرى تتداخل مع هذه المواعيد.'],
    choose_department:['Choose at least one category.','اختر قسماً واحداً على الأقل.'],
    duplicate_color:['Give each option a different name.','استخدم اسمًا مختلفًا لكل خيار.'],
    video_unavailable:['Video uploads are unavailable. Save with photos only.','رفع الفيديو غير متاح. احفظ الصور فقط.'],
    video_invalid:['Try an MP4 (H.264) with AAC audio or no sound, up to 2.25 MB.','جرّب ملف MP4 بترميز H.264 وصوت AAC أو بدون صوت، حتى ٢٫٢٥ ميغابايت.'],
    video_large:['Use a shorter clip or compress to 2.25 MB.','قصّر المقطع أو اضغطه حتى ٢٫٢٥ ميغابايت.'],
    video_long:['Choose a clip of 30 seconds or less.','اختر فيديو مدته ٣٠ ثانية أو أقل.'],
    video_busy:['Wait for the video to finish processing.','انتظر حتى يكتمل تجهيز الفيديو.'],
    photo_invalid:['Choose a valid JPG, PNG or WebP image.','اختر صورة JPG أو PNG أو WebP صالحة.'],
    forbidden: ['You do not have access to this action.', 'ليست لديك صلاحية لهذا الإجراء.'],
    seller_application_changed: ['This application changed. Refresh the page to see the latest status.', 'تغيّر طلب فتح المتجر. حدّث الصفحة للاطّلاع على آخر حالة.'],
    not_found: ['This item is unavailable.', 'هذا العنصر غير متاح.'],
    catalog_unavailable: ['The catalog couldn’t load. Try again.', 'تعذّر تحميل المنتجات. حاول مجددًا.']
  };
  return t(...(messages[code] || ['Something went wrong. Please try again.', 'حدث خطأ. يُرجى المحاولة مجددًا.']));
}

async function api(path, method = 'GET', data) {
  if(ownTab&&path.startsWith('seller/'))path='admin/own/'+path.slice(7);
  if (deliveryDemo) return deliveryDemoApi(path,method,data);
  if (tourApi) return tourApi(path,method,data);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), path.startsWith('admin') ? 20000 : 15000);
  const options = { method,signal:controller.signal };
  if (data !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(data);
  }
  try {
    const response = await fetch('/api/' + path, options);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body;
  } catch (error) {
    if (error.name==='AbortError') throw new Error('request_timeout');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; }, 4200);
}

function scopeTourLinks(root) {
  if (!tour&&!deliveryDemo) return;
  for (const a of root.querySelectorAll('a[href]')) {
    if (a.hasAttribute('data-exit-tour')) continue;
    a.setAttribute('href',tourPath(a.getAttribute('href')));
  }
  for (const form of root.querySelectorAll('form[method=get]')) {
    if(deliveryDemo) {
      if(!form.querySelector('[name=delivery-demo]')) {
        const input=document.createElement('input');
        input.type='hidden';input.name='delivery-demo';input.value='1';form.append(input);
      }
      continue;
    }
    if(!form.querySelector('[name=tour]')) {const input=document.createElement('input');input.type='hidden';input.name='tour';input.value=tour;form.append(input);}
  }
}
function notificationLabel() {
  const label=t('Notifications','الإشعارات');
  return unreadNotifications ? label+' · '+unreadNotifications+' '+t('unread','غير مقروءة') : label;
}

function notificationBell() {
  const canOpen = notificationArea === 'admin' ? me.admin : notificationArea === 'seller' ? me.seller : me.signedIn;
  return canOpen && !tour
    ? `<a class="icon-btn notification-bell" href="${withLang(notificationPath)}" aria-label="${notificationLabel()}">
      ${icon('bell')}<span class="count" aria-hidden="true" ${unreadNotifications?'':'hidden'}>${unreadNotifications>99?'99+':unreadNotifications}</span></a>` : '';
}

function setNotificationCount(unread) {
  unreadNotifications = Number(unread)||0;
  const bell=$('.notification-bell');
  if (!bell) return;
  bell.setAttribute('aria-label',notificationLabel());
  const badge=bell.querySelector('.count');
  badge.hidden=!unreadNotifications;
  badge.textContent=unreadNotifications>99?'99+':unreadNotifications;
}

async function refreshNotificationCount() {
  if (document.hidden || !$('.notification-bell') || notificationRoute) return;
  try {
    const data=await api(notificationApi+'&count=1');
    setNotificationCount(data.unread);
  } catch { /* Leave the last known count visible. */ }
}

function sellerWorkspaceLabel() {
  if(authPending||authUnavailable) return t('Momty account','حساب مومتي');
  if(!me.seller) return t('Open a shop','افتح متجرًا');
  if(me.seller.state==='pending') return t('Seller application','طلب البائع');
  return t('Seller center','مركز البائع');
}

function profileLink() {
  const title=t('My account','حسابي');
  if(!me.signedIn)return `<a class="icon-btn profile-link" href="${withLang('/account')}" aria-label="${title}">${icon('account')}</a>`;
  const links=[...(me.admin?[['/admin',t('Administration','الإدارة')]]:[]),...(me.seller?[['/seller',sellerWorkspaceLabel()]]:[]),['/shop',t('Shopping','التسوّق')]];
  const link=([path,label])=>`<a href="${withLang(path)}">${label}</a>`;
  return `<details class="identity"><summary class="icon-btn profile-link" aria-label="${title}">${icon('account')}</summary>
    <div class="identity-menu"><bdi>${html(me.email)}</bdi>
      ${links.length>1?links.filter(([path])=>path!==(workspacePath||'/shop')).map(link).join(''):''}
      ${!workspacePath?link(['/account',title])+link(['/orders',t('My orders','طلباتي')]):''}
      ${!deliveryDemo?`<button type="button" data-logout>${t('Sign out','تسجيل الخروج')}</button>`:''}
    </div></details>`;
}
document.addEventListener('click',e=>{
  const menu=document.querySelector('.identity[open]');
  if(menu&&!menu.contains(e.target))menu.open=false;
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const menu=document.querySelector('.identity[open]');
  if(menu){menu.open=false;menu.querySelector('summary').focus();}
});
function backLink(){
  let target='';
  const tab=pageUrl.searchParams.get('tab');
  if(route.startsWith('/product/'))target='/shop';
  else if(route.startsWith('/store/'))target='/stores';
  else if(notificationRoute)target=workspacePath||'/account';
  else if(ownTab&&(tab==='own-new'||pageUrl.searchParams.has('edit')||pageUrl.searchParams.has('archive')))target=tabLink('/admin','own-listings');
  else if(route==='/seller'&&(tab==='new'||pageUrl.searchParams.has('edit')||pageUrl.searchParams.has('archive')))target=tabLink('/seller','listings');
  else if(workspacePath&&tab)target=pageUrl.searchParams.has('shipment')||pageUrl.searchParams.has('ref')?tabLink(workspacePath,tab):workspacePath;
  else if(['/account','/stores','/favorites','/bag','/help','/orders','/seller/signup','/login','/signup'].includes(route))
    target=route==='/orders'&&pageUrl.searchParams.has('ref')?'/orders':'/shop';
  if(!target)return '';
  return `<a data-go-back class="go-back" href="${html(target.includes('?')?target:withLang(target))}"><span aria-hidden="true">${t('←','→')}</span> ${t('Back','رجوع')}</a>`;
}
// Store a same-space return path for browsers without exposed navigation history.
const navArea=path=>path.split('/')[1]==='admin'?'admin':path.startsWith('/seller')?'seller':'shop';
const navKey='momty-back:'+location.pathname+location.search;
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href]');
  if(!link||link.origin!==location.origin||link.target||event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
  if(navArea(link.pathname)!==navArea(route)||authPage)return;
  try{
    if(!link.hasAttribute('data-go-back')){
      if(link.pathname!==location.pathname||link.search!==location.search){
        sessionStorage.setItem('momty-back:'+link.pathname+link.search,JSON.stringify({url:location.pathname+location.search,y:scrollY}));
      }
      return;
    }
    const entry=JSON.parse(sessionStorage.getItem(navKey)||'null');
    const previous=window.navigation?.entries().at(window.navigation.currentEntry.index-1)?.url;
    const destination=entry?.url||previous;
    if(!destination)return;
    const url=new URL(destination,location.origin);
    if(url.origin!==location.origin||navArea(url.pathname)!==navArea(route)||url.searchParams.get('lang')===t('ar','en')||['/login','/signup'].includes(url.pathname))return;
    event.preventDefault();
    sessionStorage.removeItem(navKey);
    if(previous===url.href&&window.navigation?.canGoBack)history.back();
    else{
      sessionStorage.setItem('momty-scroll',JSON.stringify(entry));
      location.assign(url.href);
    }
  }catch{/* Standard parent link remains usable. */}
});
function shell() {
  const testRoleLabel={buyer:t('Buyer','مشتري'),seller:t('Seller','بائع'),admin:t('Admin','إدارة')}[me.testRole];
  const testBanner=me.testMode?'<div class="test-mode-banner" role="status">'+t('TEST MODE','وضع الاختبار')+' · '+html(testRoleLabel)+' · '+t('Fictional orders, shipping and payment only','طلبات وتوصيل ومدفوعات افتراضية فقط')+'</div>':'';
  const languageUrl = new URL(location.href);
  languageUrl.searchParams.set('lang', t('ar', 'en'));
  const header = $('#header');
  closeCatalogMenu();
  const typedSearch = header.querySelector('.header-search input[type=search]')?.value;
  const footer = $('#footer');
  const top = $('#top');
  const mobileNav = $('#mobile-store-nav');
  if(mobileNav){
    mobileNav.hidden=Boolean(workspacePath||authPage);
    mobileNav.setAttribute('aria-label',t('Mobile shopping navigation','تنقّل التسوق على الهاتف'));
    mobileNav.innerHTML=mobileNav.hidden?'':[['/',t('Home','الرئيسية'),'newborn'],['/shop',t('Shop','التسوّق'),'search'],['/bag',t('Bag','السلة'),'bag'],['/account',t('My account','حسابي'),'account']].map(([path,label,glyph])=>'<a href="'+withLang(path)+'" '+(route===path?'aria-current="page"':'')+'>'+icon(glyph)+'<span>'+label+'</span></a>').join('');
    scopeTourLinks(mobileNav);
  }
  const languageLink = `<a class="plain language-link" href="${html(languageUrl.pathname + languageUrl.search)}" lang="${t('ar','en')}" aria-label="${t('العربية','English')}" title="${t('العربية','English')}">${t('AR','EN')}</a>`;

  $('.skip').textContent = t('Skip to content','انتقل إلى المحتوى');
  top.hidden = Boolean(!tour && !hostedPilot);
  top.textContent = hostedPilot ? t('Preview · No real transactions.','اختبار · حسابات ومنتجات افتراضية. لا طلبات أو مدفوعات أو توصيلات حقيقية.') : tour ? t('DEMO · Example data only. No live transactions.','جولة تجريبية · بيانات نموذجية فقط، دون معاملات حقيقية.') : t('Baby essentials for the moments that matter','مستلزمات طفلك لكل لحظة تهمّك');
  header.classList.toggle('workspace-bar', Boolean(workspacePath));
  header.classList.toggle('storefront-bar',!workspacePath);
  if (workspacePath) {
    const label = workspacePath === '/admin' ? t('Staff workspace','مساحة الإدارة') : sellerWorkspaceLabel();
    header.innerHTML = `<div class="workspace-brand">${brand(withLang(workspacePath))}<span>${label}</span></div>
      <div class="tools">${languageLink}${notificationBell()}${profileLink()}</div>`;
    footer.innerHTML = '';
    header.insertAdjacentHTML('beforeend',testBanner);
    scopeTourLinks(header);
    return;
  }
  header.innerHTML = `${brand()}<nav class="nav catalog-nav" aria-label="${t('Shop categories','أقسام التسوّق')}">${categoryNav()}</nav><div class="tools">
    ${languageLink}
    <a class="plain shop-nav-link" href="/stores">${t('Shops','المتاجر')}</a>
    ${notificationBell()}
    <a class="icon-btn" href="${withLang('/favorites')}" aria-label="${t('Favorites','المفضّلة')}">${icon('heart')}</a>
    ${authPending ? '<span class="plain">'+t('Checking account…','جارٍ التحقق من الحساب…')+'</span>' : authUnavailable ? '<span class="plain">'+t('Account status unavailable','تعذّر التحقق من الحساب')+'</span><a class="plain" href="'+html(currentPath)+'">'+t('Retry','أعد المحاولة')+'</a>' : !me.signedIn ? '<a class="plain sell-link" href="/login">'+t('Sign in','دخول')+'</a>' : ''}
    ${profileLink()}
    <a class="icon-btn" href="/bag" aria-label="${t('Shopping bag','سلة التسوق')}">${icon('bag')}<span class="count" data-bag-count ${bag.length?'':'hidden'}>${bag.reduce((total,item) => total + item.quantity, 0)}</span></a>

  </div>
  <form class="header-search" action="/shop" method="get" role="search">
    <input type="hidden" name="lang" value="${lang}">
    <input type="search" name="q" maxlength="100" aria-label="${t('Search products','ابحث عن المنتجات')}" placeholder="${t('Search products or shops','ابحث عن منتج أو متجر')}"
      value="${html(typedSearch ?? (route==='/shop'?pageUrl.searchParams.get('q')||'':''))}">
    <button class="icon-btn" aria-label="${t('Search','بحث')}">${icon('search')}</button>
  </form>`;
  footer.innerHTML = `${brand()}<nav class="nav" aria-label="${t('Help and account links','روابط المساعدة والحساب')}">
    ${helpLink()}
    <a href="/stores">${t('Our shops','متاجرنا')}</a>
    ${!me.seller&&!me.testMode?'<a href="'+withLang('/seller/signup')+'">'+t('Sell on Momty','بِع على مومتي')+'</a>':''}
  </nav>`;
  header.insertAdjacentHTML('beforeend',testBanner);
  if (tour) header.querySelector('.header-search').insertAdjacentHTML('beforeend',`<input type="hidden" name="tour" value="${tour}">`);
  scopeTourLinks(header);
  scopeTourLinks(footer);
}

const categoryOptions=(selected,all=false,others=false,department='')=>{
  const active=activeTaxonomy().filter(row=>!department||row.department===department);
  const options=productDepartments.map(group=>{
    const children=active.filter(row=>row.department===group.key);
    return children.length?'<optgroup label="'+html(t(group.en,group.ar))+'">'+children.map(row=>'<option value="'+html(row.key)+'" '+(selected===row.key?'selected':'')+'>'+html(t(row.name_en,row.name_ar))+'</option>').join('')+'</optgroup>':'';
  }).join('');
  return (all?'<option value="">'+t('All categories','كل الأقسام')+'</option>':
    !active.some(row=>row.key===selected)&&selected!=='__other__'?'<option value="" disabled selected>'+t('Choose a category','اختر القسم')+'</option>':'')+
    options+(others&&!taxonomyUnavailable?'<option value="__other__" '+(selected==='__other__'?'selected':'')+'>'+t('Others · suggest a category','أخرى · اقترح قسماً')+'</option>':'');
};
async function loadTaxonomy() {
  if(tour||deliveryDemo)return;
  try{taxonomyRows=await api('categories');taxonomyUnavailable=false;}
  catch{taxonomyRows=[];taxonomyUnavailable=true;}
}
function catalogLink(department='',leaf='') {
  const query=new URLSearchParams({lang});
  if(route==='/shop')for(const key of ['q','age','max','stock']){
    const value=pageUrl.searchParams.get(key);if(value!==null)query.set(key,value);
  }
  if(department)query.set('department',department);
  if(leaf)query.set('category',leaf);
  return '/shop?'+query.toString();
}
function categoryNav(){
  const leaf=pageUrl.searchParams.get('category')||'';
  const selected=pageUrl.searchParams.get('department')||activeTaxonomy().find(row=>row.key===leaf)?.department||'';
  const item=(key,label,url,active,children)=> {
    if(!children.length) return '<a href="'+html(url)+'" '+(active?'aria-current="page"':'')+'>'+html(label)+'</a>';
    const id='category-menu-'+key;
    return '<div class="catalog-department"><button type="button" class="catalog-trigger" aria-expanded="false" aria-controls="'+id+'" '+(active?'data-current="true"':'')+'>'+html(label)+'<span aria-hidden="true">⌄</span></button>'+
      '<div class="catalog-menu" id="'+id+'" hidden><a class="catalog-browse-all" href="'+html(url)+'" '+(active&&!leaf&&key!=='events'?'aria-current="page"':'')+'>'+html(t('Browse all','تصفّح الكل'))+'</a>'+
      children.map(row=>'<a href="'+html(row.url)+'" '+(row.current?'aria-current="page"':'')+'>'+html(row.label)+'</a>').join('')+'</div></div>';
  };
  const links=productDepartments.filter(group=>taxonomyRows===null||activeTaxonomy().some(row=>row.department===group.key))
    .map(group=>item(group.key,t(group.en,group.ar),catalogLink(group.key),route==='/shop'&&selected===group.key,
      activeTaxonomy().filter(row=>row.department===group.key).map(row=>({label:t(row.name_en,row.name_ar),url:catalogLink(group.key,row.key),current:route==='/shop'&&leaf===row.key})))).join('');
  const events = eventServicesEnabled && !tour && !deliveryDemo
    ? item('events',t('Events','المناسبات والاحتفالات'),withLang('/services'),isEventPage,
        Object.entries(eventCategories).map(([key,label])=>({label:t(...label),url:withLang('/services/'+key),current:eventKey===key})))
    : '';
  return '<a href="'+html(catalogLink())+'" '+(route==='/shop'&&!selected?'aria-current="page"':'')+'>'+t('All','الكل')+'</a>'+links+events;
}
let openCatalogDepartment=null,catalogCloseTimer;
function closeCatalogMenu(restoreFocus=false){
  clearTimeout(catalogCloseTimer);
  if(!openCatalogDepartment)return;
  const group=openCatalogDepartment;openCatalogDepartment=null;
  const trigger=group.querySelector('.catalog-trigger');
  trigger.setAttribute('aria-expanded','false');group.querySelector('.catalog-menu').hidden=true;
  delete group.dataset.pinned;
  if(restoreFocus&&trigger.isConnected)trigger.focus();
}
function openCatalogMenu(group,pinned=false){
  clearTimeout(catalogCloseTimer);
  if(openCatalogDepartment!==group)closeCatalogMenu();
  openCatalogDepartment=group;
  if(pinned)group.dataset.pinned='true';
  const trigger=group.querySelector('.catalog-trigger'),menu=group.querySelector('.catalog-menu');
  trigger.setAttribute('aria-expanded','true');menu.hidden=false;
  const rect=trigger.getBoundingClientRect(),width=Math.min(280,document.documentElement.clientWidth-24);
  menu.style.width=width+'px';
  menu.style.left=Math.max(12,Math.min(document.documentElement.clientWidth-width-12,lang==='ar'?rect.right-width:rect.left))+'px';
  menu.style.top=rect.bottom+'px';menu.style.maxHeight=Math.max(100,window.innerHeight-rect.bottom-12)+'px';
}
// The panel is fixed so it can escape the horizontally scrolling category rail.
document.addEventListener('pointerover',event=>{
  const group=event.target.closest?.('.catalog-department');
  if(!group||event.pointerType!=='mouse'||!matchMedia('(hover:hover)').matches)return;
  if(openCatalogDepartment===group){clearTimeout(catalogCloseTimer);return;}
  if(openCatalogDepartment?.dataset.pinned)return;
  openCatalogMenu(group);
});
document.addEventListener('pointerout',event=>{
  const group=event.target.closest?.('.catalog-department');
  if(!group||group!==openCatalogDepartment||group.dataset.pinned||group.contains(event.relatedTarget))return;
  catalogCloseTimer=setTimeout(()=>{if(openCatalogDepartment===group&&!group.contains(document.activeElement))closeCatalogMenu();},150);
});
document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('.catalog-trigger');
  if(trigger){
    const group=trigger.closest('.catalog-department');
    if(openCatalogDepartment===group&&group.dataset.pinned)closeCatalogMenu();
    else openCatalogMenu(group,true);
  }else if(openCatalogDepartment&&!openCatalogDepartment.contains(event.target))closeCatalogMenu();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&openCatalogDepartment){event.preventDefault();closeCatalogMenu(true);}
});
document.addEventListener('focusout',event=>{
  if(openCatalogDepartment?.contains(event.target)&&event.relatedTarget&&!openCatalogDepartment.contains(event.relatedTarget)) closeCatalogMenu();
});
window.addEventListener('resize',()=>closeCatalogMenu());
document.addEventListener('scroll',event=>{
  if(openCatalogDepartment&&!openCatalogDepartment.querySelector('.catalog-menu').contains(event.target)) closeCatalogMenu();
},true);

const empty = text => `<p class="empty">${text}</p>`;
const checkoutTourLink = () => !publicDemos || tour ? '' : button(
  t('Try a simulated order','جرّب طلبًا تجريبيًا'),'/shop?tour=buyer',true
);
const emptyMarketplace = () => me.checkoutPaused
  ? empty(t('We’re preparing our first shops for Damascus and Rif Dimashq. Orders will open after delivery testing.','نجهّز أول متاجرنا في دمشق وريف دمشق. سنفتح الطلبات بعد اختبار التوصيل.'))
  : empty(t('No products are available to order yet.','لا توجد منتجات متاحة للطلب حاليًا.')) + checkoutTourLink();
const canAddToBag=()=>!authPending&&!authUnavailable&&(!me.checkoutPaused||me.catalogPreview)&&(!me.testMode||me.testRole==='buyer');
const favoriteLabel = saved => saved ? t('Remove from favorites','أزل من المفضّلة') : t('Save to favorites','احفظ في المفضّلة');
function favoriteButton(product,compact=false) {
  if (product.demo||me.catalogPreview) return '';
  const saved=favoriteIds.has(product.id);
  const body=icon('heart')+(compact?'':` <span>${favoriteLabel(saved)}</span>`);
  const classes=compact?'icon-btn card-heart':me.checkoutPaused?'btn primary product-heart':'btn small product-heart';
  return me.signedIn
    ? `<button type="button" class="${classes}" data-favorite="${html(product.id)}" aria-pressed="${saved}" aria-label="${favoriteLabel(saved)}">${body}</button>`
    : `<a class="${classes}" href="/login?lang=${lang}&next=${encodeURIComponent(withLang(productPath(product)))}" aria-label="${t('Sign in to save','سجّل الدخول للحفظ')}">${icon('heart')}${compact?'':` <span>${t('Sign in to save','سجّل الدخول للحفظ')}</span>`}</a>`;
}
function ratingSummary(product) {
  const count=Number(product.review_count)||0;
  const average=count?Number(product.rating_total)/count:0;
  const fmt=new Intl.NumberFormat(lang,{maximumFractionDigits:1});
  const label=count?fmt.format(average)+' '+t('out of five','من خمس نجوم')+' · '+fmt.format(count)+' '+t('reviews','تقييم'):t('No ratings yet','لا تقييمات بعد');
  return `<span class="rating-summary" aria-label="${label}"><span class="rating-stars" dir="ltr" aria-hidden="true" >${[1,2,3,4,5].map(n=>n<=Math.round(average)?'★':'☆').join('')}</span> <span>${count?fmt.format(average)+' ('+fmt.format(count)+')':label}</span></span>`;
}

function cards(products) {
  if (!products.length) return empty(t('No products match this search.','لا توجد منتجات تطابق البحث.'));
  return '<div class="grid">' + products.map(product => `<article class="card">
    <a class="card-product" href="${productPath(product)}">
      <img data-product-photo src="${productPhotoSrc(product.photo)}" alt="${product.photo ? localized(product) : missingProductPhotoLabel}" loading="lazy">
      <span class="meta">${category(product.category)}${product.demo ? ' · ' + sampleLabel() : ''}</span>
      <h3>${localized(product)}</h3>
    </a>
    ${product.demo?'':`<a class="card-rating" href="${withLang(productPath(product))}#reviews">${ratingSummary(product)}</a>`}
    <div class="card-info">
      ${product.recommendation_reason?`<span class="meta">${product.brand?html(product.brand)+' · ':''}${product.age_months!=null?html(product.age_months)+' '+t('months','أشهر'):''}</span>${product.material||product.material_en?`<span class="meta">${t('Material','الخامة')} · ${html(t(product.material_en,product.material)||product.material||product.material_en)}${product.material_match?' · '+t('Matching listed material','خامة مشابهة حسب المواصفات'):''}</span>`:''}`:''}
      ${product.original_price?'<span class="status">'+t('Special offer','عرض خاص')+'</span>':''}<strong>${product.demo ? t('Example price','سعر تجريبي') + ' · ' : ''}${money(product.price, product.currency)}</strong>
    </div>
    ${favoriteButton(product,true)}

    ${product.shop_slug ? `<a class="card-shop link" href="${storePath(product.shop_slug)}">${sellerName(product)}</a>` : ''}
    ${canAddToBag() && !product.demo && product.stock>0 && product.currency==='SYP'
      ? product.has_variants || product.variants?.length
        ? button(t('Choose an option','اختر اللون أو المقاس'),productPath(product)+'#buy')
        : `<button type="button" class="btn small" data-quick-add="${html(product.id)}">${t('Add to bag','أضف إلى السلة')}</button>`
      : ''}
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

function storeArt(shop) {
  return '<div class="shop-art">'+(shop.banner?'<img class="shop-cover" loading="lazy" alt="" src="'+html(shop.banner)+'">':'<strong>'+storeName(shop)+'</strong>')+
    (shop.logo?'<img class="shop-logo" alt="" src="'+html(shop.logo)+'">':'')+'</div>';
}
function contactFields(shop) {
  const saved=JSON.parse(shop?.seller_contact||'{}');
  const selected=(shop?.shop_categories||'').split(',');
  return '<fieldset class="listing-options"><legend>'+t('Shop categories','أقسام المتجر')+'</legend>'+
    '<details open><summary>'+t('Select categories','اختر الأقسام')+'</summary><div class="shop-choices">'+activeTaxonomy().map(row=>'<label><input type="checkbox" name="departments" value="'+html(row.key)+'" '+(selected.includes(row.key)?'checked':'')+'> '+html(t(row.name_en,row.name_ar))+'</label>') .join('')+'</div></details></fieldset>'+
    '<fieldset class="listing-options"><legend>'+t('Private pickup details','بيانات الاستلام الخاصة')+'</legend><p>'+t('Only you and Momty staff can see these details.','تظهر لك ولفريق مومتي فقط.')+'</p>'+
    '<label class="field">'+t('Governorate','المحافظة')+'<select name="region" required><option value="">—</option>'+syria.map(([en,ar])=>'<option value="'+html(en)+'" '+(saved.governorate===en?'selected':'')+'>'+t(en,ar)+'</option>').join('')+'</select></label>'+
    [['city',t('City or district','المدينة أو المنطقة'),2,100],['address',t('Full shop address','عنوان المتجر بالتفصيل'),5,250],['phone',t('Mobile number','رقم الموبايل'),9,20],['pickup',t('Pickup address if different','عنوان الاستلام إذا كان مختلفاً'),5,250]].map(([key,label,min,max])=>
    '<label class="field">'+label+'<input name="'+key+'" value="'+html(saved[key])+'" minlength="'+min+'" maxlength="'+max+'" '+(key==='pickup'?'':'required')+(key==='phone'?' type="tel" dir="ltr" placeholder="+963…"':'')+'></label>').join('')+'</fieldset>';
}
function contactPayload(form,fields){
  const categories=new FormData(form).getAll('departments');
  if(!categories.length) throw new Error('choose_department');
  return {categories,contact:{governorate:fields.region,city:fields.city,address:fields.address,phone:fields.phone,pickup:fields.pickup}};
}
function privateShopDetails(shop) {
  const info=JSON.parse(shop.seller_contact||'{}');
  return '<p>'+(shop.shop_categories||'').split(',').map(category).filter(Boolean).join(' · ')+'</p><p dir="auto">'+
    [syria.find(([key])=>key===info.governorate)?.[lang==='ar'?1:0],info.city,info.address,info.phone,info.pickup&&t('Pickup: ','الاستلام من ')+info.pickup].filter(Boolean).map(html).join(' · ')+'</p>';
}
function brandingFields(shop){
  return ['banner','logo'].map(key=>'<label class="field">'+(key==='banner'?t('Shop cover · 3:1','غلاف المتجر · ٣:١'):t('Logo · square','الشعار · مربع'))+
    '<input type="file" data-brand="'+key+'" name="'+key+'" accept="image/jpeg,image/png,image/webp"><img class="shop-'+(key==='banner'?'cover':'mark')+'" alt="" '+(shop[key]?'src="'+html(shop[key])+'"':'hidden')+'></label>'+
    (shop[key]?'<label><input type="checkbox" name="remove-'+key+'">'+t('Remove image','حذف الصورة')+'</label>':'')).join('');
}

function storeHeader(store, demo) {
  return `<section class="store-header">
    ${demo ? `<span class="status">${t('Sample shop','متجر تجريبي')}</span>` : ''}
    ${storeArt(store)}<h1>${storeName(store)}</h1>
    ${demo ? `<p class="muted">${localized(store,'description')}</p>` : store.description ? `<p class="muted">${html(store.description)}</p>` : ''}
  </section>`;
}

async function storesPage() {
  const stores = await api('stores');
  const directory = shops => '<div class="store-grid">' + shops.map(shop => `<a class="panel store-tile" href="${storePath(shop.slug)}">
    ${storeArt(shop)}<h3>${storeName(shop)}</h3>
    ${shop.description_en ? `<p class="muted">${localized(shop,'description')}</p>` : ''}
    <span class="link">${t('Visit shop','زيارة المتجر')}</span>
  </a>`).join('') + '</div>';
  return workspace(t('Shops on Momty','متاجر مومتي'),t('Browse shops and see what each seller lists.','تصفّح المتاجر واكتشف منتجات كل بائع.'),
    `<h2>${t('Seller shops','متاجر البائعين')}</h2>${stores.length ? directory(stores) : empty(t('Seller shops will appear after Momty approves them.','تظهر متاجر البائعين بعد موافقة مومتي.'))}
    ${publicDemos ? `<section class="sample-catalog"><h2>${t('Sample shops','متاجر تجريبية')}</h2>${directory(demoShops)}</section>` : ''}`);
}

async function storePage(slug) {
  const sample = publicDemos && demoShops.find(shop => shop.slug === slug);
  const { store, products } = sample
    ? { store: sample, products: demoProducts.filter(product => product.shop_slug === slug) }
    : await api('stores/' + encodeURIComponent(slug) + (tour || deliveryDemo ? '' : '?view=cards'));
  return `<div class="crumb"><a href="/stores">${t('Shops','المتاجر')}</a></div>
    ${storeHeader(store, Boolean(sample))}
    <section class="section"><div class="heading-row"><h2>${sample ? t('Sample products','منتجات تجريبية') : t('Products','المنتجات')}</h2></div>
    ${products.length ? cards(products) : empty(t('This shop has no published listings yet.','لم ينشر هذا المتجر أي منتجات بعد.'))}</section>`;
}

async function loadCatalog() {
  const search = new URLSearchParams();
  if (route==='/shop' && !tour && !deliveryDemo) for (const key of ['q','category','department','age','max','stock']) {
    const value=pageUrl.searchParams.get(key);
    if (value!==null) search.set(key,value);
  }
  if (!tour && !deliveryDemo) search.set('view','cards');
  if (route==='/' && !tour && !deliveryDemo) search.set('feed','discover');
  catalog = await api('products'+(search.size?'?'+search:''));
}

function catalogStatus() {
  if (catalogPending) return '<p class="notice" role="status">'+t('Loading products…','جارٍ تحميل المنتجات…')+'</p>';
  if (catalogUnavailable) return '<div class="notice" role="status">'+errorText('catalog_unavailable')+' '+button(t('Try again','حاول مجددًا'),currentPath)+'</div>';
  return '';
}


function eventsPage() {
  const title=t('Events & celebrations','المناسبات والاحتفالات');
  const cards=Object.entries(eventCategories).map(([key,label])=>'<a class="panel event-tile" href="'+withLang('/services/'+key)+'"><h3>'+t(...label)+'</h3><span class="link">'+t('Explore services','تصفّح الخدمات')+' →</span></a>').join('');
  const note='<div id="event-service-results" data-event-type="'+html(eventKey)+'"><div class="notice">'+t('Loading approved services…','جارٍ تحميل الخدمات المعتمدة…')+'</div></div>';
  if(!eventKey) return workspace(title,t('Little celebrations, big memories.','احتفالات صغيرة، ذكريات كبيرة.'),'<div class="event-intro"><p>'+t('Find services for baby showers, gender reveals, newborn welcomes and birthdays.','تصفّحي خدمات حفلات ما قبل الولادة، كشف جنس المولود، استقبال المولود وأعياد الميلاد.')+'</p>'+button(t('List your event service','أضف خدمة مناسبات'),tabLink('/seller','event-services')+'#event-service-editor')+'</div><h2 class="event-heading">'+t('Choose your celebration','اختاري مناسبتكِ')+'</h2><div class="event-grid">'+cards+'</div>'+note);
  return '<div class="crumb"><a href="'+withLang('/services')+'">'+title+'</a><span>/</span><span>'+t(...eventCategories[eventKey])+'</span></div>'+
    workspace(t(...eventCategories[eventKey]),t('Browse this event’s service directory.','تصفّح دليل الخدمات لهذه المناسبة.'),note+
      '<h2 class="event-heading">'+t('Other celebrations','مناسبات أخرى')+'</h2><div class="event-grid">'+Object.entries(eventCategories).filter(([key])=>key!==eventKey).map(([key,label])=>'<a class="panel event-tile" href="'+withLang('/services/'+key)+'">'+t(...label)+'</a>').join('')+'</div>');
}

function homeCategories() {
  if(taxonomyUnavailable) return '<p class="muted">'+t('Categories are temporarily unavailable.','الأقسام غير متاحة مؤقتاً.')+' '+button(t('Retry','أعد المحاولة'),currentPath)+'</p>';
  if(taxonomyRows===null) return '<div class="home-category-skeleton" aria-label="'+t('Loading categories','جارٍ تحميل الأقسام')+'">'+Array.from({length:4},()=>'<div></div>').join('')+'</div>';
  const groups=visibleFeaturedDepartments(activeTaxonomy(),productDepartments);
  return groups.length ? '<div class="home-category-grid">'+groups.map(group=>'<a class="home-category-card" href="'+html(catalogLink(group.key))+'"><div class="home-category-image"><img loading="lazy" src="'+html(group.image)+'" alt=""></div><div class="home-category-copy"><h3>'+html(t(group.en,group.ar))+'</h3><span class="link">'+t('Browse','تصفّحي')+' ←</span></div></a>').join('')+'</div>' : '';
}

function discoveryKey(field){return 'momty-discover:'+cartScope(me)+':'+field;}
function rememberChoice(field,value){try{sessionStorage.setItem(discoveryKey(field),value);}catch{}}
function lastChoice(field){try{return sessionStorage.getItem(discoveryKey(field))||'';}catch{return '';}}
function homePicks(){
  const first=[],rest=[],seen=new Set();
  for(const item of catalog){
    (seen.has(item.category)?rest:first).push(item);seen.add(item.category);
  }
  const picks=[...first,...rest].slice(0,16);
  return '<div data-home-picks>'+cards(picks)+'</div>';
}
function home() {
  return `<section class="hero home-hero"><div class="hero-copy"><div class="eyebrow">${t('Welcome to Momty','أهلاً بكِ في مومتي')}</div>
    <h1>${t('Everything your little one needs, in one place.','كل ما يحتاجه صغيركِ في مكان واحد.')}</h1>
    <p>${me.checkoutPaused ? errorText('checkout_paused') : t('Find baby essentials from local shops, simply and with confidence.','اختاري مستلزمات طفلكِ من متاجر محلية، ببساطة واطمئنان.')}</p>
    <div class="actions">${button(t('Browse products','تصفّحي المنتجات'), '/shop', true)}</div></div>
    <div class="hero-media"><img src="/assets/hero.webp" srcset="${heroSources}" sizes="${heroSizes}" width="1400" height="933" alt="${t('A mother holding her smiling baby','أم تحمل طفلها المبتسم')}" fetchpriority="high"></div>
  </section>
  <section class="section home-section" id="baby-categories">
    <div class="heading-row"><div><h2>${t('Shop by need','تسوّقي حسب احتياجك')}</h2><p class="muted">${t('Find the right category quickly.','اختاري القسم للوصول مباشرة')}</p></div><a class="home-view-all" href="${withLang('/shop')}">${t('All categories','كل الأقسام')}</a></div>
    <div data-inline-categories>${homeCategories()}</div>
  </section>
  <section class="section home-section">
    <div class="heading-row"><div><h2>${t('Daily picks','مختارات لكل يوم')}</h2><p class="muted">${t('Explore the latest listings from our shops.','اكتشفي أحدث المنتجات من متاجرنا')}</p></div><a class="home-view-all" href="${withLang('/shop')}">${t('View all','عرض الكل')}</a></div>
    <div data-catalog-results>${catalogStatus() || (catalog.length ? homePicks() : emptyMarketplace())}</div>
    ${publicDemos ? sampleCatalog(demoProducts) : ''}</section>` + (eventServicesEnabled&&!tour&&!deliveryDemo
    ? `<section class="home-events"><div><h2>${t('Little celebrations, big memories.','اللحظات الحلوة تستحق احتفالاً')}</h2><p>${t('Explore services for baby showers, gender reveals and more.','تصفّحي خدمات المناسبات واختاري فكرة تناسبكِ.')}</p>${button(t('Explore celebrations','استكشفي المناسبات'),withLang('/services'),true)}</div><img src="/assets/hero.webp" alt="" loading="lazy"></section>`
    : '');
}

function shop() {
  const categoryFilter = pageUrl.searchParams.get('category');
  const department=productDepartments.find(group=>group.key===pageUrl.searchParams.get('department'));
  const selected=activeCategoryKeys().includes(categoryFilter)?categoryFilter:'';
  const retired=Boolean(taxonomyRows!==null&&categoryFilter&&!selected);
  const {q,keyword,interpreted,age,max,onlyStock} = catalogFilters(pageUrl.searchParams);
  const matchesSearch=item=>{
    const facts=readFacts(item);
    const search=normalizeSearch([item.name_en,item.name_ar,item.description_en,item.description_ar,item.seller,item.seller_en,item.seller_ar,...(categoryNames[item.category]||[])].join(' '));
    return !retired && activeCategoryKeys().includes(item.category) && (!department||activeTaxonomy().some(row=>row.key===item.category&&row.department===department.key)) && (!selected||selected===item.category) && keyword.split(/\s+/).every(term=>search.includes(term)) &&
      (age===null||facts.age_months===age) && (max===null||(item.currency==='SYP'&&item.price<=max*100)) &&
      (!onlyStock||item.stock>0);
  };
  const matches = tour || deliveryDemo ? catalog.filter(matchesSearch) : catalog;
  const samples = publicDemos ? demoProducts.filter(matchesSearch) : [];
  const activeGroup=department||productDepartments.find(group=>activeTaxonomy().some(row=>row.key===selected&&row.department===group.key));
  const title=selected?category(selected):activeGroup?html(t(activeGroup.en,activeGroup.ar)):'';
  const clean=new URLSearchParams({lang});
  if(activeGroup)clean.set('department',activeGroup.key);
  if(categoryFilter&&!retired)clean.set('category',categoryFilter);
  if(tour)clean.set('tour',tour);
  const clear='/shop?'+clean.toString();
  const all='/shop?'+new URLSearchParams({lang,...(tour?{tour}:{})});
  const refinements=Number(age!==null)+Number(max!==null)+Number(onlyStock);
  const fmt=new Intl.NumberFormat(lang,{maximumFractionDigits:0});
  const filters=Boolean(q||refinements);
  const noResults=retired
    ? [t('This category is no longer available','هذا القسم لم يعد متاحاً'),t('Choose another department to keep shopping.','اختر قسماً آخر لمتابعة التسوق.'),all,t('Browse all products','تصفّح كل المنتجات')]
    : filters
      ? [t('No matching products','لا توجد منتجات مطابقة'),t('Try a different price or age, or clear your search and filters.','جرّب سعراً أو عمراً مختلفاً، أو امسح البحث والفلاتر.'),clear,t('Clear search and filters','امسح البحث والفلاتر')]
      : [t('No products in this view yet','لا توجد منتجات في هذا القسم حالياً'),t('Explore the other departments while new products are being added.','تصفّح الأقسام الأخرى ريثما تُضاف منتجات جديدة.'),all,t('Browse all products','تصفّح كل المنتجات')];
  const count=fmt.format(matches.length)+' '+t(matches.length===1?'product':'products','منتج');
  const heading=q?t('Results for','نتائج البحث عن')+' «'+html(q)+'»':title;
  const results=(taxonomyUnavailable?'<p class="notice">'+t('Categories unavailable. Try again.','تعذّر تحميل الأقسام. حاول مجدداً.')+'</p>':'')+(catalogStatus()||`<div class="catalog-results-bar"><h1>${heading||count}</h1>${heading?'<span>'+count+'</span>':''}</div>`+
    (matches.length&&!retired?cards(matches):`<div class="catalog-empty"><span class="catalog-empty-icon">${icon('search')}</span><h3>${noResults[0]}</h3><p>${noResults[1]}</p>${button(noResults[3],noResults[2],true)}</div>`));
  return `<section class="section catalog-page">
    <div class="catalog-layout">
      <aside class="catalog-sidebar" aria-label="${t('Product filters','فلاتر المنتجات')}">
        <details class="catalog-filter-panel" ${window.matchMedia('(min-width: 820px)').matches||refinements?'open':''}>
          <summary><span>${t('Filters','تصفية المنتجات')}${refinements?' <span class="catalog-filter-count">'+fmt.format(refinements)+'</span>':''}</span><span class="catalog-filter-chevron" aria-hidden="true">⌄</span></summary>
          <form action="/shop" method="get" id="search" class="catalog-filter-fields">
            <input type="hidden" name="lang" value="${lang}">
            <input type="hidden" name="q" value="${html(q)}">
            ${department?'<input type="hidden" name="department" value="'+department.key+'">':''}
            ${tour?`<input type="hidden" name="tour" value="${tour}">`: ''}
            ${categoryFilter?'<input type="hidden" name="category" value="'+html(categoryFilter)+'">':''}
            <label class="catalog-field"><span>${t('Age','العمر')}</span><span class="catalog-input-unit"><input aria-label="${t('Age in months','العمر بالأشهر')}" name="age" type="number" inputmode="numeric" min="0" max="144" placeholder="${t('Any age','أي عمر')}" value="${html(age)}"><span>${t('months','أشهر')}</span></span></label>
            <label class="catalog-field"><span>${t('Maximum price','السعر الأقصى')}</span><span class="catalog-input-unit"><input aria-label="${t('Max price (SYP)','أعلى سعر بالليرة السورية')}" name="max" type="number" inputmode="numeric" min="0" step="1" placeholder="${t('Any price','أي سعر')}" value="${html(max)}"><span>${t('SYP','ل.س')}</span></span></label>
            <label class="catalog-stock"><input name="stock" type="checkbox" value="1" ${onlyStock?'checked':''}><span>${t('In stock only','المتوفر فقط')}</span></label><input type="hidden" name="stock" value="0">
            <button class="btn primary" type="submit">${t('Apply filters','تطبيق الفلاتر')}</button>
            ${filters?'<a class="catalog-reset" href="'+html(clear)+'">'+t('Clear search and filters','مسح البحث والفلاتر')+'</a>':''}
          </form>
        </details>
      </aside>
      <div class="catalog-main">${interpreted?'<p class="notice">'+t('Applied filters from your search.','طُبّقت الفلاتر المستخرجة من بحثك.')+'</p>':''}<div data-catalog-results aria-live="polite">${results}</div></div>
    </div>
    ${sampleCatalog(samples)}
    </section>`;
}

function productPhotos(item) {
  const photos=readFacts(item).photos;
  return Array.isArray(photos) ? photos : [item?.photo].filter(Boolean);
}
function selectedProductPhoto(product,variant) {
  const photos=productPhotos(product);
  return photos[variant?.photo_index] || photos[0] || product.photo;
}

function showProductPhoto(photo) {
  const image=$('#product-main-photo');
  const player=$('#product-clip');
  if(player){player.pause();player.hidden=true;main.querySelector('[data-start-clip]').hidden=true;image.hidden=false;main.querySelector('[data-show-clip]')?.setAttribute('aria-pressed','false');}
  image.alt=image.dataset.productName;
  image.src=photo||missingProductPhoto;
  for (const button of main.querySelectorAll('[data-gallery-photo]')) {
    button.setAttribute('aria-pressed',String(button.dataset.galleryPhoto===photo));
  }
}


let productEstimateArea='',productEstimateGeneration=0;
const deliveryAreaOptions=value=>deliveryZones.map(zone=>'<optgroup label="'+html(t(zone.en,zone.ar))+'">'+zone.areas.map(([ar,en])=>{
  const key=zone.code+':'+ar;
  return '<option value="'+html(key)+'" '+(value===key?'selected':'')+'>'+html(t(en,ar))+'</option>';
}).join('')+'</optgroup>').join('');
const zoneUI=deliveryUI({t,html,money});
let zoneConfig;
function manualDeliverySummary(){return zoneUI.summary(me.manualPrices||[]);}

function productDeliveryPanel(product) {
  if(product.demo||tour||deliveryDemo||product.currency!=='SYP'||!product.stock)return '';
  if(me.signedIn){
    const a=savedProfileAddress;
    if(!a)return `<section class="product-delivery delivery-selected"><strong>${t('Delivery','التوصيل')}</strong>${savedAddressSummary()}</section>`;
    const zone=me.manualCOD&&zoneUI.find(me.manualPrices||[],a.governorate,a.city);
    const estimate=!me.manualCOD&&productEstimateArea;
    return `<section class="product-delivery">
      <div class="product-delivery-title"><strong>${t('Delivery per shop','التوصيل لكل متجر')}</strong>
      <b ${estimate?'data-product-delivery-price':''}>${zone?money(zone.price*100):estimate?t('Calculating…','جارٍ الحساب…'):t('Price unavailable','السعر غير متاح')}</b></div>
      ${savedAddressSummary()}
      ${estimate?`<form data-form="product-delivery-estimate" hidden><input type="hidden" name="area" value="${html(productEstimateArea)}"></form><small hidden data-product-delivery-status></small>`:''}</section>`;
  }
  return `<section class="product-delivery" aria-label="${t('Delivery estimate','تقدير أجرة التوصيل')}">
    <div class="product-delivery-title"><strong>${t('Delivery','التوصيل')}</strong><b data-product-delivery-price></b></div>
    <form data-form="product-delivery-estimate" class="product-delivery-form">
      <label class="field">${t('Delivery area','منطقة التوصيل')}
        <select name="area" required><option value="">${t('Select area','اختر المنطقة')}</option>${deliveryAreaOptions(productEstimateArea)}<option value="other" ${productEstimateArea==='other'?'selected':''}>${t('Other / not listed','أخرى / غير مدرجة')}</option></select></label>
      <button class="btn small" type="submit">${t('Estimate','احسب')}</button>
    </form>
    <small data-product-delivery-status aria-live="polite"></small>
  </section>`;
}
let productDeliveryFee=null;
function updateProductTotal(fee=productDeliveryFee){
  const price=main.querySelector('#product-price');
  if(!price||!currentProduct||currentProduct.demo||currentProduct.currency!=='SYP')return;
  productDeliveryFee=fee;
  const selected=currentProduct.variants?.find(v=>v.id===selectedProductVariantId)||currentProduct;
  const qty=Number(main.querySelector('#qty')?.value??1);
  const valid=Number.isSafeInteger(qty)&&qty>0&&qty<=Math.min(selected.stock,20);
  const subtotal=selected.price*(valid?qty:1);
  const quoted=valid&&Number.isSafeInteger(fee)&&fee>=0;
  price.textContent=t('Unit price','سعر القطعة')+' · '+money(selected.price);
  const breakdown=main.querySelector('[data-product-breakdown]');
  if(breakdown)breakdown.innerHTML=costRows(valid?subtotal:null,quoted?fee:null,valid?qty:null);
}
function resetProductEstimate() {
  updateProductTotal(null);
  productEstimateGeneration++;
  const price=main.querySelector('[data-product-delivery-price]'),status=main.querySelector('[data-product-delivery-status]');
  if(price)price.textContent=productEstimateArea?t('Estimate pending','بانتظار التقدير'):savedProfileAddress?t('Price unavailable','السعر غير متاح'):t('Choose your area','اختر منطقتك');
  if(status)status.textContent=savedProfileAddress&&!productEstimateArea?t('Your address is saved; delivery pricing for this district requires confirmation.','عنوانك محفوظ؛ سعر التوصيل لهذه المنطقة يحتاج إلى تأكيد.'):t('One fee per shop shipment. Exact price before order confirmation.','رسوم واحدة لكل شحنة من المتجر. يظهر السعر النهائي قبل تأكيد الطلب.');
}
async function refreshProductEstimate(form) {
  if(!form?.isConnected||!currentProduct)return;
  productEstimateArea=form.elements.area.value;
  if(!savedProfileAddress)rememberChoice('area',productEstimateArea);
  resetProductEstimate();
  if(!productEstimateArea)return;
  const buy=main.querySelector('[data-form="bag-add"]');
  const variant=buy?.elements.variant?.value||selectedProductVariantId||null;
  const selected=variant?currentProduct.variants.find(v=>v.id===variant):currentProduct;
  const quantity=Number(buy?.elements.quantity?.value??1);
  if(!selected||!Number.isSafeInteger(quantity)||quantity<1||quantity>Math.min(selected.stock,20))return;
  const generation=productEstimateGeneration,productId=currentProduct.id;
  const price=main.querySelector('[data-product-delivery-price]'),status=main.querySelector('[data-product-delivery-status]');
  price.textContent=t('Calculating…','جارٍ الحساب…');
  const query=new URLSearchParams({...selectedEstimateDestination(productEstimateArea),quantity:String(quantity),price:String(selected.price)});
  if(variant)query.set('variant',variant);
  const stillCurrent=()=>generation===productEstimateGeneration&&form.isConnected&&currentProduct?.id===productId;
  try {
    const estimate=await api('products/'+productId+'/delivery-estimate?'+query);
    if(!stillCurrent())return;
    if(Number.isSafeInteger(estimate.delivery)) {
      price.textContent=money(estimate.delivery);
      updateProductTotal(estimate.delivery);
      status.textContent=t('Estimated per shop shipment; confirm at checkout.','تقديري لكل شحنة من المتجر؛ يؤكَّد عند الطلب.');
    } else {
      price.textContent=t('Price unavailable','السعر غير متاح');
      const reasons={expired:t('Tariff expired; updated price required.','انتهت صلاحية الأسعار؛ يلزم تأكيد السعر الجديد.'),not_started:t('Tariff not yet valid.','الأسعار غير سارية بعد.'),origin_unconfirmed:t('Pickup address needs confirmation.','يحتاج عنوان الانطلاق إلى تأكيد.'),destination_unconfirmed:t('Delivery to this area requires confirmation.','التوصيل لهذه المنطقة يحتاج إلى تأكيد.')};
      status.textContent=reasons[estimate.reason]||t('Delivery price requires confirmation.','أجرة التوصيل تحتاج إلى تأكيد.');
    }
  } catch(error) {
    if(!stillCurrent())return;
    price.textContent=t('Price unavailable','السعر غير متاح');
    status.textContent=errorText(error.message);
  }
}

function productVariantChoices(product,selected) {
  const available=(product.variants||[]).filter(item=>item.stock>0);
  if(product.demo||product.currency!=='SYP'||available.length<2)return '';
  const photos=productPhotos(product);
  return `<section class="variant-choices" aria-label="${t('Available colors and sizes','الألوان والمقاسات المتوفرة')}">
    <h3>${t('Available colors and sizes','الألوان والمقاسات المتوفرة')}</h3>
    <div class="variant-choice-list">${available.map(item=>`<button class="variant-choice" type="button" data-smart-variant="${html(item.id)}" aria-pressed="${item.id===selected?.id}">
      ${Number.isInteger(item.photo_index)&&photos[item.photo_index]?`<img data-product-photo src="${productPhotoSrc(photos[item.photo_index])}" alt="" loading="lazy">`:''}
      <span><strong>${optionName(item.label,item.attributes)}</strong><small>${money(item.price,product.currency)}</small></span></button>`).join('')}</div>
    </section>`;
}
async function applyProductVariant(id) {
  const variant=currentProduct?.variants?.find(item=>item.id===id);
  if(!variant?.stock)return;
  selectedProductVariantId=variant.id;
  showProductPhoto(selectedProductPhoto(currentProduct,variant));
  const form=main.querySelector('[data-form="bag-add"]');
  if(form){
    form.elements.variant.value=variant.id;
    const quantity=form.elements.quantity;
    quantity.max=Math.min(variant.stock,20);
    quantity.value=Math.min(Number(quantity.value)||1,Number(quantity.max));
  }
  updateProductTotal();
  $('.stock-line').textContent=t('Available stock','الكمية المتوفرة')+': '+variant.stock;
  for(const button of main.querySelectorAll('[data-smart-variant]'))
    button.setAttribute('aria-pressed',String(button.dataset.smartVariant===id));
  if(productEstimateArea)await refreshProductEstimate(main.querySelector('[data-form="product-delivery-estimate"]'));
}
function details(product) {
  const facts=readFacts(product);
  const options=product.variants || [];
  const photos=[...new Set(productPhotos(product))];
  const selected=options.find(item=>item.stock>0&&item.id===selectedProductVariantId)||options.find(item=>item.stock>0);
  selectedProductVariantId=selected?.id;
  const featured=selectedProductPhoto(product,selected);
  const clip=readFacts(product).video;
  const first=clip?.position==='first';
  const videoButton=clip?`<button type="button" class="clip-thumb" data-show-clip aria-pressed="${first}" aria-label="${t('Show product video','عرض فيديو المنتج')}"><img src="${productPhotoSrc(photos[0])}" alt=""><span dir="ltr">▶ 0:${String(clip.seconds).padStart(2,'0')}</span></button>`:'';
  const player=clip?`<button type="button" class="clip-cover" ${first?'':'hidden'} data-start-clip><img src="${productPhotoSrc(photos[0])}" alt=""><span><b aria-hidden="true">▶</b> ${t('Watch video','شاهد الفيديو')} <bdi dir="ltr">0:${String(clip.seconds).padStart(2,'0')}</bdi></span></button><video id="product-clip" hidden aria-label="${t('Product video','فيديو المنتج')}" controls playsinline preload="none" poster="${productPhotoSrc(photos[0])}" src="${clipUrl(clip)}"></video>`:'';

  const seller = product.shop_slug
    ? `<a class="link" href="${storePath(product.shop_slug)}">${sellerName(product)}</a>`
    : sellerName(product);
  return `<div class="crumb"><a href="/shop">${t('Shop','التسوّق')}</a><span>/</span><a href="/shop?category=${html(product.category)}">${category(product.category)}</a></div>
    <article class="detail"><div class="detail-visual">
      ${player}<img ${first?'hidden':''} data-product-photo id="product-main-photo" data-product-name="${localized(product)}" src="${productPhotoSrc(featured)}" alt="${featured ? localized(product) : missingProductPhotoLabel}">
      ${photos.length>1?'<div class="photo-strip">'+(first?videoButton:'')+photos.map((photo,index)=>`<button type="button" data-gallery-photo="${html(photo)}" aria-pressed="${!first&&photo===featured}" aria-label="${t('View photo','عرض الصورة')} ${index+1}"><img data-product-photo src="${productPhotoSrc(photo)}" alt=""></button>`).join('')+(first?'':videoButton)+'</div>':''}
    </div>
    <div class="detail-copy"><div class="eyebrow">${category(product.category)}</div>
    ${product.demo ? `<span class="status product-status">${sampleLabel()}</span>` : ''}
    <h1>${localized(product)}</h1>
    ${!tour&&!product.demo?`<a class="card-rating" href="#reviews">${ratingSummary(product)}</a>`:''}
    <p class="product-seller">${t('Sold by','البائع')} <b>${seller}</b></p>
    ${product.original_price?'<span class="status">'+t("Special offer","عرض خاص")+'</span>':""}<p class="price" id="product-price" aria-live="polite">${product.demo ? t('Example price','سعر تجريبي') + ' · ' : ''}${money(selected?.price ?? product.price, product.currency)}</p>
    ${productVariantChoices(product,selected)}
    ${productDeliveryPanel(product)}
    <div data-product-breakdown aria-live="polite"></div>
    ${product.demo ? `<p class="notice">${t('This is a sample product for browsing.','هذا منتج تجريبي للعرض فقط.')}</p>${checkoutTourLink()}`
      : product.currency!=='SYP' ? `<p class="notice">${t('Awaiting Syrian pricing','بانتظار التسعير بالليرة السورية')}</p>`
      : !canAddToBag() ? `<p class="notice" id="buy" role="status">${errorText('checkout_paused')}</p>`
      : product.stock ? `<form class="actions" id="buy" data-form="bag-add">
        ${options.length?`<label>${t('Size or color','المقاس أو اللون')}<select name="variant">${options.map(item=>`<option value="${item.id}" ${item.stock ? '' : 'disabled'} ${item.id===selected?.id ? 'selected' : ''}>${optionName(item.label,item.attributes)} · ${money(item.price)} · ${item.stock || t('Out of stock','نفدت الكمية')}</option>`).join('')}</select></label>`:''}
        <label for="qty">${t('Quantity','الكمية')}</label><input id="qty" type="number" name="quantity" min="1" max="${Math.min(selected?.stock ?? product.stock,20)}" value="1" required>
        <button class="btn primary">${t('Add to bag','أضف إلى السلة')}</button></form><div id="bag-added" hidden></div>`
        : `<p class="notice" data-no-single>${t('Out of stock','نفدت الكمية')}</p>`}
    ${product.demo?'':`<p class="stock-line" role="status">${product.stock>0?t('Available stock','الكمية المتوفرة')+': '+(selected?.stock ?? product.stock):t('Currently unavailable','غير متوفر حالياً')}</p>`}
    ${product.demo?'':`<div class="actions favorite-action">${favoriteButton(product)}</div>`}
    ${product.demo||me.checkoutPaused||me.manualCOD ? '' : `<div class="trust">${t('Request this item through Momty. The seller confirms fulfilment.','اطلب المنتج عبر مومتي، ويؤكّد البائع إمكانية تجهيز الطلب.')}</div>`}
    </div>
    <div class="product-info">
    <section class="product-description" aria-labelledby="description-heading">
      <h2 id="description-heading">${t('Description','الوصف')}</h2>
      <p class="description">${localized(product,'description')}</p>
      ${product.demo ? '<ul class="product-specs">' + product['details_' + lang].map(detail => '<li>' + html(detail) + '</li>').join('') + '</ul>' : `<ul class="product-specs">${[
        [t('Brand','الماركة'),facts.brand],[t('Material','الخامة'),t(facts.material_en,facts.material)||facts.material],[t('Size','المقاس'),t(facts.size_en,facts.size)||facts.size],[t('Care','العناية'),t(facts.care_en,facts.care)||facts.care],
        [t('Age in months','العمر بالأشهر'),facts.age_months]].filter(([,value])=>value!==undefined&&value!==null&&value!=='')
          .map(([label,value])=>'<li>'+label+' · '+html(value)+'</li>').join('')}</ul>`}
    </section>
    ${product.demo?'':`<div class="product-help">
      <details><summary>${t('Delivery and payment','التوصيل والدفع')}</summary>
        <p>${me.checkoutPaused?errorText('checkout_paused'):me.manualCOD||me.cashOnDelivery?t('Each shop ships separately. Check the delivery fee and total before confirming, then pay in cash on delivery.','لكل متجر شحنة وأجرة توصيل مستقلة. راجع الأجرة والإجمالي قبل التأكيد وادفع نقداً عند الاستلام.'):t('The seller will confirm delivery and payment.','يؤكّد البائع تفاصيل التوصيل والدفع.')}</p></details>
      <details><summary>${t('Cancellation and returns','الإلغاء والإرجاع')}</summary>
        <p>${t('Check My orders for cancellation options. After delivery, select the item there to request a return.','راجع خيارات الإلغاء في طلباتي. بعد التسليم، اختر المنتج من هناك لطلب إرجاعه.')}</p>
        <p>${returnPolicy()}</p>${button(t('My orders','طلباتي'),withLang('/orders'))}</details>
      <details><summary>${t('Customer support','دعم العملاء')}</summary>
        <p>${t('For help with an order, include your order number.','للمساعدة بخصوص طلب، أرفق رقم الطلب.')}</p>
        <a class="link" href="${withLang('/help')}">${t('Contact Momty','تواصل مع مومتي')}</a></details>
    </div>`}
    </div></article>`;
}

function reviewMedia(media){
  if(!media)return '';
  const url=html(media.url);
  return media.type==='video/mp4'?`<video class="review-media" controls playsinline preload="none" src="${url}"></video>`:
    `<a href="${url}" target="_blank" rel="noopener"><img class="review-media" loading="lazy" alt="${t('Buyer photo','صورة المشتري للمنتج')}" src="${url}"></a>`;
}
function syncReviewDialog(){
  const dialog=main.querySelector('[data-review-dialog]');
  if(!dialog)return;
  if(location.hash==='#reviews'&&!dialog.open){
    dialog.showModal();
    dialog.onclose=()=>{
      dialog.querySelectorAll('video').forEach(video=>video.pause());
      if(location.hash==='#reviews')history.replaceState(history.state,'',location.pathname+location.search);
    };
  }else if(location.hash!=='#reviews'&&dialog.open)dialog.close();
}
window.addEventListener('hashchange',syncReviewDialog);
function productReviews(product) {
  if(product.demo||tour)return '';
  return `<dialog data-review-dialog aria-label="${t('Ratings and reviews','التقييمات والتعليقات')}"><button type="button" class="btn small" data-close-reviews>${t('Close','إغلاق')} ×</button>
    <strong>${localized(product)}</strong>${reviewContent(product)}</dialog>`;
}
function reviewContent(product) {
  if (product.demo || tour) return '';
  if (!reviewData) return `<section id="reviews" class="panel"><h2>${t('Ratings and reviews','التقييمات والتعليقات')}</h2>
    <p>${t('Reviews are temporarily unavailable.','التقييمات غير متاحة مؤقتًا.')}</p></section>`;
  const {reviews,has_next,eligible,own}=reviewData;
  return `<section id="reviews" class="panel product-reviews" aria-labelledby="reviews-title">
    <div class="heading-row"><h2 id="reviews-title">${t('Ratings and reviews','التقييمات والتعليقات')}</h2>${ratingSummary(product)}</div>
    ${eligible?`<form data-form="product-review">
      <fieldset class="review-scores"><legend>${t('Your rating','تقييمك')}</legend>${[1,2,3,4,5].map(score=>`<label><input type="radio" name="rating" value="${score}" required ${score===own?.rating?'checked':''}> ${score} ★</label>`).join('')}</fieldset>
      <label class="field">${t('Your comment (optional)','تعليقك (اختياري)')}<textarea name="comment" maxlength="1000" rows="3">${html(own?.comment)}</textarea></label>
      ${own?.media?reviewMedia(own.media)+`<label class="check"><input name="removeMedia" type="checkbox"> ${t('Remove attachment','حذف المرفق')}</label>`:''}
      <label class="field">${t('Add a photo or video (up to 30 seconds)','أرفق صورة أو فيديو حتى ٣٠ ثانية')}<input type="file" name="attachment" accept="image/jpeg,image/webp,image/png,video/mp4,video/quicktime,video/webm"></label>
      <small>${t('Attachments are public. Avoid personal information.','المرفق علني. تجنّب إظهار معلومات شخصية.')}</small>
      <button class="btn primary">${own?t('Update review','حدّث تقييمك'):t('Post review','انشر تقييمك')}</button>
    </form>`:`<p class="muted">${t('You can leave a review after receiving this product.','يمكنك إضافة تقييم بعد استلام هذا المنتج.')}</p>
      ${me.signedIn?'':signInPanel(withLang(productPath(product)))}`}
    ${reviews.length?'<ul class="reviews-list">'+reviews.map(review=>`<li>
      <div><strong>${review.rating} <span aria-hidden="true">★</span><span class="visually-hidden"> ${t('out of five','من خمس نجوم')}</span></strong>
      <span class="muted">${t('Verified buyer','مشترٍ موثّق')}</span>
      <small class="muted">${orderDate(review.updated_at)}</small></div>
      ${review.comment?`<p dir="auto">${html(review.comment)}</p>`:''}${reviewMedia(review.media)}</li>`).join('')+'</ul>':empty(t('No reviews yet.','لا توجد تقييمات بعد.'))}
    ${reviewPage>1||has_next?`<div class="actions">${reviewPage>1?`<button type="button" class="btn small" data-review-page="${reviewPage-1}">${t('Previous reviews','التقييمات السابقة')}</button>`:''}
      ${has_next?`<button type="button" class="btn small" data-review-page="${reviewPage+1}">${t('More reviews','المزيد من التقييمات')}</button>`:''}</div>`:''}
  </section>`;
}

function workspace(title, copy, content) {
  return `<section class="workspace"><h1>${title}</h1><p class="muted">${copy}</p>${content}</section>`;
}

const signInPanel = (returnTo = withLang('/account'), label = t('Sign in','سجّل الدخول')) =>
  button(label, '/login?lang=' + lang + '&next=' + encodeURIComponent(returnTo), true);

function emailOtpForm(destination, address='') {
  const next=html(destination);
  if(address) return `<form data-form="email-otp-verify" data-next="${next}">
    <p class="notice">${t('If available, we sent a code to','إذا كان متاحًا، أرسلنا رمزًا إلى')} <span dir="ltr">${html(address)}</span></p>
    <input type="hidden" name="email" value="${html(address)}">
    <label class="field">${t('Six-digit email code','رمز البريد من ستة أرقام')}<input name="code" type="text" dir="ltr" inputmode="numeric" autocomplete="one-time-code" minlength="6" maxlength="6" pattern="[0-9]{6}" required></label>
    <button class="btn primary auth-submit">${t('Verify code','تحقّق من الرمز')}</button>
    <a class="link" href="/login?lang=${lang}&amp;next=${encodeURIComponent(destination)}">${t('Request another code','اطلب رمزًا جديدًا')}</a></form>`;
  return `<form data-form="email-otp-send" data-next="${next}">
    <label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" dir="ltr" autocomplete="email" maxlength="254" required></label>
    <p class="muted">${t('Continue with a code. If you are new, we will create an account.','تابع باستخدام رمز. إذا كنت جديدًا، سننشئ لك حسابًا.')}</p>
    <button class="btn">${t('Send email code','أرسل رمز البريد')}</button></form>`;
}

async function loginPage(signup = false) {
  const opts = await api('auth/options');
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  const destination = authDestination || withLang('/account');
  const title = signup ? t('Create a Momty account','أنشئ حساب مومتي') : t('Sign in to Momty','سجّل الدخول إلى مومتي');
  if (token && /^[\w-]{43}$/.test(token)) return workspace(title,t('Confirm to sign in.','أكّد تسجيل الدخول.'),
    panel(t('Verify your email','تحقّق من بريدك الإلكتروني'),`<form data-form="verify-auth" data-token="${html(token)}"><button class="btn primary">${t('Confirm sign-in','أكّد تسجيل الدخول')}</button></form>`));
  if(hostedPilot) return workspace(title,t('Use your one-time sign-in link.','استخدم رابط تسجيل الدخول التجريبي المخصص لمرة واحدة.'),panel(t('Private access','وصول تجريبي خاص'),t('Real email and password registration is disabled in this preview.','التسجيل الحقيقي بالبريد الإلكتروني وكلمة المرور معطّل في هذه النسخة.')));
  const recovery = pageUrl.searchParams.has('recover');

  const link = signup ? '/login' : '/signup';
  const authLink = link+'?lang='+lang+'&next='+encodeURIComponent(destination);
  const form = recoveryToken ? `<form data-form="password-reset"><label class="field">${t('New password','كلمة مرور جديدة')}<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><label class="field">${t('Confirm password','أكّد كلمة المرور')}<input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><button class="btn primary">${t('Reset password','إعادة تعيين كلمة المرور')}</button></form>` :
    recovery ? `<form data-form="password-recover"><label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label><button class="btn primary">${t('Send recovery email','أرسل رسالة الاستعادة')}</button></form>` :
    `<form data-form="${signup?'password-signup':'password-login'}" data-next="${html(destination)}">
      <label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label class="field">${t('Password','كلمة المرور')}<input name="password" type="password" autocomplete="${signup?'new-password':'current-password'}" minlength="8" maxlength="72" required></label>
      ${signup?`<label class="field">${t('Confirm password','أكّد كلمة المرور')}<input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><p class="muted">${t('Verify your email before your first sign-in.','أكّد بريدك الإلكتروني قبل تسجيل دخولك الأول.')}</p>`:''}
      ${signup?`<fieldset class="signup-delivery"><legend>${t('Default delivery address','عنوان التوصيل الافتراضي')}</legend>${deliveryFields()}</fieldset>`:''}
      <button class="btn primary auth-submit">${signup?t('Create account','إنشاء حساب'):t('Sign in','تسجيل الدخول')}</button>
      ${signup?'':`<a class="link" href="/login?recover=1&lang=${lang}&next=${encodeURIComponent(destination)}">${t('Forgot password?','نسيت كلمة المرور؟')}</a>`}
    </form>`;
  const email = opts.email ? `<form data-form="email-auth" data-next="${html(destination)}">
    <label class="field">${t('Email address','البريد الإلكتروني')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
    <button class="btn">${t('Email me a sign-in link','أرسل رابط الدخول إلى بريدي')}</button></form>` : '';
  const google = opts.google ? button(t('Continue with Google','المتابعة بحساب Google'),'/api/auth/google?next='+encodeURIComponent(destination)) : '';
  const legacy = opts.legacy ? button(t('Use existing ChatGPT access','استخدم دخول ChatGPT الحالي'),signin(destination),false,'target="_top"') : '';
  const error = pageUrl.searchParams.has('auth_error') ? '<p class="notice">'+t('Google sign-in did not finish. Try again or use your email.','لم يكتمل تسجيل الدخول بحساب Google. حاول مجددًا أو استخدم بريدك.')+'</p>' : '';
  const notice=pageUrl.searchParams.get('notice');
  const verification = callbackFailed || notice==='expired'
    ? '<p class="notice">'+t('This link is invalid or expired. Request a new email.','الرابط غير صالح أو انتهت صلاحيته. اطلب رسالة جديدة.')+'</p>'
    : notice==='reset' ? '<p class="notice">'+t('Password updated. Sign in with your new password.','تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.')+'</p>'
    : (callbackSuccess && callbackType==='signup') || notice==='confirmed' ? '<p class="notice">'+t('Email confirmation returned. Sign in with your password.','تم تأكيد البريد. سجّل الدخول بكلمة المرور.')+'</p>' : '';
  const intro = workspacePath === '/admin' ? t('Staff workspace','مساحة الإدارة')
    : workspacePath === '/seller' ? sellerWorkspaceLabel() : t('Welcome to Momty','أهلاً بك في مومتي');
  const accountLinks = signup
    ? t('Already have an account?','لديك حساب بالفعل؟') + ' <a class="link" href="' + html(authLink) + '">' + t('Sign in','سجّل الدخول') + '</a>'
    : t('New to Momty?','جديد على مومتي؟') + ' <a class="link" href="' + html(authLink) + '">' + t('Create an account','أنشئ حسابًا') + '</a>';
  return `<section class="auth-layout"><div class="auth-image"><img src="/assets/hero.webp" alt=""><div><h2>${intro}</h2></div></div><div class="auth-card">
    <h1>${recoveryToken?t('Choose a new password','اختر كلمة مرور جديدة'):recovery?t('Recover your account','استعد حسابك'):title}</h1>
    ${error}${verification}${opts.password?form:'<p class="notice">'+t('Email and password registration is not available in this deployment yet.','التسجيل بالبريد وكلمة المرور غير متاح في هذه النسخة بعد.')+'</p>'}
    <div class="actions auth-actions">${!recovery&&!recoveryToken?google+legacy:''}</div>${!recovery&&!recoveryToken?email:''}${!recovery&&!recoveryToken&&opts.emailOtp?emailOtpForm(destination):''}
    ${recovery||recoveryToken?`<p>${signInPanel(destination,t('Back to sign in','العودة لتسجيل الدخول'))}</p>`:workspacePath==='/admin'?'':`<p>${accountLinks}</p>`}
    ${workspacePath?'':`<a class="link" href="/seller/signup">${t('Interested in selling?','هل تريد البيع؟')}</a>`}
  </div></section>`;

}

let savedProfileAddress=null;
const addressBack=addressReturnPath(pageUrl.searchParams.get('return'));
function savedAddressEditorLink() {
  const back=addressReturnPath(route);
  return withLang('/account')+(back?'&return='+encodeURIComponent(back):'')+'#delivery-address';
}
let addressBook={list:[],revision:''};
const bookPath='account/address?book=1';
const addressAction=(text,action='open',kind='')=>`<button type="button" class="btn small ${kind}" data-book="${action}">${text}</button>`;
function savedAddressSummary(){
  if(profileAddressUnavailable)return addressAction(t('Retry loading addresses','أعد تحميل العناوين'),'retry');
  const a=savedProfileAddress;
  if(!a)return addressAction(t('Add delivery address','أضف عنوان التوصيل'),'new','primary');
  return `<div class="delivery-selected"><div><strong>${html(a.label||t('Delivery address','عنوان التوصيل'))}</strong>
    <p>${html(a.city)} · ${html(a.address)}</p></div>${addressAction(t('Change','تغيير'))}</div>`;
}
function bookDialog(adding){
  const entries=addressBook.list.map((a,index)=>{
    const zone=me.manualCOD&&zoneUI.find(me.manualPrices||[],a.governorate,a.city);
    return `<div class="book-entry ${!index?'chosen':''}">
      <div class="book-row"><strong>${html(a.label||a.city)}</strong>${!index?`<small>${t('Default','الافتراضي')}</small>`:''}</div>
      <p>${html(a.city)} · ${html(a.address)}</p>
      <div class="book-row">${zone?`<b>${money(zone.price*100)} ${t('per shop','لكل متجر')}</b>`:''}
        ${index?addressAction(t('Set as default','اجعله الافتراضي'),'select:'+index):''}
        ${addressAction(t('Delete','حذف'),'remove:'+index,'book-delete')}</div></div>`;
  }).join('');
  return `<div class="book-row"><h2 id="book-title">${adding?t('Add delivery address','أضف عنوان التوصيل'):t('My addresses','عناويني')}</h2>
    ${addressAction(t('Close','إغلاق'),'close')}</div>
    ${adding?`<form data-form="address-add"><label class="field">${t('Address label (optional)','اسم العنوان (اختياري)')}<input name="label" maxlength="40" placeholder="${t('Home or work','المنزل أو العمل')}"></label>
       ${deliveryFields()}<button class="btn primary">${t('Save as default','حفظ كعنوان افتراضي')}</button></form>`:
       entries+addressAction(t('Add delivery address','أضف عنوان التوصيل'),'new','primary')}
       <p role="alert" data-book-error></p>`;
}
function showBook(adding){
  let dialog=main.querySelector('[data-address-book]');
  if(!dialog){
    dialog=document.createElement('dialog');
    dialog.dataset.addressBook='';
    dialog.setAttribute('aria-labelledby','book-title');
    main.append(dialog);
  }
  dialog.innerHTML=bookDialog(adding);
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
async function changeBook(action,control,payload={}){
  const dialog=main.querySelector('[data-address-book]');
  if(dialog?.hasAttribute('aria-busy'))return;
  const qty=main.querySelector('#qty')?.value;
  try{
    dialog?.setAttribute('aria-busy','true');
    control.disabled=true;
    if(action!=='retry')await api(bookPath,'POST',{action,revision:addressBook.revision,...payload});
    checkoutAddress=checkoutQuote=null;
    savedProfileAddress=null;
    productEstimateArea=estimateArea=defaultEstimateArea='';
    deliveryEstimate=null;
    profileAddressUnavailable=false;
    await loadSavedProfileAddress();
    dialog?.close();
    await render();
    const input=main.querySelector('#qty');
    if(input&&qty){input.value=qty;updateProductTotal();}
  }catch(error){
    const target=dialog?.querySelector('[data-book-error]');
    const message=error.message==='address_changed'?t('Address changed. Reload this page.','تغيّر العنوان. حدّث الصفحة.'):errorText(error.message);
    if(target&&dialog.open)target.textContent=message;else toast(message);
  }finally{control.disabled=false;dialog?.removeAttribute('aria-busy');}
}
main.addEventListener('click',event=>{
  const btn=event.target.closest('[data-book]');
  if(!btn)return;
  const [action,index]=btn.dataset.book.split(':');
  if(action==='close')return btn.closest('dialog').close();
  if(action==='open'||action==='new')return showBook(action==='new');
  if(action==='remove'&&!confirm(t('Delete this address?','حذف هذا العنوان؟')))return;
  void changeBook(action,btn,{index:Number(index)});
});
let profileAddressUnavailable=false;
let deliveryEstimateProblem=null;

function deliveryFields(address={}) {
  const locations=syria.map(([en,ar])=>'<option value="'+html(en)+'" '+(address.governorate===en?'selected':'')+'>'+html(t(en,ar))+'</option>').join('');
  const districts=(me.manualPrices?.length?me.manualPrices:deliveryZones).flatMap(zone=>zone.areas.map(([ar,en])=>'<option value="'+html(t(en,ar))+'">'+html(t(zone.en,zone.ar))+'</option>')).join('');
  return '<div class="fields">'+
    '<label>'+t('Recipient name','اسم المستلم')+'<input name="name" autocomplete="shipping name" minlength="2" maxlength="120" value="'+html(address.name)+'" required></label>'+
    '<label>'+t('Governorate','المحافظة')+'<select name="governorate" required><option value="">'+t('Select','اختر')+'</option>'+locations+'</select></label>'+
    '<label>'+t('Delivery district (exact name)','منطقة التوصيل (الاسم الدقيق)')+'<input name="city" list="profile-districts" minlength="2" maxlength="100" value="'+html(address.city)+'" required><datalist id="profile-districts">'+districts+'</datalist></label>'+
    '<label>'+t('Street and building','الشارع والبناء')+'<input name="address" autocomplete="shipping street-address" minlength="5" maxlength="250" value="'+html(address.address)+'" required></label>'+
    '<label>'+t('Syrian phone number','رقم الهاتف السوري')+'<input name="phone" type="tel" autocomplete="shipping tel" maxlength="20" value="'+html(address.phone)+'" required></label>'+
    '<label>'+t('Delivery notes (optional)','ملاحظات التوصيل (اختياري)')+'<textarea name="notes" maxlength="300" rows="2">'+html(address.notes)+'</textarea></label></div>';
}
function profileAddressPanel(){
  if (profileAddressUnavailable) return panel(t('Delivery address','عنوان التوصيل'),'<p class="notice">'+t('We could not load your saved address. Retry before making changes.','تعذّر تحميل عنوانك المحفوظ. أعد المحاولة قبل أي تعديل.')+'</p>'+button(t('Retry','أعد المحاولة'),withLang('/account')));
  return panel(t('My delivery address','عنوان التوصيل الخاص بي'),'<p>'+t('Save a default Syrian delivery address. Your bag will use its district automatically when the route is covered. Only your signed-in account can access this saved address.','احفظ عنوان توصيل افتراضياً في سوريا. تستخدم السلة منطقته تلقائياً إذا كانت مشمولة بالتوصيل. عنوانك المحفوظ خاص بحسابك.')+'</p>'+
    (savedProfileAddress?addressAction(t('My addresses','عناويني')+' ('+addressBook.list.length+')'):'')+
    '<form data-form="profile-address">'+deliveryFields(savedProfileAddress||{})+
    '<button class="btn primary">'+t('Save default address','احفظ العنوان الافتراضي')+'</button></form>'+
    (savedProfileAddress?'<form data-form="remove-profile-address"><button class="btn small">'+t('Remove saved address','احذف العنوان المحفوظ')+'</button></form>':''));
}

function buyerAccount() {
  if (!me.signedIn) return workspace(t('My account','حسابي'),
    t('Sign in to manage your Momty account.','سجّل الدخول لإدارة حسابك على مومتي.'),
    `<div class="actions">${signInPanel(withLang('/account'))}${button(t('Create a buyer account','أنشئ حساب مشتري'),'/signup')}</div>`);
  const tile=([title,copy,path])=>`<a class="panel account-tile" href="${path}"><h2>${title}</h2><p>${copy}</p><span class="link">${t('Open','افتح')} →</span></a>`;
  const group=(title,tiles)=>`<section class="account-role-group" aria-label="${html(title)}"><h2>${title}</h2><div class="account-grid">${tiles.map(tile).join('')}</div></section>`;
  const shopping=group(t('Shopping','التسوّق'),[
    [t('My orders','طلباتي'),t('Track requests, delivery and returns.','تابع الطلبات والتوصيل والإرجاع.'),'/orders'],
    [t('Favorites','المفضّلة'),t('Revisit your saved products.','راجع المنتجات المحفوظة.'),'/favorites'],
    [t('Shopping bag','سلة التسوق'),t('Review items and submit your request.','راجع المنتجات وأرسل طلبك.'),'/bag']]);
  return workspace(t('My account','حسابي'),html(me.email||t('You’re signed in','تم تسجيل الدخول')),
    (!tour&&!deliveryDemo&&!savedProfileAddress?'<div id="delivery-address">'+profileAddressPanel()+'</div>':'')+shopping+(me.native&&!tour&&!deliveryDemo?panel(t('Account security','أمان الحساب'),`<p>${t('End all Momty sessions on your devices, including this one.','أنه جميع جلسات مومتي على أجهزتك، بما فيها هذه الجلسة.')}</p><form data-form="logout-all"><label class="check"><input name="confirmed" type="checkbox" required> ${t('Sign out of all devices','تسجيل الخروج من جميع الأجهزة')}</label><button class="btn">${t('Confirm sign out','أكّد تسجيل الخروج')}</button></form>`):'')+(!tour&&!deliveryDemo&&savedProfileAddress?'<div id="delivery-address">'+(addressBack?button(t('Back to shopping','العودة إلى التسوّق'),withLang(addressBack)):'')+profileAddressPanel()+'</div>':''));
}

const action = (label, route, state, revision) => `<button type="button" class="btn small" data-action="${html(route)}" data-state="${state}"${revision !== undefined ? ' data-revision="'+revision+'"' : ''}>${label}</button>`;
function readFacts(item) {
  try { return JSON.parse(item?.facts || '{}') || {}; }
  catch { return {}; }
}
const orderLabel = item => localized(item) + ' × ' + item.quantity;
const list = items => items.length ? '<ul class="items">' + items.join('') + '</ul>' : empty(t('Nothing here yet.','لا توجد بيانات بعد.'));

// Private workspaces use the already-authorized cover or the purchased snapshot.
function workspaceProductThumb(photo, label=t('Product photo','صورة المنتج')) {
  return `<img class="order-thumb" data-product-photo src="${productPhotoSrc(photo)}" alt="${html(photo ? label : missingProductPhotoLabel)}" width="64" height="64" loading="lazy">`;
}
function listingThumb(item,variant) {
  return workspaceProductThumb(selectedProductPhoto(item,variant));
}
function orderSnapshotThumb(item) {
  const photo=item.has_inline_photo ? '/api/order-items/'+encodeURIComponent(item.id)+'/photo' : item.photo;
  return workspaceProductThumb(photo,t('Product photo at purchase','صورة المنتج وقت الشراء'));
}
function orderItemHeading(item,details='') {
  const photo = item.has_inline_photo ? '/api/order-items/'+encodeURIComponent(item.id)+'/photo' : item.photo;
  const image = orderSnapshotThumb(item);
  return `<div class="order-line">${image}<div>
    <strong>${orderLabel(item)}${item.variant_label?' · '+optionName(item.variant_label,item.variant_attributes):''}</strong>
    ${!photo && !tour && !deliveryDemo ? `<small>${t('Order photo unavailable','صورة الطلب غير متاحة')}</small>` : ''}
    ${details}</div></div>`;
}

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
    <small>${t('Products','المنتجات')} · ${money(summary.gross)} · ${t('Returned product value','قيمة المنتجات المرتجعة')} · ${money(summary.refunds)}</small>
    <small>${t('Delivery retained','رسوم التوصيل المحصّلة')} · ${money(summary.fees)} · ${t('Commission','العمولة')} · ${money(summary.commission)}</small>
    <small>${t('Seller net','صافي البائع')} · ${money(summary.gross-summary.refunds-summary.commission)}</small>
    </div></li>`)));
}

const returnPolicy = () => t(
  'For every newly approved return, the seller pays return delivery, including a change of mind. The buyer receives the full returned product value.',
  'يتحمّل البائع أجرة التوصيل لكل مرتجع جديد تتم الموافقة عليه، بما في ذلك تغيير الرأي. يستردّ المشتري كامل قيمة المنتجات المرتجعة.'
);

function returnTransportActions(item,state) {
  const next={
    pickup_approved:['pickup_scheduled'],pickup_failed:['pickup_scheduled'],
    pickup_scheduled:['picked_up','pickup_failed'],picked_up:['in_transit']
  }[state];
  if (!next) return '';
  const schedule=next[0]==='pickup_scheduled';
  const labels={
    pickup_scheduled:state==='pickup_failed'?t('Record rearranged pickup','سجّل إعادة تنسيق الاستلام'):t('Record arranged pickup','سجّل تنسيق الاستلام'),
    picked_up:t('Record pickup from buyer','سجّل الاستلام من المشتري'),
    pickup_failed:t('Record failed pickup','سجّل تعذّر الاستلام'),
    in_transit:t('Record transit to seller','سجّل نقل المرتجع إلى البائع')
  };
  return `<form data-form="return-transport" data-id="${html(item.id)}" data-revision="${html(item.return_transport_revision??0)}">
    <label class="field">${t('Return shipment update','تحديث شحنة المرتجع')}<select name="state">${next.map(value=>`<option value="${value}">${labels[value]}</option>`).join('')}</select></label>
    ${schedule?`<label class="field">${t('Return carrier reference','مرجع شحنة المرتجع')}<input name="tracking" required minlength="2" maxlength="100"></label>`:''}
    <label class="field">${t('Evidence for the recorded update','دليل التحديث المسجّل')}<input name="note" required minlength="3" maxlength="300"></label>
    <button class="btn small">${t('Save shipment update','احفظ تحديث الشحنة')}</button></form>`;
}

function codReturnActions(item) {
  if(item.return_state!=='requested') return '';
  const state=item.return_progress||'requested';
  const returnQuantity=item.return_quantity??item.quantity;
  const productValue=returnQuantity*item.unit_price;
  const netRefund=productValue-(item.buyer_return_fee||0);
  const canReceive=['pickup_approved','picked_up','in_transit'].includes(state);
  const transport=returnTransportActions(item,state);
  const options=state==='requested'?[['cod_return_approve',t('Approve return pickup','وافق على استلام المرتجع')],['cod_return_reject',t('Reject return','ارفض الإرجاع')]]:
    canReceive?[['cod_return_received',t('Confirm seller received return','أكّد وصول المرتجع للبائع')]]:
    state==='received'?[['cod_return_refund',t('Record confirmed product refund','سجّل استرداد ثمن المنتج المؤكد')]]:[];
  if(!options.length) return transport;
  return transport+`<form data-form="cod-return" data-id="${html(item.id)}">
    <label class="field">${t('Action','الإجراء')}<select name="state">${options.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label>
    ${state==='requested'?`<label class="field">${t('Reason for approval','سبب الموافقة')}
      <select name="reason_code"><option value="">${t('Select for approval','اختر عند الموافقة')}</option>
      <option value="seller_error">${t('Defect or error · seller pays','عيب أو خطأ · على البائع')}</option>
      <option value="change_of_mind">${t('Change of mind · seller pays','تغيير الرأي · على البائع')}</option></select></label>
      <small>${t('Arrange pickup separately with the carrier.','نسّق استلام المرتجع مع شركة التوصيل.')}</small>`:''}
    ${canReceive?`<label class="field">${item.buyer_pays_return?t('Return fee deducted from buyer refund (SYP)','أجرة الإرجاع المخصومة من المشتري (ل.س)'):t('Return fee charged to seller (SYP)','أجرة الإرجاع على البائع (ل.س)')}<input name="fee" type="number" min="0" max="${item.buyer_pays_return?Math.min(9999999,Math.floor(productValue/100)):9999999}" step="1" required></label>`:''}
    ${state==='received'?`<input type="hidden" name="net_refund" value="${netRefund}">
    <label class="check"><input required type="checkbox" name="refund_confirmed" value="yes">${t('I confirm the buyer received the net refund','أؤكد أن المشتري استلم صافي المبلغ المسترد')} · ${money(netRefund,item.currency)}</label>
    <label class="field">${t('Inspected units suitable for resale','عدد القطع المفحوصة الصالحة لإعادة البيع')}<input name="restock_quantity" type="number" min="0" max="${html(returnQuantity)}" step="1" value="0" required></label>`:''}
    <label class="field">${t('Evidence or reference','دليل أو مرجع')}<input name="note" minlength="3" maxlength="300" required></label>
    <button class="btn small">${t('Save decision','احفظ القرار')}</button></form>`;
}
function buyerTotal(lines, shipment=false, showBreakdown=true) {
  if(!lines.length || lines.some(i=>!['cod','test'].includes(i.payment_mode)))return '';
  const currency=lines[0].currency;
  const subtotal=lines.reduce((sum,i)=>sum+i.unit_price*i.quantity,0);
  const delivery=lines.reduce((sum,i)=>sum+(i.delivery_fee??0),0);
  const changed=lines.some(i=>i.return_state||['declined','cancelled'].includes(i.state)||['cancelled','delivery_failed','returned'].includes(i.shipment_status));
  const label=shipment
    ? changed?t('Original shipment total','إجمالي الشحنة الأصلي'):t('Shipment total','إجمالي الشحنة')
    : changed?t('Original order total','إجمالي الطلب الأصلي'):t('Order total','إجمالي الطلب');
  return `${showBreakdown&&lines.length>1?`<small>${t('Products','المنتجات')} · <bdi>${money(subtotal,currency)}</bdi></small>`:''}
    ${showBreakdown?`<small>${t('Delivery','التوصيل')} · <bdi>${money(delivery,currency)}</bdi></small>`:''}
    <strong class="buyer-total"><span>${label}</span><bdi>${money(subtotal+delivery,currency)}</bdi></strong>`;
}

function orderRows(orders, mode, shipmentTotal='') {
  return list(orders.map(item => {
    const path = 'seller/orders/' + item.id;
    const cancellationPending = item.state==='accepted' && item.cancellation_requested;
    const supportStatus = cancellationPending ? '<small>'+t('Cancellation request with Momty support','طلب الإلغاء عند دعم مومتي')+'</small>' : '';
    const shipping=item.shipping_address ? JSON.parse(item.shipping_address) : null;
    const shipForm = `<form class="actions" data-form="ship" data-id="${item.id}">
      <label>${t('Tracking reference','رقم التتبّع')}<input name="tracking" required minlength="2" maxlength="100"></label>
      <button class="btn small">${t('Dispatch','اشحن')}</button></form>`;
    const cod=item.payment_mode==='cod';
    const controls = mode === 'seller' ? [
      !cod && item.state === 'requested' ? action(t('Accept and prepare','اقبل وجهّز'),path,'accepted') : '',
      !cod && item.fulfillment === 'preparing' ? shipForm : '',
      !cod && item.state==='accepted' && (!item.fulfillment || item.fulfillment==='shipped') ? action(t('Mark delivered','سجّل التسليم'),path,'completed') : '',
      !cod && ['requested','accepted'].includes(item.state) && !['shipped','delivery_failed'].includes(item.fulfillment) ? action(t('Cancel','إلغاء'),path,'declined') : '',
      item.return_state==='requested' && (!cod && item.payment_mode!=='test'||tour) ? action(t('Approve return','وافق على الإرجاع'),path,'return_approved') + action(t('Reject return','ارفض الإرجاع'),path,'return_rejected') : ''
    ].join('') : mode === 'buyer' ? [
      !cod && item.state==='requested' ? action(t('Cancel item','إلغاء المنتج'),'orders/'+item.id,'cancel') : '',
      !cod && item.state==='accepted' && !cancellationPending && !tour ? action(t('Ask support to cancel','اطلب الإلغاء من الدعم'),'orders/'+item.id,'request_cancellation') : '',
      item.fulfillment==='delivered' && !item.return_state ? (tour?action(t('Request return','اطلب الإرجاع'),'orders/'+item.id,'return'):
        `<form data-form="buyer-return" data-id="${html(item.id)}">
          ${cod?`<label class="field">${t('Quantity to return','الكمية المراد إرجاعها')}<input name="quantity" type="number" min="1" max="${html(item.quantity)}" step="1" value="1" required></label>`:''}
          ${cod?'<small>'+returnPolicy()+'</small>':''}
          <label class="field">${t('Reason for return','سبب الإرجاع')}<textarea name="reason" required minlength="3" maxlength="300"></textarea></label><button class="btn small">${t('Request return','اطلب الإرجاع')}</button></form>`) : ''
    ].join('') : [
      cancellationPending && (!item.fulfillment || item.fulfillment==='preparing')
        ? action(t('Approve cancellation','وافق على الإلغاء'),'admin/orders/'+item.id,'approve_cancellation') : '',
      item.payment_mode==='test'&&!tour ? pilotOrderActions(item) : cod&&!tour?codReturnActions(item):''
    ].join('');
    const gross=item.unit_price*item.quantity;
    const retained=item.return_state==='approved' ? item.quantity-(item.return_quantity??item.quantity) : item.quantity;
    const net=gross-(item.refund_amount||0)-Math.round(retained*item.unit_price*item.commission_bps/10000)-(item.return_delivery_fee||0);
    const state=item.return_state ? 'return_'+(item.return_progress||item.return_state) : item.fulfillment || item.state;
    const governorate = shipping && syria.find(([key])=>key===shipping.governorate);
    const details=`
      <small>${money(gross,item.currency)} · ${html(item.buyer_email || item.seller || '')}</small>
      <small>${html(item.order_id.slice(0,8))} · ${html(orderDate(item.created_at))}</small>
      ${supportStatus}
      ${item.payment_mode==='test'?'<small>'+t('Test payment','دفع تجريبي')+'</small>':''}
      ${item.payment_mode==='cod'?'<small>'+t('Cash on delivery','الدفع نقدًا عند الاستلام')+'</small>':''}
      ${shipmentTotal?(item===orders.at(-1)?shipmentTotal:''):item.delivery_fee?'<small>'+t('Delivery','التوصيل')+' · '+money(item.delivery_fee,item.currency)+'</small>':''}
      ${cod&&item.return_state?`<small>${t('Return quantity','كمية الإرجاع')} · ${html(item.return_quantity??item.quantity)} / ${html(item.quantity)}</small>`:''}
      ${mode!=='buyer'&&item.return_restock_quantity!=null?`<small>${t('Units returned to stock','القطع المعادة إلى المخزون')} · ${html(item.return_restock_quantity)}</small>`:''}
      ${item.return_tracking?`<small>${t('Return carrier reference','مرجع شحنة المرتجع')} · <bdi>${html(item.return_tracking)}</bdi></small>`:''}
      ${item.return_transport_revision>0?returnTransportTimeline(item.id):''}
      ${item.return_reason?`<small>${t('Return reason','سبب الإرجاع')} · ${html(item.return_reason)}</small>`:''}
      ${item.return_delivery_fee!=null?`<small>${t('Return delivery charged to seller','رسوم الإرجاع على البائع')} · ${money(item.return_delivery_fee,item.currency)}</small>`:''}
      ${item.buyer_pays_return?`<small>${t('Change of mind · product value','تغيير الرأي · قيمة المنتجات المرتجعة')} · ${money((item.return_quantity??item.quantity)*item.unit_price,item.currency)}</small>
      <small>${t('Return fee deducted from refund','أجرة الإرجاع المخصومة من المبلغ المسترد')} · ${item.buyer_return_fee==null?t('Awaiting carrier fee','بانتظار تأكيد الأجرة'):money(item.buyer_return_fee,item.currency)}</small>`:''}
      ${item.refund_recorded_at?`<small>${cod?t('Confirmed refund','استرداد مؤكد'):t('Simulated refund','استرداد تجريبي')} · ${money(item.refund_amount-(item.buyer_return_fee||0),item.currency)} · ${html(item.refund_recorded_at)}</small>`:''}
      ${item.tracking?'<small>'+t('Tracking','التتبّع')+' · '+html(item.tracking)+'</small>':''}
      ${shipping?'<small>'+html([governorate?.[lang==='ar'?1:0],shipping.city,shipping.address,shipping.phone].join(' · '))+'</small>':''}
      ${mode!=='buyer'&&item.state==='completed'?'<small>'+t('Calculated seller net','صافي البائع المحسوب')+' · '+money(net,item.currency)+'</small>':''}`;
    return `<li>${orderItemHeading(item,details)}<div class="actions">${mode==='buyer' && item.shipment_status && !item.return_state ? '' : status(state)}${controls}</div></li>`;
  }));
}

const orderDate = value => {
  const date = new Date(String(value).replace(' ','T').replace(/(\d\d:\d\d:\d\d)$/,'$1Z'));
  return Number.isNaN(date.getTime()) ? html(value) : new Intl.DateTimeFormat(lang,{
    dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Damascus'
  }).format(date);
};

async function historyWorkspace(mode, demoOrders) {
  if (tour) return orderRows(demoOrders,mode);
  const filters = new URLSearchParams();
  for (const key of ['ref','state','from','to','page']) {
    if (pageUrl.searchParams.get(key)) filters.set(key,pageUrl.searchParams.get(key));
  }
  const base = ownTab?'/admin':'/'+mode;
  const historyLink = query => tabLink(base,ownTab?'own-orders':'orders') + (query.size?'&'+query.toString():'');
  const field = key => html(filters.get(key)||'');
  const statuses = [
    ['',t('All statuses','كل الحالات')], ['requested',t(...states.requested)], ['preparing',t(...states.preparing)],
    ['shipped',t(...states.shipped)], ['completed',t(...states.delivered)], ['declined',t('Cancelled or declined','ملغاة أو مرفوضة')]
  ];
  const search = `<form action="${base}" method="get" class="fields">
    <input type="hidden" name="lang" value="${lang}"><input type="hidden" name="tab" value="${ownTab?'own-orders':'orders'}">
    <label>${t('Order reference','رقم الطلب')}<input name="ref" maxlength="37" pattern="#?([0-9a-fA-F]{8}|[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})" placeholder="b50a142d" value="${field('ref')}"></label>
    <label>${t('Status','الحالة')}<select name="state">${statuses.map(([key,label])=>`<option value="${key}" ${key===(filters.get('state')||'')?'selected':''}>${label}</option>`).join('')}</select></label>
    <label>${t('From date','من تاريخ')}<input type="date" name="from" value="${field('from')}"></label>
    <label>${t('To date','إلى تاريخ')}<input type="date" name="to" value="${field('to')}"></label>
    <div class="actions"><button class="btn primary">${t('Find orders','ابحث بالطلبات')}</button>
    ${button(t('Clear filters','امسح الفلاتر'),historyLink(new URLSearchParams()))}</div>
  </form>`;
  const {items,events,page,hasNext} = await api(mode+'/order-history?'+filters.toString());
  if (!items.length) return search+empty(t('No matching orders.','ما في طلبات مطابقة.'));
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.order_id)) groups.set(item.order_id,[]);
    groups.get(item.order_id).push(item);
  }
  const content = [...groups].map(([id,lines])=>{
    const [first] = lines;
    const itemIds = new Set(lines.map(line=>line.id));
    const timeline = events.filter(event=>itemIds.has(event.target)).map(event=>{
      const label = event.kind==='cancellation_support'
        ? t('Cancellation requested through support','طُلب الإلغاء من الدعم')
        : event.kind==='cod_return_transport' ? t(...states['return_'+event.decision])
          : states[event.decision] ? t(...states[event.decision]) : html(event.decision);
      return `<li><time>${orderDate(event.created_at)}</time> · ${label}</li>`;
    }).join('');
    return `<section class="panel order-record" id="notice-order-${html(id)}">
      <div class="heading-row"><h3><a class="link" href="${html(historyLink(new URLSearchParams({ref:id})))}">${t('Order','الطلب')} #${html(id.slice(0,8))}</a></h3><time>${orderDate(first.created_at)}</time></div>
      ${mode==='admin'?'<p>'+t('Buyer email','بريد المشتري')+' · '+html(first.buyer_email)+'</p>':''}
      ${orderRows(lines.map(line=>mode==='admin'?{...line,buyer_email:null}:line),mode)}
      ${timeline?'<h4>'+t('Order activity','سجل حركة الطلب')+'</h4><ul class="order-events">'+timeline+'</ul>':''}
    </section>`;
  }).join('');
  const pageLink = number => {
    const query = new URLSearchParams(filters);
    query.set('page',number);
    return historyLink(query);
  };
  const pages = `<div class="actions">${page>1?button(t('Previous','السابق'),pageLink(page-1)):''}
    ${hasNext?button(t('Next','التالي'),pageLink(page+1)):''}</div>`;
  return search+content+((page>1||hasNext)?pages:'');
}

let checkoutQuote=null;
let checkoutAddress=null;
let deliveryEstimate=null;
let estimateArea='';
let defaultEstimateArea='';
const bagKey=item=>item.id+':'+(item.variant||'');
const bagPayload=()=>bag.map(({id,variant,quantity,price,bundle})=>({id,variant,quantity,price,bundle}));

const helpLink = () => '<a class="link" href="'+withLang('/help')+'">'+t('Delivery, returns and support','التوصيل والإرجاع والدعم')+'</a>';
async function helpPage() {
  let contact={}, policies=null, failed=false;
  if (!tour && !deliveryDemo) {
    try { [contact,{policies}]=await Promise.all([api('support'),api('policies').catch(()=>({policies:null}))]); } catch { failed=true; }
  }
  const links=[];
  if(contact.email) links.push('<a class="link" dir="ltr" href="mailto:'+html(contact.email)+'">'+html(contact.email)+'</a>');
  if(contact.whatsapp) links.push('<a class="link" href="https://wa.me/'+html(contact.whatsapp.slice(1))+'">'+t('WhatsApp','واتساب')+'</a>');
  return workspace(t('Shopping help','دليل التسوّق'),me.checkoutPaused?errorText('checkout_paused'):t('Keep your order number handy.','احتفظ برقم طلبك.'),
    panel(t('Delivery and payment','التوصيل والدفع'),me.checkoutPaused?t('Planned coverage is Damascus and Rif Dimashq. Fees will be shown before you confirm an order.','نخطّط للتوصيل في دمشق وريف دمشق. ستظهر الأجرة قبل تأكيد الطلب.'):me.manualCOD?manualDeliverySummary()+t('Pay on delivery.','الدفع عند الاستلام.'):t('Our initial delivery area is Damascus and Rif Dimashq. Each shop ships separately. Check delivery fees and the total before confirming. Pay on delivery.','نطاق التوصيل الأولي هو دمشق وريف دمشق. لكل متجر شحنة وأجرة توصيل مستقلة. راجع الأجور والمجموع قبل التأكيد. الدفع عند الاستلام.'))+
    panel(t('Orders and returns','الطلبات والإرجاع'),'<p>'+t('Before the seller accepts, cancel a pending shipment in My orders. After acceptance, use the support option when available.','قبل قبول البائع، يمكنك إلغاء الشحنة المعلّقة من طلباتي. بعد القبول، اطلب الإلغاء عبر الدعم إذا كان الخيار متاحاً.')+'</p><p>'+t('Open My orders to check each shipment. After delivery, select the item and request a return.','افتح طلباتي لمتابعة كل شحنة. بعد التسليم اختر المنتج واطلب إرجاعه.')+'</p><p>'+returnPolicy()+'</p>'+button(t('My orders','طلباتي'),withLang('/orders')))+
    (policies?panel(t('Policies','السياسات'),`<div class="actions"><a class="link" href="${html(policies.terms)}" target="_blank" rel="noopener noreferrer">${t('Terms of purchase','شروط الشراء')}</a><a class="link" href="${html(policies.privacy)}" target="_blank" rel="noopener noreferrer">${t('Privacy notice','إشعار الخصوصية')}</a></div>`):'')+
    panel(t('Contact Momty','تواصل مع مومتي'),failed?button(t('Retry loading contacts','أعد تحميل بيانات التواصل'),withLang('/help')):'<p>'+t('Include your order number. Never send passwords or verification codes.','أرسل رقم الطلب. لا ترسل كلمة المرور أو رمز التحقق.')+'</p>'+(links.length?'<div class="actions">'+links.join(' ')+'</div>':'<p class="notice">'+t('A direct support contact is not available yet.','قناة التواصل المباشر غير متاحة حالياً.')+'</p>')));
}

function deliveryNotice() {
  return '<p class="notice">'+t('Delivery fees are being updated. You’ll see the fee before confirming your order.','نحدّث أجور التوصيل. ستظهر الأجرة قبل تأكيد الطلب.')+'</p>';
}

function selectedEstimateDestination(value) {
  const [code,...parts]=value.split(':');
  const zone=deliveryZones.find(item=>item.code===code);
  return {governorate:zone?.governorate||'other',area:parts.join(':')||'other'};
}

async function refreshDeliveryEstimate() {
  deliveryEstimate=null;
  deliveryEstimateProblem=null;
  if (!me.checkoutPaused||!me.deliveryPricingAvailable||!me.signedIn||!bag.length||!estimateArea) return;
  const quotedItems=bagPayload();
  const chosenArea=estimateArea;
  try {
    const estimate=await api('checkout/delivery-estimate','POST',{items:quotedItems,destination:selectedEstimateDestination(chosenArea)});
    if(chosenArea===estimateArea&&JSON.stringify(quotedItems)===JSON.stringify(bagPayload())) deliveryEstimate=estimate;
  } catch(error) {
    if(chosenArea===estimateArea&&JSON.stringify(quotedItems)===JSON.stringify(bagPayload())) deliveryEstimateProblem=error.message;
  }
}

async function loadSavedProfileAddress() {
  if (!me.signedIn||tour||deliveryDemo||(!['/account','/bag'].includes(route)&&!route.startsWith('/product/'))) return;
  try {
    addressBook=await api(bookPath);
    savedProfileAddress=addressBook.list[0]||null;
  } catch {
    profileAddressUnavailable=true;
    return;
  }
  if(route.startsWith('/product/')&&savedProfileAddress) {
    const destination=deliveryDistrict(savedProfileAddress.governorate,savedProfileAddress.city);
    if(destination)productEstimateArea=destination.code+':'+destination.area;
  }
  if(route!=='/bag'||!savedProfileAddress) return;
  if(!me.checkoutPaused) {
    checkoutAddress=savedProfileAddress;
    return;
  }
  const destination=deliveryDistrict(savedProfileAddress.governorate,savedProfileAddress.city);
  if(destination) {
    defaultEstimateArea=destination.code+':'+destination.area;
    estimateArea=defaultEstimateArea;
    await refreshDeliveryEstimate();
  }
}

function deliveryEstimatePanel() {
  if (!me.deliveryPricingAvailable) return '<section class="panel delivery-estimate-panel"><h2>'+t('Delivery estimate','تقدير أجرة التوصيل')+'</h2>'+
    (me.signedIn?(savedProfileAddress?savedAddressSummary():'<p class="muted">'+t('Save your delivery address for estimates.','احفظ عنوان التوصيل لتقدير الأجرة.')+' '+button(t('My address','عنواني'),savedAddressEditorLink())+'</p>'):signInPanel(withLang('/bag'),t('Sign in to save your address','سجّل الدخول لحفظ عنوانك')))+deliveryNotice()+'</section>';
  const options=deliveryZones.map(zone=>'<optgroup label="'+html(t(zone.en,zone.ar))+'">'+zone.areas.map(([ar,en])=>{
    const value=zone.code+':'+ar;
    return '<option value="'+html(value)+'" '+(estimateArea===value?'selected':'')+'>'+html(t(en,ar))+'</option>';
  }).join('')+'</optgroup>').join('');
  const reasons={
    origin_unconfirmed:t('Pickup route needs confirmation','يحتاج عنوان الانطلاق إلى تأكيد'),
    pickup_verification_pending:t('Indicative rate only · Joud pickup activation pending','سعر استرشادي فقط · بانتظار تفعيل عنوان الاستلام لدى جود'),
    operation_approval_pending:t('Pickup activation verified · operational approval pending','تم التحقق من تفعيل الاستلام · بانتظار الموافقة التشغيلية'),
    destination_unconfirmed:t('Destination needs a carrier quote','تحتاج الوجهة إلى تأكيد السعر من شركة التوصيل'),
    expired:t('Tariff expired — updated quote required','انتهت صلاحية عرض السعر، يلزم تحديث الأسعار'),
    not_started:t('Tariff is not yet valid','عرض السعر غير سارٍ بعد')
  };
  const result=deliveryEstimate;
  const complete=result&&result.delivery!==null;
  const hasSaved=Boolean(savedProfileAddress);
  const defaultAddressMarkup=hasSaved
    ? savedAddressSummary()+(!defaultEstimateArea?'<p class="notice">'+t('Your address is saved. The carrier has not confirmed a price for this exact district.','عنوانك محفوظ. لم تؤكد شركة التوصيل سعراً لهذه المنطقة المحددة.')+'</p>':'')
    : '<p class="muted">'+(profileAddressUnavailable?t('Your saved address could not be loaded. Choose a district manually or retry.','تعذّر تحميل عنوانك المحفوظ. اختر المنطقة يدوياً أو أعد المحاولة.'):t('Save your address once for automatic estimates.','احفظ عنوانك مرة واحدة لتقدير التوصيل تلقائياً.'))+' '+button(t('My delivery address','عنوان التوصيل الخاص بي'),savedAddressEditorLink())+'</p>';
  const problemMarkup=deliveryEstimateProblem?'<p class="notice" role="status">'+html(errorText(deliveryEstimateProblem))+'</p>':'';
  const resultMarkup=result?'<div data-estimate-result role="status"><h3>'+t('Estimated delivery by shop','رسوم التوصيل التقديرية لكل متجر')+'</h3>'+
    list(result.shipments.map(shipment=>'<li><div><strong>'+html(shipment.seller)+'</strong>'+
      (shipment.reason?'<small>'+html(reasons[shipment.reason]||t('Price needs confirmation','السعر يحتاج إلى تأكيد'))+'</small>':'')+'</div><b>'+ (shipment.delivery===null?t('Pending','بانتظار التسعير'):money(shipment.delivery))+'</b></li>'))+
    '<p>'+t('Items','المنتجات')+' · '+money(result.subtotal)+'</p>'+
    (complete?'<p>'+t('Estimated delivery','إجمالي التوصيل التقديري')+' · '+money(result.delivery)+'</p><p><b>'+t('Estimated total','الإجمالي التقديري')+' · '+money(result.total)+'</b></p>':'<p class="notice">'+t('Total cannot be confirmed until all shop routes are priced.','لا يمكن تأكيد الإجمالي قبل تسعير جميع مسارات المتاجر.')+'</p>')+
    (complete&&!result.verified?'<p class="notice">'+t('Indicative, non-payable total. Each pickup branch must be verified before confirmation.','إجمالي استرشادي غير قابل للدفع؛ يجب التحقق من فرع الاستلام لكل متجر قبل التأكيد.')+'</p>':'')+
    '<p class="muted">'+t('Estimate only; no booking or order has been created.','هذا تقدير فقط؛ لم يتم إنشاء أو حجز أي طلب.')+'</p></div>':'';
  const selector='<label class="field" '+(hasSaved?'hidden':'')+'>'+t('Delivery area','منطقة التوصيل')+'<select name="area" required><option value="">'+t('Select area','اختر المنطقة')+'</option>'+options+'<option value="other" '+(estimateArea==='other'?'selected':'')+'>'+t('Other / not listed','أخرى / غير مدرجة')+'</option></select></label>';
  const estimateForm='<form data-form="estimate-delivery">'+selector+'<button class="btn primary" '+(hasSaved&&!deliveryEstimateProblem?'hidden':'')+' '+(hasSaved&&!defaultEstimateArea?'disabled':'')+'>'+t(hasSaved?'Retry estimate':'Estimate delivery',hasSaved?'أعد تقدير التوصيل':'احسب التوصيل')+'</button><button type="button" class="btn" id="refresh-bag" '+(deliveryEstimateProblem==='product_unavailable'?'':'hidden')+'>'+t('Refresh bag','حدّث السلة')+'</button></form>';
  return '<section class="panel delivery-estimate-panel"><h2>'+t('Delivery estimate','تقدير أجرة التوصيل')+'</h2>'+
    (me.signedIn?defaultAddressMarkup+estimateForm:signInPanel(withLang('/bag'),t('Sign in to estimate your bag','سجّل الدخول لحساب رسوم سلتك')))+problemMarkup+resultMarkup+
    '</section>';

}

function minimumMeter(subtotal,minimumSyp) {
  const target=minimumSyp*100;
  const remaining=Math.max(0,target-subtotal);
  return `<div class="minimum-meter ${remaining?'':'met'}">
    <div><bdi>${money(subtotal)}</bdi><span>${t('Minimum','الحد الأدنى')} <bdi>${money(target)}</bdi></span></div>
    <progress value="${Math.min(subtotal,target)}" max="${target}" aria-label="${t('Shop minimum','الحد الأدنى للمتجر')}"></progress>
    <strong>${remaining?t('Add '+money(remaining)+' more from this shop','باقي '+money(remaining)+' من هالمتجر'):t('Minimum reached','اكتمل الحد الأدنى')}</strong>
  </div>`;
}

function basketSettings({minimumSyp,revision}) {
  return panel(t('Smart basket','السلة الذكية'),`
    <div class="minimum-status"><span>${t('Current minimum per shop','الحد الحالي لكل متجر')}</span>
    <strong>${minimumSyp?money(minimumSyp*100):t('Off','غير مفعّل')}</strong></div>
    <p>${t('Each shop must reach the minimum separately after discounts. Delivery fees do not count. This setting never opens checkout.','يُحسب الحد لكل متجر على حدة بعد الخصومات، من دون أجرة التوصيل. حفظ الإعداد لا يفتح الطلبات المتوقفة.')}</p>
    <form data-form="basket-rule" data-revision="${revision}">
      <label class="field">${t('Minimum per shop (whole SYP)','الحد الأدنى لكل متجر بالليرة السورية')}
        <input name="minimumSyp" type="number" inputmode="numeric" required min="0" max="1000000000" step="1" value="${minimumSyp}">
      </label>
      <small>${t('Enter 0 to turn off the minimum.','أدخل صفر لإلغاء الحد الأدنى.')}</small>
      <section class="minimum-preview">
        <h3>${t('Buyer preview','معاينة للمشتري')}</h3>
        <label class="field">${t('Try a shop subtotal (SYP, not saved)','جرّب مجموع منتجات متجر بالليرة (لا يُحفظ)')}
          <input data-trial type="number" inputmode="numeric" min="0" max="4000000000" value="0" step="1">
        </label>
        <div data-meter aria-live="polite"></div>
      </section>
      <label class="minimum-confirm"><input type="checkbox" name="confirmed" required>
        ${t('Apply this rule to all shops on new orders, including existing bags.','تطبيق هذا الإعداد على كل المتاجر عند الطلب، بما فيها السلات الحالية.')}</label>
      <button type="submit" class="btn primary">${t('Save minimum','حفظ الحد الأدنى')}</button>
    </form>`);
}

function bindBasketSettings(form) {
  const amount=form.elements.minimumSyp;
  const trial=form.querySelector('[data-trial]');
  const preview=()=>{
    const minimum=amount.valueAsNumber;
    form.querySelector('[data-meter]').innerHTML=!amount.validity.valid||!trial.validity.valid?'':minimum
      ? minimumMeter((trial.valueAsNumber||0)*100,minimum)
      : t('No minimum required.','لا يوجد حد أدنى للطلب.');
  };
  form.addEventListener('input',event=>{
    if(event.target===amount)form.elements.confirmed.checked=false;
    preview();
  });
  preview();
}

// Refresh only the meter, leaving the buyer's address and focus untouched.
async function showBasketProgress(container) {
  const items=bagPayload();
  try {
    const result=await api('basket/progress','POST',{items});
    if(!container.isConnected || JSON.stringify(items)!==JSON.stringify(bagPayload()))return;
    const {minimumSyp,shops}=result;
    if(!minimumSyp)return;
    container.innerHTML=`<section class="panel minimum-progress">
      <h2>${t('Minimum per shop','الحد الأدنى لكل متجر')}</h2>
      <small>${t('After discounts, excluding delivery.','بعد الخصومات، من دون أجرة التوصيل.')}</small>
      ${shops.map(shop=>`<div class="minimum-shop"><bdi>${html(shop.seller)}</bdi>
        <div>${shop.lines.map(i=>localized(bag[i])).join(' · ')}</div>
        ${minimumMeter(shop.subtotal,minimumSyp)}</div>`).join('')}
      ${shops.some(shop=>shop.remaining)?button(t('Continue shopping','تابعي التسوّق'),'/shop'):''}
    </section>`;
  } catch(error) {
    if(!container.isConnected)return;
    const changed=error.message==='product_unavailable';
    container.innerHTML='<p class="notice">'+(changed?errorText(error.message):t('Could not check the shop minimum.','تعذّر التحقق من الحد الأدنى للمتجر.'))+'</p>';
    const refresh=main.querySelector('#refresh-bag');
    if(changed&&refresh)refresh.hidden=false;
    else container.insertAdjacentHTML('beforeend',button(t('Retry','إعادة المحاولة'),currentPath));
  }
}

function costRows(subtotal,delivery,quantity=null){
  const known=Number.isSafeInteger(delivery)&&delivery>=0;
  const amount=value=>Number.isSafeInteger(value)?'<bdi>'+money(value)+'</bdi>':'—';
  return `<dl class="cost-lines">
    <div><dt>${t('Items subtotal','مجموع المنتجات')}${quantity?' ('+quantity+')':''}</dt><dd data-subtotal>${amount(subtotal)}</dd></div>
    <div><dt>${t('Delivery','التوصيل')}</dt><dd data-delivery>${amount(known?delivery:null)}</dd></div>
    <div><dt>${t('Tax','الضريبة')}</dt><dd data-tax></dd></div>
    <div><dt>${t('Total','الإجمالي')}</dt><dd data-total>${amount(known&&Number.isSafeInteger(subtotal)?subtotal+delivery:null)}</dd></div>
  </dl>`;
}

function bagSummary(total,remembered){
  const choose=!me.signedIn&&!tour&&!deliveryDemo;
  return `<div class="panel"><h2>${t('Order summary','ملخص الطلب')}</h2>
    ${me.signedIn&&!checkoutQuote&&!tour&&!deliveryDemo&&(savedProfileAddress||me.catalogPreview)?savedAddressSummary():''}
    ${choose?`<label class="field">${t('Delivery area','منطقة التوصيل')}<select data-bag-area><option value="">${t('Select area','اختر المنطقة')}</option>${deliveryAreaOptions(remembered)}</select></label>`:''}
    <div data-bag-costs aria-live="polite">${costRows(total,null)}</div></div>`;
}

function bagPage() {
  const total=bag.reduce((sum,item)=>sum+item.price*item.quantity,0);
  const line=item=>`<li><div class="order-line">
    ${tour||deliveryDemo?'':`<img class="order-thumb" data-product-photo src="/api/products/${encodeURIComponent(item.id)}/photo${item.variant?'?variant='+encodeURIComponent(item.variant):''}" alt="${t('Product photo','صورة المنتج')}" loading="lazy">`}
    <div><strong><a class="link" href="${productPath(item)}">${orderLabel(item)}</a></strong>
    <small>${item.variant_label?optionName(item.variant_label,item.variant_attributes)+' · ':''}${t('Unit price','سعر القطعة')} <bdi>${money(item.price)}</bdi> × ${item.quantity} = <bdi>${money(item.price*item.quantity)}</bdi></small></div></div>
    ${item.bundle?`<small class="bundle-label">${t('Bundle price','سعر العرض')} ${html(item.promotion||'')} · <del>${money(item.regular)}</del></small>`:`<form class="actions" data-form="bag-quantity"  data-key="${html(bagKey(item))}"><label>${t('Quantity','الكمية')} <input class="bag-quantity" name="quantity" type="number" required min="1" max="20" value="${item.quantity}"></label><button class="btn small">${t('Save quantity','احفظ الكمية')}</button></form>`}
    <button class="btn small" data-remove="${html(bagKey(item))}">${t('Remove','إزالة')}</button></li>`;
  const groups=new Map();
  for(const [index,item] of bag.entries()){
    const key=item.shop_slug;
    if(!groups.has(key))groups.set(key,{seller:item.seller,indices:[],subtotal:0});
    const shop=groups.get(key);
    shop.indices.push(index);
    shop.subtotal+=item.price*item.quantity;
  }
  const lines=groups.size>1&&!checkoutQuote?[...groups.values()].map(shop=>`
    <section class="bag-shop">
      <h2>${html(shop.seller)}</h2>
      ${list(shop.indices.map(i=>line(bag[i])))}
      <div data-shop-costs="${shop.indices.join(',')}" data-amount="${shop.subtotal}">${costRows(shop.subtotal,null)}</div>
    </section>`).join(''):list(bag.map(line));
  const savedDistrict=savedProfileAddress&&deliveryDistrict(savedProfileAddress.governorate,savedProfileAddress.city);
  const remembered=savedProfileAddress?(savedDistrict?savedDistrict.code+':'+savedDistrict.area:''):lastChoice('area');
  const district=remembered&&remembered!=='other'?selectedEstimateDestination(remembered):null;
  const address=checkoutAddress||savedProfileAddress||(district&&me.testMode?{governorate:district.governorate,city:district.area}:null)||((deliveryDemo||hostedPilot)?{name:'مشتري تجريبي',governorate:'Damascus',city:'دمشق',address:'شارع تجريبي، لا توصيل حقيقي',phone:'+963000000000'}:{});
  const zones=me.cashOnDelivery ? syria.filter(([key])=>(me.activeRegions||['Damascus','Rif Dimashq']).includes(key)) : syria;
  const useSavedCheckout=Boolean(savedProfileAddress&&(!me.manualCOD||zoneUI.find(me.manualPrices,savedProfileAddress.governorate,savedProfileAddress.city))&&zones.some(([key])=>key===savedProfileAddress.governorate)&&['name','city','address','phone'].every(key=>String(savedProfileAddress[key]||'').trim())&&['name','city','address','phone','governorate'].every(k=>address[k]===savedProfileAddress[k]));
  const governorates=zones.map(([key,ar])=>`<option value="${key}" ${key===address.governorate?'selected':''}>${t(key,ar)}</option>`).join('');
  const checkout=!me.signedIn ? signInPanel(withLang('/bag'),t('Sign in to complete checkout','سجّل الدخول لإتمام الطلب')) :
    me.catalogPreview ? '<div class="panel"><p>'+t('Use your enrolled test buyer account to confirm this simulated order. Your bag will be saved.','أكمل الطلب التجريبي بحساب المشتري المخصص للاختبار. ستُحفظ سلتك.')+'</p><button type="button" data-logout data-switch-account class="btn primary">'+t('Switch to test buyer','بدّل إلى حساب المشتري التجريبي')+'</button></div>' :
    me.checkoutPaused || (me.testMode&&me.testRole!=='buyer') ? '<p class="notice">'+errorText('checkout_paused')+'</p>'+deliveryEstimatePanel() : me.signedIn?`<form data-form="quote">${me.cashOnDelivery?'<p>'+returnPolicy()+'</p>':''}${me.cashOnDelivery&&!me.manualCOD?'<p class="notice">'+t('Delivery is charged per shop.','تُحسب أجرة التوصيل لكل متجر.')+'</p>':''}<h3>${t('Delivery address in Syria','عنوان التوصيل في سوريا')}</h3>
    <div class="fields" ${useSavedCheckout?'hidden':''}>
      ${me.cashOnDelivery?`<label>${t('Recipient name','اسم المستلم')}<input name="name" autocomplete="shipping name" minlength="2" maxlength="120" value="${html(address.name)}" required></label>`:''}
      <label>${t('Governorate','المحافظة')}<select name="governorate" required><option value="">${t('Select','اختر')}</option>${governorates}</select></label>
      <label data-checkout-city>${zoneUI.cityField(me.manualPrices||[],address.governorate,address.city)}</label>
      <label>${t('Street and building','الشارع والبناء')}<input name="address" maxlength="250" value="${html(address.address)}" required></label>
      <label>${t('Syrian phone number','رقم الهاتف السوري')}<input name="phone" type="tel" maxlength="20" value="${html(address.phone)}" required></label>
    </div>
    <label class="field">${t('Delivery notes (optional)','ملاحظات التوصيل (اختياري)')}<textarea name="notes" rows="2" maxlength="300">${html(address.notes)}</textarea></label>
    ${!useSavedCheckout&&me.native&&!tour&&!deliveryDemo?`<label class="check"><input type="checkbox" name="rememberAddress"> ${t('Use this as my default address','احفظ هذا العنوان كعنواني الافتراضي')}</label>`:''}
    ${me.manualCOD?'<output class="zone-quote" aria-live="polite"></output>':''}
    <button class="btn primary">${t('Review delivery and total','راجع التوصيل والإجمالي')}</button>
    <button type="button" class="btn" id="refresh-bag" hidden>${t('Refresh bag','حدّث السلة')}</button>
  </form>` : signInPanel(withLang('/bag'));
  const shipmentQuotes=(checkoutQuote?.shipments || []).map(shipment=>`<li><span>${html(shipment.seller)}</span><b>${money(shipment.delivery)}</b></li>`).join('');
  const cashOnDelivery=checkoutQuote?.mode==='cod';
  const confirmation=checkoutQuote&&!me.checkoutPaused?`<form class="panel" data-form="checkout" tabindex="-1" aria-label="${t('Order review','مراجعة الطلب')}">
    <div class="heading-row"><h2>${t('Review order','مراجعة الطلب')}</h2><button class="link" type="button" data-edit-address>${t('Edit address','تعديل العنوان')}</button></div>
    <p>${html(checkoutAddress.name)} · <bdi>${html(checkoutAddress.phone)}</bdi></p>
    <p>${t('Confirmed address','العنوان المُراجع')} · ${html(checkoutAddress.city)} · ${html(checkoutAddress.address)}</p>${checkoutAddress.notes?`<p>${html(checkoutAddress.notes)}</p>`:''}
    <p>${t('Delivery','التوصيل')} · ${checkoutQuote.mode!=='request'?money(checkoutQuote.delivery):t('To be confirmed by the seller','يؤكّده البائع')}</p>
    ${cashOnDelivery?`<p>${t('Product subtotal','إجمالي المنتجات')} · ${money(checkoutQuote.subtotal)}</p>`:''}
     ${checkoutQuote.shipments?.length>1&&shipmentQuotes?'<ul class="items">'+shipmentQuotes+'</ul>':''}
    <dl class="cost-lines"><div><dt>${t('Tax','الضريبة')}</dt><dd data-tax></dd></div></dl>
    <p><b>${(deliveryDemo||hostedPilot||me.testMode||checkoutQuote.mode==='test')?t('Test total','الإجمالي التجريبي'):cashOnDelivery?t('Total due at delivery','الإجمالي عند الاستلام'):t('Product total','إجمالي المنتجات')} · ${money(checkoutQuote.total)}</b></p>
    <p>${(deliveryDemo||hostedPilot||me.testMode||checkoutQuote.mode==='test')?t('Simulation. No money will be charged.','محاكاة. لن يُخصم أي مبلغ.'):cashOnDelivery?t('Pay in cash when your order arrives.','ادفع نقدًا عند استلام طلبك.'):t('The seller will contact you to confirm delivery and payment.','يتواصل البائع معك لتأكيد التوصيل والدفع.')}</p>
    ${checkoutQuote.policies?`<div class="policy-review"><p><a class="link" href="${withLang('/help')}" target="_blank" rel="noopener noreferrer">${t('Delivery, cancellation and returns','التوصيل والإلغاء والإرجاع')}</a> · <a class="link" href="${html(checkoutQuote.policies.terms)}" target="_blank" rel="noopener noreferrer">${t('Terms of purchase','شروط الشراء')}</a> · <a class="link" href="${html(checkoutQuote.policies.privacy)}" target="_blank" rel="noopener noreferrer">${t('Privacy notice','إشعار الخصوصية')}</a> · <bdi>${html(checkoutQuote.policies.version)}</bdi></p><label class="check"><input type="checkbox" name="acceptedPolicies" required> ${t('I agree to the purchase, delivery, cancellation and return terms and acknowledge the privacy notice.','أوافق على شروط الشراء والتوصيل والإلغاء والإرجاع، واطّلعت على إشعار الخصوصية.')}</label></div>`:''}
    <button class="btn primary" data-confirm-order ${checkoutQuote.policies?'disabled':''}>${(deliveryDemo||hostedPilot||me.testMode||checkoutQuote.mode==='test')?t('Confirm test order','أكّد الطلب التجريبي'):cashOnDelivery?t('Confirm order and pay on delivery','تأكيد الطلب والدفع عند الاستلام'):t('Send order request','أرسل طلب الشراء')}</button>
  </form>`:'';
  return workspace(t('Your bag','سلتك'),t('Review items and delivery in Syria.','راجع المنتجات والتوصيل في سوريا.'),
    bag.length?'<div class="bag-layout"><div class="panel bag-items">'+helpLink()+'<div data-basket-progress aria-live="polite"></div>'+lines+'</div><aside class="bag-summary">'+(confirmation?'<div hidden data-address-form>'+checkout+'</div>'+confirmation:bagSummary(total,remembered)+checkout)+'</aside></div>':'<div class="panel">'+button(t('Browse products','تصفّح المنتجات'),'/shop',true)+'</div>');
}

function optionName(label,attributes){
  const structured=parseOptionAttributes(attributes);
  const size=t(structured.size_en||structured.size_ar,structured.size_ar||structured.size_en);
  const color=t(structured.color_en||structured.color_ar,structured.color_ar||structured.color_en);
  if (size||color) return [size&&t('Size','المقاس')+' '+html(size),color&&t('Color','اللون')+' '+html(color)].filter(Boolean).join(' · ');
  const [ar,en]=String(label||'').split(' | ');
  return html(t(en||ar,ar));
}
function parseOptionAttributes(value) {
  try { return JSON.parse(value||'null')||{}; }
  catch { return {}; }
}
function optionPair(ar,en){
  const label=[ar.trim(),en?.trim()].filter(Boolean).join(' | ');
  if(label.length>80)throw new Error('option_length');
  return label;
}
// Local rate preference is scoped to the authenticated seller's shop and this browser.
const sellerPriceRateMemory = new Map();
const priceRateKey = () => 'momty-private-cost-rate-v1-'+me.seller.id;
function currentSellerPriceRate() {
  const key=priceRateKey();
  return sellerRateStatus(sellerPriceRateMemory.get(key)||read(key,null));
}
function sellerRateCaption(record) {
  if(!record)return t('No rate saved. Confirm the current rate.','لم يُحفظ سعر صرف. أكّد السعر الحالي.');
  const timestamp=new Intl.DateTimeFormat(t('en-GB','ar'),{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Damascus'}).format(record.updatedAt);
  return t('Confirmed: ','آخر تأكيد: ')+timestamp+' · '+t('Damascus time','توقيت دمشق')+(record.stale?' · '+t('Review rate: 24 hours have passed.','راجع سعر الصرف: مرّت ٢٤ ساعة.'):'');
}
function sellerPriceField(name,value,{base=false,currency='SYP'}={}) {
  const label=currency==='SYP'?t('Price (new SYP)','السعر (الليرة السورية الجديدة)'):t('Price','السعر')+' ('+html(currency)+')';
  const input=`<label>${label}<input name="${name}" type="number" min=".01" max="10000000" step=".01" required value="${html(value)}"></label>`;
  if(ownTab||currency!=='SYP'||!me.seller?.id||me.seller.state!=='approved'||!me.seller.agreement_signed||tour||deliveryDemo)
    return `<div ${base?'data-base-field':''}>${input}</div>`;
  const record=currentSellerPriceRate();
  return `<div class="seller-price-field" ${base?'data-base-field':''}>${input}
    <details class="seller-price-calculator" data-cost-calculator ${base?'open':''}><summary>${t('USD → new SYP · Private calculator','حاسبة خاصة: الدولار إلى الليرة السورية الجديدة')}</summary>
      <p class="muted">${t('For internal cost reference only. Buyers see and pay only your confirmed SYP price. This does not change existing prices or orders.','مرجع داخلي للتكلفة فقط. يرى المشتري السعر الذي تؤكّده بالليرة السورية ويدفع بها فقط. لا تغيّر الحاسبة الأسعار أو الطلبات الحالية.')}</p>
      <label>${t('Reference amount (USD)','المبلغ المرجعي (دولار أمريكي)')}<input data-cost-usd type="text" inputmode="decimal" maxlength="15" autocomplete="off"></label>
      <label>${t('Your exchange rate (new SYP per 1 USD)','سعر الصرف لديك (ليرة سورية جديدة لكل دولار أمريكي واحد)')}<input data-cost-rate type="text" inputmode="decimal" maxlength="15" autocomplete="off" value="${html(record?.rate||'')}"></label>
      <small data-cost-date>${html(sellerRateCaption(record))}</small>
      <small>${t('Only the rate and date are saved on this browser for this shop. Confirm the lawful current rate every 24 hours.','يُحفظ سعر الصرف وتاريخه على هذا المتصفح لهذا المتجر فقط. أكّد سعر الصرف القانوني الحالي كل ٢٤ ساعة.')}</small>
      <div class="actions"><button type="button" class="btn small" data-cost-save>${t('Confirm rate','أكّد سعر الصرف')}</button>
      <button type="button" class="btn small" data-cost-apply>${t('Use calculated SYP price','استخدم السعر المحسوب بالليرة')}</button></div>
      <p role="status" data-cost-feedback></p>
    </details></div>`;
}
main.addEventListener('keydown',event=>{
  if(event.key==='Enter'&&event.target.matches('[data-cost-usd],[data-cost-rate]'))event.preventDefault();
});
function handleSellerCost(button) {
  const calculator=button.closest('[data-cost-calculator]');
  const field=calculator.closest('.seller-price-field');
  const output=field.querySelector('input[name]');
  const result=calculator.querySelector('[data-cost-feedback]');
  const rate=normalizeSellerRate(calculator.querySelector('[data-cost-rate]').value);
  if(!rate){result.textContent=t('Enter a positive rate with up to six decimal places.','أدخل سعر صرف موجباً حتى ست منازل عشرية.');return;}
  if(button.hasAttribute('data-cost-save')){
    const record={rate,updatedAt:Date.now()};
    const key=priceRateKey();
    sellerPriceRateMemory.set(key,record);write(key,record);
    const persisted=read(key,null)?.updatedAt===record.updatedAt;
    for(const widget of main.querySelectorAll('[data-cost-calculator]')){
      widget.querySelector('[data-cost-rate]').value=rate;
      widget.querySelector('[data-cost-date]').textContent=sellerRateCaption(sellerRateStatus(record));
    }
    result.textContent=persisted?t('Rate confirmed on this browser. No prices changed.','تم تأكيد السعر على هذا المتصفح. لم تتغير أي أسعار.'):t('Rate confirmed for this page only; browser storage unavailable.','تم التأكيد لهذه الصفحة فقط؛ التخزين في المتصفح غير متاح.');
    return;
  }
  const stored=currentSellerPriceRate();
  if(!stored||stored.stale||stored.rate!==rate){result.textContent=t('Confirm the current rate before calculating.','أكّد سعر الصرف الحالي قبل الحساب.');return;}
  const amount=calculateSellerSyp(calculator.querySelector('[data-cost-usd]').value,rate);
  if(amount===null){result.textContent=t('Enter a valid positive USD reference amount. Result must be 0.01–10,000,000 new SYP.','أدخل مبلغاً مرجعياً موجباً صالحاً. يجب أن تكون النتيجة بين ٠٫٠١ و١٠٬٠٠٠٬٠٠٠ ليرة جديدة.');return;}
  output.value=amount;
  output.dispatchEvent(new Event('input',{bubbles:true}));
  result.textContent=t('Calculated price: ','السعر المحسوب: ')+amount+' '+t('new SYP. Review it then submit the listing for approval.','ليرة سورية جديدة. راجعه ثم أرسل المنتج للمراجعة.');
}
const variantAttributeFields=[
  ['size_ar','المقاس · عربي','rtl'],['size_en','Size · English','ltr'],
  ['color_ar','اللون · عربي','rtl'],['color_en','Color · English','ltr']
];
function colorFields(entry, prefix='') {
  const [ar,en]=String(entry?.label||'').split(' | ');
  const legacy=Boolean(tour||deliveryDemo||entry&&!entry.attributes);
  const values=parseOptionAttributes(entry?.attributes);
  const structured=variantAttributeFields.map(([key,label,dir])=>
    `<label>${label}<input name="${prefix+key}" dir="${dir}" maxlength="40" value="${html(values[key])}"></label>`).join('');
  const names=legacy?`<label>${t('Size or color combination','المقاس أو اللون أو كلاهما')} · عربي<input name="${prefix}label" maxlength="80" value="${html(ar)}" required></label><label>Size / color · English<input name="${prefix}english" dir="ltr" maxlength="80" value="${html(en)}"></label>
    ${tour||deliveryDemo?'':`<details><summary>${t('Enter size and color separately','أدخل المقاس واللون بشكل منفصل')}</summary><div class="fields">${structured}</div></details>`}`:structured;
  return names+`<label>${t('Stock','المخزون')}<input name="${prefix}stock" type="number" min="0" max="100000" value="${entry?.stock??''}" required></label>
    ${sellerPriceField(prefix+'price',entry?entry.price/100:'')}`;
}
function variantFields(fields,prefix='') {
  const attributes=Object.fromEntries(variantAttributeFields.map(([key])=>[key,fields[prefix+key]?.trim()||'']));
  const structured=Object.values(attributes).some(Boolean);
  const legacy=fields[prefix+'label'];
  if (!structured && legacy===undefined) throw new Error('option_attributes_required');
  return {...(structured?{attributes}:{label:optionPair(legacy,fields[prefix+'english'])}),
    price:Math.round(Number(fields[prefix+'price'])*100),stock:Number(fields[prefix+'stock'])};
}

const inventoryPhotoGalleries=new Map();
function variantPhotoField(photos,entry) {
  const photoIndex=entry?.photo_index;
  return `<label>${t('Option photo','صورة الخيار')}<select name="photo_index" data-variant-photo>
    <option value="">${t('Use listing cover','استخدم صورة الغلاف')}</option>
    ${photos.map((_,index)=>`<option value="${index}" ${index===photoIndex?'selected':''}>${t('Gallery photo','صورة من المعرض')} ${index+1}</option>`).join('')}
  </select></label><img class="order-thumb" data-product-photo data-variant-photo-preview
    src="${productPhotoSrc(photos[photoIndex]||photos[0])}" alt="${t('Option photo preview','معاينة صورة الخيار')}">`;
}

async function uploadedProductPhoto(file) {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('photo_invalid');
  let image;
  try {
    image=await createImageBitmap(file);
    if (file.size>150000) {
      const canvas=document.createElement('canvas');
      const context=canvas.getContext('2d');
      for (const width of [1200,900,640,480,320]) {
        const scale=Math.min(1,width/Math.max(image.width,image.height));
        canvas.width=Math.max(1,Math.round(image.width*scale));
        canvas.height=Math.max(1,Math.round(image.height*scale));
        context.drawImage(image,0,0,canvas.width,canvas.height);
        const encoded=canvas.toDataURL('image/webp',.78);
        if (/^data:image\/webp;/.test(encoded) && encoded.length<=200023) return encoded;
      }
      throw new Error('photo_invalid');
    }
  } catch {
    throw new Error('photo_invalid');
  } finally {
    image?.close();
  }
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary='';
  for (const byte of bytes) binary+=String.fromCharCode(byte);
  return 'data:'+file.type+';base64,'+btoa(binary);
}

function photoFields(item) {
  const photos=productPhotos(item);
  return `<fieldset class="listing-options"><legend>${t('Product photos','صور المنتج')}</legend>
    <p>${t('Two different, clear photos are enough. Three or more are recommended (up to five). The first is the cover.','صورتان واضحتان ومختلفتان تكفيان. ننصح بثلاث صور أو أكثر (حتى خمس صور). الصورة الأولى هي الغلاف.')}</p>
    <p class="muted">${t('Recommended: square 1200 × 1200 px, JPG or WebP (PNG also accepted). Show the full product and details in good light. We compress larger uploads where possible. Blurry or misleading photos may be rejected.','ننصح بصورة مربعة بحجم ١٢٠٠ × ١٢٠٠ بكسل بصيغة JPG أو WebP (تُقبل PNG أيضاً). صوّر المنتج كاملاً وتفاصيله بإضاءة جيدة. نضغط الصور الكبيرة عند الإمكان. قد تُرفض الصور غير الواضحة أو المضللة.')}</p>
    <label class="field">${t('Select several photos at once','اختيار عدة صور دفعة واحدة')}<input type="file" data-multi-photo multiple accept="image/jpeg,image/png,image/webp"></label>
    <p data-photo-status role="status" tabindex="-1">${photos.length} / ${MIN_LISTING_PHOTOS} ${t('minimum','كحد أدنى')}</p>
    <div class="listing-photo-fields">${Array.from({length:MAX_LISTING_PHOTOS},(_,i)=>{
      const photo=photos[i] || '';
      return `<div data-photo-slot="${i}"><strong>${i===0?t('Cover photo','صورة الغلاف'):t('Photo','صورة')+' '+(i+1)}${i>=MIN_LISTING_PHOTOS?' · '+t('Optional','اختيارية'):''}</strong>
        <div class="actions"><button type="button" class="btn small" data-position="cover">${t("Make cover","اجعلها الغلاف")}</button><button type="button" class="btn small" data-position="previous">${t("Move earlier","تقديم")}</button></div><img data-preview ${photo ? 'src="'+html(photo)+'"' : 'hidden'} alt="${t('Preview','معاينة')} ${i+1}">
        <small role="status" data-photo-error></small>
        <label class="field">${t('Upload image','ارفع صورة')}<input name="upload-${i}" type="file" accept="image/jpeg,image/png,image/webp"></label>
        <label class="field">${t('Or enter an HTTPS image URL','أو أدخل رابط صورة HTTPS')}<input name="photo-${i}" type="url" maxlength="900" value="${photo.startsWith('https:')?html(photo):''}"></label>
        ${photo && !photo.startsWith('https:')?`<input name="existing-photo-${i}" type="hidden" value="${html(photo)}">`:''}
        ${photo&&i>=MIN_LISTING_PHOTOS?`<label><input name="remove-photo-${i}" type="checkbox"> ${t('Remove this photo','احذف هذه الصورة')}</label>`:''}</div>`;
    }).join('')}</div></fieldset>`;
}

const clipUrl=video=>'/api/clips/'+encodeURIComponent(video.token);
function videoFields(item) {
  const video=readFacts(item).video;
  return `<fieldset class="listing-options clip-field"><legend>${t('Product video · Optional','فيديو المنتج · اختياري')}</legend>
    <p>${t('One clip up to 30 seconds and 2.25 MB after compression. Portrait or landscape. The first photo stays on product cards.','مقطع واحد حتى ٣٠ ثانية و٢٫٢٥ ميغابايت بعد الضغط، عمودي أو أفقي. تبقى الصورة الأولى غلاف المنتج في السوق.')}</p>
    <label class="field">${t('Choose video','اختر فيديو')}<input type="file" accept="video/mp4,video/quicktime,video/webm" data-clip-file></label>
    <small role="status" data-clip-status></small>
    <div data-clip-tools ${video?'':'hidden'}>
      <video controls playsinline preload="metadata" ${video?'src="'+clipUrl(video)+'"':''}></video>
      <label>${t('Show video','مكان الفيديو')}<select data-clip-order>
        <option value="last">${t('After photos','بعد الصور')}</option>
        <option value="first" ${video?.position==='first'?'selected':''}>${t('Before photos','قبل الصور')}</option>
      </select></label>
      <button class="btn small" type="button" data-clear-clip>${t('Remove video','إزالة الفيديو')}</button>
    </div></fieldset>`;
}
async function prepareClip(file) {
  const {Input,BlobSource,ALL_FORMATS,Conversion,Output,Mp4OutputFormat,BufferTarget}=await import('/video-codec.js');
  const input=new Input({formats:ALL_FORMATS,source:new BlobSource(file)});
  try {
    const track=await input.getPrimaryVideoTrack();
    if(!track)throw Error('video_invalid');
    const duration=Math.max(await input.computeDuration(),await input.getDurationFromMetadata()||0);
    if(duration>30.000001)throw Error('video_long');
    if(!(duration>0))throw Error('video_invalid');
    const audio=await input.getPrimaryAudioTrack();
    const transcode=file.size>2200000 || await track.getCodec()!=='avc';
    const w=await track.getDisplayWidth(),h=await track.getDisplayHeight();
    const scale=Math.min(1,960/Math.max(w,h));
    const output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target:new BufferTarget()});
    const job=await Conversion.init({input,output,tags:{},video:transcode?{
      codec:'avc',forceTranscode:true,width:2*Math.round(w*scale/2),height:2*Math.round(h*scale/2),fit:'contain',
      frameRate:24,bitrate:Math.min(2000000,Math.floor(14700000/duration)-72000)
    }:{codec:'avc'},audio:{codec:'aac',...(transcode?{bitrate:64000,forceTranscode:true}:{})}});
    if(!job.isValid||job.discardedTracks.some(d=>d.track===track||d.track===audio))throw Error('video_invalid');
    await job.execute();
    const result=new Blob([output.target.buffer],{type:'video/mp4'});
    if(result.size>2250000)throw Error('video_large');
    const content=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=reject;
      reader.readAsDataURL(result);
    });
    return {result,content};
  } finally {input.dispose();}
}
function previewClip(field,blob) {
  const player=field.querySelector('video');
  player.pause();
  if(player.src.startsWith('blob:'))URL.revokeObjectURL(player.src);
  player.removeAttribute('src');
  if(blob)player.src=URL.createObjectURL(blob);
  player.load();
  field.querySelector('[data-clip-tools]').hidden=!blob;
}
main.addEventListener('change',event=>{
  if(event.target.matches('[data-form="checkout"] [name="acceptedPolicies"]')){
    event.target.form.querySelector('[data-confirm-order]').disabled=!event.target.checked;
  }
});
main.addEventListener('change',async event=>{
  const input=event.target;
  if(!input.matches('[data-clip-file]')||!input.files.length)return;
  const field=input.closest('.clip-field'),status=field.querySelector('[data-clip-status]');
  const file=input.files[0];
  input.disabled=true;
  field.busy=true;
  status.textContent=t('Preparing video…','جارٍ تجهيز الفيديو…');
  try {
    const {result,content}=await prepareClip(file);
    if(!field.isConnected)return;
    field.content=content;
    previewClip(field,result);
    status.textContent=t('Ready to save','الفيديو جاهز للحفظ');
  } catch(error) {
    status.textContent=errorText(['video_long','video_large'].includes(error.message)?error.message:'video_invalid');
  } finally {
    field.busy=false;
    input.value='';
    input.disabled=false;
  }
});
main.addEventListener('click',event=>{
  const button=event.target.closest('[data-clear-clip]');
  if(!button)return;
  const field=button.closest('.clip-field');
  if(field.busy)return;
  field.content=null;
  previewClip(field,null);
  field.querySelector('[data-clip-status]').textContent='';
});

function productForm(item,videoEnabled) {
  const facts=readFacts(item);
  const details=[['material',t('Material','الخامة'),120],['size',t('Size range or dimensions','نطاق المقاسات أو الأبعاد'),100],['care',t('Care instructions','تعليمات العناية'),240]];
  const field = (key, label, max, long = false) => `<label>${label}${long
    ? `<textarea name="${key}" required minlength="10" maxlength="${max}">${html(item?.[key])}</textarea>`
    : `<input name="${key}" required minlength="2" maxlength="${max}" value="${html(item?.[key])}">`}</label>`;
  return `<div class="panel" id="product-editor"><h3>${item ? t('Edit listing','تعديل المنتج') : t('Create a listing','إنشاء منتج')}</h3>
    <form data-form="product" ${item ? `data-id="${item.id}" data-stock="${item.stock}" data-price="${item.price}" data-revision="${item.review_revision}"` : ''}>
    <div class="fields">
      ${field('name_en',t('Product name in English','اسم المنتج بالإنجليزية'),120)}
      ${field('name_ar',t('Product name in Arabic','اسم المنتج بالعربية'),120)}
      <label>${t('Brand (optional)','الماركة (اختياري)')}<input name="brand" maxlength="100" value="${html(facts.brand)}"></label>
      ${field('description_en',t('Description in English','الوصف بالإنجليزية'),2400,true)}
      ${field('description_ar',t('Description in Arabic','الوصف بالعربية'),2400,true)}
      <label>${t('Category','القسم')}<select name="category" required>${categoryOptions(item?.category||(ownTab?'':me.seller?.shop_categories?.split(',')[0]),false,!ownTab&&!tour&&!deliveryDemo)}</select></label>
      ${!tour&&!deliveryDemo?'<div data-category-proposal hidden><label>'+t('Proposed category name','اسم القسم المقترح')+'<input name="proposed-category" maxlength="100"></label><button class="btn small" type="button" data-request-category>'+t('Send category request','أرسل طلب إضافة القسم')+'</button> <button class="btn small" type="button" data-refresh-categories>'+t('Refresh categories','حدّث الأقسام')+'</button><p data-category-feedback role="status"></p></div>':''}
      ${details.map(([key,label,max])=>`<label>${label} · عربي<input dir="rtl" name="${key}" required maxlength="${max}" value="${html(facts[key])}"></label><label>${label} · English<input dir="ltr" name="${key}_en" maxlength="${max}" value="${html(facts[key+'_en'])}"></label>`).join('')}
      <label>${t('Age in months','العمر بالأشهر')}<input name="age_months" type="number" min="0" max="144" required value="${html(facts.age_months)}"></label>
      ${sellerPriceField('price',item?item.price/100:'',{base:true,currency:item?.currency||'SYP'})}
      <label data-base-field>${t('Stock on hand','الكمية المتوفرة')}<input name="stock" type="number" min="0" max="100000" required value="${item ? item.stock : ''}"></label>
    </div>
    ${photoFields(item)}
    ${videoEnabled?videoFields(item):''}
    <fieldset class="listing-options"><legend>${t('Sizes and colors','المقاسات والألوان')}</legend>
      ${item ? button(t('Manage sizes, colors, prices and stock','أدر المقاسات والألوان والأسعار والمخزون'),tabLink('/seller','inventory')+'#inventory-'+item.id)
        : `<p>${t('One row per size or combination, e.g. S, M or Blue · 0–3 months. Set price and stock for up to 12 options.','أضف سطراً لكل مقاس أو تركيبة، مثل S أو M أو أزرق · ٠–٣ أشهر. لكل خيار كمية وسعر مستقلان، حتى ١٢ خياراً.')}</p>
          <div data-color-rows></div><template data-color-template><div class="inventory-form" data-color-row>
            ${colorFields(undefined,'color-')}<button type="button" class="btn small" data-remove-color>${t('Remove option','احذف الخيار')}</button></div></template>
          <button type="button" class="btn small" data-add-color>${t('Add size or color','أضف مقاساً أو لوناً')}</button>`}
    </fieldset>
    <p class="notice">${ownTab?t('Save a draft, then publish it from Our products. Saving edits removes it from sale until republished.','احفظ مسودة ثم انشرها من منتجاتنا. حفظ التعديلات يوقف عرض المنتج حتى تنشره مجددًا.'):item?.state==='active'
      ? t('Saving sends this update for review and pauses sales until approval.','عند الحفظ يذهب التعديل للمراجعة ويتوقف البيع لحين الموافقة.')
      : t('Momty reviews the listing before it appears in the shop.','تراجع مومتي المنتج قبل عرضه في المتجر.')}</p>
    <div class="actions"><button class="btn primary">${ownTab?t('Save draft','حفظ مسودة'):t('Send for review','أرسل للمراجعة')}</button>
    <button type="button" class="btn" data-draft>${t('Draft bilingual descriptions','جهّز وصفًا باللغتين')}</button></div>
    <p role="status" class="muted" data-draft-status></p><button class="btn" type="button" data-preview-specs>${t('Preview both languages','معاينة باللغتين')}</button><div data-specs></div>
    ${item ? button(t('Cancel editing','إلغاء التعديل'),tabLink('/seller','listings')) : ''}</form></div>`;
}

function sellerApplicationForm(application) {
  return `<form data-form="${application ? 'resubmit-shop' : 'register'}"${application ? ` data-revision="${html(application.application_revision)}"` : ''}>
    <label class="field">${t('Store name','اسم المتجر')}<input name="name" minlength="2" maxlength="100" required value="${html(application?.name)}"></label>
    <label class="field">${t('Business description','وصف النشاط')}<textarea name="description" maxlength="800" required minlength="10" placeholder="${t('What do you sell?','شو المنتجات اللي بتبيعها؟')}">${html(application?.description)}</textarea></label>${contactFields(application)}
    <p class="muted">${t('Account email:','بريد الحساب:')} ${html(me.email)}</p>
    ${application ? '' : `<div class="notice">${t('After submission, review your application status and any agreements in Seller Center. Listing publication requires approval.','بعد الإرسال، تابع حالة الطلب والاتفاقيات في مركز البائع. يتطلب نشر المنتجات الموافقة.')}</div>`}
    <button class="btn primary">${application ? t('Resubmit for review','أعد الإرسال للمراجعة') : t('Submit application','أرسل الطلب')}</button>
  </form>`;
}

function sellerSignup() {
  if (me.seller) return workspace(t('Your seller account','حساب البائع'),
    t('Your shop application is available in the seller center.','يمكنك متابعة طلب متجرك في مركز البائعين.'),
    button(t('Go to seller center','انتقل إلى مركز البائعين'),'/seller',true));
  const title = t('Open a shop on Momty','افتح متجرًا على مومتي');
  const copy = t('Momty welcomes Syrian sellers. Apply for a shop and Momty will review your application before you can publish products.','ترحّب مومتي بالبائعين السوريين. قدّم طلب فتح متجر لتراجعه مومتي قبل أن تتمكّن من نشر المنتجات.');
  if (!me.signedIn) return workspace(title,copy,
    `<div class="panel"><h2>${t('Start your seller application','ابدأ طلب البيع')}</h2><div class="actions">${button(t('Create a seller account','أنشئ حساب بائع'),'/signup?next='+encodeURIComponent(withLang('/seller/signup')),true)}${signInPanel(withLang('/seller/signup'),t('Already registered? Sign in','لديك حساب؟ سجّل الدخول'))}</div></div>`);
  return workspace(title,copy,`<div class="panel">${sellerApplicationForm()}</div>`);
}

function tabLink(base,key) {
  if(ownTab&&base==='/seller'&&['listings','new','inventory','orders','finance','bundles'].includes(key)){
    base='/admin';key='own-'+key;
  }
  return base + '?lang=' + lang + '&tab=' + encodeURIComponent(key);
}

function metrics(entries, extraClass = '') {
  return '<div class="metrics '+extraClass+'">' + entries.map(([label,value]) => `<div class="metric"><strong>${value}</strong>${label}</div>`).join('') + '</div>';
}

function panel(title,content) {
  return `<section class="panel"><h2>${title}</h2>${content}</section>`;
}

function listingIssues(item) {
  if (tour) return [];
  const facts=readFacts(item);
  const labels={material:t('material','الخامة'),size:t('size','المقاس'),care:t('care instructions','تعليمات العناية'),age_months:t('age in months','العمر بالأشهر')};
  const issues=listingReview(facts,'').missing.map(key=>labels[key]);
  if (taxonomyUnavailable || (taxonomyRows!==null && !activeCategoryKeys().includes(item.category))) issues.push(t('active category','قسم متاح'));
  if (!Array.isArray(facts.photos) || facts.photos.length<MIN_LISTING_PHOTOS) issues.push(t('two photos','صورتان'));
  if (item.currency!=='SYP') issues.push(t('SYP price','سعر بالليرة السورية'));
  if ((item.available_stock ?? item.stock)===0) issues.push(t('stock','المخزون'));
  if (item.shop_state && item.shop_state!=='approved') issues.push(t('shop approval','اعتماد المتجر'));
  if (item.signed===false || item.signed===0) issues.push(t('signed agreement','اتفاقية موقّعة'));
  return issues;
}

function listingNotice(item) {
  const issues=listingIssues(item);
  if (!issues.length) return '';
  return '<p class="notice">'+t('Needed to sell: ','متطلبات البيع الناقصة: ')+issues.join(t(', ','، '))+'</p>';
}

function listingStatus(item) {
  if(item.archived) return '<span class="status">'+t('Archived','مؤرشف')+'</span>';
  if(item.paused) return '<span class="status">'+t('Paused','متوقف مؤقتاً')+'</span>';
  if (item.state === 'hidden') return status('hidden');
  if (item.review_state === 'pending') return status('review');
  if (item.review_state === 'rejected') return status('rejected');
  if (item.state==='active' && (item.available_stock??item.stock)===0) return '<span class="status">'+t('Out of stock','نفدت الكمية')+'</span>'+(route==='/seller'&&pageUrl.searchParams.get('tab')==='listings'?button(t('Update inventory','حدّث المخزون'),tabLink('/seller','inventory')+'#inventory-'+item.id):'');
  if (item.state==='active' && listingIssues(item).length) return '<span class="status">'+t('Unavailable for sale','غير متاح للبيع')+'</span>';
  return status(item.state);
}

function agreementsList(agreements, admin = false) {
  return list(agreements.map(record => `<li class="agreement" id="notice-agreement-${html(record.id)}"><div>
    <strong>${html(record.title)}</strong>
    ${admin ? `<small>${html(record.seller)}</small>` : ''}
    <small>${html(record.created_at)}</small>
    <small>${t('Document ID','رقم الوثيقة')} <bdi>${html(record.id)}</bdi></small>
    <details ${!admin && !record.signed_at ? 'open' : ''}><summary>${t('Read agreement','قراءة الاتفاقية')}</summary>
      <p class="agreement-text">${html(record.body)}</p>
    </details>
    ${record.withdrawn_at ? `<p>${t('Withdrawn','مسحوبة')} · ${html(record.withdrawn_at)}</p>` : record.signed_at ? `<p>${t('Signed by','وقّعها')} ${html(record.signed_name)} · ${html(record.signed_at)}</p>
      <p><bdi>${html(record.signed_email || '')}</bdi></p>
      <button type="button" class="btn small" data-print-agreement>${t('Print or save signed PDF','اطبع أو احفظ نسخة موقعة بصيغة PDF')}</button>`
      : admin ? `<span class="status">${t('Awaiting signature','بانتظار التوقيع')}</span>
        ${action(t('Withdraw request','اسحب الطلب'),'admin/agreements/'+record.id,'withdraw')}` : `<form data-form="sign" data-id="${html(record.id)}">
        <label class="field">${t('Full name','الاسم الكامل')}<input required name="name" minlength="2" maxlength="140" autocomplete="name"></label>
        <label class="check"><input required type="checkbox" name="consent"> ${t('I have read this agreement and agree to sign it electronically.','قرأت هذه الاتفاقية وأوافق على توقيعها إلكترونيًا.')}</label>
        <button class="btn primary">${t('Sign agreement','وقّع الاتفاقية')}</button></form>`}
    </div></li>`));
}

function workArea(base,labels,selected,content,shop=''){
  const sections=base==='/admin'?[
    [t('Operations','العمليات'),['shipments','orders','delivery','finance','readiness']],
    [t('Momty Shop','متجر مومتي'),['own-listings','own-new','own-inventory','own-orders','own-finance','own-bundles']],
    [t('Marketplace','المتاجر والمنتجات'),['sellers','products','categories','event-services','campaigns','bundles']],
    [t('Settings','الإعدادات'),['basket','agreements','commission','schedule','delivery-accounts','audit']]
  ]:[
    [t('Sales','المبيعات'),['orders','finance','campaigns','bundles']],
    [t('Catalog','الكتالوج'),['listings','new','inventory','category-requests','event-services']],
    [t('Store','المتجر'),['application','shop','agreements']]
  ];
  const nav=sections.map(([title,keys],index)=>{
    const links=keys.filter(key=>labels[key]).map(key=>`<a href="${tabLink(base,key)}" ${key===selected?'aria-current="page"':''}>${labels[key]}</a>`).join('');
    return links?`<details class="nav-section" ${keys.includes(selected)||index===0?'open':''}><summary>${title}</summary>${links}</details>`:'';
  }).join('');
  return `<section class="workspace work-area"><aside class="work-nav">
    ${shop?`<b class="work-shop">${html(shop)}</b>`:''}
    <button type="button" class="work-menu" aria-expanded="false" aria-controls="work-links">${t('Menu','القائمة')} <span>⌄</span></button>
    <nav id="work-links" aria-label="${t('Workspace sections','أقسام لوحة التحكم')}">${nav}</nav>
    </aside><div class="workspace-content"><h1>${labels[selected]}</h1>${content}</div></section>`;
}

function offersPanel({offers,eligible,settings},admin=false){
  const toggle=(label,value,attrs)=>`<form class="offer-row" data-form="offer-toggle" ${attrs}>
    <strong>${label}</strong><button class="btn small" name="toggle" data-value="${value?0:1}">${value?t('Disable','إيقاف'):t('Enable','تفعيل')}</button></form>`;
  const controls=admin?panel(t('Product page','صفحة المنتج'),[
    ['bundles',t('Seller bundles','عروض البائعين')],['similar',t('Similar products','منتجات مشابهة')],['complements',t('Complementary suggestions','منتجات بتكمّل اختيارك')]
  ].map(([key,label])=>toggle(label,settings[key],`data-feature="${key}"`)).join('')):'';
  const options=eligible.map(p=>`<option value="${p.id}" data-price="${p.price}" data-stock="${p.stock}" data-photo="${html(productPhotoSrc(p.photo))}">${localized(p)} · ${money(p.price)}</option>`).join('');
  const choose=(name,label)=>`<label class="field">${label}<select required name="${name}"><option value="">${t('Choose product','اختر منتجاً')}</option>${options}</select><span class="offer-stock" data-stock-for="${name}"></span></label>`;
  const create=admin||!settings.bundles?'':panel(t('Create a bundle','إنشاء عرض مشترك'),
    '<p class="muted">'+t('Choose two in-stock products without variants.','اختر منتجين متوفرين بدون خيارات مقاس أو لون.')+'</p>'+
    (eligible.length<2?empty(t('Two eligible products required','يلزم منتجان مؤهلان')):`<form data-form="offer-new">
      <div class="fields">${choose('first',t('First product','المنتج الأول'))}${choose('second',t('Second product','المنتج الثاني'))}
      </div>
      <fieldset class="deal-quantity"><legend>${t('Bundle quantity','كمية العرض')}</legend>
        <label><input name="allocation" type="radio" value="all" checked> ${t('Until current stock sells out','حتى نفاد المخزون')}</label>
        <label><input name="allocation" type="radio" value="custom"> ${t('Custom quantity','تحديد كمية مخصّصة')}</label>
      </fieldset>
      <div class="deal-available"><strong data-limit-hint>${t('Choose both products','اختر المنتجين')}</strong>
      <input aria-label="${t('Bundle quantity','عدد العروض')}" name="limit" type="number" min="1" disabled hidden required></div>
      <label class="check"><input type="checkbox" name="reserve"> ${t('Reserve stock exclusively for this bundle','حجز الكمية للعرض حصرياً')}</label>
      <p class="muted">${t('Without a reservation, individual sales reduce availability.','بدون حجز، تبقى المنتجات متاحة للبيع المنفرد ويتحدّث عدد العروض تلقائياً.')}</p>
      <label class="field">${t('Bundle price (SYP)','سعر المنتجين معاً (ل.س)')}<input name="syp" type="number" min="2" required></label>
      <div class="offer-row"><output aria-live="polite"></output><button class="btn primary">${t('Activate bundle','تفعيل العرض')}</button></div></form>`));
  return controls+(!settings.bundles?'<p class="notice">'+t('Bundles paused across the marketplace','عروض البائعين متوقفة على المنصة')+'</p>':'')+create+
    panel(t('Bundles','العروض المشتركة'),offers.length?offers.map(b=>{
      const available=Math.max(0,Math.min(b.remaining,b.first_stock,b.second_stock));
      const exhausted=b.remaining===0;
      const status=exhausted?t('Sold out','نفدت كمية العرض'):!available?t('Out of stock','نفد المخزون'):b.blocked?t('Blocked by admin','أوقفته الإدارة'):!b.enabled?t('Paused by seller','أوقفه البائع'):t('Enabled','مفعّل');
      const label=`${admin?html(b.seller)+' · ':''}${localized(b,'first')} + ${localized(b,'second')}`;
      const action=admin?(b.blocked?t('Allow','السماح'):t('Block','حظر')):(b.enabled?t('Pause','إيقاف'):t('Resume','استئناف'));
      return `<div class="offer-row"><div><strong>${label}</strong><p>${money(b.first_net+b.second_net)} · ${status} ${b.exclusive_stock?t(' · Reserved',' · محجوز'):''}</p><small>${t('Remaining','المتبقي')} ${b.remaining} ${t('of','من')} ${b.quantity_limit} · ${t('Available now','المتاح حالياً')} ${available}</small></div>
        ${exhausted||(!admin&&b.blocked)?'':`<form data-form="offer-toggle" data-id="${b.id}"><button class="btn small" data-value="${1-(admin?b.blocked:b.enabled)}">${action}</button></form>`}</div>`;
    }).join(''):empty(t('No bundles yet','لا توجد عروض بعد')));
}

function campaignBundles(c,offers,enrolled){
  let count=0;
  const cards=offers.filter(b=>b.can_join).map(b=>{
    const base=b.first_net+b.second_net;
    const max=Math.floor(base*(10000-c.discount_bps)/1000000);
    if(max<2)return '';
    const saved=enrolled.find(row=>row.bundle_id===b.id);
    if(!saved)count++;
    const value=saved?(saved.first_price+saved.second_price)/100:max;
    const pair=['first','second'].map(k=>`<div><img data-product-photo src="${productPhotoSrc(b[k+'_photo'])}" alt="">${localized(b,k)}</div>`).join('<span>+</span>');
    return `<form class="campaign-item" data-form="bundle-join" data-id="${c.id}" data-bundle="${b.id}" ${saved?'data-saved':''}>
      <div class="campaign-pair">${pair}</div>
      <div class="campaign-line"><span>${t('Regular bundle price','سعر العرض قبل الحملة')}</span><strong>${money(base)}</strong></div>
      <label class="field">${t('Campaign price · up to','سعر الحملة · حتى')} ${money(max*100)}<input required type="number" name="syp" min="2" max="${max}" value="${value}" data-bps="${c.commission_bps}"></label>
      <p data-proceeds>${t('Estimated net after commission','الصافي التقديري بعد العمولة')} · ${money(Math.round(value*100*(1-c.commission_bps/10000)))}</p>
      <button class="btn">${saved?t('Update price','تحديث السعر'):t('Join with this bundle','المشاركة بهذا العرض')}</button></form>`;
  }).join('');
  if(!cards)return '';
  return `<div class="campaign-group">
    <div class="campaign-line"><h3>${t('Shop bundles','عروض المتجر')}</h3>
    ${count?`<form data-form="join-all" data-id="${c.id}"><button class="btn primary">${t('Join with all bundles','المشاركة بكل العروض')} (${count})</button></form>`:''}</div>
    <div class="campaign-grid">${cards}</div></div>`;
}

function tickOffers(){
  const timers=main.querySelectorAll('[data-offer-end]');
  let active=false;
  for(const node of timers){
    const seconds=Math.ceil((Number(node.dataset.offerEnd)-Date.now())/1000);
    if(seconds<=0){
      const form=node.closest('form');
      form.querySelector('button').disabled=true;
      form.querySelector('.offer-price').textContent=t('Campaign ended','انتهت الحملة');
      const slot=form.closest('[data-shop-offers]');
      if(!slot.dataset.refreshing){
        slot.dataset.refreshing='1';
        api('products/'+currentProduct.id+'/recommendations?include=storefront').then(result=>{
          if(!slot.isConnected)return;
          slot.outerHTML=buyerOffers(result.bundles.filter(b=>!b.title||b.ends_at>Date.now()));
          tickOffers();
        }).catch(()=>{delete slot.dataset.refreshing;});
      }
      continue;
    }
    active=true;
    node.textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  clearTimeout(tickOffers.timeout);
  if(active)tickOffers.timeout=setTimeout(tickOffers,1000);
}


function buyerOffers(bundles){
  if(!bundles.length||!canAddToBag())return '';
  return `<section class="section" id="shop-offers" data-shop-offers><h2>${t('Shop bundles','عروض البائع')}</h2>${bundles.map(b=>{
    const regular=b.title?b.regular:b.items.reduce((s,p)=>s+p.price,0),net=b.items.reduce((s,p)=>s+p.net,0);
    return `<form class="panel offer-row" data-form="offer-buy" data-id="${b.id}" data-net="${net}">
      <div class="offer-pair">${b.items.map(p=>`<a href="${productPath(p)}"><img data-product-photo loading="lazy" src="${productPhotoSrc(p.photo)}" alt="">${localized(p)}</a>`).join('<span>+</span>')}</div>
      <div class="offer-price">
        ${b.title?`<div class="sale-title"><strong>${t('Save','خصم')} <bdi>${Math.floor((regular-net)*10000/regular)/100}%</bdi></strong> ${html(b.title)}</div>
        <div class="sale-clock">${t('Time left','ينتهي خلال')} <bdi role="timer" dir="ltr" data-offer-end="${b.ends_at}"></bdi></div>`:''}
        <del>${money(regular)}</del> <strong>${money(net)}</strong><p>${t('Save','التوفير')} ${money(regular-net)}</p>
        <small>${t('Bundles available','عدد العروض المتاحة')} · ${b.remaining}</small>
        ${b.title?`<small>${t('Ends','ينتهي')} ${campaignDate(b.ends_at)}</small>`:''}</div>
      <button class="btn primary">${t('Add both to bag','أضف المنتجين للسلة')}</button></form>`;
  }).join('')}</section>`;
}

async function storeTools(selected,labels,ownedShop){
  let content;
  if(ownedShop&&selected==='finance'){
    const {totals}=await api('seller/finance');
    return metrics([[t('Confirmed product sales','قيمة المبيعات المؤكدة'),money(totals.gross)],[t('Refunds','المبالغ المعادة'),money(totals.refunds)],[t('Awaiting collection','بانتظار التحصيل'),totals.unconfirmedCollections]])+
      panel(t('Sales history','سجل المبيعات'),await historyWorkspace('seller',[]));
  }
    const {products,orders,variants,videoEnabled} = await api(focusedApi('seller/dashboard'));
    if(selected==='bundles') content=offersPanel(await api('seller/bundles'));
    else if(selected==='campaigns') content=campaignPage(await api('seller/campaigns'),{products,variants,bundles:(await api('seller/bundles')).offers});
    else if (selected === 'new') {content=productForm(null,videoEnabled);}
    else if (selected === 'listings') {
      const edit = products.find(item => item.id === pageUrl.searchParams.get('edit') && item.state !== 'hidden'&&!item.archived);
      const archived=pageUrl.searchParams.has('archive');
      const shown=products.filter(item=>Boolean(item.archived)===archived);
      content=(edit?productForm(edit,videoEnabled):'')+'<label class="field">'+t('Search my products','ابحث في منتجاتي')+'<input type="search" data-listing-search></label>'+button(archived?t('Back to products','العودة للمنتجات'):t('Archived','المؤرشفة')+' ('+(products.length-shown.length)+')',tabLink('/seller','listings')+(archived?'':'&archive=1'))+
        panel(archived?t('Archived','المؤرشفة'):labels.listings,list(shown.map(item => {
        const path = 'seller/products/' + item.id;
        const buttons = item.state==='hidden'?'':item.archived?action(t('Restore to draft','استعادة للمسودة'),path,'restore',item.review_revision):
          (item.state==='active'?action(item.paused?t('Resume sales','استئناف البيع'):t('Pause sales','إيقاف البيع مؤقتاً'),path,item.paused?'resume':'pause',item.review_revision):'')+
          button(t('Edit product','تعديل المنتج'),tabLink('/seller','listings') + '&edit='+item.id+'#product-editor') +
          (item.state === 'active' || item.review_state === 'pending' ? action(item.state==='active'?t('Move to draft','إعادة للمسودة'):t('Withdraw to draft','اسحب للمسودة'),path,'draft',item.review_revision)
            : ownedShop?action(t('Publish','نشر المنتج'),path,'publish',item.review_revision):action(t('Submit for approval','أرسل للمراجعة'),path,'submit',item.review_revision))+action(t('Archive','أرشفة'),path,'archive',item.review_revision);
        return `<li data-listing-name="${html(item.name_ar+' '+item.name_en)}" id="notice-product-${html(item.id)}"><div class="order-line">${listingThumb(item)}<div><strong>${localized(item)}</strong><small>${money(item.available_price ?? item.price,item.currency)} · ${item.available_stock ?? item.stock} ${t('in stock','في المخزون')}</small>${listingNotice(item)}${item.review_note ? '<small>'+html(item.review_note)+'</small>' : ''}</div></div>
          <div class="actions">${listingStatus(item)}${item.state==='active'&&!item.paused?`<a class="link" href="${withLang(productPath(item))}" target="_blank" rel="noopener">${t('Preview','معاينة')} ↗</a>`:''}${buttons}</div></li>`;
      })));
    } else if (selected === 'inventory') {
      inventoryPhotoGalleries.clear();
      content = panel(labels.inventory,list(products.filter(item=>!item.archived&&item.state!=='hidden').map(item=>{
        const options=variants.filter(option=>option.product_id===item.id);
        const photos=productPhotos(item);
        inventoryPhotoGalleries.set(item.id,photos);
        const form=(entry,variant='')=>`<form class="inventory-form" data-form="${variant?'variant':'inventory'}" data-id="${item.id}" data-variant="${variant}" data-stock="${entry.stock}" data-price="${entry.price}" data-revision="${item.review_revision}">
          ${variant ? colorFields(entry)+variantPhotoField(photos,entry) : `<label>${t('Stock','المخزون')}<input type="number" name="stock" min="0" max="100000" value="${entry.stock}" required></label>
          ${sellerPriceField('price',entry.price/100,{currency:item.currency})}`}
          <button class="btn small">${ownTab?t('Save','حفظ'):t('Send for review','أرسل للمراجعة')}</button></form>`;
        const optionsList=options.length ? options.map(option=>form(option,option.id)).join('') : form(item);
        const add=item.currency==='SYP'&&options.length<12?`<details><summary>${t('Add size or color','أضف مقاساً أو لوناً')}</summary>
          <form class="inventory-form" data-form="variant" data-id="${item.id}" data-revision="${item.review_revision}">
            ${colorFields()+variantPhotoField(photos)}<button class="btn small">${ownTab?t('Save','حفظ'):t('Send for review','أرسل للمراجعة')}</button></form></details>`:'';
        const ready=productPhotos(item).length>=MIN_LISTING_PHOTOS || Boolean(tour);
        return `<li id="inventory-${item.id}"><div class="inventory-item"><div class="order-line">${listingThumb(item)}<div><strong>${localized(item)}</strong> ${listingStatus(item)}</div></div>
          ${ready?optionsList+add:`<p>${t('Add two different photos before updating this listing.','أضف صورتين مختلفتين قبل تعديل المنتج.')}</p>` + button(t('Edit listing','تعديل المنتج'),tabLink('/seller','listings')+'&edit='+item.id+'#product-editor')}</div></li>`;
      })));
    } else if (selected === 'orders') {
      const ref=pageUrl.searchParams.get('ref');
      const shipments=me.deliveryOperations?await api('seller/shipments'+(ref?'?ref='+encodeURIComponent(ref):'')):[];
      const current=shipments.filter(row=>!['delivered','cancelled','returned'].includes(row.status));
      const history=await historyWorkspace('seller',orders);
      content=me.deliveryOperations?panel(t('Active shipments','الشحنات الجارية')+' · '+current.length,
        current.length?list(current.map(row=>sellerShipmentCard(row,orders.filter(item=>item.order_id===row.order_id)))):empty(t('New orders will appear here.','ما في طلبات جديدة حاليًا.')))+
        `<details class="panel work-history" ${!current.length||ref||pageUrl.searchParams.has('status')?'open':''}><summary>${t('Order history','سجل الطلبات')}</summary>${history}</details>`
        :panel(t('Order history','سجل الطلبات'),history);
    } else if (selected === 'finance') {
      const [statement,ledger]=await Promise.all([api('seller/finance'),settlementLedgerPanel('seller')]);
      const totals=statement.totals;
      content=printDocumentButton(t('Save statement as PDF','حفظ الكشف بصيغة PDF'))+'<section data-document><h2>'+html(me.seller.name)+' · '+labels.finance+'</h2>'+settlementNote()+balanceReview(statement)+metrics([
        [t('Delivered product value','قيمة المنتجات المسلّمة'),money(totals.gross,'SYP')],
        [t('Net refunds to buyers','صافي المبالغ المعادة للمشترين'),money(totals.refunds-(totals.buyerReturnFees||0),'SYP')],
      [t('Return fees withheld','أجور الإرجاع المخصومة من المشترين'),money(totals.buyerReturnFees||0,'SYP')],
        [t('Commission','العمولة'),money(totals.commission,'SYP')],
        [t('Estimated seller net','صافي البائع التقديري'),money(totals.sellerNet,'SYP')],
      [t('Confirmed seller payouts','الدفعات المؤكدة للبائع'),money(totals.sellerPayouts??0,'SYP')],
      [t('Estimated balance after payouts','الرصيد التقديري بعد الدفعات'),money(totals.balanceAfterPayouts??totals.sellerNet,'SYP')],
        [t('Delivery fees','رسوم التوصيل'),money(totals.deliveryFees,'SYP')],
      [t('Return fees charged to seller','رسوم الإرجاع على البائع'),money(totals.returnDeliveryFees||0,'SYP')],
        [t('Cash due on delivered shipments','المبلغ المطلوب للشحنات المسلّمة'),money(totals.expectedCash,'SYP')],
      [t('Carrier cash reported','النقد المحصّل حسب شركة التوصيل'),money(totals.cashCollected,'SYP')],
      [t('Carrier remittance received','التحويلات المستلمة من شركة التوصيل'),money(totals.cashRemitted??0,'SYP')],
      [t('Collection awaiting remittance','التحصيل بانتظار التحويل'),money(totals.cashAwaitingRemittance??0,'SYP')],
      [t('Shortfall on confirmed collections','النقص في التحصيلات المؤكدة'),money(totals.cashShortfall,'SYP')],
      [t('Collections awaiting confirmation','تحصيلات بانتظار التأكيد'),totals.unconfirmedCollections]
      ],'finance-metrics')+panel(t('Completed order items','عناصر الطلبات المكتملة'),statement.items.length?list(statement.items.map(item=>{
        const gross=item.quantity*item.unit_price;
        const commission=item.commission_amount;
        return `<li><div class="order-line">${orderSnapshotThumb(item)}<div><strong>${localized(item)}</strong><small>#${html(item.order_id.slice(0,8))} · ${html(orderDate(item.created_at))} · ${item.payment_mode==='test'?t('Simulated','تجريبي'):t('Cash on delivery','الدفع عند الاستلام')}</small>
          <small>${t('Gross','الإجمالي')} · ${money(gross,item.currency)} · ${t('Returned product value','قيمة المنتجات المرتجعة')} · ${money(item.refund_amount||0,item.currency)}</small>
          <small>${t('Commission','العمولة')} · ${money(commission,item.currency)} · ${t('Estimated net','الصافي التقديري')} · ${money(gross-(item.refund_amount||0)-commission-(item.return_delivery_fee||0),item.currency)}</small>
          ${item.return_state?'<small>'+t('Return status','حالة الإرجاع')+' · '+html(item.return_state)+'</small>':''}</div></div></li>`;
      })):empty(t('No completed sales yet.','لا توجد مبيعات مكتملة بعد.')))+
      panel(t('Carrier collections','تحصيلات شركة التوصيل'),statement.shipments.length?list(statement.shipments.map(shipment=>`<li><div><strong>#${html(shipment.order_id.slice(0,8))}</strong>
        <small>${t('Amount due','المبلغ المطلوب')} · ${money(shipment.subtotal+shipment.delivery,'SYP')}</small>
        <small>${shipmentStatus(shipment.status)} · ${t('Delivery fee','رسوم التوصيل')} · ${money(shipment.delivery,'SYP')}</small>
        <small>${t('Cash collected','النقد المحصّل')} · ${shipment.collected==null?t('Not confirmed','غير مؤكّد'):money(shipment.collected,'SYP')}</small></div></li>`)):empty(t('No carrier collection records yet.','لا توجد سجلات تحصيل من شركة التوصيل بعد.')))+
      ledger+'<p class="notice">'+t('The ledger shows confirmed payout receipts and activity used to calculate the estimated balance.','يعرض السجل إيصالات الدفعات المؤكدة والحركات المستخدمة لحساب الرصيد التقديري.')+'</p></section>';
    }

  if(ownedShop&&selected==='listings'&&!pageUrl.searchParams.has('edit')){
    content=`<div class="own-header"><div><strong>${html(ownedShop.name)}</strong><small>${t('Published','المنشور')} · ${products.filter(p=>p.state==='active'&&!p.paused&&!p.archived).length}</small></div>
      <div class="actions"><a class="link" target="_blank" rel="noopener" href="${storePath(ownedShop.shop_slug)}?lang=${lang}">${t('Preview shop','معاينة المتجر')} ↗</a>
      ${button(t('Add product','إضافة منتج'),tabLink('/seller','new'),true)}</div></div>`+content;
  }
  return content;
}

async function sellerPage() {
  const title=me.seller ? t('Seller control center','مركز تحكّم البائع') : sellerWorkspaceLabel();
  if (authUnavailable) return workspace(title,t('Momty could not verify your session. Retry before managing your shop.','تعذّر على مومتي التحقق من جلستك. أعد المحاولة قبل إدارة متجرك.'),button(t('Retry','أعد المحاولة'),pageUrl.pathname+pageUrl.search,true));
  if (!me.signedIn) return workspace(title,t('Sign in to manage your shop, products and order requests.','سجّل الدخول لإدارة متجرك ومنتجاتك وطلبات الشراء.'),
    panel(t('Seller account','حساب البائع'),`<div class="actions">
      ${signInPanel(withLang('/seller'),t('Seller sign-in','دخول البائع'))}
      ${button(t('Apply for a shop','قدّم طلب فتح متجر'),'/seller/signup')}
    </div>`));
  if (!me.seller) return workspace(title,t('Apply to open your shop. Momty reviews each application.','قدّم طلب فتح متجرك. تراجع مومتي كل طلب.'),
    button(t('Apply for a shop','قدّم طلب فتح متجر'),'/seller/signup',true));
  const approved = me.seller.state === 'approved';
  const labels = {...(!approved||!me.seller.agreement_signed?{application:t('Shop application','طلب المتجر')}:{}),agreements:t('Agreements','الاتفاقيات')};
  if (approved && me.seller.agreement_signed) Object.assign(labels,{
    ...(eventServicesEnabled&&!tour&&!deliveryDemo?{'event-services':t('Event services','خدمات المناسبات')}:{}),
    ...(!tour&&!deliveryDemo?{bundles:t('Bundles','العروض المشتركة'),campaigns:t('Campaigns','الحملات')}:{}),...(!tour&&!deliveryDemo?{'category-requests':t('Category requests','طلبات الأقسام')}:{}),shop:t('My shop','متجري'),listings:t('Listings','المنتجات'),new:t('New listing','منتج جديد'),inventory:t('Inventory & prices','المخزون والأسعار'),orders:t('Orders','الطلبات'),finance:t('Financial statement','الكشف المالي')
  });
  const requested = pageUrl.searchParams.get('tab');
  const selected=Object.hasOwn(labels,requested)?requested:
    labels.orders?'orders':approved&&!me.seller.application_rejection_note?'agreements':'application';
  let content;
  if (selected === 'agreements') {
    const agreements=await api('seller/agreements');
    let notice='';
    if (!agreements.some(record=>!record.withdrawn_at)) {
      notice=me.seller.state==='pending'&&!me.seller.application_rejection_note?t('Momty is reviewing your shop. No agreement has been issued yet. No action is needed.','طلب متجرك قيد المراجعة لدى مومتي. لم تصدر اتفاقية للتوقيع بعد. لا يلزمك أي إجراء حالياً.'):t('No active agreement. Check your application status.','لا توجد اتفاقية سارية. راجع حالة طلبك.');
    } else if (approved && !me.seller.agreement_signed) {
      notice=t('Sign your agreement to start selling.','وقّع الاتفاقية لبدء البيع.');
    }
    content=panel(labels.agreements,(notice?'<p class="notice">'+notice+'</p>':'')+(agreements.length?agreementsList(agreements):''));
  } else if (me.seller.application_rejection_note) {
    content = panel(t('Shop application','طلب فتح متجر'),`${status('rejected')}
      <div class="notice"><strong>${t('Reason from Momty','سبب الرفض من مومتي')}</strong>
      <p class="agreement-text" dir="auto">${html(me.seller.application_rejection_note)}</p></div>
      ${sellerApplicationForm(me.seller)}`);
  } else if (!approved || !me.seller.agreement_signed) {
    const pending=(await api('seller/agreements')).some(a=>!a.withdrawn_at&&!a.signed_at);
    content=panel(t('Shop application','طلب فتح متجر'),status(me.seller.state)+'<p class="notice">'+
      (pending?t('Your agreement is ready for signature.','اتفاقيتك جاهزة للتوقيع.'):me.seller.agreement_signed?t('Signed. Awaiting shop approval.','تم التوقيع. بانتظار موافقة مومتي على المتجر.'):approved?t('The shop is approved but no active agreement is available. Contact Momty to arrange an agreement.','المتجر معتمد ولكن لا توجد اتفاقية سارية. تواصل مع مومتي لترتيب الاتفاقية.'):t('Awaiting Momty review. No signature needed now.','بانتظار مراجعة مومتي. لا يلزم توقيعك حالياً.'))+
      '</p>'+button(pending?t('Review and sign','راجع الاتفاقية ووقّعها'):t('View agreements','راجع الاتفاقيات'),tabLink('/seller','agreements'),pending));
  } else if(selected==='event-services'){
    const {sellerEventServices}=await import('./event-services.js');
    content=sellerEventServices(await api('seller/event-services'),{html,t,panel});
  } else if(selected==='category-requests'){
    content=sellerCategoryRequests(await api(focusedApi('seller/category-requests')));
  } else if (selected === 'shop') {
    content = panel(labels.shop,`<p>${pageUrl.searchParams.has("welcome")?t("Your shop is approved!","مبروك، متجرك معتمد!"):""} ${button(t("Add a product","أضف منتجاً"),tabLink("/seller","new"))}</p><form data-form="shop">
      <label class="field">${t('Shop name','اسم المتجر')}<input required name="name" minlength="2" maxlength="100" value="${html(me.seller.name)}"></label>
      <label class="field">${t('Public shop description','وصف المتجر للزوار')}<textarea name="description" maxlength="800">${html(me.seller.description)}</textarea></label>${brandingFields(me.seller)}${contactFields(me.seller)}
      <button class="btn primary">${t('Save shop profile','احفظ ملف المتجر')}</button>
      ${button(t('View public shop','عرض صفحة المتجر'),storePath(me.seller.shop_slug))}
    </form>`);
  } else {
    content=await storeTools(selected,labels);
  }
  const sellingReady=approved&&me.seller.agreement_signed;
  const locked=sellingReady?'':'<div class="notice seller-locked"><strong>'+t('Selling tools are not available yet','أدوات البيع غير متاحة بعد')+'</strong><p>'+t('Your shop must be approved and its agreement signed before you can manage products, prices, the currency calculator, campaigns, orders and finance.','يجب اعتماد المتجر وتوقيع اتفاقيته لتتمكن من إدارة المنتجات والأسعار وحاسبة سعر الصرف والحملات والطلبات والمالية.')+'</p>'+button(t('Check the agreement','تحقّق من الاتفاقية'),tabLink('/seller','agreements'))+'</div>';
  return workArea('/seller',labels,selected,locked+content,me.seller.name);
}

const shipmentLabels={
  pending:['Waiting for seller','بانتظار البائع'],accepted:['Seller received the order','استلم البائع الطلب'],
  cancellation_requested:['Cancellation requested through support','طلب الإلغاء عند الدعم'],
  cancellation_dismissed:['Support closed the cancellation request','أغلق الدعم طلب الإلغاء'],ready:['Ready for pickup','جاهز للاستلام'],
  picked_up:['Picked up by courier','استلمها المندوب'],out_for_delivery:['Out for delivery','بالطريق للزبون'],
  delivered:['Delivered','تم التسليم'],delivery_failed:['Delivery failed','تعذّر التسليم'],
  returned:['Returned to seller','رجعت للبائع'],cancelled:['Cancelled','ملغاة']
};
const shipmentLabel=state=>t(...shipmentLabels[state]);
const shipmentStatus=state=>'<strong>'+shipmentLabel(state)+'</strong>';

function returnTransportTimeline(id) {
  if (tour || deliveryDemo) return '';
  return `<details data-return-timeline="order-items/${html(id)}/return-transport">
    <summary>${t('Return shipment timeline','سجل حركة شحنة المرتجع')}</summary>
    <div data-shipment-events aria-live="polite"></div>
  </details>`;
}

function shipmentTimeline(path) {
  if (tour || deliveryDemo) return '';
  return `<details data-shipment-timeline="${html(path)}/events">
    <summary>${t('Shipment timeline','سجل حركة الشحنة')}</summary>
    <div data-shipment-events aria-live="polite"></div>
  </details>`;
}

main.addEventListener('toggle', async event => {
  const details=event.target;
  if (!details.matches('details[data-shipment-timeline],details[data-return-timeline]') || !details.open || details.dataset.loading) return;
  const content=details.querySelector('[data-shipment-events]');
  details.dataset.loading='true';
  content.textContent=t('Loading shipment updates…','جارٍ تحميل تحديثات الشحنة…');
  try {
    const returnPath=details.dataset.returnTimeline;
    const events=await api(returnPath||details.dataset.shipmentTimeline);
    content.innerHTML=events.length ? `<ol class="items">${events.map(event=>`<li><div>
      ${returnPath?`<strong>${t(...states['return_'+event.status])}</strong>`:shipmentStatus(event.status)}
      <small>${html(orderDate(event.created_at))}${returnPath?` · <bdi>${html(event.tracking)}</bdi>`:''}</small>
    </div></li>`).join('')}</ol>` : empty(t('No shipment updates yet.','لا توجد تحديثات للشحنة بعد.'));
  } catch {
    content.textContent=t('Shipment updates could not load. Reopen the timeline to try again.','تعذّر تحميل تحديثات الشحنة. أعد فتح السجل للمحاولة مجددًا.');
  } finally {
    delete details.dataset.loading;
  }
},true);

const exampleSchedule={open:'09:00',close:'18:00',off:[5],holidays:[],acceptHours:2,prepareHours:8};

function scheduleValues(form) {
  const fields=new FormData(form);
  return {
    open:fields.get('open'),close:fields.get('close'),
    off:fields.getAll('off').map(Number),
    holidays:fields.get('holidays').trim().split(/[\s,،]+/).filter(Boolean),
    acceptHours:Number(fields.get('acceptHours')),prepareHours:Number(fields.get('prepareHours')),
    active:fields.has('active')
  };
}

function scheduleForm({latest,active}) {
  const config=latest || exampleSchedule;
  const days=t(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']);
  const status=active
    ? t('Active schedule','الجدول المفعّل')+' · '+active.open+'–'+active.close+' · '+active.acceptHours+' / '+active.prepareHours+' '+t('hours','ساعات')
    : t('Preview only. Timers are off.','معاينة فقط. العدّادات غير مفعّلة.');
  return `<form data-form="schedule">
    <p class="notice">${status}</p>
    <p>${t('Damascus time. Timers pause outside working hours and on days off. Changes apply to new stages only.','بتوقيت دمشق. تتوقف العدّادات خارج الدوام وفي العطل. تنطبق التغييرات على المراحل الجديدة فقط.')}</p>
    <div class="fields">
      <label>${t('Opens','بداية الدوام')}<input required type="time" name="open" value="${config.open}"></label>
      <label>${t('Closes','نهاية الدوام')}<input required type="time" name="close" value="${config.close}"></label>
      <label>${t('Hours to accept','ساعات قبول الطلب')}<input type="number" required min="1" max="48" name="acceptHours" value="${config.acceptHours}"></label>
      <label>${t('Hours from acceptance to pickup request','ساعات التجهيز من القبول لطلب المندوب')}<input type="number" required min="1" max="48" name="prepareHours" value="${config.prepareHours}"></label>
    </div>
    <fieldset class="listing-options"><legend>${t('Weekly days off','العطلة الأسبوعية')}</legend><div class="actions">${days.map((day,i)=>`<label class="check"><input type="checkbox" name="off" value="${i}" ${config.off.includes(i)?'checked':''}>${day}</label>`).join('')}</div></fieldset>
    <label class="field">${t('Holidays, one date per line','العطل، تاريخ في كل سطر')}<textarea name="holidays" dir="ltr" placeholder="YYYY-MM-DD">${config.holidays.join('\n')}</textarea></label>
    <label class="field">${t('Try an order time in Damascus','جرّب وقت وصول طلب بتوقيت دمشق')}<input type="datetime-local" name="example"></label>
    <p data-deadline-preview role="status"></p>
    <label class="check"><input type="checkbox" name="active">${t('Activate for new stages when saving','تفعيل العدّادات للمراحل الجديدة عند الحفظ')}</label>
    <button class="btn primary">${t('Save draft','حفظ المسودة')}</button>
  </form>`;
}

main.addEventListener('input',event=>{
  const form=event.target.closest('form[data-form=schedule]');
  if (!form) return;
  const config=scheduleValues(form);
  form.querySelector('button').textContent=config.active?t('Activate schedule','تفعيل الجدول'):t('Save draft','حفظ المسودة');
  const output=form.querySelector('[data-deadline-preview]');
  const example=form.elements.example.value;
  output.textContent='';
  if (!validSchedule(config)) {output.textContent=errorText('invalid_schedule');return;}
  if (!example) return;
  const start=Date.parse(example+'+03:00');
  const accept=workingWindows(start,config.acceptHours,config).at(-1)?.[1];
  const ready=workingWindows(accept,config.prepareHours,config).at(-1)?.[1];
  if (ready) output.textContent=t('Accept by ','القبول حتى ')+orderDate(new Date(accept).toISOString())+
    t(' · If accepted then, request pickup by ',' · عند القبول في هذا الموعد، اطلب المندوب قبل ')+orderDate(new Date(ready).toISOString());
});

function shipmentTimer(shipment) {
  if (!shipment.windows?.length) return '';
  const due=shipment.windows.at(-1)[1];
  const label=shipment.status==='pending'?t('Accept by','مهلة القبول'):t('Request pickup by','مهلة طلب المندوب');
  return `<p class="notice">${label} · ${orderDate(new Date(due).toISOString())}
    <strong data-windows="${html(JSON.stringify(shipment.windows))}" data-clock="${shipment.serverTime-Date.now()}"></strong></p>`;
}

function refreshDeadlines() {
  for (const element of main.querySelectorAll('[data-windows]')) {
    const windows=JSON.parse(element.dataset.windows);
    const now=Date.now()+Number(element.dataset.clock);
    const minutes=Math.ceil(timeLeft(windows,now)/60000);
    const open=windows.some(([from,until])=>now>=from && now<until);
    const label=open?t('Remaining','المتبقي'):t('Paused outside hours','متوقف خارج الدوام');
    element.textContent=minutes ? label+' · '+Math.floor(minutes/60)+' '+t('h','س')+' '+minutes%60+' '+t('min','د') : t('Overdue','تجاوز المهلة');
    element.classList.toggle('overdue',!minutes);
  }
}
setInterval(refreshDeadlines,15000);

const sellerShipmentCard=(shipment,items)=>`<li class="shipment-card"><div><strong dir="ltr">#${html(shipment.order_id.slice(0,8))}</strong>
  ${items.map(item=>`<div class="order-line">${orderSnapshotThumb(item)}<span>${orderLabel(item)}<small>${money(item.unit_price*item.quantity)}</small></span></div>`).join('')}
  <small>${shipmentStatus(shipment.status)} · ${html(orderDate(shipment.updated_at))}</small>
  ${shipment.carrier_id?'<small>'+t('Tracking','التتبّع')+' · '+html(shipment.carrier_id)+'</small>':''}
  ${shipmentTimeline('seller/shipments/'+shipment.id)}</div>
  ${shipmentTimer(shipment)}
  ${shipment.status==='pending'?'<div class="actions">'+
    action(t('Accept order','اقبل الطلب'),'seller/shipments/'+shipment.id,'accepted')+
    action(t('Decline shipment','ارفض الشحنة'),'seller/shipments/'+shipment.id,'cancelled')+'</div>':
    shipment.status==='accepted'&&!shipment.cancellation_requested_at
      ?action(t('Ready for pickup','جاهز للاستلام'),'seller/shipments/'+shipment.id,'ready'):''}
  ${shipment.cancellation_requested_at&&!['cancelled','returned','delivered'].includes(shipment.status)
    ?'<small>'+shipmentLabel('cancellation_requested')+'</small>':''}</li>`;

function carrierRemittancePanel(shipment,receipts,carrierReceipts) {
  const received=receipts.reduce((sum,receipt)=>sum+receipt.amount,0);
  const remaining=Math.max(0,(shipment.collected??0)-received);
  const available=carrierReceipts.filter(receipt=>receipt.remaining>0);
  const canRecord=remaining>0&&me.deliveryOperations;
  const register=canRecord?`<details><summary>${t('Register a new carrier receipt','سجّل إيصال استلام جديد من شركة التوصيل')}</summary>
    <form data-form="carrier-cash-receipt">
      <p>${t('Enter the total Momty actually received, not the amount for this shipment.','أدخل إجمالي المبلغ الذي استلمته مومتي فعلياً، وليس مبلغ هذه الشحنة وحدها.')}</p>
      <label class="field">${t('Carrier receipt reference','مرجع إيصال شركة التوصيل')}<input name="reference" minlength="3" maxlength="120" required></label>
      <label class="field">${t('Full receipt total (SYP)','إجمالي الإيصال (ل.س)')}<input name="amount" type="number" min=".01" step=".01" required></label>
      <label class="field">${t('Received date','تاريخ الاستلام')}<input name="received_on" type="date" required></label>
      <label class="check"><input name="confirmed" type="checkbox" value="yes" required>${t('I checked the external receipt and confirmed the full amount received by Momty.','تحقّقت من الإيصال الخارجي وأكّدت إجمالي المبلغ الذي استلمته مومتي.')}</label>
      <button class="btn small">${t('Record receipt total','سجّل إجمالي الإيصال')}</button>
    </form></details>`:'';
  const form=canRecord&&available.length?`<form data-form="carrier-remittance" data-id="${html(shipment.id)}">
    <label class="field">${t('Registered carrier receipt','إيصال شركة التوصيل المسجّل')}
      <select name="reference" required><option value="">${t('Select receipt','اختر إيصالاً')}</option>${available.map(receipt=>`<option value="${html(receipt.reference)}">${html(receipt.reference)} · ${t('Remaining','المتبقي')}: ${money(receipt.remaining)}</option>`).join('')}</select></label>
    <label class="field">${t('Amount allocated to this shipment (SYP)','المبلغ المخصّص لهذه الشحنة (ل.س)')}
      <input name="amount" type="number" min=".01" max="${remaining/100}" step=".01" required></label>
    <label class="check"><input name="confirmed" type="checkbox" value="yes" required>
      ${t('I verified this allocation against the registered receipt.','تحقّقت من تخصيص المبلغ ومطابقته مع الإيصال المسجّل.')}</label>
    <button class="btn small">${t('Record allocation','سجّل التخصيص')}</button>
  </form>`:canRecord?`<p class="notice">${t('Register a confirmed receipt with an available balance first.','سجّل أولاً إيصالاً مؤكداً برصيد متاح.')}</p>`:'';
  return `<section><h3>${t('Carrier remittance','تحويلات شركة التوصيل')}</h3>
    <p>${t('Confirmed allocated to this shipment','المبلغ المؤكد المخصّص لهذه الشحنة')} · ${money(received)}</p>
    ${shipment.collected!=null?`<p>${t('Collection awaiting remittance','التحصيل بانتظار التحويل')} · ${money(remaining)}</p>`:''}
    ${receipts.length?list(receipts.map(receipt=>`<li><div><strong dir="auto">${html(receipt.reference)}</strong>
      <small>${html(orderDate(receipt.created_at))} · ${html(receipt.recorded_by)}</small></div><bdi>${money(receipt.amount)}</bdi></li>`)):''}
    <h4>${t('Registered receipt balances','أرصدة الإيصالات المسجّلة')}</h4>
    ${carrierReceipts.length?list(carrierReceipts.map(receipt=>`<li><div><strong dir="auto">${html(receipt.reference)}</strong><small><bdi>${html(receipt.received_on)}</bdi> · ${t('Total','الإجمالي')} ${money(receipt.amount)} · ${t('Allocated','المخصّص')} ${money(receipt.allocated)}</small></div><bdi>${t('Remaining','المتبقي')} ${money(receipt.remaining)}</bdi></li>`)):''}
    ${register}${form}</section>`;
}

function sellerPayoutPanel(shipment,remittances,payouts) {
  if(shipment.owned)return '';
  const total=payouts.reduce((sum,payout)=>sum+payout.amount,0);
  const unused=remittances.reduce((sum,receipt)=>sum+receipt.amount,0)-total;
  const form=unused>0&&me.deliveryOperations?`<form data-form="seller-payout" data-id="${html(shipment.id)}">
    <label class="field">${t('Payout allocated to this shipment (SYP)','مبلغ الدفعة المخصّص لهذه الشحنة (ل.س)')}
      <input name="amount" type="number" min=".01" max="${unused/100}" step=".01" required></label>
    <label class="field">${t('Payment reference','مرجع الدفعة')}<input name="reference" minlength="3" maxlength="120" required></label>
    <label class="field">${t('Payment date','تاريخ الدفع')}<input name="paid_on" type="date" required></label>
    <label class="check"><input name="confirmed" type="checkbox" value="yes" required>
      ${t('I verified this seller payment was completed externally.','تحقّقت من إتمام دفعة البائع خارج مومتي.')}</label>
    <button class="btn small">${t('Record completed payout','سجّل الدفعة المكتملة')}</button>
  </form>`:'';
  return `<section><h3>${t('Seller payout receipts','إيصالات دفعات البائع')}</h3>
    <p>${t('Confirmed seller payouts','الدفعات المؤكدة للبائع')} · ${money(total)}</p>
    ${payouts.length?list(payouts.map(payout=>`<li><div><strong dir="auto">${html(payout.reference)}</strong>
      <small><bdi>${html(payout.paid_on)}</bdi> · ${html(payout.recorded_by)}</small></div><bdi>${money(payout.amount)}</bdi></li>`)):''}
    ${form}</section>`;
}

function collectionPanel(shipment,evidence){
  if(shipment.payment_mode!=='cod')return '';
  const total=shipment.subtotal+shipment.delivery;
  if(shipment.collected!==null)return `<section><h3>${t('COD collection confirmed','تم تأكيد تحصيل الدفع عند الاستلام')}</h3>
    <p>${money(shipment.collected)}</p>
    ${evidence?'<small>'+t('Evidence reference','مرجع الدليل')+' · <bdi>'+html(evidence.reference)+'</bdi></small><p dir="auto">'+html(evidence.note)+'</p><small>'+html(evidence.recorded_by)+' · '+html(orderDate(evidence.created_at))+'</small>':'<small>'+t('Historical collection record','سجل تحصيل سابق')+'</small>'}</section>`;
  return `<section><h3>${t('COD awaiting verification','التحصيل بانتظار التحقق')}</h3>
    <p class="notice">${t('Delivery is confirmed. Cash is not confirmed. Settlement is held until evidence is recorded.','تم تأكيد التسليم. التحصيل غير مؤكّد. التسوية معلّقة حتى تسجيل الدليل.')}</p>
    ${me.deliveryOperations?`<form data-form="shipment-collection" data-id="${html(shipment.id)}">
      <label class="field">${t('Actual cash collected (SYP)','المبلغ المحصّل الفعلي (ل.س)')}<input required name="amount" type="number" min="0" max="${total/100}" step=".01"></label>
      <label class="field">${t('Carrier collection evidence reference','مرجع دليل التحصيل من شركة التوصيل')}<input required name="reference" minlength="3" maxlength="120"></label>
      <label class="field">${t('Evidence or shortfall details','دليل التحصيل أو تفاصيل النقص')}<textarea required name="note" minlength="5" maxlength="300"></textarea></label>
      <label class="check"><input required type="checkbox" name="confirmed" value="yes">${t('I verified the actual amount from the carrier evidence, including any shortfall.','تحقّقت من المبلغ الفعلي وفق دليل شركة التوصيل، بما في ذلك أي نقص.')}</label>
      <button class="btn small">${t('Confirm COD collection','أكّد التحصيل')}</button></form>`:''}
    </section>`;
}
async function shipmentAdminPage() {
  const query=new URLSearchParams();
  const ref=pageUrl.searchParams.get('ref')||'';
  const state=pageUrl.searchParams.get('status')||'';
  if (ref) query.set('ref',ref);
  if (state) query.set('status',state);
  const cancellations=pageUrl.searchParams.get('cancellation')==='1';
  if (cancellations) query.set('cancellation','1');
  const {shipments,demo}=await api('admin/shipments?'+query.toString());
  const active=pageUrl.searchParams.get('shipment');
  const selected=shipments.find(shipment=>shipment.id===active);
  const canReadRemittances=selected?.status==='delivered'&&!tour&&!deliveryDemo;
  const [events,items,receipts,payouts,collection,carrierReceipts]=selected?await Promise.all([
    api('admin/shipments/'+active+'/events'),api('admin/shipments/'+active+'/items'),
    canReadRemittances?api('admin/shipments/'+active+'/remittances'):[],
    canReadRemittances?api('admin/shipments/'+active+'/payouts'):[],
    canReadRemittances?api('admin/shipments/'+active+'/collection'):null,
    canReadRemittances?api('admin/carrier-receipts'):[]
  ]):[[],[],[],[],null,[]];
  const filters=`<form method="get" action="/admin" class="fields"><input type="hidden" name="tab" value="shipments">
    <input type="hidden" name="lang" value="${lang}">
    <label>${t('Order reference','رقم الطلب')}<input name="ref" maxlength="37" value="${html(ref)}"></label>
    <label>${t('Status','الحالة')}<select name="status"><option value="">${t('All statuses','كل الحالات')}</option>
      ${Object.keys(shipmentLabels).filter(key=>!key.startsWith('cancellation_')).map(key=>`<option value="${key}" ${key===state?'selected':''}>${shipmentLabel(key)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="cancellation" value="1" ${cancellations?'checked':''}>${t('Open cancellation requests','طلبات الإلغاء المفتوحة')}</label>
    <button class="btn">${t('Find shipments','ابحث عن الشحنات')}</button></form>`;
  const moves={
    pending:['cancelled'],accepted:['cancelled'],ready:['picked_up','cancelled'],
    picked_up:['out_for_delivery','delivered','delivery_failed'],out_for_delivery:['delivered','delivery_failed'],
    delivery_failed:['out_for_delivery','returned']
  };
  return panel(t('Shipments','الشحنات'),`<details class="shipment-filter" ${ref||state||cancellations?'open':''}><summary>${t('Search and filter','بحث وتصفية')}</summary>${filters}</details>`+(demo?`<p class="notice">${t('Joud simulation · sample data only','محاكاة جود · بيانات تجريبية')}</p>`:'')+
    list(shipments.map(shipment=>{
      const path='admin/shipments/'+shipment.id;
      const address=JSON.parse(shipment.shipping_address);
      const total=shipment.subtotal+shipment.delivery;
      const available=[...(moves[shipment.status]||[])];
      if (shipment.cancellation_requested_at&&['accepted','ready','picked_up','out_for_delivery','delivery_failed'].includes(shipment.status)) {
        available.unshift('cancellation_dismissed');
      }
      const demoButton=me.deliveryOperations&&demo&&['ready','picked_up','out_for_delivery'].includes(shipment.status)
        ?action(t('Simulate next Joud update','جرّب تحديث جود التالي'),path,'demo'):'';
      const history=active===shipment.id?`<h3>${t('Shipment items','منتجات الشحنة')}</h3>`+
        list(items.map(item=>`<li>${orderItemHeading(item)}<b>${money(item.quantity*item.unit_price)}</b></li>`))+
        `<h3>${t('Shipment timeline','سجل حركة الشحنة')}</h3>`+list(events.map(event=>`<li><div><strong>${shipmentLabel(event.status)}</strong>
        <small>${html(orderDate(event.created_at))} · ${html(event.source==='joud_demo'?'Joud demo':event.actor)}</small>
        ${event.note?'<small>'+html(event.note)+'</small>':''}</div></li>`))+(canReadRemittances?collectionPanel(shipment,collection?.evidence)+(shipment.collected!=null?carrierRemittancePanel(shipment,receipts,carrierReceipts)+sellerPayoutPanel(shipment,receipts,payouts):''):''):button(
          t('Shipment details','تفاصيل الشحنة'),tabLink('/admin','shipments')+'&'+query.toString()+'&shipment='+shipment.id);
      const manual=me.deliveryOperations&&available.length?`<details><summary>${t('Record a manual update','سجّل تحديث يدوي')}</summary>
        <form data-form="shipment-update" data-id="${shipment.id}">
          <label class="field">${t('New status','الحالة الجديدة')}<select name="state">${available.map(key=>`<option value="${key}">${shipmentLabel(key)}</option>`).join('')}</select></label>
          <label class="field">${t('Reason for update','سبب التحديث')}<input name="note" required minlength="3" maxlength="300"></label>
          <label class="field">${t('Tracking reference (optional)','رقم التتبّع (اختياري)')}<input name="tracking" maxlength="100"></label>
          ${available.includes('delivered')?'<p class="muted">'+t('Delivered does not confirm cash. Record collection separately.','تأكيد التسليم لا يؤكّد التحصيل. سجّل التحصيل بشكل منفصل.')+'</p>':''}
          <button class="btn primary">${t('Save update','احفظ التحديث')}</button>
        </form></details>`:'';
      return `<li><div><strong>#${html(shipment.order_id.slice(0,8))} · ${html(shipment.seller)}</strong>
        <small>${shipmentStatus(shipment.status)} · ${html(orderDate(shipment.updated_at))}</small>
        ${shipmentTimer(shipment)}
        <small>${html([address.name,address.city,address.address,address.phone,address.notes].filter(Boolean).join(' · '))}</small>
        ${shipment.buyer_email?'<small>'+html(shipment.buyer_email)+'</small>':''}
        ${shipment.seller_received_at?'<small>'+t('Seller received','استلم البائع')+' · '+html(orderDate(shipment.seller_received_at))+'</small>':''}
        ${shipment.cancellation_requested_at&&!['cancelled','returned','delivered'].includes(shipment.status)
          ?'<small>'+shipmentLabel('cancellation_requested')+' · '+html(orderDate(shipment.cancellation_requested_at))+'</small>':''}
        ${shipment.status==='ready'&&!shipment.carrier_id?'<small>'+(me.manualCOD?t('Awaiting manual pickup','بانتظار الاستلام اليدوي'):t('Waiting for carrier booking','بانتظار حجز شركة التوصيل'))+'</small>':''}
        ${shipment.carrier_id?'<small>'+t('Tracking','التتبّع')+' · '+html(shipment.carrier_id)+'</small>':''}
        <small>${t('Delivery','التوصيل')} · ${money(shipment.delivery)} · ${t('Total due','المبلغ المطلوب')} · ${money(total)}</small>
        <small>${t('Cash collected','المبلغ المحصّل')} · ${shipment.collected===null?(shipment.status==='delivered'?t('Awaiting verification','بانتظار التحقق'):t('Unconfirmed','غير مؤكّد')):money(shipment.collected)}</small>
        <div class="actions">${demoButton}${history}</div>${manual}</div></li>`;
    })));
}

function balanceReview(statement) {
  const {totals,items=[]}=statement;
  const open=items.filter(item=>item.return_state==='requested').length;
  const flags=[
    (totals.balanceAfterPayouts??totals.sellerNet)<0 && t('Negative balance. The treatment is pending review.','رصيد سالب. آلية المعالجة بانتظار قرار.'),
    open && t('Unresolved returns','مرتجعات غير محسومة')+' · '+open,
    totals.unconfirmedCollections && t('Collections awaiting confirmation','تحصيلات بانتظار التأكيد')+' · '+totals.unconfirmedCollections,
    totals.cashShortfall && t('Collection shortfall','نقص التحصيل')+' · '+money(totals.cashShortfall)
  ].filter(Boolean);
  return flags.length?'<ul class="notice">'+flags.map(message=>'<li>'+message+'</li>').join('')+'</ul>':'';
}
async function settlementLedgerPanel(role) {
  if (tour || deliveryDemo) return '';
  const pageValue=pageUrl.searchParams.get('ledger_page');
  const query=new URLSearchParams(pageValue ? {page:pageValue} : {});
  const {entries,page,hasNext}=await api(role+'/finance/ledger?'+query);
  const labels={
    sale:['Delivered merchandise','قيمة المنتجات المسلّمة'],commission:['Commission','العمولة'],
    refund:['Returned merchandise value','قيمة المنتجات المرتجعة'],commission_reversal:['Commission reversal','عكس عمولة المرتجع'],
    seller_return_fee:['Seller-paid return delivery','أجرة الإرجاع على البائع'],buyer_return_fee:['Buyer-paid return delivery','أجرة الإرجاع على المشتري'],
    carrier_collection:['Carrier cash reported','النقد المحصّل حسب شركة التوصيل'],
    carrier_remittance:['Carrier remittance received','تحويل مستلم من شركة التوصيل'],
    seller_payout:['Seller payout recorded','دفعة مسجّلة للبائع']
  };
  const base=tabLink('/'+role,'finance');
  const href=number=>base+'&ledger_page='+number+'#settlement-ledger';
  const ledgerRows=entries.map(entry=>{
    const order=tabLink('/'+role,'orders')+'&ref='+encodeURIComponent(entry.order_id);
    const shipment=role==='admin'&&entry.shipment_id
      ? ' · <a class="link" href="'+html(tabLink('/admin','shipments')+'&ref='+encodeURIComponent(entry.order_id)+'&shipment='+encodeURIComponent(entry.shipment_id))+'">'+
        t('Shipment','الشحنة')+' #'+html(entry.shipment_id.slice(0,8))+'</a>'
      : '';
    return `<li><div><strong>${t(...labels[entry.kind])}</strong>
      <small>${html(orderDate(entry.recorded_at))}${role==='admin'?' · '+html(entry.seller):''}${entry.payment_mode==='test'?' · '+t('Simulated','تجريبي'):''}</small>
      ${entry.paid_on?`<small>${t('Paid on','تاريخ الدفع')} · <bdi>${html(entry.paid_on)}</bdi></small>`:''}
      <small><a class="link" href="${html(order)}">${t('Order','الطلب')} #${html(entry.order_id.slice(0,8))}</a>${shipment}</small>
      ${entry.seller_balance_effect===0?'<small>'+t('Seller balance effect','الأثر على رصيد البائع')+' · '+money(0,entry.currency)+'</small>':''}
      </div><bdi>${money(entry.amount,entry.currency)}</bdi></li>`;
  });
  const navigation=page>1||hasNext ? `<div class="actions">
    ${page>1?button(t('Previous','السابق'),href(page-1)):''}
    ${hasNext?button(t('Next','التالي'),href(page+1)):''}</div>` : '';
  return `<div id="settlement-ledger">${panel(t('Settlement transactions','معاملات التسوية'),
    (entries.length?list(ledgerRows):empty(t('No settlement transactions yet.','لا توجد معاملات تسوية بعد.')))+navigation)}</div>`;
}

function settlementNote() {
  return '<p class="notice">'+t('Thursday payout review follows collection confirmation and return reconciliation. The estimated balance deducts recorded payouts.','تُراجع الدفعات يوم الخميس بعد تأكيد التحصيل وتسوية الإرجاعات. يخصم الرصيد التقديري الدفعات المسجّلة.')+'</p>';
}

function auditRow(item) {
  const kinds={basket_minimum:['Shop minimum','الحد الأدنى للمتجر'],seller:['Shop application','طلب متجر'],product:['Product','منتج'],order:['Order','طلب'],
    cancellation_support:['Cancellation request','طلب إلغاء'],cod_return:['Return decision','قرار الإرجاع'],
    cod_return_received:['Return received','استلام المرتجع'],cod_return_transport:['Return shipment','شحنة المرتجع'],seller_schedule:['Seller deadlines','مهل البائع'],seller_delivery_account:['Delivery account decision','قرار حساب التوصيل'],seller_delivery_profile:['Delivery profile','ملف التوصيل'],seller_delivery_pickup_activation:['Joud pickup acceptance evidence','دليل قبول عنوان الاستلام لدى جود'],shipment_collection:['COD evidence','دليل التحصيل']};
  const decisions={...states,activated:['Activated','تم التفعيل'],pickup_change_of_mind:['Buyer pays return fee','أجرة الإرجاع على المشتري'],
    pickup_approved:['Seller pays return fee','أجرة الإرجاع على البائع'],
    pickup_seller_paid_change_of_mind:['Change of mind · seller pays return fee','تغيير الرأي · أجرة الإرجاع على البائع']};
  const kind=Object.hasOwn(kinds,item.kind)?t(...kinds[item.kind]):html(item.kind);
  let decision=Object.hasOwn(decisions,item.decision)?t(...decisions[item.decision]):html(item.decision);
  if(item.kind==='basket_minimum')decision=Number(item.note)?money(Number(item.note)*100):t('Off','غير مفعّل');
  if(item.kind==='seller_delivery_account') decision=deliveryAccountLabel(item.decision);
  if(item.kind==='shipment_collection') decision=t('Confirmed','تم التأكيد');
  if(item.kind==='seller_delivery_profile') decision=t('Changed · verify again','تغيّر · أعد التحقق');
  if(item.kind==='cod_return_transport') decision=t(...states['return_'+item.decision]);
  if(item.kind==='cod_return_received') decision=t('Return fee','أجرة الإرجاع')+' · '+money(Number(item.decision));
  if(item.kind==='cancellation_support') decision=t('Requested','تم الطلب');
  const name=t(item.name_en,item.name_ar)||item.name_ar||item.name_en;
  const label=[item.shop_name,name,item.order_id?'#'+item.order_id.slice(0,8):''].filter(Boolean).map(html).join(' · ');
  const note=['seller_schedule','basket_minimum'].includes(item.kind)?'':html(item.note||'');
  return '<li><div><strong>'+kind+' · '+decision+'</strong><small dir="auto">'+label+'</small><small>'+html(item.actor)+' · '+html(orderDate(item.created_at))+'</small>'+
    (note?'<p dir="auto">'+note+'</p>':'')+'<details><summary>'+t('Reference','المرجع')+'</summary><small dir="ltr">'+html(item.order_id||item.target)+'</small>'+
    (item.order_id?'<small dir="ltr">'+html(item.target)+'</small>':'')+'</details></div></li>';
}

const campaignDate=ms=>new Intl.DateTimeFormat(lang,{timeZone:'Asia/Damascus',dateStyle:'medium',timeStyle:'short'}).format(ms);
function campaignPage(data, dashboard) {
  const staff=!dashboard;
  const {rate,prices,campaigns,bundlePrices=[]}=data;
  const info=rate>0?t('Standard commission','العمولة العادية')+' '+rate/100+'%':t('Set a positive standard commission before opening a campaign.','يلزم اعتماد عمولة عادية أكبر من صفر لفتح حملة.');
  const heading=`<div class="campaign-heading">
    <span>${info}</span>${staff&&!rate?`<a class="btn" href="${tabLink('/admin','commission')}">${t('Set commission','ضبط العمولة')}</a>`:''}</div>`;
  const create=staff&&rate>0?panel(t('New campaign','حملة جديدة'),`<form data-form="campaign" class="campaign-create">
    <label class="field wide">${t('Campaign name','اسم الحملة')}<input name="title" required minlength="2" maxlength="100"></label>
    <label class="field">${t('Starts','تبدأ')}<input name="start" type="datetime-local" required></label>
    <label class="field">${t('Ends','تنتهي')}<input name="end" type="datetime-local" required></label>
    <div class="campaign-line wide"><small>${t('Damascus time','المواعيد بتوقيت دمشق')}</small><button type="button" class="btn small" data-day-campaign>${t('Set duration to 24 hours','تحديد المدة بـ٢٤ ساعة')}</button></div>
    <label class="field">${t('Reduced commission %','العمولة المخفضة ٪')}<input name="commission" type="number" min="0" max="${(rate-1)/100}" step=".01" required></label>
    <label class="field">${t('Minimum discount %','أقل خصم ٪')}<input name="discount" type="number" min=".01" max="99.99" step=".01" required></label>
    <p class="muted wide">${t('The minimum discount applies to each participating bundle’s regular price.','يُحسب الحد الأدنى للخصم على سعر العرض المشترك قبل الحملة. العمولة على السعر بعد الخصم.')}</p>
    <button class="btn primary wide">${t('Publish and notify sellers','انشر وأبلغ البائعين')}</button></form>`):'';
  const cards=campaigns.map(c=>{
    const active=!c.cancelled&&c.ends_at>Date.now();
    const state=c.cancelled?t('Cancelled','ملغاة'):!active?t('Ended','منتهية'):c.starts_at>Date.now()?t('Upcoming','قادمة'):t('Running','جارية');
    const entries=prices.filter(x=>x.campaign_id===c.id);
    const summary='<p><span class="status">'+state+'</span> '+campaignDate(c.starts_at)+' – '+campaignDate(c.ends_at)+'</p><p>'+t('Commission','العمولة')+' '+c.commission_bps/100+'% · '+t('Minimum discount','أقل خصم')+' '+c.discount_bps/100+'%</p>';
    let content=entries.map(x=>'<div class="order-line campaign-product">'+workspaceProductThumb(x.photo)+'<p>'+html(x.shop)+' · '+localized(x)+' '+html(x.label)+' · '+money(x.offer_price)+(x.revision!==x.review_revision?' · '+t('Resubmit after edit','يلزم إعادة المشاركة بعد التعديل'):'')+'</p></div>').join('');
    const enrolled=bundlePrices.filter(r=>r.campaign_id===c.id);
    if(enrolled.length)content+='<h3>'+t('Participating bundles','العروض المشتركة المشاركة')+'</h3>'+enrolled.map(row=>`<p>${html(row.shop)} · ${localized(row,'first')} + ${localized(row,'second')} · <del>${money(row.regular)}</del> <strong>${money(row.first_price+row.second_price)}</strong></p>`).join('');
    if(!staff&&active&&rate>c.commission_bps&&dashboard.bundles?.length){
      content+=campaignBundles(c,dashboard.bundles,enrolled);
    }
    if(staff&&active) content+='<form data-form="cancel-campaign" data-id="'+html(c.id)+'"><button class="btn">'+t('End campaign','إنهاء الحملة')+'</button></form>';
    if(!staff&&active&&rate>c.commission_bps){
      const items=dashboard.products.filter(p=>p.state==='active'&&!p.archived&&!p.paused&&p.review_state==='approved'&&p.currency==='SYP');
      content+='<h3>'+t('Individual products','المنتجات المنفردة')+'</h3>';
      content+=items.length?items.map(p=>{
        const options=dashboard.variants.filter(v=>v.product_id===p.id);
        if(!options.length)options.push({id:'',price:p.price,stock:p.stock});
        return '<details><summary><span class="campaign-summary">'+listingThumb(p)+localized(p)+'</span></summary><form data-form="offer" data-id="'+c.id+'" data-product="'+p.id+'" data-revision="'+p.review_revision+'">'+
          options.map(v=>{
            const current=entries.find(r=>r.product_id===p.id&&r.option_key===v.id&&r.revision===p.review_revision);
            const max=Math.floor(v.price*(10000-c.discount_bps)/10000)/100;
            return '<label class="field"><span class="order-line">'+(v.id?listingThumb(p,v):'')+'<span>'+html(v.label)+' · '+money(v.price)+' · '+t('Stock','المخزون')+' '+v.stock+' · '+t('Maximum offer price','أعلى سعر للعرض')+' '+money(max*100)+'</span></span>'+
              '<input data-offer="'+html(v.id)+'" data-bps="'+c.commission_bps+'" required type="number" min=".01" max="'+max+'" step=".01" value="'+(current?current.offer_price/100:'')+'"><small></small></label>';
          }).join('')+'<button class="btn primary">'+t('Confirm offer for this product','تأكيد العرض لهذا المنتج')+'</button></form></details>';
      }).join(''):empty(t('No eligible published products.','لا توجد منتجات منشورة مؤهلة.'));
    }
    return '<section id="notice-campaign-'+html(c.id)+'">'+panel(html(c.title),summary+content)+'</section>';
  }).join('');
  return heading+create+(cards||empty(t('No campaigns yet.','لا توجد حملات حالياً.')));
}
main.addEventListener('input',event=>{
  const input=event.target;
  if(input.matches('[data-listing-search]')){
    try{sessionStorage.setItem('listing-filter-'+(ownTab?'momty':me.seller.id),input.value);}catch{}
    const term=normalizeSearch(input.value);
    for(const el of main.querySelectorAll('[data-listing-name]'))el.hidden=!normalizeSearch(el.dataset.listingName).includes(term);
  }
  if (!input.matches('[data-offer]')) return;
  const price=Math.round(input.valueAsNumber*100);
  input.nextElementSibling.textContent=input.validity.valid?t('After commission','بعد العمولة')+' · '+money(price-Math.round(price*Number(input.dataset.bps)/10000)):'';
});

const deliveryAccountLabels={
  unlinked:['Not linked','غير مربوط'],pending_setup:['Pending setup','بانتظار الإعداد'],
  pending_verification:['Awaiting Joud pickup activation verification','بانتظار التحقق من تفعيل عنوان الاستلام لدى جود'],verified:['Joud pickup activation verified by staff · operational approval pending','تم تحقق الإدارة من تفعيل عنوان الاستلام لدى جود · بانتظار الموافقة التشغيلية'],
  operational_approved:['Joud pickup active · operational approval recorded · live dispatch paused','عنوان الاستلام فعّال لدى جود · تم تسجيل الموافقة التشغيلية · الإرسال الفعلي متوقف'],
  suspended:['Suspended','موقوف']
};
function deliveryAccountLabel(state){return t(...(deliveryAccountLabels[state]||deliveryAccountLabels.unlinked));}
function deliveryAccountForm(account){
  if(!account.eligible)return '<p class="muted">'+t('Approve the shop and all active agreements first.','اعتمد المتجر ووقّع جميع الاتفاقيات السارية أولاً.')+'</p>';
  const labels={
    pending_verification:['Start or restart verification','ابدأ أو أعد التحقق'],
    verified:['Record Joud pickup activation evidence','سجّل دليل تفعيل عنوان الاستلام لدى جود'],
    operational_approved:['Record operational approval (dispatch remains paused)','سجّل الموافقة التشغيلية (الإرسال متوقف)'],
    suspended:['Suspend delivery account','أوقف حساب التوصيل']
  };
  const choices={pending_setup:['pending_verification'],pending_verification:['verified','suspended'],
    verified:['operational_approved','pending_verification','suspended'],
    operational_approved:['pending_verification','suspended'],suspended:['pending_verification']}[account.state]||[];
  return choices.map(next=>`<details><summary>${t(...labels[next])}</summary>
    <form data-form="delivery-account" data-id="${html(account.id)}" data-state="${next}" data-revision="${account.revision}">
    ${next==='verified'?'<label class="field">'+t('Verified Joud sender ID (digits only)','معرّف المرسل المؤكد في جود (أرقام فقط)')+'<input name="sender_id" inputmode="numeric" pattern="[1-9][0-9]{0,19}" maxlength="20" required value="'+html(account.sender_id||'')+'"></label>'+
      '<label class="field">'+t('Joud activation reference','مرجع تأكيد التفعيل من جود')+'<input name="provider_reference" minlength="3" maxlength="120" required></label>'+
      '<label class="check"><input type="checkbox" required name="provider_pickup_active" value="yes">'+t('Joud has confirmed this exact sender and pickup address is active; I checked the evidence.','أكّدت جود تفعيل هذا المرسل وعنوان الاستلام المحدد؛ تحقّقت من الدليل.')+'</label>':''}
    <label class="field">${t('Evidence or reason (do not enter credentials)','دليل التحقق أو السبب (لا تدخل بيانات تسجيل الدخول)')}<textarea required name="note" minlength="5" maxlength="300"></textarea></label>
    <label><input type="checkbox" required name="confirmed" value="yes"> ${t('I confirm this decision; it does not create an account or order at Joud.','أؤكد هذا القرار؛ لا ينشئ حساباً أو طلباً لدى جود.')}</label>
    <button class="btn small">${t('Save decision','احفظ القرار')}</button></form></details>`).join('');
}
async function deliveryAccountsPage(){
  const page=Math.max(1,Number(pageUrl.searchParams.get('page'))||1);
  const result=await api('admin/delivery-accounts?page='+page);
  return panel(t('Shop delivery accounts','حسابات توصيل المتاجر'),
    '<p class="notice">'+t('Manage sender references here. Automatic dispatch is off.','أدر معرّفات المرسلين هنا. الإرسال التلقائي غير مفعّل.')+'</p>'+
    (result.accounts.length?list(result.accounts.map(account=>`<li class="moderation-item"><div><strong>${html(account.name)}</strong>
      <p class="status">${deliveryAccountLabel(account.state)}</p>
       ${account.pickup?'<p class="muted" dir="auto">'+t('Pickup to verify','عنوان الاستلام للتحقق')+' · '+html([account.pickup.governorate,account.pickup.city,account.pickup.address,account.pickup.alternate].filter(Boolean).join(' · '))+'</p>':''}
      ${account.sender_id?'<small>'+t('Recorded Joud sender ID','معرّف المرسل المسجّل في جود')+' · <bdi>'+html(account.sender_id)+'</bdi></small>':''}
      ${deliveryAccountForm(account)}</div></li>`)):empty(t('No shop applications yet.','لا توجد طلبات متاجر بعد.')))+
    '<div class="actions">'+(page>1?button(t('Previous','السابق'),tabLink('/admin','delivery-accounts')+'&page='+(page-1)):'')+
    (result.has_next?button(t('Next','التالي'),tabLink('/admin','delivery-accounts')+'&page='+(page+1)):'')+'</div>');
}
function sellerCategoryRequests(requests){
  return panel(t('Suggest another product category','اقترح قسماً آخر'),'<form data-form="category-request"><label>'+t('Proposed category name','اسم القسم المقترح')+'<input name="name" minlength="2" maxlength="100" required></label><button class="btn primary">'+t('Send request','أرسل الطلب')+'</button></form>')+
    panel(t('My category requests','طلبات الأقسام الخاصة بي'),requests.length?list(requests.map(row=>'<li id="notice-category-'+html(row.id)+'"><div><strong>'+html(row.proposed_name)+'</strong><small>'+status(row.state)+'</small>'+
      (row.state==='approved'?'<p>'+t('Approved category: ','القسم المعتمد: ')+html(t(row.name_en,row.name_ar))+(row.active?' · '+t('Choose this category in your listing.','اختر القسم في المنتج.'):t(' · Category no longer available.',' · القسم لم يعد متاحاً.'))+'</p>':row.state==='rejected'?'<p>'+html(row.review_note)+'</p>':'<p>'+t('Awaiting Momty review. No product has been published.','بانتظار مراجعة مومتي. لم يُنشر أي منتج.')+'</p>')+'</div></li>')):empty(t('No category requests yet.','لا توجد طلبات بعد.')));
}
function categoryEditorFields(row={},isNew=false){
  return '<div class="fields"><label>'+t('Name in English','الاسم بالإنجليزية')+'<input name="name_en" required minlength="2" maxlength="80" value="'+html(row.name_en||'')+'"></label>'+
    '<label>'+t('Name in Arabic','الاسم بالعربية')+'<input name="name_ar" required minlength="2" maxlength="80" value="'+html(row.name_ar||'')+'"></label>'+
    '<label>'+t('Department','القسم الرئيسي')+'<select name="department">'+productDepartments.map(group=>'<option value="'+group.key+'" '+(row.department===group.key?'selected':'')+'>'+t(group.en,group.ar)+'</option>').join('')+'</select></label>'+
    '<label>'+t('Display order','ترتيب العرض')+'<input name="sort_order" type="number" min="0" max="10000" required value="'+html(row.sort_order??10)+'"></label></div>'+
    (isNew?'<label class="check"><input type="checkbox" name="confirmed" value="yes" required>'+t('This category is for physical products.','هذا القسم مخصّص للمنتجات المادية.')+'</label>':'');
}
function adminCategoryPanel({categories,requests}){
  const active=categories.filter(row=>row.active);
  const opts=active.map(row=>'<option value="'+html(row.key)+'">'+html(t(row.name_en,row.name_ar))+'</option>').join('');
  const queue=requests.length?requests.map(row=>'<article class="panel" id="notice-category-'+html(row.id)+'"><h3>'+html(row.proposed_name)+'</h3><p>'+html(row.shop)+' · '+status(row.state)+'</p>'+
    (row.state==='pending'?'<details open><summary>'+t('Map to existing category','ربط بقسم موجود')+'</summary><form data-form="category-review-map" data-id="'+html(row.id)+'" data-revision="'+row.revision+'"><select name="key" required><option value="">—</option>'+opts+'</select><button class="btn small">'+t('Approve mapping','اعتمد الربط')+'</button></form></details>'+
    '<details><summary>'+t('Create and approve new category','إنشاء قسم جديد واعتماده')+'</summary><form data-form="category-review-create" data-id="'+html(row.id)+'" data-revision="'+row.revision+'">'+categoryEditorFields({},true)+'<button class="btn small">'+t('Create and approve','أنشئ واعتمد')+'</button></form></details>'+
    '<details><summary>'+t('Reject request','رفض الطلب')+'</summary><form data-form="category-review-reject" data-id="'+html(row.id)+'" data-revision="'+row.revision+'"><input name="note" minlength="2" maxlength="500" required placeholder="'+t('Reason','السبب')+'"><button class="btn small">'+t('Reject','ارفض')+'</button></form></details>':row.resolved_category?'<p>'+category(row.resolved_category)+'</p>':'<p>'+html(row.review_note)+'</p>')+'</article>').join(''):empty(t('No category requests.','لا توجد طلبات أقسام.'));
  return panel(t('Category requests','طلبات الأقسام'),'<p class="notice">'+requests.filter(row=>row.state==='pending').length+' '+t('awaiting review','بانتظار المراجعة')+'</p>'+queue)+
    panel(t('Add product category','أضف قسم منتجات'),'<form data-form="category-create">'+categoryEditorFields({},true)+'<button class="btn primary">'+t('Add category','أضف القسم')+'</button></form>')+
    panel(t('Manage categories','إدارة الأقسام'),list(categories.map(row=>'<li><div><strong>'+html(t(row.name_en,row.name_ar))+'</strong><small>'+html(row.key)+' · '+row.product_count+' '+t('product records','سجل منتج')+'</small>'+
      (row.active?'<details><summary>'+t('Edit labels, department and order','تعديل الاسم والقسم والترتيب')+'</summary><form data-form="category-edit" data-key="'+html(row.key)+'" data-revision="'+row.revision+'">'+categoryEditorFields(row)+'<button class="btn small">'+t('Save','احفظ')+'</button></form></details>':'<small>'+t('Archived; historical records preserved','مؤرشف؛ السجلات السابقة محفوظة')+'</small>')+'</div>'+
      (row.active?'<form data-form="category-archive" data-key="'+html(row.key)+'" data-revision="'+row.revision+'"><button class="btn small">'+t('Archive category','أرشف القسم')+'</button></form>':'')+'</li>')));
}

// Read-only operations evidence. A configured setting or a database count is
// not a provider confirmation or authorization to launch.
function launchReadiness(report) {
  const {counts, support, auth={}, joudTariff:tariff}=report;
  const verified=value=>value===true?t('Verified','تم التحقق'):t('Not verified','لم يتم التحقق');
  const row=(label,value,tab)=>'<li><div><strong>'+label+'</strong><small>'+value+'</small></div>'+
    (tab?button(t('Review','راجع'),tabLink('/admin',tab)):'')+'</li>';
  const rates=Array.isArray(report.rates)?report.rates.filter(zone=>zone.enabled&&zone.price!=null):
    Object.values(report.rates||{}).filter(value=>value!=null);
  const tariffStates={current:t('Current','سارية'),expired:t('Expired','منتهية'),not_started:t('Not started','لم تبدأ')};
  const tariffStatus=tariffStates[tariff.status]||t('Not confirmed','غير مؤكدة');
  return '<div class="notice">'+t('Readiness evidence only. Counts and published manual rates do not authorize live orders or prove carrier or financial sign-off.','أدلة الجاهزية فقط. الأعداد والأسعار اليدوية المنشورة لا تُجيز الطلبات الحقيقية ولا تثبت اعتماد شركة التوصيل أو التسوية المالية.')+'</div>'+
    metrics([[t('Approved shops with signed agreements','متاجر معتمدة باتفاقيات موقعة'),html(counts.signed_sellers)],
      [t('Buyable products','منتجات قابلة للشراء'),html(counts.buyable_products)],
      [t('Shops with buyable stock','متاجر لديها مخزون متاح'),html(counts.buyable_sellers)],
      [t('COD orders','طلبات الدفع عند الاستلام'),html(counts.cod_orders)],
      [t('Active listings needing bilingual correction','منتجات نشطة تحتاج تصحيح اللغة'),html(counts.language_review_products??0)],
      [t('Collections awaiting confirmation','تحصيلات بانتظار التأكيد'),html(counts.unconfirmed_collections)]])+
    panel(t('Operational gates','ضوابط التشغيل'),list([
      row(t('Founder deployment authorization','تفويض الإطلاق من المؤسس'),report.ownerApprovalConfigured?t('Configured; verify operational approval','مُعدّ؛ تحقّق من اعتماد التشغيل'):t('Not granted','غير ممنوح')),
      row(t('Buyer terms and privacy','شروط الشراء والخصوصية'),report.policies?t('Configured version','النسخة المُعدّة')+' · '+html(report.policies.version):t('Approved documents required','المستندات المعتمدة مطلوبة')),
      row(t('Checkout','إتمام الطلب'),report.checkoutPaused?t('Paused','متوقف'):report.manualCOD?t('Manual COD configured','الدفع اليدوي عند الاستلام مُعدّ'):t('Not a live COD checkout','ليس دفعًا حقيقيًا عند الاستلام'),'delivery'),
      row(t('Delivery prices','أسعار التوصيل'),rates.length?t('Configured — verify commercial approval','مُعدّة — تحقّق من الاعتماد التجاري'):t('No active rates','لا توجد أسعار مفعّلة'),'delivery'),
      row(t('Commission','العمولة'),report.commissionConfigured?html(report.commissionBps/100)+'% · '+t('Configured, not commercial sign-off','مُعدّة وليست اعتمادًا تجاريًا'):t('Not configured','غير مُعدّة'),'commission'),
      row(t('Public support contact','جهة الدعم العامة'),support.email||support.whatsapp?t('Configured — test response','مُعدّة — اختبر الاستجابة'):t('Not configured','غير مُعدّة')),
      row(t('Live carrier integration','تكامل شركة التوصيل الحقيقي'),verified(report.liveCarrierVerified),'delivery-accounts'),
      row(t('Settlement sign-off','اعتماد التسوية المالية'),verified(report.settlementVerified),'finance')
    ]))+
    panel(t('Account and launch evidence','أدلة الحساب والإطلاق'),list([
      row(t('Email and password','البريد وكلمة المرور'),auth.password?t('Configured — verify email delivery and recovery','مُعدّ — اختبر وصول البريد والاستعادة'):t('Not configured','غير مُعدّ')),
      row(t('Google sign-in','دخول Google'),auth.google?t('Configured — test a real account','مُعدّ — اختبر حساباً حقيقياً'):t('Not configured','غير مُعدّ')),
      row(t('Native Momty sessions','جلسات مومتي الأصلية'),auth.nativeRequired?t('Required','إلزامية'):t('Not enforced','غير إلزامية')),
      row(t('Legacy listing language review','مراجعة لغة المنتجات القديمة'),counts.language_review_products?t('Hidden from public listings until corrected','مخفية من الكتالوج العام حتى التصحيح'):t('No language exceptions found','لا مشاكل لغوية مكتشفة'),'products'),
      row(t('Backup restore and support rehearsal','اختبار استعادة النسخ الاحتياطي والدعم'),t('Independent confirmation required','يتطلب تأكيداً مستقلاً')),
      row(t('Real merchant inventory and first COD order','مخزون المتاجر الحقيقي وأول طلب عند الاستلام'),t('Independent confirmation required','يتطلب تأكيداً مستقلاً'))
    ]))+
    panel(t('Joud tariff evidence','أدلة تسعيرة جود'),list([
      row(t('Source tariff','التسعيرة المصدرية'),tariffStatus+' · '+t('Valid through','صالحة حتى')+' <bdi>'+html(tariff.validThrough||'—')+'</bdi>','delivery'),
      row(t('Payable tariff verified','التحقق من التسعيرة المستحقة'),verified(tariff.pricingConfirmed),'delivery')
    ]));
}

async function adminPage() {
  const title = t('Admin dashboard','لوحة الإدارة');
  const hint = t('Sign in with the email configured for Momty admin access.','سجّل الدخول بالبريد الإلكتروني المخصّص لإدارة مومتي.');
  if (authUnavailable) return workspace(title,t('Momty could not verify your session. Retry before using staff controls.','تعذّر على مومتي التحقق من جلستك. أعد المحاولة قبل استخدام أدوات الإدارة.'),button(t('Retry','أعد المحاولة'),pageUrl.pathname+pageUrl.search,true));
  if (!me.signedIn) return workspace(title,hint,signInPanel(withLang('/admin')));
  if (!me.admin) return workspace(title,hint,`<button class="btn primary" data-logout>${t('Sign out to switch account','سجّل الخروج لتبديل الحساب')}</button>`);
  const labels = {...(!tour&&!deliveryDemo?{
    'own-listings':t('Our products','منتجاتنا'),'own-new':t('Add product','إضافة منتج'),'own-inventory':t('Stock & prices','المخزون والأسعار'),
    'own-bundles':t('Our bundles','عروض متجرنا'),'own-orders':t('Our orders','طلباتنا'),'own-finance':t('Our sales','مبيعاتنا')}:{}),sellers:t('Seller applications','طلبات البائعين'),
    products:t('Product approvals','مراجعة المنتجات'),...(!tour&&!deliveryDemo?{'categories':t('Categories','الأقسام')}:{}),orders:t('Orders','الطلبات'),finance:t('Financial reconciliation','التسوية المالية'),
    ...(me.shipmentTracking||me.deliveryOperations?{shipments:t('Shipments','الشحنات')}:{}),
    ...(!tour&&!deliveryDemo?{'delivery-accounts':t('Delivery accounts','حسابات التوصيل'),readiness:t('Launch readiness','جاهزية الإطلاق')}:{}),
    ...(!tour&&!deliveryDemo?{'event-services':t('Event service review','مراجعة خدمات المناسبات')}:{}),
    ...(me.deliveryOperations||(!tour&&!deliveryDemo)?{delivery:t('Delivery rates','أسعار التوصيل')}:{}),
    ...(!tour&&!deliveryDemo?{basket:t('Smart basket','السلة الذكية'),bundles:t('Bundles','العروض المشتركة'),campaigns:t('Campaigns','الحملات'),schedule:t('Seller deadlines','مُهل البائعين')}:{}),
    agreements:t('E-signatures','التوقيعات الإلكترونية'),commission:t('Commission','العمولة'),audit:t('Audit history','سجل القرارات')};
  const requested = pageUrl.searchParams.get('tab');
  const selected = Object.hasOwn(labels,requested) ? requested : labels.shipments?'shipments':'orders';
  if(ownTab){
    const {shop}=await api('admin/own/setup');
    const key=selected.slice(4);
    const names=Object.fromEntries(['listings','new','inventory','orders','finance','bundles'].map(k=>[k,labels['own-'+k]]));
    const body=shop?await storeTools(key,names,shop):panel(t('Create Momty Shop','إنشاء متجر مومتي'),`
      <form data-form="own-setup"><label>${t('Shop name','اسم المتجر')}<input name="name" minlength="2" maxlength="100" value="Momty" required></label>
      <label>${t('Public description','وصف المتجر')}<textarea name="description" required minlength="10" maxlength="800">${t('In-stock baby essentials in Syria.','مستلزمات الصغار المتوفرة في سوريا.')}</textarea></label>
      <button class="btn primary">${t('Create shop','إنشاء المتجر')}</button></form>`);
    return workArea('/admin',labels,selected,body);
  }
  if(selected==='bundles')return workArea('/admin',labels,selected,offersPanel(await api('admin/bundles'),true));
  if(selected==='readiness')return workArea('/admin',labels,selected,launchReadiness(await api('admin/readiness')));
  if(selected==='basket')return workArea('/admin',labels,selected,basketSettings(await api('admin/basket')));
  if (selected==='event-services') {
    const {adminEventServices}=await import('./event-services.js');
    const services=await api('admin/event-services');
    const notice=eventServicesEnabled?'':'<p class="notice">'+t('Event Services is paused for buyers and sellers. Staff can review existing submissions.','خدمات المناسبات متوقفة مؤقتاً للمشترين والبائعين. يمكن لفريق الإدارة مراجعة الطلبات الحالية.')+'</p>';
    return workArea('/admin',labels,selected,notice+adminEventServices(services,{html,t,panel,orderDate}));
  }
  const focus=pageUrl.searchParams.get('focus')||'';
  const query=new URLSearchParams({tab:selected});
  if (focus) query.set('focus',focus);
  const data=['campaigns','schedule','shipments','delivery','delivery-accounts','finance','categories'].includes(selected)?{}:await api('admin?'+query.toString());
  const {sellers=[],products=[],orders=[],agreements=[],commission,totals,audit=[],variants=[]}=data;
  let content;
  if(selected==='categories') content=adminCategoryPanel(await api(focusedApi('admin/categories')));
  else if(selected==='campaigns') content=campaignPage(await api('admin/campaigns'));
  else if (selected==='schedule') {
    content=panel(labels.schedule,scheduleForm(await api('admin/schedule')));
  } else if (selected === 'sellers') {
    const queue = sellers.length ? list(sellers.map(seller => {
      const path = 'admin/sellers/' + encodeURIComponent(seller.id);
      const rejected = Boolean(seller.application_rejection_note);
      const pending = seller.state==='pending' && !rejected;
      const signedAgreement=agreements.find(record=>record.seller_id===seller.id&&record.signed_at&&!record.withdrawn_at);
      const pendingAgreement=agreements.some(record=>record.seller_id===seller.id&&!record.signed_at&&!record.withdrawn_at);
      const moderation = seller.state==='approved' ? action(t('Suspend','إيقاف'),path,'suspended')
        : rejected ? '' : signedAgreement&&!pendingAgreement
          ? action(seller.state==='suspended' ? t('Reactivate','إعادة التفعيل') : t('Approve','موافقة'),path,'approved',seller.application_revision)
          : '';
      return `<li class="moderation-item" id="notice-store-${html(seller.id)}"><div><strong>${html(seller.name)}</strong><small>${html(seller.email)}</small>
        ${privateShopDetails(seller)}
        ${seller.description ? `<p class="agreement-text" dir="auto">${html(seller.description)}</p>` : ''}
        ${rejected ? `<p class="notice" dir="auto">${html(seller.application_rejection_note)}</p>` : ''}
        ${!signedAgreement&&!pendingAgreement?'<span class="status">'+t('Not issued','لم تصدر اتفاقية')+'</span>':''}
        ${!signedAgreement && !pendingAgreement && !rejected ? button(t('Issue agreement','إصدار اتفاقية'),tabLink('/admin','agreements')+'&focus='+encodeURIComponent(seller.id)) : ''}
        ${signedAgreement ? button(t('Signed · View agreement','تم التوقيع · عرض الاتفاقية'),tabLink('/admin','agreements')+'&focus='+encodeURIComponent(signedAgreement.id)+'#notice-agreement-'+signedAgreement.id):''}
        ${pendingAgreement ? '<p>'+t('Awaiting seller signature','بانتظار توقيع البائع')+'</p>' : ''}
        ${!signedAgreement?'<p class="notice">'+t('A signed active agreement is required before this shop can be approved or operate.','يلزم توقيع اتفاقية سارية قبل اعتماد المتجر أو تشغيله.')+'</p>':''}
        <div class="actions">${status(rejected ? 'rejected' : seller.state)}${moderation}</div>
        ${!tour&&!deliveryDemo?button(t('Manage delivery accounts','إدارة حسابات التوصيل'),tabLink('/admin','delivery-accounts')):''}
        ${pending ? `<details><summary>${t('Reject application','رفض الطلب')}</summary>
          <form data-form="reject-shop" data-path="${html(path)}" data-revision="${html(seller.application_revision || 1)}">
            <label class="field">${t('Reason shown to the seller','السبب الذي سيظهر للبائع')}<textarea name="note" dir="auto" minlength="3" maxlength="500" required></textarea></label>
            <button class="btn small">${t('Send decision','أرسل القرار')}</button>
          </form></details>` : ''}</div></li>`;
    })) : `<div class="empty-state"><p>${t('No seller applications yet. New Syrian sellers appear here after they submit the shop form.','لا توجد طلبات متاجر بعد. ستظهر هنا طلبات البائعين السوريين بعد إرسال نموذج فتح المتجر.')}</p></div>`;
    content = panel(labels.sellers,queue);
  } else if (selected === 'products') {
    const queue = products.length ? list(products.map(item => {
      const path='admin/products/'+item.id;
      const pending = item.state === 'draft' && item.review_state === 'pending';
      const invalidCopy=!tour && placeholderListing(item);
      const photos=productPhotos(item);
      const options=(variants||[]).filter(option=>option.product_id===item.id);
      const warning=listingReview(readFacts(item),item.description_en+' '+item.description_ar);
      const fieldLabels={material:t('material','الخامة'),size:t('size','المقاس'),care:t('care','العناية'),age_months:t('age','العمر')};
      return `<li class="moderation-item" id="notice-product-${html(item.id)}"><div><div class="order-line">${listingThumb(item)}<div><strong>${localized(item)}</strong><small>${html(item.seller)} · ${money(item.available_price ?? item.price,item.currency)} · ${item.available_stock ?? item.stock} ${t('in stock','في المخزون')}</small>${listingNotice(item)}</div></div>
        ${!tour && !item.signed ? button(t('Review shop agreement','راجع اتفاقية المتجر'),tabLink('/admin','sellers')+'&focus='+encodeURIComponent(item.seller_id)) : ''}
        <details ${pageUrl.searchParams.get('focus')===item.id?'open':''}><summary>${t('Review listing details','راجع تفاصيل المنتج')}</summary>
          <div class="photo-strip review-photos">${photos.map((photo,index)=>`<button type="button" data-review-photo><img src="${html(photo)}" alt="${t('Product photo','صورة المنتج')} ${index+1}" loading="lazy"></button>`).join('')}</div>
          ${readFacts(item).video?`<video class="review-clip" controls playsinline preload="none" src="${clipUrl(readFacts(item).video)}" poster="${productPhotoSrc(photos[0])}"></video>`:''}
          ${photos.length<MIN_LISTING_PHOTOS&&!tour?`<p class="notice">${t('Two different, usable photos are required before approval.','الموافقة تتطلب صورتين مختلفتين وصالحتين للمنتج.')}</p>`:''}
          ${options.length?`<ul class="items">${options.map(option=>`<li><div class="order-line">
            ${listingThumb(item,option)}
            <span>${html(option.label)} · ${money(option.price,item.currency)} · ${option.stock}</span></div></li>`).join('')}</ul>`:''}
          ${warning.missing.length?'<p class="notice">'+t('Missing facts','مواصفات ناقصة')+' · '+warning.missing.map(key=>fieldLabels[key]).join(', ')+'</p>':''}
          ${warning.claims?'<p class="notice">'+t('Review evidence for the product claims.','راجع أدلّة الادعاءات الواردة في الوصف.')+'</p>':''}
          <p>${html(item.name_en)} · ${html(item.name_ar)}</p>${readFacts(item).brand?`<p>${t('Brand','الماركة')} · ${html(readFacts(item).brand)}</p>`:''}<p>${html(item.description_en)}</p><p lang="ar" dir="rtl">${html(item.description_ar)}</p>
        </details></div><div class="actions">${listingStatus(item)}
        ${invalidCopy ? '<p class="notice">'+errorText('listing_placeholder')+(item.state==='active'?' · '+t('Correct the listing and resubmit it for review.','صحّح المنتج وأعد إرساله للمراجعة.'):'')+'</p>':''}
        ${pending && !invalidCopy ? '<small role="status" data-review-status>'+t('Check the photos, names, descriptions and prices before publishing.','راجع الصور والاسم والوصف والأسعار قبل النشر.')+'</small>' : ''}
        ${pending && !invalidCopy && (tour || (photos.length>=MIN_LISTING_PHOTOS && warning.missing.length===0)) ? action(t('Approve and publish','وافق وانشر'),path,'approve',item.review_revision) : ''}
        ${item.state === 'hidden' ? action(t('Restore to draft','أعد إلى المسودة'),path,'draft') : action(t('Hide','أخفِ'),path,'hidden')}</div>
        ${pending ? `<form data-form="reject" data-id="${item.id}" data-revision="${item.review_revision}"><label class="field">${t('Reason for rejection','سبب الرفض')}<input required name="note" minlength="3" maxlength="500"></label>
          <button class="btn small">${t('Reject listing','ارفض المنتج')}</button></form>` : ''}</li>`;
    })) : `<div class="empty-state"><p>${t('No product submissions yet. Approved sellers can create listings and submit them here for review.','لا توجد منتجات مرسلة بعد. يمكن للبائعين المعتمدين إنشاء المنتجات وإرسالها للمراجعة هنا.')}</p>${button(t('Review seller applications','راجع طلبات البائعين'),tabLink('/admin','sellers'),true)}</div>`;
    content = panel(labels.products,queue);
  } else if (selected === 'shipments') {
    content = await shipmentAdminPage();
  } else if (selected === 'delivery-accounts') {
    content=await deliveryAccountsPage();
  } else if (selected === 'delivery') {
    if(me.manualZoneAdmin||me.manualCOD){
      zoneConfig=await api('admin/delivery-rates');
      content=(me.manualCOD?'':'<p class="notice">'+t('Checkout is off. Saving rates will not open checkout.','استقبال الطلبات متوقف. حفظ الأسعار لا يفعّل الطلبات.')+'</p>')+zoneUI.admin(zoneConfig);
    } else if (me.checkoutPaused) {
      content=deliveryNotice();
    } else if (me.deliveryOperations) {
      const rates=await api('admin/delivery-rates');
      content = panel(labels.delivery,`<p>${t('Enter a fee in SYP per shop shipment. Leave unavailable regions blank.','حدّد الأجرة لكل متجر بالليرة السورية. اترك المحافظة غير المتاحة فارغة.')}</p>
      <form data-form="delivery-rates"><div class="fields">
        <label>${t('Damascus','دمشق')}<input name="damascus" type="number" min="0" max="9999999" step="1" value="${rates.damascus??''}"></label>
        <label>${t('Rif Dimashq','ريف دمشق')}<input name="rif" type="number" min="0" max="9999999" step="1" value="${rates.rif??''}"></label>
      </div><button class="btn primary">${t('Save rates','احفظ الأسعار')}</button></form>`);
    } else {
      content=deliveryNotice();
    }
  } else if (selected === 'orders') {
    content = metrics([[t('Total orders','إجمالي الطلبات'),totals.orders],[t('Open orders','الطلبات المفتوحة'),totals.open],
      [t('Fully completed','المكتملة بالكامل'),totals.completed]]) + panel(t('Order management','إدارة الطلبات'),await historyWorkspace('admin',orders)) + pilotBalances(orders);
  } else if (selected === 'finance') {
    const [statement,ledger]=await Promise.all([api('admin/finance'),settlementLedgerPanel('admin')]);
    const totals=statement.totals;
    const warnings=(!statement.commissionConfigured?'<p class="notice">'+t('Commission is pending. Confirm the rate with merchants before accepting orders.','العمولة قيد الاتفاق. اعتمد النسبة مع البائعين قبل استقبال الطلبات.')+'</p>':'')+
      (!me.manualCOD&&!me.checkoutPaused&&(statement.deliveryRates.damascus==null||statement.deliveryRates.rif==null)?'<p class="notice">'+t('Delivery rates are incomplete. Configure the supported governorates before enabling cash-on-delivery checkout.','أسعار التوصيل غير مكتملة. اضبط المحافظات المدعومة قبل تفعيل الدفع عند الاستلام.')+'</p>':'');
    content=warnings+settlementNote()+metrics([
      [t('Delivered product value','قيمة المنتجات المسلّمة'),money(totals.gross,'SYP')],
      [t('Net refunds to buyers','صافي المبالغ المعادة للمشترين'),money(totals.refunds-(totals.buyerReturnFees||0),'SYP')],
      [t('Return fees withheld','أجور الإرجاع المخصومة من المشترين'),money(totals.buyerReturnFees||0,'SYP')],
      ...(totals.ownNet!=null?[[t('Momty Shop net','صافي متجر مومتي'),money(totals.ownNet,'SYP')]]:[]),
      [t('Commission earned','العمولة المحسوبة'),money(totals.commission,'SYP')],
      [t('Estimated seller net','صافي البائع التقديري'),money(totals.sellerNet,'SYP')],
      [t('Confirmed seller payouts','الدفعات المؤكدة للبائع'),money(totals.sellerPayouts??0,'SYP')],
      [t('Estimated balance after payouts','الرصيد التقديري بعد الدفعات'),money(totals.balanceAfterPayouts??totals.sellerNet,'SYP')],
      [t('Delivery fees','رسوم التوصيل'),money(totals.deliveryFees,'SYP')],
      [t('Return fees charged to seller','رسوم الإرجاع على البائع'),money(totals.returnDeliveryFees||0,'SYP')],
      [t('Cash due on delivered shipments','المبلغ المطلوب للشحنات المسلّمة'),money(totals.expectedCash,'SYP')],
      [t('Carrier cash reported','النقد المحصّل حسب شركة التوصيل'),money(totals.cashCollected,'SYP')],
      [t('Carrier remittance received','التحويلات المستلمة من شركة التوصيل'),money(totals.cashRemitted??0,'SYP')],
      [t('Collection awaiting remittance','التحصيل بانتظار التحويل'),money(totals.cashAwaitingRemittance??0,'SYP')],
      [t('Shortfall on confirmed collections','النقص في التحصيلات المؤكدة'),money(totals.cashShortfall,'SYP')],
      [t('Collections awaiting confirmation','تحصيلات بانتظار التأكيد'),totals.unconfirmedCollections]
    ],'finance-metrics')+panel(t('Seller reconciliation','تسوية حسابات البائعين'),statement.sellers.length?list(statement.sellers.map(seller=>`<li><div><strong>${html(seller.name)}</strong>
      <small>${t('Gross','الإجمالي')} · ${money(seller.totals.gross,'SYP')} · ${t('Returned product value','قيمة المنتجات المرتجعة')} · ${money(seller.totals.refunds,'SYP')}</small>
      <small>${t('Commission','العمولة')} · ${money(seller.totals.commission,'SYP')} · ${t('Estimated net','الصافي التقديري')} · ${money(seller.totals.sellerNet,'SYP')}</small>
      <small>${t('Confirmed seller payouts','الدفعات المؤكدة للبائع')} · ${money(seller.totals.sellerPayouts??0,'SYP')} · ${t('Estimated balance after payouts','الرصيد التقديري بعد الدفعات')} · ${money(seller.totals.balanceAfterPayouts??seller.totals.sellerNet,'SYP')}</small>
      <small>${t('Delivery fees','رسوم التوصيل')} · ${money(seller.totals.deliveryFees,'SYP')} · ${t('Cash collected','النقد المحصّل')} · ${money(seller.totals.cashCollected,'SYP')}</small>
      ${balanceReview(seller)}
      <small>${seller.totals.pendingOrderItems} ${t('open financial order items','عناصر مالية مفتوحة')} · ${seller.totals.unconfirmedCollections} ${t('delivery collections unconfirmed','تحصيلات تسليم غير مؤكدة')}</small>
      </div></li>`)):empty(t('No transactions to reconcile yet.','لا توجد معاملات لتسويتها بعد.')))+
      ledger+'<p class="notice">'+t('Use the recorded receipts and carrier statements to reconcile these balances.','استخدم الإيصالات المسجّلة وكشوف شركة التوصيل لمطابقة هذه الأرصدة.')+'</p>';
  } else if (selected === 'agreements') {
    content = panel(t('Request a seller signature','اطلب توقيع البائع'),sellers.length ? `<form data-form="agreement">
      <label class="field">${t('Seller','البائع')}<select name="seller_id" required>${sellers.map(seller=>`<option value="${html(seller.id)}" ${seller.id===focus?'selected':''}>${html(seller.name)} · ${html(seller.email)}</option>`).join('')}</select></label>
      <label class="field">${t('Agreement title','عنوان الاتفاقية')}<input name="title" required minlength="3" maxlength="120"></label>
      <label class="field">${t('Agreement text','نص الاتفاقية')}<textarea name="body" required minlength="20" maxlength="6000"></textarea></label>
      <button class="btn primary">${t('Request signature','اطلب التوقيع')}</button>
    </form>` : empty(t('Seller applications will appear here and can be sent agreements.','تظهر هنا طلبات البائعين لإرسال الاتفاقيات إليهم.'))) +
      panel(t('Signature records','سجل التوقيعات'),agreementsList(agreements,true));
  } else if (selected === 'audit') {
    content=panel(labels.audit,'<p>'+t('Latest 100 decisions','آخر ١٠٠ قرار')+'</p>'+list(audit.map(auditRow)));
  } else if (selected === 'commission') {
    content = panel(labels.commission,`<p>${t('The rate applies to new order items. Totals use each item’s saved rate.','تُطبّق النسبة على عناصر الطلبات الجديدة ويُحسب الإجمالي بحسب النسبة المحفوظة لكل عنصر.')}</p>
      <form data-form="commission"><label class="field">${t('Commission %','نسبة العمولة %')}<input required type="number" name="rate" min="0" max="100" step=".01" value="${commission.updated_at || commission.commission_bps ? commission.commission_bps/100 : ''}"></label>
      <button class="btn primary">${t('Save rate','احفظ النسبة')}</button></form>
      <p class="notice">${t('Calculated commission on completed items','العمولة المحسوبة للعناصر المكتملة')} · ${money(totals.commission)}</p>`);
  }
  return workArea('/admin',labels,selected,content);
}

async function favoritesPage() {
  const title = t('Favorites','المفضّلة');
  const copy = t('Keep the products you want to revisit in one place.','احتفظ بالمنتجات التي تريد الرجوع إليها في مكان واحد.');
  if (!me.signedIn) return workspace(title,copy,signInPanel(withLang('/favorites')));
  const saved = await api(tour || deliveryDemo ? 'favorites' : 'favorites?view=cards');
  return workspace(title,copy,saved.length ? cards(saved) : `<div class="empty-state"><p>${t('You have not saved any products yet. Tap the heart on a product to save it here.','لم تحفظ أي منتجات بعد. اضغط القلب على أي منتج ليظهر هنا.')}</p>${button(t('Explore the catalog','استكشف المنتجات'),'/shop',true)}</div>`);
}

function printDocumentButton(label) {
  return '<button type="button" class="btn small" data-print-document>'+label+'</button>';
}
function orderDocument(id,items) {
  const first=items[0], currency=first.currency||'SYP';
  const sum=key=>items.reduce((acc,i)=>acc+(i[key]||0),0);
  const subtotal=items.reduce((acc,i)=>acc+i.unit_price*i.quantity,0);
  const fee=sum('delivery_fee');
  return '<div>'+printDocumentButton(t('Save order summary as PDF','حفظ ملخص الطلب بصيغة PDF'))+
    '<section data-document hidden><h2>'+t('Order summary','ملخص الطلب')+'</h2><bdi>'+html(id)+'</bdi><p>'+html(orderDate(first.created_at))+'</p>'+
    (first.payment_mode==='test'?'<p>'+t('Simulation','طلب تجريبي')+'</p>':'')+
    '<ol>'+items.map(i=>'<li>'+html(i.seller)+' · '+orderLabel(i)+' '+optionName(i.variant_label,i.variant_attributes)+' · '+money(i.unit_price*i.quantity,currency)+' · '+status(i.state)+'</li>').join('')+'</ol>'+
    '<p>'+t('Original merchandise','قيمة المنتجات عند الطلب')+' · '+money(subtotal,currency)+'</p><p>'+t('Delivery','التوصيل')+' · '+money(fee,currency)+'</p><p>'+
    t('Original total before cancellations and returns','الإجمالي الأصلي قبل الإلغاء والإرجاع')+' · '+money(subtotal+fee,currency)+'</p><p>'+
    t('Order record only. This does not confirm payment.','ملخص للطلب فقط ولا يثبت الدفع.')+'</p></section></div>';
}

async function myOrders() {
  const title = t('Purchase history','سجل المشتريات');
  const copy = t('See your order requests and each seller’s progress.','تابع طلبات الشراء وحالة كل بائع.');
  if (!me.signedIn) return workspace(title,copy,signInPanel(withLang('/orders')));
  const ref = pageUrl.searchParams.get('ref');
  const orders = await api('orders'+(ref&&!tour?'?ref='+encodeURIComponent(ref):''));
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
    const content=[...shipments.values()].map(lines=>{
      const item=lines[0];
      const progress=item.shipment_status?`<p>${shipmentStatus(item.shipment_status)} · ${html(orderDate(item.shipment_updated_at))}</p>`:'';
      const path='shipments/'+item.shipment_id;
      const open=['accepted','ready','picked_up','out_for_delivery','delivery_failed'].includes(item.shipment_status);
      const cancel=!me.deliveryOperations?'':item.shipment_status==='pending'?action(t('Cancel shipment','إلغاء الشحنة'),path,'cancelled'):
        !open?'':item.shipment_cancellation_requested_at?'<p>'+shipmentLabel('cancellation_requested')+'</p>':
          action(t('Ask support to cancel','اطلب الإلغاء من الدعم'),path,'request_cancellation');
      const received=item.shipment_status==='delivered'&&item.payment_mode==='cod'?
        item.shipment_collected!=null?'<p>'+t('Cash collected','تم تحصيل المبلغ')+' · '+money(item.shipment_collected)+'</p>':'<p>'+t('Delivery confirmed · Cash collection awaiting verification','تم التسليم · تحصيل المبلغ بانتظار التحقق')+'</p>':'';
      const history=item.shipment_id ? shipmentTimeline(path) : '';
      return `<section class="order-shipment"><h3>${t('Shipment from','شحنة من')} ${html(item.seller)}</h3>${progress}${received}${cancel}${history}${orderRows(lines,'buyer',buyerTotal(lines,shipments.size>1))}</section>`;
    }).join('');
    return `<section id="notice-order-${html(id)}">${panel(t('Order','الطلب')+' #'+html(id.slice(0,8)),orderDocument(id,items)+content+(shipments.size>1?buyerTotal(items,false,false):''))}</section>`;
  }).join('');
  const placed=groups.has(ref)&&pageUrl.searchParams.get('placed')==='1';
  const receipt=placed?`<section class="panel order-receipt" role="status">
    <svg class="receipt-check" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="currentColor"/>
      <path d="M13 24.5 21 32 35 16.5" fill="none" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <div class="receipt-message">
      <h2>${me.testMode||deliveryDemo||hostedPilot?t('Test order placed successfully!','تم تسجيل طلبك التجريبي بنجاح!'):t('Order placed successfully!','تم استلام طلبك بنجاح!')}</h2>
      <span>${t('Order number','رقم الطلب')} <bdi dir="ltr">#${html(ref.slice(0,8))}</bdi></span>
    </div>
    <div class="actions"><a class="btn primary" href="#notice-order-${html(ref)}">${t('Track order','تتبّع الطلب')}</a>
    <a class="link" href="${withLang('/orders')}">${t('All orders','كل الطلبات')}</a></div></section>`:'';
  return workspace(title,copy,receipt+history || `<div class="empty-state"><p>${t('Your purchase history is empty. When you place an order request, its status and each seller’s updates will appear here.','سجل مشترياتك فارغ. عند إرسال طلب شراء، ستظهر حالته وتحديثات كل بائع هنا.')}</p>${button(t('Browse products','تصفّح المنتجات'),'/shop',true)} ${button(t('View your bag','عرض السلة'),'/bag')}</div>`);
}

const notificationMessages = {
  admin_category_request:['New category request','طلب إضافة قسم جديد'],
  seller_category_approved:['Category request approved','تم اعتماد طلب القسم'],
  seller_category_rejected:['Category request declined','رُفض طلب إضافة القسم'],
  admin_store_review:['New shop application','طلب متجر جديد للمراجعة'],
  admin_store_resubmitted:['Shop application resubmitted','أُعيد إرسال طلب متجر للمراجعة'],
  admin_product_review:['Listing submitted for review','منتج بانتظار المراجعة'],
  admin_order_new:['New order request','طلب شراء جديد'],
  admin_shipment_cancellation:['Shipment cancellation request','طلب إلغاء شحنة'],
  admin_cancellation_requested:['Cancellation request needs attention','طلب إلغاء يحتاج متابعة'],
  admin_agreement_signed:['Seller signed an agreement','البائع وقّع اتفاقية'],
  seller_product_empty:['Out of stock. Review your inventory.','نفد مخزون منتجك. راجع الكميات.'],
  seller_campaign_open:['A sales campaign is open. Choose your products.','حملة تخفيضات جديدة. اختر منتجاتك للمشاركة.'],
  seller_store_approved:['Your shop was approved','تمت الموافقة على متجرك'],
  seller_store_rejected:['Your shop application needs changes','طلب فتح متجرك يحتاج تعديلات'],
  seller_store_suspended:['Your shop was suspended','تم إيقاف متجرك'],
  seller_product_approved:['Your listing was approved','تمت الموافقة على منتجك'],
  seller_product_rejected:['Your listing needs changes','منتجك يحتاج تعديلات'],
  seller_agreement_requested:['An agreement needs your signature','اتفاقية بانتظار توقيعك'],
  seller_order_new:['New order for your shop','طلب جديد لمتجرك'],
  seller_order_cancelled:['An order item was cancelled','تم إلغاء عنصر من الطلب'],
  seller_return_requested:['New return request','طلب إرجاع جديد'],
  buyer_order_received:['Your order request was received','تم استلام طلبك'],
  buyer_order_preparing:['The seller is preparing your order','البائع عم يجهّز طلبك'],
  buyer_order_accepted:['The seller accepted your order','البائع وافق على طلبك'],
  buyer_order_shipped:['Your order was shipped','تم شحن طلبك'],
  buyer_order_delivered:['Your order was delivered','تم تسليم طلبك'],
  buyer_order_completed:['Your order was completed','اكتمل طلبك'],
  buyer_order_cancelled:['An item in your order was cancelled','تم إلغاء عنصر من طلبك'],
  buyer_order_declined:['The seller declined an item','البائع رفض عنصرًا من طلبك'],
  buyer_order_delivery_failed:['Delivery needs follow-up','توصيل طلبك يحتاج متابعة'],
  buyer_return_approved:['Your return was approved','تمت الموافقة على الإرجاع'],
  buyer_return_rejected:['Your return was declined','تم رفض طلب الإرجاع']
};

function focusedApi(path) {
  const focus=pageUrl.searchParams.get('focus');
  return focus&&!tour ? path+'?focus='+encodeURIComponent(focus) : path;
}

function notificationDestination(item) {
  const {kind,target_id:target}=item;
  const id=encodeURIComponent(target);
  const order='#notice-order-'+id;
  if(kind==='admin_category_request')return tabLink('/admin','categories')+'&focus='+id+'#notice-category-'+id;
  if(kind.startsWith('seller_category_'))return tabLink('/seller','category-requests')+'&focus='+id+'#notice-category-'+id;
  if(kind==='seller_campaign_open')return tabLink('/seller','campaigns')+'#notice-campaign-'+id;
  if (kind.startsWith('buyer_')) return withLang('/orders')+'&ref='+id+order;
  if (kind==='admin_shipment_cancellation') return tabLink('/admin','shipments')+'&cancellation=1&shipment='+id;
  if (kind.startsWith('admin_order_') || kind==='admin_cancellation_requested') return tabLink('/admin','orders')+'&ref='+id+order;
  if (kind.startsWith('seller_order_') || kind.startsWith('seller_return_')) return tabLink('/seller','orders')+'&ref='+id+order;
  if (kind.startsWith('admin_product_')) return tabLink('/admin','products')+'&focus='+id+'#notice-product-'+id;
  if(kind==='seller_product_empty')return tabLink('/seller','inventory')+'#inventory-'+id;
  if (kind.startsWith('seller_product_')) return tabLink('/seller','listings')+'&focus='+id+'#notice-product-'+id;
  if (kind.startsWith('admin_store_')) return tabLink('/admin','sellers')+'&focus='+id+'#notice-store-'+id;
  if(kind==='seller_store_approved') return tabLink('/seller','shop')+'&welcome=1';
  if (kind.startsWith('seller_store_')) return tabLink('/seller','shop');
  if (kind.includes('_agreement_')) return tabLink(kind.startsWith('admin_')?'/admin':'/seller','agreements')+'&focus='+id+'#notice-agreement-'+id;
  return withLang(notificationPath);
}

async function notificationsPage() {
  const title=t('Notifications','الإشعارات');
  const copy='';
  if (!me.signedIn) return workspace(title,copy,signInPanel(withLang(notificationPath)));
  if ((notificationArea==='admin'&&!me.admin) || (notificationArea==='seller'&&!me.seller)) {
    return workspace(title,copy,empty(t('You do not have access to this workspace.','ما عندك صلاحية لهالمساحة.')));
  }
  const page=Math.max(1,Math.min(1000,Number.parseInt(pageUrl.searchParams.get('page'),10)||1));
  const {items,unread,has_next}=await api(notificationApi+'&page='+page);
  setNotificationCount(unread);
  const rows=items.map(item=>{
    const label=notificationMessages[item.kind]||[ 'Marketplace update','تحديث من مومتي'];
    const href=notificationDestination(item);
    return `<li class="${item.is_read?'':'unread'}"><a href="${html(href)}" data-notification="${html(item.id)}" data-unread="${!item.is_read}">
      <strong>${t(...label)}${item.signed_shop?' · '+html(item.signed_shop):''}</strong>
      ${item.is_read?'':`<span class="status">${t('Unread','غير مقروء')}</span>`}
      <time>${orderDate(item.created_at)}</time></a></li>`;
  });
  const pager=(page>1||has_next)?`<nav class="actions" aria-label="${title}">
    ${page>1?button(t('Previous','السابق'),withLang(notificationPath)+'&page='+(page-1)):''}
    ${has_next?button(t('Next','التالي'),withLang(notificationPath)+'&page='+(page+1)):''}</nav>`:'';
  return workspace(title,copy,`<div class="panel notification-inbox">
    ${unread?`<div class="actions"><button type="button" class="btn small" data-notifications-read-all>${t('Mark all as read','علّم الكل كمقروء')}</button></div>`:''}
    ${rows.length?`<ul class="notification-list">${rows.join('')}</ul>`:empty(t('No notifications yet.','لا توجد إشعارات بعد.'))}${pager}</div>`);
}

let currentProduct;
function showCheckoutAddress(){
  checkoutQuote=null;
  main.querySelector('[data-form="checkout"]')?.remove();
  const wrapper=main.querySelector('[data-address-form]');
  if(wrapper){
    wrapper.hidden=false;
    wrapper.querySelector('input:not([type=hidden])')?.focus();
  }
}
function bindDeliveryControls(){
  const costs=main.querySelector('[data-bag-costs]');
  const area=main.querySelector('[data-bag-area]');
  let revision=0;
  async function recalculate(destination){
    if(!costs)return;
    const current=++revision;
    const subtotal=bag.reduce((sum,item)=>sum+item.price*item.quantity,0);
    const shops=[...main.querySelectorAll('[data-shop-costs]')];
    for(const node of shops)node.innerHTML=costRows(Number(node.dataset.amount),null);
    costs.innerHTML=costRows(subtotal,null);
    if(!destination)return;
    try{
      const result=await api('basket/progress','POST',{items:bagPayload(),destination});
      if(!costs.isConnected||current!==revision)return;
      if(!Number.isSafeInteger(result.delivery))throw Error();
      const quotes=shops.map(node=>result.shipments.find(shop=>shop.lines.join(',')===node.dataset.shopCosts));
      if(quotes.some(shop=>!shop))throw Error();
      shops.forEach((node,i)=>{node.innerHTML=costRows(quotes[i].subtotal,quotes[i].delivery);});
      costs.innerHTML=costRows(result.subtotal,result.delivery);
    }catch{
      if(costs.isConnected&&current===revision)costs.querySelector('[data-delivery]').textContent=t('Price unavailable','السعر غير متاح');
    }
  }
  if(area){
    area.addEventListener('change',()=>{
      productEstimateArea=area.value;
      rememberChoice('area',area.value);
      void recalculate(area.value?selectedEstimateDestination(area.value):null);
    });
    if(area.value)void recalculate(selectedEstimateDestination(area.value));
    else if(savedProfileAddress)void recalculate({governorate:savedProfileAddress.governorate,area:savedProfileAddress.city});
  }
  main.querySelector('[data-edit-address]')?.addEventListener('click',showCheckoutAddress);
  const quote=main.querySelector('[data-form="quote"]');
  if((quote||me.catalogPreview)&&!me.manualCOD&&savedProfileAddress&&!area)void recalculate({governorate:savedProfileAddress.governorate,area:savedProfileAddress.city});
  if(quote&&me.manualCOD){
    const address=quote.elements;
    const updatePrice=()=>{
      const zone=address.city.value&&zoneUI.find(me.manualPrices,address.governorate.value,address.city.value);
      if(costs&&!deliveryDemo&&!tour){
        void recalculate(zone?{governorate:address.governorate.value,area:address.city.value}:null);
        return;
      }
      quote.querySelector('.zone-quote').innerHTML=zone?`<span>${zoneUI.name(zone)}</span><b>${money(zone.price*100)} ${t('per shop','لكل متجر')}</b>`:'';
    };
    quote.addEventListener('change',event=>{
      if(event.target===address.governorate)
        quote.querySelector('[data-checkout-city]').innerHTML=zoneUI.cityField(me.manualPrices,address.governorate.value);
      updatePrice();
    });
    quote.addEventListener('input',event=>{if(event.target===address.city&&address.city.tagName==='INPUT')updatePrice();});
    updatePrice();
  }
  const form=main.querySelector('[data-form="zones"]');
  if(!form)return;
  const dialog=main.querySelector('#zone-dialog');
  const add=main.querySelector('[data-new-zone]');
  const create=dialog.querySelector('form');
  const {province,scope}=create.elements;
  add.onclick=()=>{create.reset();create.querySelector('[data-zone-error]').textContent='';sync();dialog.showModal();};
  dialog.querySelector('[data-close-zone]').onclick=()=>dialog.close();
  function sync(){
    const existing=zoneConfig.zones.some(z=>z.governorate===province.value);
    scope.options[0].disabled=existing;
    if(existing)scope.value='town';
    const town=scope.value==='town';
    create.querySelector('[data-town]').hidden=!town;
    for(const key of ['ar','en'])create.elements[key].required=town;
  }
  province.onchange=scope.onchange=sync;
  function dirty(value=true){
    form.querySelector('button[type=submit]').disabled=!value;
    add.disabled=value;
  }
  zoneUI.bindEditor(form,zoneConfig,dirty);
  form.oninput=event=>{
    const row=event.target.closest('.zone-row');
    if(!row)return;
    row.querySelector('input[type=number]').required=row.querySelector('input[type=checkbox]').checked;
    dirty();
  };
}

function loadReviews(id) {
  return api('products/'+encodeURIComponent(id)+'/reviews?page='+reviewPage).catch(()=>null);
}

async function render() {
  shell();
  let content,recommendations;
  if (route === '/tour' && publicDemos) content = workspace(t('Explore Momty','استكشف مومتي'),t('Walk through the actual marketplace screens with fictional data. Nothing here touches the live database.','تصفّح شاشات السوق الفعلية ببيانات نموذجية لا تؤثر على قاعدة البيانات.'),'<div class="account-grid">'+[
    ['buyer','/account',t('Buyer experience','تجربة المشتري'),t('Account, products, bag, checkout and orders.','الحساب والمنتجات والسلة والطلبات.')],
    ['applicant','/seller/signup',t('Seller application','طلب البائع'),t('Apply for a shop and see the review state.','قدّم طلباً وتابع حالة المراجعة.')],
    ['seller','/seller',t('Seller center','مركز البائع'),t('Listings, stock, sales and agreements.','المنتجات والمخزون والمبيعات والاتفاقيات.')],
    ['admin','/admin',t('Staff workspace','مساحة الإدارة'),t('Applications, review, commission and operations.','الطلبات والمراجعة والعمولة والعمليات.')]
  ].map(([role,path,title,copy])=>`<a class="panel account-tile" href="${path}?tour=${role}&lang=${lang}" data-exit-tour><h2>${title}</h2><p>${copy}</p><span class="link">${t('Explore','استكشف')} →</span></a>`).join('')+'</div>');
  else if (route === '/') content = home();
  else if (route === '/shop') content = shop();
  else if (isEventPage) content = eventsPage();
  else if (route === '/help') content = await helpPage();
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
  else if (notificationRoute) content = await notificationsPage();
  else if (route.startsWith('/product/')) {
    const id = route.split('/')[2];
    currentProduct = publicDemos && demoProducts.find(product => product.id === id);
    if (!currentProduct) {
      try {
        if (initialProductRequest) {
          const result = await initialProductRequest;
          initialProductRequest = undefined;
          if (result.error) throw result.error;
          currentProduct = result.product;
        } else currentProduct = await api('products/' + encodeURIComponent(id));
      }
      catch (error) {
        if (error.message !== 'not_found') throw error;
        currentProduct = null;
      }
    }
    if (currentProduct) {
      if(!currentProduct.demo&&!tour&&!deliveryDemo)rememberChoice('product',currentProduct.id);
      if(!currentProduct.demo&&!tour&&!deliveryDemo)
        recommendations=initialRecommendationsRequest??api('products/'+encodeURIComponent(id)+'/recommendations?include=storefront').catch(()=>[]);
      reviewData=await (initialReviewsRequest??(!currentProduct.demo&&!tour?loadReviews(id):Promise.resolve(reviewData)));
      initialReviewsRequest=initialRecommendationsRequest=undefined;
      content=details(currentProduct)+(recommendations?'<div data-recommendation-slot hidden></div>':'')+productReviews(currentProduct);
      document.title = currentProduct['name_' + lang] + ' | Momty';
    }
  }
  const existingResults=main.querySelector('[data-catalog-results]');
  if (existingResults && !tour && !deliveryDemo && (route==='/' || route==='/shop')) {
    const template=document.createElement('template');
    template.innerHTML=content;
    existingResults.innerHTML=template.content.querySelector('[data-catalog-results]').innerHTML;
    const currentSelect=main.querySelector('#search select[name="category"]'),freshSelect=template.content.querySelector('#search select[name="category"]');
    if(currentSelect&&freshSelect){const oldValue=currentSelect.dataset.taxonomyLoaded?currentSelect.value:null;currentSelect.innerHTML=freshSelect.innerHTML;if(oldValue&&[...currentSelect.options].some(option=>option.value===oldValue))currentSelect.value=oldValue;currentSelect.dataset.taxonomyLoaded='1';}
    const currentInline=main.querySelector('[data-inline-categories]'),newInline=template.content.querySelector('[data-inline-categories]');
    if(currentInline&&newInline)currentInline.innerHTML=newInline.innerHTML;
  } else main.innerHTML = content || workspace(t('Page unavailable','الصفحة غير متاحة'),'',button(t('Browse products','تصفّح المنتجات'),'/shop'));
  const homeGrid=main.querySelector('[data-home-picks]');
  const recent=lastChoice('product');
  if(route==='/'&&homeGrid&&/^[a-f0-9-]{36}$/i.test(recent)&&!tour&&!deliveryDemo){
    void api('products/'+recent+'/recommendations').then(items=>{
      if(!items?.length||!homeGrid.isConnected)return;
      const ids=new Set(items.map(p=>p.id));
      const remaining=catalog.filter(p=>!ids.has(p.id)&&p.id!==recent);
      const section=homeGrid.closest('.home-section');
      section.before(document.createElement('section'));
      const block=section.previousElementSibling;
      block.className='section home-section';block.dataset.smartRecommendations='';
      block.innerHTML='<h2>'+t('More like what you viewed','خيارات مشابهة لما شاهدت')+'</h2>'+cards(items);
      if(remaining.length)homeGrid.innerHTML=cards(remaining.slice(0,16));
      else section.hidden=true;
    }).catch(()=>{});
  }
  const recommendationSlot=main.querySelector('[data-recommendation-slot]');
  if(recommendationSlot&&recommendations)void recommendations.then(items=>{
    if(!recommendationSlot.isConnected)return;
    const {similar=[],bundles=[],complements=[],discover=[]}=Array.isArray(items)?{similar:items}:items;
    const section=(key,title,products)=>products.length?`<section class="section" data-${key}><h2>${title}</h2>${cards(products)}</section>`:'';
    if(bundles.length&&canAddToBag()&&main.querySelector('[data-no-single]')){
      main.querySelector('[data-no-single]').innerHTML='<a class="link" href="#shop-offers">'+t('Available in a bundle','متاح ضمن عرض مشترك')+'</a>';
      main.querySelector('.stock-line')?.remove();
      main.querySelector('[data-product-breakdown]')?.remove();
    }
    recommendationSlot.outerHTML=buyerOffers(bundles)
      +section('smart-recommendations',t('Similar products','منتجات مشابهة'),similar)
      +section('complements',t('Pairs well with','منتجات بتكمّل اختيارك'),complements)
      +section('discover',t('You may also like','قد يعجبك أيضاً'),discover);
    tickOffers();
  });
  if (isEventPage) {
    const {loadEventServices}=await import('./event-services.js');
    await loadEventServices(main.querySelector('#event-service-results'),{api,html,t});
  }
  main.querySelector('[data-go-back]')?.remove();
  const surface=main.querySelector('.workspace-content')||main;
  surface.insertAdjacentHTML('afterbegin',backLink());
  bindDeliveryControls();
  syncReviewDialog();
  main.querySelector('[data-close-reviews]')?.addEventListener('click',e=>e.target.closest('dialog').close());
  const settingsForm=main.querySelector('[data-form="basket-rule"]');
  if(settingsForm)bindBasketSettings(settingsForm);
  const progress=main.querySelector('[data-basket-progress]');
  if(progress&&!tour&&!deliveryDemo)void showBasketProgress(progress);
  const menu=main.querySelector('.work-menu');
  if(menu){
    menu.onclick=()=>menu.setAttribute('aria-expanded',String(menu.getAttribute('aria-expanded')!=='true'));
    const first=main.querySelector('.workspace-content > .panel:first-of-type > h2');
    if(first?.textContent===main.querySelector('.workspace-content h1')?.textContent)first.remove();
  }
  // Keep the selected district in sync with the quote after each render.
  const districtSelect=main.querySelector('[data-form="estimate-delivery"] select[name="area"]');
  if(districtSelect) districtSelect.value=estimateArea;
  const productDistrictSelect=main.querySelector('[data-form="product-delivery-estimate"] [name="area"]');
  if(route.startsWith('/product/')&&currentProduct){
    const zone=me.manualCOD&&savedProfileAddress&&zoneUI.find(me.manualPrices||[],savedProfileAddress.governorate,savedProfileAddress.city);
    updateProductTotal(zone?zone.price*100:null);
  }
  if(productDistrictSelect) {
    if(!savedProfileAddress&&!productEstimateArea)productEstimateArea=lastChoice('area');
    productDistrictSelect.value=productEstimateArea;
    if(productEstimateArea)void refreshProductEstimate(productDistrictSelect.form);
  }
  const searchInput=main.querySelector('[data-listing-search]');
  if(searchInput&&!pageUrl.searchParams.has('focus')&&!pageUrl.searchParams.has('archive')){
    try {searchInput.value=sessionStorage.getItem('listing-filter-'+(ownTab?'momty':me.seller.id))||'';searchInput.dispatchEvent(new Event('input',{bubbles:true}));} catch {}
  }
  if (deliveryDemo) {
    const links=[[tabLink('/admin','delivery'),t('Delivery rates','أسعار التوصيل')],[withLang('/bag'),t('Checkout','جرّب الطلب')],
      [tabLink('/seller','orders'),t('Seller orders','طلبات البائع')],[tabLink('/admin','shipments'),t('Shipments','الشحنات')],
      [withLang('/orders'),t('Buyer tracking','تتبّع المشتري')]];
    main.insertAdjacentHTML('afterbegin',`<div class="tour-banner"><strong>${t('Delivery demo · Fictional data','ديمو التوصيل · بيانات وهمية')}</strong>
      <div class="actions">${links.map(([path,label])=>button(label,path)).join('')}</div>
      <a class="link" href="/" data-exit-tour>${t('Exit preview','اخرج من الديمو')}</a></div>`);
    scopeTourLinks(main);
  } else if (tour) {
    main.insertAdjacentHTML('afterbegin',`<div class="tour-banner"><strong>${t('Example workspace','مساحة تجريبية')} · ${html(tour)}</strong><span>${t('Changes are local to this tab only. Use sample information, not real personal data.','التغييرات محلية في هذه الصفحة. استخدم معلومات نموذجية فقط.')}</span><a class="link" href="/tour" data-exit-tour>${t('Switch preview role','بدّل الدور التجريبي')}</a><a class="link" href="/" data-exit-tour>${t('Exit preview','اخرج من الجولة')}</a></div>`);
    scopeTourLinks(main);
  }
  for (const entry of main.querySelectorAll('.moderation-item')) {
    const approve=entry.querySelector('button[data-state="approve"]');
    const photos=[...entry.querySelectorAll('[data-review-photo] img')];
    if (!approve || !photos.length) continue;
    approve.disabled=true;
    const message=entry.querySelector('[data-review-status]');
    const review=entry.querySelector('details');
    const check=async ()=>{
      if (!review.open) return;
      try {
        await Promise.all(photos.map(photo=>photo.decode()));
        approve.disabled=false;
        message.textContent='';
      } catch {
        message.textContent=t('A photo could not load. Ask the seller to replace it.','تعذر فتح إحدى الصور. اطلب من البائع استبدالها.');
      }
    };
    review.addEventListener('toggle',check);
    if (review.open) check();
  }
  refreshDeadlines();
  main.setAttribute('aria-busy','false');
}

let requestId = tour||deliveryDemo?read('momty-request-id',null):null;
function cartStored(scope,field,fallback) {
  if(!scope)return fallback;
  try{return JSON.parse((scope.startsWith('guest:')?sessionStorage:localStorage).getItem(cartKey(scope,field)))??fallback;}catch{return fallback;}
}
function cartWrite(scope,field,value) {
  if(!scope)return;
  try{(scope.startsWith('guest:')?sessionStorage:localStorage).setItem(cartKey(scope,field),JSON.stringify(value));}catch{}
}
function storeCart(field,value) {
  if(tour||deliveryDemo)write('momty-'+field,value);
  else cartWrite(cartScope(me),field,value);
}
async function validateCart(items) {
  const result=await Promise.all(items.map(async item=>{
    try{
      const product=await api('products/'+encodeURIComponent(item.id));
      const entry=item.variant?product.variants?.find(v=>v.id===item.variant):product.variants?.length?null:product;
      return product.currency==='SYP'&&entry&&(entry.stock>0||item.bundle)?{...item,seller:product.seller,shop_slug:product.shop_slug,name_en:product.name_en,name_ar:product.name_ar,price:entry.price,quantity:Math.min(item.quantity,item.bundle?20:entry.stock,20),variant_label:item.variant?entry.label:undefined,variant_attributes:entry.attributes}:null;
    }catch(error){if(error.message==='not_found')return null;throw error;}
  }));
  const valid=result.filter(Boolean);
  for(const id of new Set(valid.map(i=>i.bundle).filter(Boolean))){
    const pair=valid.filter(i=>i.bundle===id);
    const {bundles=[]}=await api('products/'+pair[0].id+'/recommendations?include=storefront');
    const deal=bundles.find(b=>b.id===id);
    const applies=deal&&pair.length===2&&pair[0].quantity<=deal.remaining&&pair[0].quantity===pair[1].quantity;
    for(const item of pair){
      const match=applies&&deal.items.find(p=>p.id===item.id);
      if(match){item.regular=match.price;item.price=match.net;item.promotion=deal.title;}
      else{delete item.bundle;delete item.regular;delete item.promotion;toast(t('Bundle unavailable. Review regular prices.','العرض غير متاح. راجع الأسعار العادية.'));}
    }
  }
  return valid;
}
async function loadCart() {
  if(tour||deliveryDemo)return;
  if(authUnavailable){bag=[];requestId=null;return;}
  const scope=cartScope(me);
  const existing=cartStored(scope,'market-bag',[]);
  bag=mergeCart(Array.isArray(existing)?existing:[],[]);
  requestId=cartStored(scope,'request-id',null);
  if(me.signedIn&&(!me.testMode||me.testRole==='buyer')){
    const guest='guest:'+cartEnvironment(me), stored=cartStored(guest,'market-bag',[]);
    if(Array.isArray(stored)&&stored.length){
      try{
        bag=await validateCart(mergeCart(bag,stored));
        saveBag();cartWrite(guest,'market-bag',[]);cartWrite(guest,'request-id',null);
      }catch{/* Keep the guest cart until it can be verified. */}
    }
  }
  if(route==='/bag'&&bag.length){
    try{const valid=await validateCart(bag);if(JSON.stringify(valid)!==JSON.stringify(bag)){bag=valid;saveBag();}}catch{/* Do not discard a cart on a network error. */}
  }
}
function saveBag() {
  storeCart('market-bag',bag);
  requestId = null;
  checkoutQuote = null;
  deliveryEstimate=null;
  storeCart('request-id',null);
}

async function addToBag(id,variantId,quantity) {
  if(!canAddToBag())throw new Error('checkout_paused');
  const product=await api('products/'+id);
  const variant=product.variants?.find(item=>item.id===variantId);
  if (product.demo || product.currency!=='SYP' || (product.variants?.length && !variant)) throw new Error('product_unavailable');
  const existing=bag.find(item=>item.id===product.id&&(item.variant||'')===(variant?.id||''));
  if(existing?.bundle)throw Error('bundle_in_bag');
  const next=(existing?.quantity||0)+quantity;
  if (!Number.isSafeInteger(quantity)||quantity<1||next>Math.min(variant?.stock??product.stock,20)||(!existing&&bag.length>=20)) throw new Error('product_unavailable');
  const price=variant?.price??product.price;
  const selection={seller:product.seller,shop_slug:product.shop_slug,variant_label:variant?.label,variant_attributes:variant?.attributes};
  if (existing) Object.assign(existing,selection,{quantity:next,price});
  else bag.push({id:product.id,name_en:product.name_en,name_ar:product.name_ar,price,quantity,variant:variant?.id,...selection});
  saveBag();
  const count=$('#header [data-bag-count]');
  if (count) {count.textContent=bag.reduce((total,item)=>total+item.quantity,0);count.hidden=!bag.length;}
  toast(t('Added to your bag.','أُضيف إلى سلتك.'));
}

async function update(control, task) {
  if (control) control.disabled = true;
  try { await task(); }
  catch (error) {
    const feedback=control?.closest('form')?.querySelector('[data-photo-status]');
    if (feedback && ['photo_invalid','listing_photo_count','three_photos_required'].includes(error.message)) {
      feedback.textContent=errorText(error.message);
      feedback.focus();
    }
    if(error.message==='basket_rule_changed'||error.message==='basket_minimum'){
      if(route==='/bag'){
        showCheckoutAddress();
        const progress=main.querySelector('[data-basket-progress]');
        if(progress){
          progress.replaceChildren();
          await showBasketProgress(progress);
          progress.scrollIntoView({block:'center'});
        }
      }else if(route==='/admin')await render();
    }
    if(error.message==='checkout_paused' && route==='/bag'){
      checkoutQuote=null;
      me.checkoutPaused=true;
      await render();
    }
    const refresh = $('#refresh-bag');
    if (['product_unavailable','quote_changed','delivery_quote_unavailable','policies_required'].includes(error.message) && refresh) {
      checkoutQuote = null;
      deliveryEstimate=null;
      main.querySelector('[data-estimate-result]')?.remove();
      showCheckoutAddress();
      if (error.message === 'product_unavailable') refresh.hidden = false;
    }
    toast(errorText(error.message));
  }
  finally { if (control) control.disabled = false; }
}

attachListingPhotoFeedback(main,{
  readUpload:uploadedProductPhoto,
  formatCount:count=>count+' / '+MIN_LISTING_PHOTOS+' '+t('minimum','كحد أدنى'),
  invalidPhoto:t('Enter a valid HTTPS image URL or upload a valid JPG, PNG or WebP image.','أدخل رابط صورة HTTPS صالحًا أو ارفع صورة JPG أو PNG أو WebP صالحة.'),
  duplicatePhoto:t('Choose a different photo.','اختر صورة مختلفة.')
});

main.addEventListener('change',async event=>{
  if(event.target.matches('[data-form=product] select[name=category]')) { const proposal=event.target.form.querySelector('[data-category-proposal]');if(proposal)proposal.hidden=event.target.value!=='__other__'; }
  if(event.target.matches('[data-variant-photo]')){
    const form=event.target.form;
    const photos=inventoryPhotoGalleries.get(form.dataset.id)??[];
    form.querySelector('[data-variant-photo-preview]').src=photos[event.target.value]||photos[0]||missingProductPhoto;
    return;
  }

  if(event.target.matches('[data-multi-photo]')){
    const inputs=[...event.target.form.querySelectorAll('[data-photo-slot] input[type=file]')].filter(input=>input.closest('[data-photo-slot]').querySelector('[data-preview]').hidden&&!input.files.length);
    if(event.target.files.length>inputs.length){toast(t('Not enough empty photo slots.','عدد الصور أكبر من الأماكن الفارغة.'));event.target.value='';return;}
    [...event.target.files].forEach((file,i)=>{const data=new DataTransfer();data.items.add(file);inputs[i].files=data.files;inputs[i].dispatchEvent(new Event('change',{bubbles:true}));});
    event.target.value='';
    return;
  }
  if(event.target.matches('[data-brand]')){
    const img=event.target.nextElementSibling;
    if(event.target.files[0]){
      try { img.src=await uploadedProductPhoto(event.target.files[0]); img.hidden=false; }
      catch {event.target.value='';toast(errorText('photo_invalid'));}
    }
    return;
  }
  const offerForm=event.target.closest('[data-form="offer-new"]');
  if(offerForm){
    const {first,second,syp,limit}=offerForm.elements;
    const max=Math.min(...[first,second].map(field=>Number(field.selectedOptions[0]?.dataset.stock)));
    for(const field of [first,second]){
      const o=field.selectedOptions[0];
      offerForm.querySelector('[data-stock-for="'+field.name+'"]').innerHTML=o?.value?`<img src="${html(o.dataset.photo)}" alt=""> ${t('Available stock','المخزون المتاح')} · ${Number(o.dataset.stock)} ${t('units','قطعة')}`:'';
    }
    limit.hidden=limit.disabled=offerForm.elements.allocation.value==='all';
    limit.max=max?String(max):'';
    offerForm.querySelector('[data-limit-hint]').textContent=t('One of each product per bundle','قطعة من كل منتج لكل عرض')+(max?' · '+t('Available bundles','عدد العروض المتاحة')+' '+max:'');
    second.setCustomValidity(first.value&&first.value===second.value?t('Choose a different product','اختر منتجاً مختلفاً'):'');
    const base=Number(first.selectedOptions[0]?.dataset.price)+Number(second.selectedOptions[0]?.dataset.price);
    const savings=base-Number(syp.value)*100;
    syp.setCustomValidity(base&&savings<=0?t('Enter a discounted price','أدخل سعراً أقل من مجموع المنتجين'):'');
    offerForm.querySelector('output').textContent=base?t('Regular price','السعر الأصلي')+' '+money(base)+(syp.value&&savings>0?' · '+t('Save','التوفير')+' '+money(savings):''):'';
  }
  if(event.target.closest('[data-form="product-delivery-estimate"]')) {
    await refreshProductEstimate(event.target.form);return;
  }
  const form = event.target.closest('[data-form="bag-add"]');
  if (!form) return;
  if(event.target.name==='quantity') {
    updateProductTotal();
    if(productEstimateArea&&productDeliveryFee===null)await refreshProductEstimate(main.querySelector('[data-form="product-delivery-estimate"]'));
    return;
  }
  if(event.target.name !== 'variant')return;
  await applyProductVariant(event.target.value);
});

main.addEventListener('input',event=>{
  if(event.target.closest('[data-form="product-delivery-estimate"]')) {
    productEstimateArea=event.target.value;resetProductEstimate();
  } else if(event.target.closest('[data-form="bag-add"]')){
    if(event.target.name==='quantity'||!main.querySelector('[data-product-delivery-price]'))updateProductTotal();
    else resetProductEstimate();
  }
  if (event.target.closest('[data-form="estimate-delivery"]')) {
    estimateArea=event.target.value;
    deliveryEstimate=null;
    deliveryEstimateProblem=null;
    main.querySelector('[data-estimate-result]')?.remove();
  }
  if (checkoutQuote&&event.target.closest('[data-form="quote"]')) {
    checkoutQuote=null;
    main.querySelector('[data-form="checkout"]')?.remove();
  }
});

main.addEventListener('click',event=>{
  const day=event.target.closest('[data-day-campaign]');
  if(!day)return;
  const {start,end}=day.form.elements;
  if(!start.value){start.reportValidity();return;}
  end.valueAsNumber=start.valueAsNumber+86400000;
});
main.addEventListener('input',event=>{
  const join=event.target.closest('[data-form="bundle-join"]');
  if(join)join.querySelector('[data-proceeds]').textContent=t('Estimated net after commission','الصافي التقديري بعد العمولة')+' · '+money(Math.round(Number(event.target.value)*100*(1-Number(event.target.dataset.bps)/10000)));
});
main.addEventListener('submit', event => {
  const form = event.target;
  if (!form.dataset.form) return;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  const control = form.querySelector('button[type=submit],button:not([type])');
  update(control, async () => {
    switch (form.dataset.form) {
      case 'offer-new':
        await api('seller/bundles','POST',{...fields,limit:Number(fields.limit),all:fields.allocation==="all",reserve:fields.reserve==="on",syp:Number(fields.syp)});
        break;
      case 'offer-toggle':
        await api(route==='/admin'&&!ownTab?'admin/bundles':'seller/bundles','PATCH',{id:form.dataset.id,feature:form.dataset.feature,value:Number(control.dataset.value)});
        break;
      case 'offer-buy': {
        const result=await api('products/'+currentProduct.id+'/recommendations?include=storefront');
        const offer=result.bundles.find(b=>b.id===form.dataset.id);
        if(!offer||offer.items.reduce((sum,p)=>sum+p.net,0)!==Number(form.dataset.net))throw Error('quote_changed');
        const ids=offer.items.map(p=>p.id);
        const existing=bag.filter(p=>ids.includes(p.id));
        if(existing.some(p=>p.bundle&&p.bundle!==offer.id)||bag.length-existing.length>18)throw Error('product_unavailable');
        if(existing.length&&!confirm(t('Replace the matching items in your bag with one bundle?','استبدال القطع المطابقة في سلّتك بعرض واحد؟')))return;
        bag=bag.filter(p=>!ids.includes(p.id)).concat(offer.items.map(({id,name_ar,name_en,seller,shop_slug,price,net})=>({id,name_ar,name_en,seller,shop_slug,regular:price,price:net,bundle:offer.id,quantity:1})));
        saveBag();
        location.assign(withLang('/bag'));
        return;
      }
      case 'own-setup':
        await api('admin/own/setup','POST',fields);break;
      case 'category-request':
        await api('seller/category-requests','POST',{name:fields.name});
        break;
      case 'category-create':
        await api('admin/categories','POST',{name_en:fields.name_en,name_ar:fields.name_ar,department:fields.department,sort_order:Number(fields.sort_order),confirmed:fields.confirmed==='yes'});
        await loadTaxonomy();
        break;
      case 'category-edit':
        await api('admin/categories/'+form.dataset.key,'PATCH',{action:'edit',revision:Number(form.dataset.revision),name_en:fields.name_en,name_ar:fields.name_ar,department:fields.department,sort_order:Number(fields.sort_order)});
        await loadTaxonomy();
        break;
      case 'category-archive':
        if(!confirm(t('Archive this category? Its products will no longer appear in the catalog, and existing orders remain.','أرشفة القسم؟ لن تظهر منتجاته في الكتالوج وستبقى الطلبات السابقة.')))return;
        await api('admin/categories/'+form.dataset.key,'PATCH',{action:'archive',revision:Number(form.dataset.revision),confirmed:true});
        await loadTaxonomy();
        break;
      case 'category-review-map':
        await api('admin/category-requests/'+form.dataset.id,'PATCH',{decision:'map',key:fields.key,revision:Number(form.dataset.revision)});
        break;
      case 'category-review-create':
        await api('admin/category-requests/'+form.dataset.id,'PATCH',{decision:'create',name_en:fields.name_en,name_ar:fields.name_ar,department:fields.department,sort_order:Number(fields.sort_order),confirmed:fields.confirmed==='yes',revision:Number(form.dataset.revision)});
        await loadTaxonomy();
        break;
      case 'category-review-reject':
        await api('admin/category-requests/'+form.dataset.id,'PATCH',{decision:'reject',note:fields.note,revision:Number(form.dataset.revision)});
        break;
      case 'event-service': {
        const photos=(await Promise.all(Array.from({length:5},(_,i)=>fields['upload-'+i]?.size?uploadedProductPhoto(fields['upload-'+i]):fields['existing-'+i]))).filter(Boolean);
        const payload=Object.fromEntries(['event_type','title_en','title_ar','description_en','description_ar','city'].map(key=>[key,fields[key]]));
        await api('seller/event-services'+(form.dataset.id?'/'+form.dataset.id:''),form.dataset.id?'PATCH':'POST',{...payload,photos,revision:form.dataset.id?Number(form.dataset.revision):undefined});
        break;
      }
      case 'event-withdraw':
        await api('seller/event-services/'+form.dataset.id,'PATCH',{action:'withdraw',revision:Number(form.dataset.revision)});
        break;
      case 'event-review':
        if(fields.decision==='approve'){
          if(fields.confirmed!=='yes')throw new Error('invalid_fields');
          try{await Promise.all([...form.closest('.panel').querySelectorAll('img')].map(image=>image.decode()));}
          catch{throw new Error('photo_invalid');}
        }
        await api('admin/event-services/'+form.dataset.id,'PATCH',{decision:fields.decision,note:fields.note,confirmed:fields.confirmed==='yes',revision:Number(form.dataset.revision)});
        break;
      case 'join-all': {
        const offers=[...form.closest('.campaign-group').querySelectorAll('[data-form="bundle-join"]:not([data-saved])')];
        if(!offers.every(item=>item.reportValidity()))return;
        const bundles=offers.map(item=>({bundle:item.dataset.bundle,syp:Number(item.elements.syp.value)}));
        await api('seller/campaigns','POST',{id:form.dataset.id,bundles});
        break;
      }
      case 'bundle-join':
        await api('seller/campaigns','POST',{id:form.dataset.id,bundle:form.dataset.bundle,syp:Number(fields.syp)});
        break;
      case 'campaign':
        if(!confirm(t('Publish and notify all approved sellers?','نشر الحملة وإبلاغ جميع البائعين المعتمدين؟')))return;
        await api('admin/campaigns','POST',{title:fields.title,start:Date.parse(fields.start+':00+03:00'),end:Date.parse(fields.end+':00+03:00'),commission:Math.round(Number(fields.commission)*100),discount:Math.round(Number(fields.discount)*100)});
        break;
      case 'cancel-campaign':
        if(!confirm(t('End this campaign for all participants?','إنهاء هذه الحملة لجميع المشاركين؟')))return;
        await api('admin/campaigns','PATCH',{id:form.dataset.id});
        break;
      case 'offer':
        await api('seller/campaigns','POST',{id:form.dataset.id,product:form.dataset.product,revision:Number(form.dataset.revision),
          prices:[...form.querySelectorAll('[data-offer]')].map(input=>({option:input.dataset.offer,price:Math.round(input.valueAsNumber*100)}))});
        break;
      case 'bag-add': {
        await addToBag(currentProduct.id,fields.variant,Number(fields.quantity));
        const status=$('#bag-added');
        if (status) {
          status.innerHTML=`<p role="status">${t('Added to your bag.','أُضيف إلى سلتك.')}</p>`+button(t('View bag','اعرض السلة'),withLang('/bag'),true);
          status.hidden=false;
        }
        return;
      }
      case 'product-review': {
        const file=form.elements.attachment.files[0];
        let media=fields.removeMedia?null:undefined;
        if(file){
          if(file.type.startsWith('video/')){
            try{media={type:'video/mp4',content:(await prepareClip(file)).content};}
            catch(error){throw Error(['video_large','video_long'].includes(error.message)?error.message:'video_invalid');}
          }else media={type:'image',content:await uploadedProductPhoto(file)};
        }
        await api('products/'+currentProduct.id+'/reviews','POST',{rating:Number(fields.rating),comment:fields.comment,media});
        reviewPage=1;
        await render();
        $('#reviews-title')?.scrollIntoView({block:'nearest'});
        toast(t('Your review was saved.','تم حفظ تقييمك.'));
        return;
      }
      case 'bag-quantity': {
        const item=bag.find(line=>bagKey(line)===form.dataset.key);
        if (!item) return;
        const product=await api('products/'+item.id);
        const sku=item.variant ? product.variants?.find(variant=>variant.id===item.variant) : product;
        const quantity=Number(fields.quantity);
        if (product.currency!=='SYP'||!sku||!Number.isSafeInteger(quantity)||quantity<1||quantity>Math.min(sku.stock,20)) throw new Error('product_unavailable');
        Object.assign(item,{quantity,price:sku.price,variant_label:item.variant?sku.label:undefined,variant_attributes:sku.attributes});
        saveBag();
        await refreshDeliveryEstimate();
        await render();
        return;
      }
      case 'address-add':
        await changeBook('add',control,{address:fields});
        return;
      case 'profile-address': {
        await api('account/address','PATCH',{address:fields});
        await loadSavedProfileAddress();
        await render();
        toast(t('Default delivery address saved.','تم حفظ عنوان التوصيل الافتراضي.'));
        if(addressBack)location.assign(withLang(addressBack));
        return;
      }
      case 'remove-profile-address': {
        if(!confirm(t('Remove your saved delivery address?','احذف عنوان التوصيل المحفوظ؟'))) return;
        await api(bookPath,'POST',{action:'remove',index:0,revision:addressBook.revision});
        await loadSavedProfileAddress();
        await render();
        toast(t('Saved address removed.','تم حذف العنوان المحفوظ.'));
        return;
      }
      case 'product-delivery-estimate':
        await refreshProductEstimate(form);
        return;
      case 'estimate-delivery': {
        estimateArea=fields.area;
        main.querySelector('[data-estimate-result]')?.remove();
        await refreshDeliveryEstimate();
        if (!form.isConnected||form.elements.area.value!==fields.area) return;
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
        if(fields.rememberAddress==='on'){
          await api('account/address','PATCH',{address:fields});
          await loadSavedProfileAddress();
          if(!form.isConnected||JSON.stringify(Object.fromEntries(new FormData(form)))!==JSON.stringify(fields))return;
        }
        delete fields.rememberAddress;
        checkoutAddress=fields;
        checkoutQuote=quote;
        await render();
        const review=main.querySelector('[data-form="checkout"]');
        review?.focus({preventScroll:true});
        review?.scrollIntoView({block:'center',behavior:'instant'});
        return;
      }
      case 'checkout': {
        if (!checkoutQuote || me.checkoutPaused) return;
        requestId ||= crypto.randomUUID();
        storeCart('request-id',requestId);
        if(checkoutQuote.policies && fields.acceptedPolicies!=='on')return;
        const receipt=await api('orders','POST',{id:requestId,items:bagPayload(),address:checkoutAddress,delivery:checkoutQuote.delivery,mode:checkoutQuote.mode,fees:checkoutQuote.fees,quoteId:checkoutQuote.quoteId,...(checkoutQuote.policies?{acceptedPolicies:fields.acceptedPolicies==='on',policyRevision:checkoutQuote.policies.revision}:{})});
        bag=[];
        saveBag();
        location.assign(tourPath(withLang('/orders')+'&ref='+encodeURIComponent(receipt.id)+'&placed=1'));
        return;
      }
      case 'buyer-return':
        await api('orders/'+form.dataset.id,'PATCH',{action:'return',reason:fields.reason,quantity:fields.quantity==null?undefined:Number(fields.quantity)});
        break;
      case 'return-transport':
        await api('admin/orders/'+form.dataset.id+'/return-transport','POST',{
          state:fields.state,tracking:fields.tracking,note:fields.note,revision:Number(form.dataset.revision)
        });
        break;
      case 'cod-return':
        if (fields.state==='cod_return_approve' && !fields.reason_code) {
          form.elements.reason_code.focus();
          throw new Error('return_reason_required');
        }
        await api('admin/orders/'+form.dataset.id,'PATCH',{state:fields.state,note:fields.note,
          reason_code:fields.reason_code,net_refund:fields.net_refund==null?undefined:Number(fields.net_refund),
          fee:fields.fee==null?undefined:Number(fields.fee),refund_confirmed:fields.refund_confirmed==='yes',restock_quantity:fields.restock_quantity==null?undefined:Number(fields.restock_quantity)});
        break;
      case 'pilot-order':
        await api('admin/orders/'+form.dataset.id,'PATCH',{state:fields.state,note:fields.note,restock:fields.restock==='yes'});
        break;
      case 'ship':
        await api('seller/orders/'+form.dataset.id,'PATCH',{state:'shipped',tracking:fields.tracking});
        break;
      case 'variant':
        await api('seller/products/'+form.dataset.id+'/variants'+(form.dataset.variant?'/'+form.dataset.variant:''),
          form.dataset.variant?'PATCH':'POST',{...variantFields(fields),
          photo_index:fields.photo_index===''?null:Number(fields.photo_index),
          expected_stock:Number(form.dataset.stock),expected_price:Number(form.dataset.price),revision:Number(form.dataset.revision)});
        break;
      case 'register':
        await api('seller/register','POST',{ name:fields.name,description:fields.description,...contactPayload(form,fields) });
        location.assign(tourPath(withLang('/seller')));
        return;
      case 'resubmit-shop':
        await api('seller/application','PATCH',{name:fields.name,description:fields.description,...contactPayload(form,fields),revision:Number(form.dataset.revision)});
        location.assign(withLang('/seller'));
        return;
      case 'reject-shop':
        await api(form.dataset.path,'PATCH',{state:'rejected',note:fields.note,revision:Number(form.dataset.revision)});
        break;
      case 'product': {
        if(fields.category==='__other__')throw new Error('category_request_first');
        if(!activeCategoryKeys().includes(fields.category))throw new Error('listing_category_retired');
        delete fields['proposed-category'];
        const field=form.querySelector('.clip-field');
        if(field?.busy)throw Error('video_busy');
        if(field)fields.video=field.querySelector('[data-clip-tools]').hidden?null:{position:field.querySelector('select').value,content:field.content};
        fields.photos = (await Promise.all([...form.querySelectorAll('[data-photo-slot]')].map(async slot=>{
          const i=slot.dataset.photoSlot;
          const upload=fields['upload-'+i];
          if (fields['remove-photo-'+i]) return '';
          if (!upload?.size) return fields['photo-'+i] || fields['existing-photo-'+i] || '';
          return uploadedProductPhoto(upload);
        }))).map(value=>String(value||'').trim()).filter(Boolean);
        fields.photos=fields.photos.map(value=>{
          const source=normalizeListingPhoto(value);
          if(!source) throw new Error('photo_invalid');
          return source;
        });
        if (fields.photos.length<MIN_LISTING_PHOTOS || fields.photos.length>MAX_LISTING_PHOTOS || new Set(fields.photos).size!==fields.photos.length) throw new Error('listing_photo_count');
        for (const key of Object.keys(fields)) {
          if (/^(?:upload|photo|existing-photo|remove-photo)-[0-4]$/.test(key)) delete fields[key];
        }
        if (!form.dataset.id) {
          fields.variants=[...form.querySelectorAll('[data-color-row]')].map(row=>variantFields(
            Object.fromEntries([...row.querySelectorAll('[name]')].map(input=>[input.name,input.value])),'color-'));
          for (const key of Object.keys(fields)) if (key.startsWith('color-')) delete fields[key];
        }
        fields.price = fields.variants?.length ? Math.min(...fields.variants.map(option=>option.price)) : Math.round(Number(fields.price) * 100);
        fields.stock = fields.variants?.length ? 0 : Number(fields.stock);
        if (form.dataset.id) {
          fields.revision = Number(form.dataset.revision);
          fields.expected_stock = Number(form.dataset.stock);
          fields.expected_price = Number(form.dataset.price);
        }
        await api('seller/products' + (form.dataset.id ? '/' + form.dataset.id : ''),form.dataset.id ? 'PATCH' : 'POST',fields);
        location.assign(tourPath(tabLink('/seller','listings')));
        return;
      }
      case 'inventory':
        await api('seller/products/'+form.dataset.id,'PATCH',{inventory:true,price:Math.round(Number(fields.price)*100),
          stock:Number(fields.stock),expected_stock:Number(form.dataset.stock),expected_price:Number(form.dataset.price),revision:Number(form.dataset.revision)});
        break;
      case 'shop':
        {
          const payload={name:fields.name,description:fields.description,...contactPayload(form,fields)};
          for (const key of ['banner','logo']) {
            if(fields['remove-'+key]) payload[key]='';
            else if(fields[key]?.size) payload[key]=await uploadedProductPhoto(fields[key]);
          }
          await api('seller/shop','PATCH',payload);
          me=await api('me');
        }
        me = await api('me');
        break;
      case 'sign':
        await api('seller/agreements/'+form.dataset.id,'PATCH',{name:fields.name,consent:fields.consent==='on'});
        me=await api('me');
        break;
      case 'agreement':
        await api('admin/agreements','POST',fields);
        break;
      case 'reject':
        await api('admin/products/'+form.dataset.id,'PATCH',{state:'reject',note:fields.note,revision:Number(form.dataset.revision)});
        break;
      case 'schedule':
        await api('admin/schedule','PATCH',scheduleValues(form));
        break;
      case 'delivery-account':
        await api('admin/delivery-accounts/'+encodeURIComponent(form.dataset.id),'PATCH',{state:form.dataset.state,revision:Number(form.dataset.revision),sender_id:fields.sender_id,provider_reference:fields.provider_reference,provider_pickup_active:fields.provider_pickup_active==='yes',note:fields.note,confirmed:fields.confirmed==='yes'});
        break;
      case 'zones':
      case 'add-zone': {
        const adding=form.dataset.form==='add-zone';
        const zones=zoneConfig.zones.map((zone,i)=>adding?zone:{
          ...zone,enabled:fields['open-'+i]==='on',price:fields['fee-'+i]===''?null:Number(fields['fee-'+i])
        });
        if(adding)zones.push({governorate:fields.province,ar:fields.ar,en:fields.en,price:null,enabled:false,
          areas:fields.scope==='town'?[[fields.ar,fields.en]]:[]});
        try{
          await api('admin/delivery-rates','PATCH',{revision:zoneConfig.revision,zones,confirmed:true});
        }catch(error){
          if(!adding)throw error;
          form.querySelector('[data-zone-error]').textContent=errorText(error.message);
          return;
        }
        if(adding)form.closest('dialog').close();
        me=await api('me');
        await render();
        if(adding){
          const fee=main.querySelector('[name="fee-'+(zones.length-1)+'"]');
          fee?.focus();
        }
        toast(adding?t('Added. This zone is off.','أُضيفت المنطقة دون تفعيل.'):t('Delivery settings saved.','حُفظت إعدادات التوصيل.'));
        return;
      }
      case 'delivery-rates':
        await api('admin/delivery-rates','PATCH',{
          damascus:fields.damascus===''?null:Number(fields.damascus),
          rif:fields.rif===''?null:Number(fields.rif)
        });
        break;
      case 'carrier-cash-receipt':
        await api('admin/carrier-receipts','POST',{reference:fields.reference,amount:Math.round(Number(fields.amount)*100),received_on:fields.received_on,confirmed:fields.confirmed==='yes'});
        break;
      case 'carrier-remittance':
        await api('admin/shipments/'+form.dataset.id+'/remittances','POST',{
          amount:Math.round(Number(fields.amount)*100),reference:fields.reference,confirmed:fields.confirmed==='yes'
        });
        break;
      case 'seller-payout':
        await api('admin/shipments/'+form.dataset.id+'/payouts','POST',{
          amount:Math.round(Number(fields.amount)*100),reference:fields.reference,paid_on:fields.paid_on,confirmed:fields.confirmed==='yes'
        });
        break;
      case 'shipment-collection':
        await api('admin/shipments/'+form.dataset.id+'/collection','POST',{amount:Math.round(Number(fields.amount)*100),
          reference:fields.reference,note:fields.note,confirmed:fields.confirmed==='yes'});
        break;
      case 'shipment-update':
        await api('admin/shipments/'+form.dataset.id,'PATCH',{
          state:fields.state==='cancellation_dismissed'?'dismiss_cancellation':fields.state,note:fields.note,tracking:fields.tracking
        });
        break;
      case 'basket-rule':
        await api('admin/basket','PATCH',{revision:Number(form.dataset.revision),minimumSyp:Number(fields.minimumSyp),confirmed:fields.confirmed==='on'});
        break;
      case 'commission':
        await api('admin/commission','PATCH',{bps:Math.round(Number(fields.rate)*100)});
        break;
      case 'logout-all':
        if(!fields.confirmed)return;
        await api('auth/logout-all','POST',{});
        location.assign(withLang('/login'));
        return;
      case 'password-signup':
      case 'password-login':
      case 'password-recover':
      case 'password-reset': {
        const kind=form.dataset.form.slice('password-'.length);
        if(fields.confirm!==undefined && fields.confirm!==fields.password){toast(t('Passwords do not match.','كلمتا المرور غير متطابقتين.'));return;}
        const token=kind==='reset'?recoveryToken:undefined;
        const result=await api('auth/password/'+kind,'POST',{email:fields.email,password:fields.password,next:form.dataset.next,token,
          ...(kind==='signup'?{address:{name:fields.name,governorate:fields.governorate,city:fields.city,address:fields.address,phone:fields.phone,notes:fields.notes}}:{})});
        if(kind==='login'){let next=result.next; if(/^\/account(?:\?|$)/.test(next)){try{const auth=await api('me');if(auth.testRole==='buyer')next=withLang('/shop');}catch{}}location.replace(next);return;}
        if(kind==='reset'){location.replace(loginOrigin+'/login?notice=reset');return;}
        const message=kind==='signup'?t('Check your inbox to confirm your address. Then return to Momty and sign in with your password.','تحقّق من بريدك لتأكيد عنوانك ثم عد إلى مومتي وسجّل الدخول بكلمة المرور.'):t('If your account exists, check your inbox for recovery instructions.','إذا كان حسابك موجودًا، تحقّق من بريدك لتعليمات الاستعادة.');
        form.replaceWith(Object.assign(document.createElement('p'),{className:'notice',textContent:message}));return;
      }
      case 'email-otp-send':
        await api('auth/otp/email/send','POST',{email:fields.email});
        if(form.isConnected) form.outerHTML=emailOtpForm(form.dataset.next,fields.email.trim());
        return;
      case 'email-otp-verify': {
        const result=await api('auth/otp/email/verify','POST',{email:fields.email,code:fields.code,next:form.dataset.next});
        location.replace(result.next);return;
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
    toast(!ownTab&&['variant','inventory'].includes(form.dataset.form)
      ? t('Changes sent for review.','أُرسلت التعديلات للمراجعة.') : t('Saved.','تم الحفظ.'));
  });
});

function toggleBaseInventory(form) {
  const hasColors=Boolean(form.querySelector('[data-color-row]'));
  for (const field of form.querySelectorAll('[data-base-field]')) {
    field.hidden=hasColors;
    field.querySelector('input').disabled=hasColors;
  }
}

document.addEventListener('click', event => {
  const variantButton=event.target.closest('[data-smart-variant]');
  if(variantButton){void applyProductVariant(variantButton.dataset.smartVariant);return;}
  const costButton=event.target.closest('[data-cost-save],[data-cost-apply]');
  if(costButton){handleSellerCost(costButton);return;}
  const cover=event.target.closest('[data-start-clip]');
  const clipButton=cover?main.querySelector('[data-show-clip]'):event.target.closest('[data-show-clip]');
  if(clipButton){
    $('#product-main-photo').hidden=true;
    const player=$('#product-clip');
    main.querySelector('[data-start-clip]').hidden=true;
    player.hidden=false;
    if(cover)player.focus({preventScroll:true});
    for(const button of main.querySelectorAll('[data-gallery-photo]'))button.setAttribute('aria-pressed','false');
    clipButton.setAttribute('aria-pressed','true');
    player.play().catch(error=>{if(error.name!=='AbortError')toast(t('Video unavailable. Try the photos.','الفيديو غير متاح حالياً. يمكنك تصفّح الصور.'));});
    return;
  }
  const thumbnail=event.target.closest('[data-gallery-photo]');
  if (thumbnail) {
    showProductPhoto(thumbnail.dataset.galleryPhoto);
    return;
  }
  const move=event.target.closest('[data-position]');
  if(move){
    const slot=move.closest('[data-photo-slot]');
    const parent=slot.parentElement;
    if(slot.previousElementSibling)parent.insertBefore(slot,move.dataset.position==='cover'?parent.firstElementChild:slot.previousElementSibling);
    [...parent.querySelectorAll('[data-photo-slot]')].forEach((el,i)=>el.querySelector('strong').textContent=(i?t('Photo','صورة')+' '+(i+1):t('Cover photo','صورة الغلاف'))+(i>=MIN_LISTING_PHOTOS?' · '+t('Optional','اختيارية'):''));
    move.focus();return;
  }
  const printControl=event.target.closest('[data-print-document]');
  if(printControl){
    const page=printControl.nextElementSibling.cloneNode(true);
    page.hidden=false;
    page.className='signed-copy';
    const title=document.createElement('h1');
    title.textContent='Momty · '+new Date().toLocaleDateString(lang);
    page.prepend(title);
    document.body.append(page);
    try { window.print(); } finally { page.remove(); }
    return;
  }
  const printAgreement=event.target.closest('[data-print-agreement]');
  if (printAgreement) {
    const copy=printAgreement.closest('.agreement').cloneNode(true);
    copy.removeAttribute('id');
    copy.querySelector('details').open=true;
    copy.querySelector('button').remove();
    const page=document.createElement('article');
    page.className='signed-copy';
    const title=document.createElement('h1');
    title.textContent=t('Momty · Signed agreement','مومتي · اتفاقية موقعة');
    page.append(title,...copy.children);
    document.body.append(page);
    try { window.print(); } finally { page.remove(); }
    return;
  }
  const reviewPhoto=event.target.closest('[data-review-photo]');
  if (reviewPhoto) {
    event.preventDefault();
    const dialog=document.createElement('dialog');
    dialog.className='review-photo-dialog';
    dialog.innerHTML=`<form method="dialog"><button class="btn small">${t('Close','إغلاق')}</button></form><img src="${html(reviewPhoto.querySelector('img').src)}" alt="${html(reviewPhoto.querySelector('img').alt)}">`;
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    document.body.append(dialog);
    dialog.showModal();
    return;
  }
  const addColor=event.target.closest('[data-add-color]');
  if (addColor) {
    const form=addColor.closest('form');
    const rows=form.querySelector('[data-color-rows]');
    rows.append(form.querySelector('[data-color-template]').content.cloneNode(true));
    const rateWidget=rows.lastElementChild.querySelector('[data-cost-calculator]');
    if(rateWidget){const saved=currentSellerPriceRate();rateWidget.querySelector('[data-cost-rate]').value=saved?.rate||'';rateWidget.querySelector('[data-cost-date]').textContent=sellerRateCaption(saved);}
    toggleBaseInventory(form);
    rows.lastElementChild.querySelector('input').focus();
    addColor.disabled=rows.children.length>=12;
    return;
  }
  const removeColor=event.target.closest('[data-remove-color]');
  if (removeColor) {
    const form=removeColor.closest('form');
    const add=form.querySelector('[data-add-color]');
    removeColor.closest('[data-color-row]').remove();
    toggleBaseInventory(form);
    add.disabled=false;
    add.focus();
    return;
  }
  const spec=event.target.closest('[data-preview-specs]');
  if(spec){
    const f=spec.form,values=Object.fromEntries(new FormData(f)),out=f.querySelector('[data-specs]');
    out.innerHTML=['ar','en'].map(l=>{
      const facts=['material','size','care'].map(k=>l==='en'?values[k+'_en']||values[k]:values[k]);
      const options=[...f.querySelectorAll('[data-color-row]')].map(row=>l==='en'&&row.querySelector('[name=color-english]').value||row.querySelector('[name=color-label]').value);
      return '<article class="panel" lang="'+l+'" dir="'+(l==='ar'?'rtl':'ltr')+'"><h3>'+html(values['name_'+l])+'</h3><p>'+html(values['description_'+l])+'</p><p>'+[...facts,...options].filter(Boolean).map(html).join(' · ')+'</p></article>';
    }).join('');
    out.scrollIntoView({block:'nearest'});return;
  }
  const categoryRequest=event.target.closest('[data-request-category],[data-refresh-categories]');
  if(categoryRequest){
    const form=categoryRequest.closest('form'),select=form.elements.category,feedback=form.querySelector('[data-category-feedback]');
    void update(categoryRequest,async()=>{
      if(categoryRequest.hasAttribute('data-refresh-categories')){
        await loadTaxonomy();if(taxonomyUnavailable)throw new Error('category_unavailable');
        select.innerHTML=categoryOptions('__other__',false,true);
        select.value='__other__';
        feedback.textContent=t('Categories refreshed. If your request was approved, choose its category above.','تم تحديث الأقسام. إذا اعتُمد طلبك اختر القسم من القائمة أعلاه.');
      }else{
        const name=form.elements['proposed-category'].value.trim();
        if(name.length<2)throw new Error('invalid_fields');
        const result=await api('seller/category-requests','POST',{name});
        if(result.state==='available'||(result.state==='approved'&&result.key)){
          await loadTaxonomy();
          if(activeCategoryKeys().includes(result.key)){select.innerHTML=categoryOptions(result.key,false,true);select.value=result.key;feedback.textContent=t('This category is available. Select it and continue.','القسم متاح. اختره وتابع.');}
          else feedback.textContent=t('Your approved category is no longer available. Choose another category.','القسم المعتمد لم يعد متاحاً. اختر قسماً آخر.');
        }else if(result.state==='rejected')feedback.textContent=t('This request was declined: ','تم رفض هذا الطلب: ')+(result.review_note||'');
        else feedback.textContent=t('Request sent. Your product is not submitted. Keep editing here; refresh categories after Momty approves your request.','تم إرسال الطلب. لم يتم إرسال المنتج. تابع التعديل هنا وحدّث الأقسام بعد الموافقة.');
      }
    });
    return;
  }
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
  const notice=event.target.closest('a[data-notification]');
  if (notice) {
    if (notice.dataset.unread==='true' && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      api(notificationApi,'PATCH',{id:notice.dataset.notification}).catch(()=>{}).finally(()=>location.assign(notice.href));
    }
    return;
  }
  const control = event.target.closest('[data-action],[data-remove],[data-favorite],[data-logout],[data-quick-add],[data-review-page],[data-notifications-read-all],#refresh-bag');
  if (!control) return;
  update(control, async () => {
    if (control.hasAttribute('data-logout')) {
      if(tour){location.assign('/tour');return;}
      const switching=control.hasAttribute('data-switch-account');
      if(switching&&me.catalogPreview){cartWrite('guest:test','market-bag',bag);cartWrite(cartScope(me),'market-bag',[]);cartWrite(cartScope(me),'request-id',null);}
      const result = await api('auth/logout','POST',{});
      const next = switching?'/login?lang='+lang+'&next='+encodeURIComponent(withLang('/bag')):withLang(workspacePath || '/');
      location.assign(result.legacy ? signout(next) : next);
    } else if (control.hasAttribute('data-notifications-read-all')) {
      await api(notificationApi,'PATCH',{all:true});
      await render();
    } else if (control.dataset.favorite) {
      const id=control.dataset.favorite;
      const saved=!favoriteIds.has(id);
      await api('favorites/'+id,'PATCH',{saved});
      if (saved) favoriteIds.add(id); else favoriteIds.delete(id);
      if (route==='/favorites') await render();
      else for (const target of main.querySelectorAll('[data-favorite]')) {
        if (target.dataset.favorite!==id) continue;
        target.setAttribute('aria-pressed',String(saved));
        target.setAttribute('aria-label',favoriteLabel(saved));
        const label=target.querySelector('span');
        if (label) label.textContent=favoriteLabel(saved);
      }
    } else if (control.dataset.quickAdd) {
      await addToBag(control.dataset.quickAdd,undefined,1);
      if (!control.nextElementSibling?.hasAttribute('data-added-link')) {
        control.insertAdjacentHTML('afterend',button(t('View bag','اعرض السلة'),withLang('/bag'),false,'data-added-link'));
      }
    } else if (control.dataset.reviewPage) {
      reviewPage=Number(control.dataset.reviewPage);
      await render();
      $('#reviews-title')?.scrollIntoView({block:'start'});
    } else if (control.dataset.action) {
      if(control.dataset.state==='archive'&&!confirm(t('Archive this product? It will leave the shop. Order history is preserved.','أرشفة المنتج وإخفاؤه من المتجر؟ سيبقى سجل الطلبات محفوظاً.')))return;
      await api(control.dataset.action,'PATCH',{state:control.dataset.state,action:control.dataset.state,revision:control.hasAttribute('data-revision') ? Number(control.dataset.revision) : undefined});
      await render();
      toast(control.dataset.state==='request_cancellation'
        ? t('Cancellation request sent to Momty support.','وصل طلب الإلغاء لدعم مومتي.')
        : t('Updated.','تم التحديث.'));
    } else if (control.dataset.remove) {
      const removed=bag.find(item=>bagKey(item)===control.dataset.remove);
      if(removed?.bundle&&!confirm(t('Remove this item and restore the other to its regular price?','إزالة القطعة وإعادة القطعة الثانية لسعرها العادي؟')))return;
      bag = bag.filter(item => bagKey(item) !== control.dataset.remove);
      if(removed?.bundle)for(const item of bag.filter(item=>item.bundle===removed.bundle)){
        item.price=item.regular;delete item.regular;delete item.bundle;delete item.promotion;
      }
      if(removed?.bundle)bag=await validateCart(bag);
      saveBag();
      await refreshDeliveryEstimate();
      await render();
    } else {
      const products = await Promise.all(bag.map(async item => {
        try { return await api('products/' + item.id); }
        catch (error) { if (error.message !== 'not_found') throw error; return null; }
      }));
      bag = bag.flatMap((item,index) => {
        const product = products[index];
        const entry=item.variant?product?.variants.find(variant=>variant.id===item.variant):product;
        return product?.currency==='SYP'&&entry?.stock ? [{...item,price:entry.price,quantity:Math.min(item.quantity,entry.stock),variant_label:item.variant?entry.label:undefined,variant_attributes:entry.attributes}] : [];
      });
      if(bag.some(item=>item.bundle))bag=await validateCart(bag);
      if(control.form?.dataset.form!=='estimate-delivery') checkoutAddress = Object.fromEntries(new FormData(control.form));
      saveBag();
      await refreshDeliveryEstimate();
      await render();
      toast(t('Bag updated.','تم تحديث السلة.'));
    }
  });
});

async function start() {
  shell();
  // Show the stable public navigation, hero, category links and filters immediately;
  // only the data-dependent catalog uses a loading state. Never show a false empty list.
  main.innerHTML = !tour&&!deliveryDemo&&route==='/' ? home() : !tour&&!deliveryDemo&&route==='/shop' ? shop()
    : `<p class="notice">${t('Loading…','جارٍ التحميل…')}</p>`;
  if (!tour && !deliveryDemo && /^\/product\/[a-f0-9-]+$/i.test(route)) {
    // Product details are public. Start the read independently of account lookup.
    const id=route.split('/')[2];
    initialReviewsRequest=loadReviews(id);
    initialRecommendationsRequest=api('products/'+encodeURIComponent(id)+'/recommendations?include=storefront').catch(()=>[]);
    initialProductRequest=api('products/'+encodeURIComponent(id))
      .then(product=>({product}),error=>({error}));
  }
  try {
    const tasks = [loadTaxonomy(),api('me').then(value => { me = value; authPending=false; authUnavailable=false; }).catch(() => { authPending=false; authUnavailable=true; me.checkoutPaused=true; })];
    if (route === '/' || route === '/shop') tasks.push(loadCatalog().catch(() => {
      catalogUnavailable = true;
    }).finally(()=>{catalogPending=false;}));
    await Promise.all(tasks);
    await loadCart();
    if(me.testRole==='buyer'&&route==='/bag'){
      for(const key of ['area','product'])try{
        const guestKey='momty-discover:guest:test:'+key;
        const value=sessionStorage.getItem(guestKey);
        if(value){rememberChoice(key,value);sessionStorage.removeItem(guestKey);}
      }catch{}
    }
    if(me.testMode&&route==='/account'&&me.testRole!=='buyer'){location.replace(withLang(me.testRole==='admin'?'/admin':'/seller'));return;}
    await Promise.all([
      me.signedIn && !workspacePath ? api('favorite-ids').catch(()=>[]).then(ids=>{for (const id of ids) favoriteIds.add(id);}) : Promise.resolve(),
      loadSavedProfileAddress()
    ]);
    await render();
    try{
      const saved=JSON.parse(sessionStorage.getItem('momty-scroll')||'null');
      sessionStorage.removeItem('momty-scroll');
      if(saved?.url===location.pathname+location.search)scrollTo(0,saved.y);
    }catch{}
    if ($('.notification-bell') && !notificationRoute) {
      refreshNotificationCount();
      setInterval(refreshNotificationCount,notificationArea==='admin'?15000:45000);
      document.addEventListener('visibilitychange',refreshNotificationCount);
    }
    if (location.hash.startsWith('#notice-')) {
      let target;
      try { target=document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch {}
      target?.scrollIntoView({block:'center'});
    }
    if (location.hash === '#baby-categories') $('#baby-categories')?.scrollIntoView({block:'start'});
    if (location.hash === '#search') $('.header-search input[type=search]')?.focus();
    if (location.hash==='#buy') $(location.hash)?.scrollIntoView();
    if (['#product-editor','#delivery-address','#event-service-editor'].includes(location.hash) || location.hash.startsWith('#inventory-')) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }
  } catch (error) {
    main.removeAttribute('aria-busy');
    const recovery = workspacePath || error.message === 'catalog_unavailable'
      ? button(t('Try again','حاول مجددًا'), pageUrl.pathname + pageUrl.search, true)
      : button(t('Return to the shop','العودة إلى المتجر'),'/shop');
    main.innerHTML = workspace(t('Momty','مومتي'), errorText(error.message), recovery);
  }
}
start();

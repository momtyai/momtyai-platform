export const demoShops = [
  {
    slug: 'sample-damascus-little-linen',
    name_en: 'Damascus Little Linen',
    name_ar: 'كتّان دمشق للصغار',
    description_en: 'An example shop for everyday cotton babywear and newborn essentials.',
    description_ar: 'متجر نموذجي لملابس الأطفال القطنية ومستلزمات حديثي الولادة.'
  },
  {
    slug: 'sample-aleppo-tiny-days',
    name_en: 'Aleppo Tiny Days',
    name_ar: 'أيام حلب الصغيرة',
    description_en: 'An example shop for first meals and bath-time essentials.',
    description_ar: 'متجر نموذجي لمستلزمات الوجبات الأولى ووقت الاستحمام.'
  }
];

const items = [
  {
    id: 'sample-muslin-swaddle', shop: 0, category: 'newborn', price: 42000,
    photo: '/assets/sample-swaddle.webp',
    name_en: 'Sage Leaf Cotton Swaddle', name_ar: 'لفافة قطنية بنقشة الأوراق',
    description_en: 'A lightweight cotton muslin swaddle with a soft sage leaf print. The breathable weave folds easily into a changing bag.',
    description_ar: 'لفافة خفيفة من الموسلين القطني بنقشة أوراق خضراء هادئة. نسيجها خفيف وسهل الطي داخل حقيبة مستلزمات الطفل.',
    details_en: ['Cotton muslin', '110 × 110 cm', 'Machine wash at 30°C'],
    details_ar: ['موسلين قطني', '١١٠ × ١١٠ سم', 'تُغسل في الغسالة على حرارة ٣٠° مئوية']
  },
  {
    id: 'sample-cotton-bibs', shop: 0, category: 'feeding', price: 24000,
    photo: '/assets/sample-bibs.webp',
    name_en: 'Everyday Cotton Bibs', name_ar: 'مريلتان قطنيتان للاستخدام اليومي',
    description_en: 'Two soft bandana bibs in dusty rose and cream. A snap closure makes quick changes easy.',
    description_ar: 'مريلتان ناعمتان باللونين الوردي الهادئ والكريمي مع كبّاس لتسهيل التبديل.',
    details_en: ['Set of two', 'Cotton outer layer', 'Snap closure'],
    details_ar: ['طقم من قطعتين', 'طبقة خارجية قطنية', 'إغلاق بكبّاس']
  },
  {
    id: 'sample-silicone-bowl', shop: 1, category: 'feeding', price: 39000,
    photo: '/assets/sample-bowl.webp',
    name_en: 'First Meals Bowl and Spoon', name_ar: 'وعاء وملعقة للوجبات الأولى',
    description_en: 'A sage-green silicone bowl with a suction base and a short matching spoon for little hands.',
    description_ar: 'وعاء سيليكون أخضر بقاعدة شفط وملعقة قصيرة تناسب أيدي الأطفال الصغيرة.',
    details_en: ['Bowl and spoon set', 'Silicone bowl with suction base', 'Hand-wash the spoon'],
    details_ar: ['طقم وعاء وملعقة', 'وعاء سيليكون بقاعدة شفط', 'تُغسل الملعقة يدويًا']
  },
  {
    id: 'sample-hooded-towel', shop: 1, category: 'bath', price: 56000,
    photo: '/assets/sample-towel.webp',
    name_en: 'Terracotta Hooded Towel', name_ar: 'منشفة بغطاء للرأس بلون طيني',
    description_en: 'A soft cotton towel with a hood and a cream trim for wrapping up after a bath.',
    description_ar: 'منشفة قطنية ناعمة بغطاء للرأس وحواف كريمية للفّ الطفل بعد الاستحمام.',
    details_en: ['Cotton terry', '75 × 75 cm', 'Hood in one corner'],
    details_ar: ['قطن تيري', '٧٥ × ٧٥ سم', 'غطاء للرأس في إحدى الزوايا']
  }
];

export const demoProducts = items.map(({shop, ...item}) => ({
  ...item,
  shop_slug: demoShops[shop].slug,
  seller_en: demoShops[shop].name_en,
  seller_ar: demoShops[shop].name_ar,
  demo: true
}));

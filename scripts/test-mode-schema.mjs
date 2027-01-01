// Build a clean, isolated schema from the pinned marketplace migration set.
// No production rows, sessions, inventory or financial records are copied.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function testModeSchema() {
  const directory=new URL('../supabase/migrations/',import.meta.url);
  const migrations=readdirSync(directory).filter(name=>name.endsWith('.sql')&&name<='20270102020000_buyer_profile_reviews.sql'&&name!=='20270101103538_restrict_rls_event_trigger_execute.sql').sort();
  const sandbox=migrations.map(name=>{
    const sql=readFileSync(new URL(name,directory),'utf8').replace(/\bmomty\b/g,'momty_test');
    if(/\b(?:public|auth)\./i.test(sql))throw new Error('Cross-schema reference: '+name);
    return '-- '+name+'\n'+sql;
  }).join('\n');
  return sandbox+`
SET LOCAL search_path = momty, pg_catalog;
CREATE TABLE momty.test_mode_accounts (
  account_id TEXT PRIMARY KEY REFERENCES momty.momty_accounts(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('buyer','seller','admin'))
);
ALTER TABLE momty.test_mode_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON momty.test_mode_accounts FROM PUBLIC;
REVOKE ALL ON SCHEMA momty_test FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA momty_test FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA momty_test FROM PUBLIC;
DO $$
DECLARE r text; tbl record;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA momty_test FROM %I',r);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA momty_test FROM %I',r);
    EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA momty_test FROM %I',r);
    EXECUTE format('REVOKE ALL ON momty.test_mode_accounts FROM %I',r);
  END LOOP;
  FOR tbl IN SELECT tablename FROM pg_tables WHERE schemaname='momty_test' LOOP
    EXECUTE format('ALTER TABLE momty_test.%I ENABLE ROW LEVEL SECURITY',tbl.tablename);
  END LOOP;
END $$;
`;
}

// Account IDs must already exist and be verified by the operator.
// Fixture "agreement" is explicitly machine-generated, not Omar's signature.
export function testModeSeed(ids) {
  const roles=['buyer','seller','admin'];
  if(!roles.every(role=>/^[0-9a-f-]{36}$/.test(ids[role])))throw new Error('Invalid account IDs');
  const values=roles.map(role=>`('${ids[role]}','${role}')`).join(',');
  const shopId=ids.seller;
  return `
INSERT INTO momty.test_mode_accounts(account_id,role) VALUES ${values};
INSERT INTO momty_test.sellers(id,email,name,state,shop_slug,description)
SELECT id,email,'TEST · Omar Seller 1 | متجر عمر التجريبي','approved','6ef6ccfb273a4375bad79cf7e86dbf00','متجر افتراضي لاختبار رحلة الشراء فقط. Fictional QA shop.'
FROM momty.momty_accounts WHERE id='${shopId}';
INSERT INTO momty_test.seller_agreements(id,seller_id,title,body,issued_by,signed_name,signed_email,signed_at)
VALUES('6ef6ccfb-273a-4375-bad7-9cf7e86dbf04','${shopId}','TEST ONLY — simulated agreement','Fixture only. Not a real signature or legal agreement. اتفاقية افتراضية لا تنشئ التزاماً قانونياً.','test-fixture','Synthetic fixture (not Omar)','fixture@momty.test',CURRENT_TIMESTAMP);
${testModeFixtureListings(shopId)}
UPDATE momty_test.marketplace_settings SET manual_damascus_syp=5000,manual_rif_syp=7000,commission_bps=1000,updated_by='test-fixture',zones_revision=1 WHERE id=1;
`;
}

// Idempotent, additive catalog seed; never overwrites inventory, prices or listings
// already edited by the QA participants. Synthetic photos are illustrative.
export function testModeFixtureListings(shopId) {
  if(!/^[0-9a-f-]{36}$/.test(shopId))throw new Error('Invalid seller account');
  const base='https://momtyai-platform.vercel.app/assets/sample-';
  const photos=['towel','swaddle','bibs','bowl'].map(name=>base+name+'.webp');
  const fixtures=[
    ['01','Bamboo baby towel','بشكير أطفال بامبو','Bamboo','bath',44000,0,0],
    ['02','Bamboo hooded towel','بشكير بامبو بقبعة','Bamboo','bath',52000,0,0],
    ['03','Cotton muslin swaddle','لفافة موسلين قطنية','Cotton','newborn',32000,1,0],
    ['05','Baby feeding bib','مريلة إطعام للأطفال','Cotton','feeding',12000,2,6],
    ['06','Baby feeding bowl','وعاء إطعام للأطفال','Silicone','feeding',23000,3,6],
    ['07','Cotton baby bib and scarf','مريلة ووشاح قطن للأطفال','Cotton','clothing',16000,2,3],
    ['08','Soft sensory cloth','قطعة قماش حسية للعب','Cotton','toys',18000,1,3],
    ['09','Cotton nursery blanket','بطانية قطنية لغرفة الطفل','Cotton','nursery',65000,1,0],
    ['11','Sage bamboo towel','بشكير بامبو أخضر','Bamboo','bath',39000,0,0],
    ['12','Duck hooded bamboo towel','بشكير بامبو بقبعة البطة','Bamboo','bath',49000,0,0],
    ['13','Honey bear bamboo towel','بشكير بامبو بلون العسل','Bamboo','bath',58000,0,0],
    ['14','Sage knit cotton blanket','بطانية قطن محبوكة خضراء','Cotton','nursery',72000,1,0],
    ['15','Sky blue cotton blanket','بطانية قطن سماوية','Cotton','nursery',54000,1,0],
    ['16','Peach quilted cotton blanket','بطانية قطن مبطنة خوخية','Cotton','nursery',79000,1,0],
    ['17','Leaf print cotton blanket','بطانية قطن بنقشة الأوراق','Cotton','nursery',68000,1,0],
    ['10','Muslin nursing cover','غطاء رضاعة موسلين للأم','Cotton','maternity',35000,1,0]
  ];
  const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
  const rows=fixtures.map(([suffix,en,ar,material,category,price,picture,age])=>{
    const tile=['02','11','12','13','09','14','15','16','17'].indexOf(suffix);
    const cover=tile<0?photos[picture]:'https://momtyai-platform.vercel.app/assets/choice-'+tile+'.webp';
    const gallery=Array(3).fill(cover);
    return ['6ef6ccfb-273a-4375-bad7-9cf7e86dbf'+suffix,shopId,'TEST · '+en,'تجريبي · '+ar,'Fictional QA listing. Illustrative sample photos. No real sales.','منتج للاختبار فقط، صور توضيحية نموذجية، ليس للبيع الحقيقي.',category,gallery[0],price*100,30,'active','approved','SYP',JSON.stringify({photos:gallery,material,size:'Sample size',care:'Sample care instructions',age_months:age})].map(quote).join(',');
  }).map(x=>'('+x+')').join(',\n');
  return `INSERT INTO momty_test.products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,currency,facts) VALUES
${rows} ON CONFLICT (id) DO NOTHING;
UPDATE momty_test.products SET photo=CASE right(id,2)
 WHEN '02' THEN 'https://momtyai-platform.vercel.app/assets/choice-0.webp'
 WHEN '09' THEN 'https://momtyai-platform.vercel.app/assets/choice-4.webp' ELSE photo END
 WHERE seller_id='${shopId}' AND id IN ('6ef6ccfb-273a-4375-bad7-9cf7e86dbf02','6ef6ccfb-273a-4375-bad7-9cf7e86dbf09')
 AND review_revision=0 AND photo LIKE 'https://momtyai-platform.vercel.app/assets/sample-%';
UPDATE momty_test.products SET facts=jsonb_set(facts::jsonb,'{photos}',jsonb_build_array(photo,photo,photo))::text
 WHERE seller_id='${shopId}' AND id LIKE '6ef6ccfb-273a-4375-bad7-9cf7e86dbf%' AND review_revision=0
 AND (photo LIKE 'https://momtyai-platform.vercel.app/assets/sample-%' OR photo LIKE 'https://momtyai-platform.vercel.app/assets/choice-%');`;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.stdout.write(process.argv[2]==='seed'?testModeSeed(JSON.parse(process.argv[3])):process.argv[2]==='catalog'?testModeFixtureListings(process.argv[3]):testModeSchema());
}

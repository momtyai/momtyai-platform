// Build a clean, isolated schema from the pinned marketplace migration set.
// No production rows, sessions, inventory or financial records are copied.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function testModeSchema() {
  const directory=new URL('../supabase/migrations/',import.meta.url);
  const migrations=readdirSync(directory).filter(name=>name.endsWith('.sql')&&name<='20270101122541_foreign_key_indexes.sql'&&name!=='20270101103538_restrict_rls_event_trigger_execute.sql').sort();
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
  const base='https://momtyai-platform.vercel.app/assets/sample-';
  const photos=['towel','swaddle','bibs'].map(name=>base+name+'.webp');
  const fixtures=[
    ['6ef6ccfb-273a-4375-bad7-9cf7e86dbf01','TEST · Bamboo baby towel','تجريبي · بشكير أطفال بامبو','Bamboo','bath',44000],
    ['6ef6ccfb-273a-4375-bad7-9cf7e86dbf02','TEST · Bamboo hooded towel','تجريبي · بشكير بامبو بقبعة','Bamboo','bath',52000],
    ['6ef6ccfb-273a-4375-bad7-9cf7e86dbf03','TEST · Cotton muslin swaddle','تجريبي · لفافة موسلين قطنية','Cotton','newborn',32000]
  ];
  const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
  const rows=fixtures.map(([id,en,ar,material,category,price])=>[id,shopId,en,ar,'Fictional QA listing. No real sales.','منتج للاختبار فقط، ليس للبيع الحقيقي.',category,photos[category==='bath'?0:1],price*100,30,'active','approved','SYP',JSON.stringify({photos,material,size:'75 × 75 cm',care:'Machine wash',age_months:0})].map(quote).join(',')).map(x=>'('+x+')').join(',\n');
  return `
INSERT INTO momty.test_mode_accounts(account_id,role) VALUES ${values};
INSERT INTO momty_test.sellers(id,email,name,state,shop_slug,description)
SELECT id,email,'TEST · Omar Seller 1 | متجر عمر التجريبي','approved','6ef6ccfb273a4375bad79cf7e86dbf00','متجر افتراضي لاختبار رحلة الشراء فقط. Fictional QA shop.'
FROM momty.momty_accounts WHERE id='${shopId}';
INSERT INTO momty_test.seller_agreements(id,seller_id,title,body,issued_by,signed_name,signed_email,signed_at)
VALUES('6ef6ccfb-273a-4375-bad7-9cf7e86dbf04','${shopId}','TEST ONLY — simulated agreement','Fixture only. Not a real signature or legal agreement. اتفاقية افتراضية لا تنشئ التزاماً قانونياً.','test-fixture','Synthetic fixture (not Omar)','fixture@momty.test',CURRENT_TIMESTAMP);
INSERT INTO momty_test.products(id,seller_id,name_en,name_ar,description_en,description_ar,category,photo,price,stock,state,review_state,currency,facts) VALUES
${rows};
UPDATE momty_test.marketplace_settings SET manual_damascus_syp=5000,manual_rif_syp=7000,commission_bps=1000,updated_by='test-fixture',zones_revision=1 WHERE id=1;
`;
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  process.stdout.write(process.argv[2]==='seed'?testModeSeed(JSON.parse(process.argv[3])):testModeSchema());
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { pilotPreviewConfiguration } from '../server/pilot-preview.js';

const direct='postgresql://momty_pilot_preview:fake-password@db.gqjktbgtrjqnwwyjtiqa.supabase.co:5432/postgres';
const prod='postgresql://postgres:fake-secret@db.cppybcbodybdseczxjts.supabase.co:5432/postgres';
test('Preview never falls back to production credentials',()=>{
  assert.throws(()=>pilotPreviewConfiguration({VERCEL_ENV:'preview',POSTGRES_URL:prod}));
  assert.throws(()=>pilotPreviewConfiguration({VERCEL_ENV:'preview',MOMTY_PILOT_POSTGRES_URL:prod}));
  assert.throws(()=>pilotPreviewConfiguration({VERCEL_ENV:'preview',MOMTY_PILOT_POSTGRES_URL:direct.replace('momty_pilot_preview','postgres')}));
  assert.equal(pilotPreviewConfiguration({VERCEL_ENV:'production',MOMTY_PILOT_POSTGRES_URL:direct}),null);
});
test('Preview uses only pilot credentials and settings, no external auth or live carrier keys',()=>{
  const config=pilotPreviewConfiguration({VERCEL_ENV:'preview',MOMTY_PILOT_POSTGRES_URL:direct,POSTGRES_URL:prod,SUPABASE_URL:'https://production.example.test',MOMTY_EMAIL_API_KEY:'fake-key'});
  assert.deepEqual(config.connection,{MOMTY_POSTGRES_URL:direct});
  assert.equal(config.settings.MOMTY_PILOT_TEST_LOGIN,'1');
  assert.equal(config.settings.MOMTY_CHECKOUT_MODE,'cod');
  assert.equal(config.settings.MOMTY_HOSTED_PILOT,'1');
  assert.equal(config.settings.MOMTY_ADMIN_EMAIL,'staff@momty.test');
  assert.equal(config.settings.SUPABASE_URL,undefined);
  assert.equal(config.settings.MOMTY_EMAIL_API_KEY,undefined);
});

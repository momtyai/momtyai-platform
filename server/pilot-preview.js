// A Preview must never fall back to the production database or identity provider.
const pilotProject='gqjktbgtrjqnwwyjtiqa';
const role='momty_pilot_preview';

export function pilotPreviewConfiguration(env) {
  if (env.VERCEL_ENV!=='preview') return null;
  if (!env.MOMTY_PILOT_POSTGRES_URL) throw new Error('Pilot preview database is not configured');
  const url=new URL(env.MOMTY_PILOT_POSTGRES_URL);
  const direct=url.hostname==='db.'+pilotProject+'.supabase.co' && url.username===role && url.port==='5432';
  const pooled=url.hostname.endsWith('.pooler.supabase.com') && url.username===role+'.'+pilotProject && ['5432','6543'].includes(url.port);
  if (!['postgres:','postgresql:'].includes(url.protocol)||(!direct&&!pooled)||url.pathname!=='/postgres'||!url.password) {
    throw new Error('Pilot preview requires the isolated Pilot database identity');
  }
  return {
    connection:{MOMTY_POSTGRES_URL:url.href,...(env.MOMTY_PILOT_POSTGRES_CA?{MOMTY_POSTGRES_CA:env.MOMTY_PILOT_POSTGRES_CA}:{})},
    settings:{
      MOMTY_REQUIRE_NATIVE_AUTH:'1',MOMTY_PILOT_TEST_LOGIN:'1',MOMTY_ADMIN_EMAIL:'staff@momty.test',
      MOMTY_PUBLIC_DEMOS:'0',MOMTY_CHECKOUT_MODE:'cod',MOMTY_DELIVERY_OPERATIONS:'1',MOMTY_HOSTED_PILOT:'1'
    }
  };
}

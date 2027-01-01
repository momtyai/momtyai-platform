/* Framework-neutral iOS/Android API client. Native adapter must supply OS
 * Keychain/Keystore-backed secureStore; passwords are never persisted. */
export const MOMTY_ORIGIN='https://momtyai-platform.vercel.app';
export class MomtyApiError extends Error {
  constructor(code,status=0){super(code);this.name='MomtyApiError';this.code=code;this.status=status;}
}
const sessionKey='momty.mobile.session.v1';
const validSession=s=>s?.token_type==='Bearer'&&/^[A-Za-z0-9_-]{43}$/.test(s.access_token||'')&&Number.isSafeInteger(s.expires_at);
export function createMomtyClient({secureStore,origin=MOMTY_ORIGIN,fetcher=globalThis.fetch}={}){
  if(!secureStore||!['getItem','setItem','deleteItem'].every(k=>typeof secureStore[k]==='function'))throw Error('OS secure storage adapter required');
  const url=new URL(origin);
  if(url.origin!==origin||url.protocol!=='https:')throw Error('HTTPS origin required');
  let session=null,generation=0;
  async function restore(){
    const prior=generation;
    let data;
    try{data=JSON.parse(await secureStore.getItem(sessionKey)||'null');}catch{data=null;}
    if(prior!==generation)return false;
    if(!validSession(data)||data.expires_at<=Math.floor(Date.now()/1000)){await clear();return false;}
    session=data; return true;
  }
  async function clear(){generation++;session=null;await secureStore.deleteItem(sessionKey);}
  async function request(path,{method='GET',body,auth=false,params,signal}={}){
    const revision=generation;
    if(auth&&(!session||session.expires_at<=Math.floor(Date.now()/1000))){await clear();throw new MomtyApiError('sign_in_required',401);}
    const target=new URL('/api/v1/'+path,origin);
    if(target.origin!==origin||!target.pathname.startsWith('/api/v1/'))throw Error('Invalid API path');
    if(params)for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null)target.searchParams.set(key,String(value));
    let response;
    try{response=await fetcher(target.href,{method,headers:{accept:'application/json',...(auth?{authorization:'Bearer '+session.access_token}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},credentials:'omit',redirect:'error',...(signal?{signal}:{}),...(body!==undefined?{body:JSON.stringify(body)}:{})});}
    catch{throw new MomtyApiError('network_unavailable');}
    if(auth&&generation!==revision)throw new MomtyApiError('session_changed',401);
    if(response.status===401&&auth)await clear();
    if(response.redirected)throw new MomtyApiError('unexpected_redirect',response.status);
    const data=await response.json().catch(()=>null);
    if(!response.ok)throw new MomtyApiError(data?.error||'request_failed',response.status);
    if(data===null)throw new MomtyApiError('invalid_response',response.status);
    return data;
  }
  async function login(email,password){
    // Keep one identity in this client. Revoke the prior device before replacing it.
    if(session)await logout();
    const revision=++generation;
    const data=await request('auth/password/login',{method:'POST',body:{email,password}});
    if(generation!==revision)throw new MomtyApiError('session_changed',401);
    if(!validSession(data)||data.expires_at<=Math.floor(Date.now()/1000))throw new MomtyApiError('invalid_response');
    await secureStore.setItem(sessionKey,JSON.stringify(data));
    if(generation!==revision)throw new MomtyApiError('session_changed',401);
    session=data;return true;
  }
  async function logout(all=false){
    if(!session){await clear();return;}
    try{await request(all?'auth/logout-all':'auth/logout',{method:'POST',body:{},auth:true});}
    finally{await clear();}
  }
  const query=(path,params,auth=false,signal)=>request(path,{params,auth,signal});
  return Object.freeze({restore,login,logout,logoutAll:()=>logout(true),config:()=>query('config'),
    categories:()=>query('categories'),products:(filters={},signal)=>query('products',filters,false,signal),
    product:id=>query('products/'+encodeURIComponent(id)),recommendations:id=>query('products/'+encodeURIComponent(id)+'/recommendations'),
    profile:()=>query('me',{},true),favorites:()=>query('favorites',{},true),orders:()=>query('orders',{},true),
    notifications:(workspace='buyer',cursor,limit=30,signal)=>query('notifications',{workspace,cursor,limit},true,signal),
    unread:(workspace='buyer')=>query('notifications',{workspace,count:1},true),
    markRead:(workspace,id)=>request('notifications?workspace='+encodeURIComponent(workspace),{method:'PATCH',body:{id},auth:true}),
    markAllRead:workspace=>request('notifications?workspace='+encodeURIComponent(workspace),{method:'PATCH',body:{all:true},auth:true}),
    sellerDashboard:()=>query('seller/dashboard',{},true),staffReadiness:()=>query('admin/readiness',{},true)
  });
}

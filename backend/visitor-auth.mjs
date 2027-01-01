// Handle only this site's two registered callback origins. Bindings are read
// on the Worker. Unconfigured deployments keep anonymous editing available.
import { productionCheckoutOrigin } from '../lib/checkout-readiness.mjs';
const hosts = { production: productionCheckoutOrigin,
  preview: 'https://vertical-storyboard-template-preview.bgremoverapp.workers.dev' };
const sessionName = '__Host-vst-session';
const flowName = '__Host-vst-flow';
const lifetime = 7 * 86400;
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const nonce = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const hash = async s => b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));
const cookie = (name, value, ttl, http=true) =>
  name+'='+value+'; Path=/; Max-Age='+ttl+'; Secure; SameSite=Lax'+(http?'; HttpOnly':'');
function readCookie(req, key) {
  const matches = (req.headers.get('cookie') || '').split(';').map(s=>s.trim()).filter(s=>s.startsWith(key+'='));
  const value = matches.length===1 ? matches[0].slice(key.length+1) : '';
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : '';
}
function respond(value, status=200, cookies=[], location) {
  const headers = new Headers({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
    'X-Robots-Tag':'noindex', 'X-Content-Type-Options':'nosniff'});
  for(const c of cookies) headers.append('Set-Cookie',c);
  if(location) { headers.set('Location',location); return new Response(null,{status:303,headers}); }
  return Response.json(value,{status,headers});
}
function safePath(value, origin) {
  if(!value || value.length>1500 || !/^\/(?!\/)/.test(value) || /[\\\x00-\x1f\x7f]/.test(value)) return '/';
  const u=new URL(value,origin);
  if(u.origin!==origin || !/^\/(?:[a-z0-9-]+\/?)*$/i.test(u.pathname) ||
     /^\/(?:api|login|oauth|auth|admin|checkout|billing|account)(?:\/|$)/i.test(u.pathname)) return '/';
  // Do not carry query parameters, tokens or nested redirect instructions.
  return u.pathname + (/^#[\w-]{1,80}$/.test(u.hash)?u.hash:'');
}
export async function readVisitor(request, env) {
  const origin=new URL(request.url).origin;
  const value=readCookie(request,sessionName);
  if(!value || origin!==hosts[env.SHIPSITE_ENVIRONMENT] || !env.DB?.prepare) return null;
  const row=await env.DB.prepare('SELECT subject,email FROM visitor_sessions WHERE cookie_hash=? AND origin=? AND expires_ms>?')
    .bind(await hash(value),origin,Date.now()).first();
  if(!row) return null;
  return { userId:'google:'+row.subject, email:row.email };
}
export async function visitorAuth(request,env) {
  const url = new URL(request.url), origin=url.origin;
  const path=url.pathname.replace(/\/$/,'');
  const fail=(status=503)=>respond({error:'sign_in_unavailable'},status);
  const allowed=origin===hosts[env.SHIPSITE_ENVIRONMENT];
  const db=env.DB;
  try {
    if(request.method!==(path==='/api/auth/logout'?'POST':'GET')) return fail(405);
    if(path==='/api/auth/logout'){
      if(!allowed || request.headers.get('Origin')!==origin ||
          request.headers.get('X-Requested-With')!=='fetch') return fail(403);
      const value=readCookie(request,sessionName);
      if(value) await db.prepare('DELETE FROM visitor_sessions WHERE cookie_hash=? AND origin=?').bind(await hash(value),origin).run();
      return respond({ok:true},200,[cookie(sessionName,'',0),cookie('shipsite_session_hint','',0,false),cookie(flowName,'',0)]);
    }
    if(path==='/api/auth/me'){
      const user=await readVisitor(request,env);
      return user?respond({signedIn:true,user:{email:user.email}}):respond({signedIn:false},401);
    }
    let ready=!!(allowed && db?.prepare && env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
    if(ready){
      const tables=await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('visitor_pending_logins','visitor_sessions')").first();
      ready=tables?.n===2;
    }
    if(path==='/api/auth/config') return respond({sign_in_ready:ready});
    if(!ready) return fail();
    const redirect_uri=origin+'/api/auth/google/callback', client_id=env.GOOGLE_CLIENT_ID;
    if(path==='/api/auth/google/start'){
      if(request.headers.get('Sec-Fetch-Site')==='cross-site') return fail(403);
      const state=nonce(), verifier=nonce(), now=Date.now();
      const target=safePath(url.searchParams.get('returnTo'),origin);
      await db.batch([
        db.prepare('DELETE FROM visitor_pending_logins WHERE expires_ms<=?').bind(now),
        db.prepare('DELETE FROM visitor_sessions WHERE expires_ms<=?').bind(now),
        db.prepare('INSERT INTO visitor_pending_logins VALUES (?,?,?,?,?)').bind(await hash(state),origin,target,verifier,now+600000)
      ]);
      const google=new URL('https://accounts.google.com/o/oauth2/v2/auth');
      google.search=new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'openid email',
        state,code_challenge:await hash(verifier),code_challenge_method:'S256'}).toString();
      return respond(null,303,[cookie(flowName,state,600)],google.href);
    }
    if(path!=='/api/auth/google/callback') return fail(404);
    const state=readCookie(request,flowName);
    if(!state || url.searchParams.getAll('state').length!==1 || url.searchParams.get('state')!==state) return fail(400);
    const pending=await db.prepare('DELETE FROM visitor_pending_logins WHERE state_hash=? AND origin=? AND expires_ms>? RETURNING return_path,verifier')
      .bind(await hash(state),origin,Date.now()).first();
    if(!pending) return fail(400);
    const clear=cookie(flowName,'',0);
    const dest=new URL(safePath(pending.return_path,origin),origin).href;
    if(url.searchParams.has('error')) return respond(null,303,[clear],dest);
    const code=url.searchParams.get('code');
    if(!code || url.searchParams.getAll('code').length!==1) return fail(400);
    const exchange=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(8000),body:new URLSearchParams({grant_type:'authorization_code',
        code,redirect_uri,client_id,client_secret:env.GOOGLE_CLIENT_SECRET,code_verifier:pending.verifier})});
    if(!exchange.ok) return fail(401);
    const token=await exchange.json();
    if(typeof token.access_token!=='string'||!token.access_token) return fail(401);
    const profile=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'error',
      signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+token.access_token}});
    if(!profile.ok) return fail(401);
    const user=await profile.json();
    if(user.email_verified!==true || typeof user.email!=='string' || !user.email || user.email.length>254 ||
       typeof user.sub!=='string' || !/^[a-zA-Z0-9_.-]{1,240}$/.test(user.sub)) return fail(401);
    const value=nonce(),prev=readCookie(request,sessionName);
    const writes=[db.prepare('INSERT INTO visitor_sessions VALUES (?,?,?,?,?)')
      .bind(await hash(value),origin,user.sub,user.email,Date.now()+lifetime*1000)];
    if(prev) writes.push(db.prepare('DELETE FROM visitor_sessions WHERE cookie_hash=? AND origin=?').bind(await hash(prev),origin));
    await db.batch(writes);
    return respond(null,303,[clear,cookie(sessionName,value,lifetime),cookie('shipsite_session_hint','1',lifetime,false)],dest);
  } catch {return fail();}
}

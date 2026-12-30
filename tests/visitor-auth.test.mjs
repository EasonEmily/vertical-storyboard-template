import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker.mjs';
import {readVisitor} from '../backend/visitor-auth.mjs';
import {productionCheckoutOrigin as origin} from '../lib/checkout-readiness.mjs';
const preview='https://vertical-storyboard-template-preview.bgremoverapp.workers.dev';
function setup(t) {
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  const migration=readFileSync(new URL('../migrations/0003_visitor_sessions.sql',import.meta.url),'utf8');
  sql.exec(migration);sql.exec(migration);
  const env={SHIPSITE_ENVIRONMENT:'production',GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'fixture-only',
    DB:{prepare(text){const s=sql.prepare(text);return {first:()=>s.get(),bind:(...values)=>({
      first:()=>s.get(...values),run:()=>s.run(...values)})}},batch(stmts){return stmts.map(s=>s.run())}}};
  const req=(path,headers={},method='GET',host=origin)=>new Request(host+'/api/auth/'+path,{headers,method});
  const go=(...args)=>worker.fetch(req(...args),env);
  async function start(path='/pricing/#pro-monthly',host=origin) {
    const first=await go('google/start?returnTo='+encodeURIComponent(path),{},'GET',host);
    assert.equal(first.status,303);
    const target=new URL(first.headers.get('location'));
    assert.equal(target.origin,'https://accounts.google.com');
    assert.equal(target.searchParams.get('redirect_uri'),host+'/api/auth/google/callback');
    assert.equal(target.searchParams.get('code_challenge_method'),'S256');
    const cookie=first.headers.getSetCookie()[0].split(';')[0];
    const cb='google/callback?state='+target.searchParams.get('state');
    return {cb,cookie,challenge:target.searchParams.get('code_challenge')};
  }
  const calls=[];
  const profile={sub:'person-1',email:'test@example.invalid',email_verified:true};
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls.push({url,init});
    if(url==='https://oauth2.googleapis.com/token') return Response.json({access_token:'example-only'});
    if(url==='https://openidconnect.googleapis.com/v1/userinfo')return Response.json(profile);
    throw new Error('Unexpected network');
  });
  return {env,sql,req,go,start,calls,profile};
}
test('site-bound OAuth callback, authenticated session, no token storage and logout',async t=>{
  const {env,sql,go,start,calls,req}=setup(t);
  assert.equal((await (await go('config')).json()).sign_in_ready,true);
  const {cb,cookie,challenge}=await start();
  const result=await go(cb+'&code=once',{cookie});
  assert.equal(result.headers.get('location'),origin+'/pricing/#pro-monthly');
  assert.equal(calls.length,2);
  const verifier=calls[0].init.body.get('code_verifier');
  assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))).toString('base64url'),challenge);
  assert.equal((await go(cb+'&code=once',{cookie})).status,400);
  const set=result.headers.getSetCookie().find(x=>x.startsWith('__Host-vst-session='));
  assert.match(set,/Secure; SameSite=Lax; HttpOnly/);
  const session=set.split(';')[0],h={cookie:session};
  const data=await (await go('me',h)).json();
  assert.deepEqual(data,{signedIn:true,user:{email:'test@example.invalid'}});
  assert.equal((await readVisitor(req('me',h),env)).userId,'google:person-1');
  const row=sql.prepare('SELECT * FROM visitor_sessions').get();
  assert.equal(JSON.stringify(row).includes(session.split('=')[1]),false);
  assert.equal(JSON.stringify(row).includes('example-only'),false);
  assert.equal((await go('logout',{...h,Origin:'https://other.invalid','X-Requested-With':'fetch'},'POST')).status,403);
  assert.equal((await go('logout',{...h,Origin:origin,'X-Requested-With':'fetch'},'POST')).status,200);
  assert.equal((await go('me',h)).status,401);
});
test('expired callback, unverified profile, missing binding and cross-origin return',async t=>{
  const {go,env,start,calls,sql,profile}=setup(t);
  const a=await start('//other.invalid/');
  assert.equal((await go(a.cb+'&code=once')).status,400);
  const denied=await go(a.cb+'&error=access_denied',{cookie:a.cookie});
  assert.equal(denied.headers.get('location'),origin+'/');
  const b=await start();sql.exec('UPDATE visitor_pending_logins SET expires_ms=1');
  assert.equal((await go(b.cb+'&code=once',{cookie:b.cookie})).status,400);
  assert.equal(calls.length,0);
  profile.email_verified=false;
  const c=await start();
  assert.equal((await go(c.cb+'&code=once',{cookie:c.cookie})).status,401);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM visitor_sessions').get().n,0);
  delete env.GOOGLE_CLIENT_SECRET;
  assert.equal((await (await go('config')).json()).sign_in_ready,false);
  assert.equal((await go('google/start')).status,503);
});
test('preview login is scoped to its registered host and sessions expire',async t=>{
  const {go,env,start,sql}=setup(t);
  env.SHIPSITE_ENVIRONMENT='preview';
  assert.equal((await (await go('config')).json()).sign_in_ready,false);
  const a=await start('/pricing/',preview);
  const response=await go(a.cb+'&code=ok',{cookie:a.cookie},'GET',preview);
  const cookie=response.headers.getSetCookie().find(x=>x.startsWith('__Host-vst-session=')).split(';')[0];
  assert.equal((await go('me',{cookie},'GET',preview)).status,200);
  env.SHIPSITE_ENVIRONMENT='production';
  assert.equal((await go('me',{cookie})).status,401);
  env.SHIPSITE_ENVIRONMENT='preview';
  sql.exec('UPDATE visitor_sessions SET expires_ms=1');
  assert.equal((await go('me',{cookie},'GET',preview)).status,401);
});

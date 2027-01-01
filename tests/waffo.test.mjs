import test from 'node:test';
import {generateKeyPairSync,sign} from 'node:crypto';
import {verifyWebhook} from '@waffo/pancake-ts';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pancakeAdapter} from '../backend/waffo.mjs';
import {productionCheckoutOrigin as origin} from '../lib/checkout-readiness.mjs';
import {quoteSubscription} from '../lib/subscription-plans.mjs';
import {createSubscriptionHandler} from '../backend/subscriptions.mjs';

function setup(t,plan='solo-monthly',checkoutUrl='https://checkout.waffo.ai/store/test/checkout/cs_example#token=fixture') {
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
 for(const file of ['0002_subscriptions','0003_visitor_sessions','0004_subscription_refunds','0005_editor_tools','0006_waffo_checkout']){
   const mig=readFileSync(new URL('../migrations/'+file+'.sql',import.meta.url),'utf8');
   sql.exec(mig);sql.exec(mig);
 }
 const env={SHIPSITE_ENVIRONMENT:'production',PAYMENT_MERCHANT_ID:'MER_fixture',
   DB:{prepare(text){const s=sql.prepare(text);return {bind:(...values)=>({
    first:()=>s.get(...values),run:()=>({meta:{changes:s.run(...values).changes}})})}}}};
 const t0=Date.UTC(2028,0,31,12), time={now:t0};
 t.mock.method(Date,'now',()=>time.now);
 t.mock.method(globalThis,'fetch',()=>{throw Error('no network')});
 const binding={projectId:'prj_d4b03752-417',merchantAccountId:env.PAYMENT_MERCHANT_ID,providerId:'waffo',storeId:'STO_fixture'};
 const policy={merchantOwnershipConfirmed:true,providerWebhookRegistered:true,productionCheckoutAvailable:true,
   acceptanceReleased:true,webhookUrl:origin+'/api/pay/webhook'};
 const terms=eligible=>({...quoteSubscription(plan,eligible),intervalCount:1,quantity:1,trialDays:0,autoRenew:true});
 const product={published:true,storeId:binding.storeId,productId:'PROD_test',couponId:'CPN_once',intro:terms(true),standard:terms(false)};
 if(plan==='solo-monthly'){
   product.coupon={id:product.couponId,environment:'production',storeId:binding.storeId,
     productIds:[product.productId],active:true,duration:'once',percentOff:40};
 }
 if(plan.endsWith('-yearly')){
   product.listAmountCents=plan==='solo-yearly'?4000:7200;
   delete product.couponId;
 }
 const trust={binding,async readProductionEvidence(scope){return {...scope,...binding,...policy,checkedAtMs:time.now,catalog:{[plan]:product}}},
  async readCustomer(owner){return {...owner,eligibleNewCustomer:policy.eligible!==false,canSubscribe:true}}};
 const calls=[];
 const client={checkout:{authenticated:{async create(opts){
   if(Object.hasOwn(opts,'couponId')&&Object.hasOwn(opts,'allowPromotionCodes'))throw Error('conflicting coupon options');
   calls.push(opts);
   return {checkoutUrl,sessionId:'cs_example',
    expiresAt:new Date(t0+600000).toISOString()};
 }}},auth:{async createCustomerPortalLink({buyerIdentity,storeId}){
    assert.equal(buyerIdentity,calls[0].buyerIdentity);
    return {portalUrl:'https://pancake.waffo.ai/consumer/portal/store/'+storeId+'#token=fixture',expiresAt:new Date(time.now+60000).toISOString()};
 }},webhooks:{verify(raw,sig,options){
    // Only an SDK boundary double. The production SDK has to validate the signature.
    if(sig!=='fixture-signature'||options.environment!=='prod')throw Error();
    return JSON.parse(raw);
 }}};
 env.SUBSCRIPTION_ADAPTER=pancakeAdapter(env,client,trust);
 const handler=createSubscriptionHandler({publicSalesAllowed:true});
 const value='a'.repeat(43);
 const req=(path,opts={})=>handler(new Request(origin+'/api/pay/'+path,{...opts,headers:{cookie:'__Host-vst-session='+value,...opts.headers}}),env);
 const login=async()=>{
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))).toString('base64url');
   sql.prepare('INSERT INTO visitor_sessions VALUES (?,?,?,?,?)').run(hash,origin,'person','me@example.invalid',t0+400*86400000);
 };
 function event(type='subscription.payment_succeeded'){
   const x=calls[0];
   return {eventType:type,storeId:binding.storeId,mode:'prod',eventId:'event1',timestamp:new Date(time.now).toISOString(),
    data:{merchantProvidedBuyerIdentity:x.buyerIdentity,orderId:'order',orderMerchantExternalId:x.orderMerchantExternalId,
     orderMetadata:x.metadata,currency:'USD',chargedAmount:(terms(true).initialAmountCents/100+0.5).toFixed(2),taxAmount:'0.50',
     paymentStatus:'succeeded',periodNumber:1,paymentId:'payment1',paymentTimestamp:new Date(time.now).toISOString()}};
 }
 const send=(e,sig='fixture-signature')=>req('webhook',{method:'POST',body:JSON.stringify(e),headers:{'X-Waffo-Signature':sig}});
 const access=async()=> (await req('entitlements')).json();
 return {calls,req,login,event,send,access,policy,product,time,client};
}

for(const plan of ['solo-monthly','solo-yearly','pro-monthly','pro-yearly'])test('Pancake SDK boundary, identity, settled charge and refund: '+plan,async t=>{
 const f=setup(t,plan);
 assert.equal((await f.req('checkout?plan='+plan)).status,401);
 await f.login();
 const response=await f.req('checkout?plan='+plan);
 assert.equal(response.status,303);
 const coupon=plan==='solo-monthly'?'CPN_once':undefined;
 assert.equal(f.calls[0].couponId,coupon);
 assert.equal(f.calls[0].withTrial,false);
 assert.equal(Object.hasOwn(f.calls[0],'allowPromotionCodes'),!coupon);
 assert.equal(f.calls[0].allowPromotionCodes,coupon?undefined:false);
 assert.equal((await f.req('checkout?plan='+plan)).status,503);
 assert.equal(f.calls.length,1);
 const charge=f.event();
 assert.equal((await f.send(f.event('subscription.activated'))).status,200);
 assert.equal((await f.access()).plan,'free');
 assert.equal((await f.send(charge,'bad')).status,401);
 assert.equal((await f.send({...charge,mode:'test'})).status,401);
 assert.equal((await f.send({...charge,storeId:'wrong'})).status,401);
 assert.equal((await f.send({...charge,data:{...charge.data,merchantProvidedBuyerIdentity:'wrong'}})).status,401);
 assert.equal((await f.send({...charge,data:{...charge.data,chargedAmount:'1.00'}})).status,422);
 assert.equal((await f.send(charge)).status,200);
 assert.equal((await (await f.send(charge)).json()).duplicate,true);
 assert.equal((await f.access()).planId,plan);
 assert.equal((await f.req('portal')).status,303);
 const refund=f.event('refund.succeeded');
 Object.assign(refund.data,{originalChargedAmount:charge.data.chargedAmount,refundedAmount:charge.data.chargedAmount,refundStatus:'succeeded'});
 assert.equal((await f.send(refund)).status,200);
 assert.equal((await f.access()).plan,'free');
});
test('a pending cancellation preserves paid time, and a settled renewal extends it',async t=>{
 const f=setup(t);await f.login();await f.req('checkout?plan=solo-monthly');
 await f.send(f.event());
 await f.send(f.event('subscription.canceling'));
 assert.equal((await f.access()).plan,'solo');
 f.time.now=Date.UTC(2028,1,29,12);
 const renew=f.event();renew.eventId='renew';
 Object.assign(renew.data,{periodNumber:2,paymentId:'payment2',chargedAmount:'5.50'});
 assert.equal((await f.send(renew)).status,200);
 assert.equal((await f.access()).paidUntilMs,Date.UTC(2028,2,31,12));
});
test('callback address, catalog and price mismatches fail before SDK checkout',async t=>{
 const f=setup(t);await f.login();
 const url=f.policy.webhookUrl;f.policy.webhookUrl='https://other.invalid/';
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 f.policy.webhookUrl=url;f.product.published=false;
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 f.product.published=true;f.product.intro.initialAmountCents=200;
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 assert.equal(f.calls.length,0);
});

for (const host of ['pancake.waffo.ai','checkout.waffo.ai']) {
 for (const inline of [false,true]) test('authenticated checkout on '+host+' inline='+inline,async t=>{
   const url='https://'+host+'/store/my-store-abc123/checkout/cs_example#token=abc.123.test';
   const f=setup(t,'solo-monthly',url);await f.login();
   const res=await f.req('checkout?plan=solo-monthly',{headers:inline?{'X-Shipsite-Checkout':'inline-v1'}:{}});
   assert.equal(res.status,inline?200:303);
   assert.match(res.headers.get('cache-control'),/no-store/);
   assert.equal(inline?(await res.json()).redirect:res.headers.get('location'),url);
   assert.equal((await f.access()).plan,'free');
 });
}
test('reject untrusted, malformed and mismatched checkout destinations',async t=>{
 const valid='https://pancake.waffo.ai/store/test/checkout/cs_example#token=fixture';
 for(const url of [
   valid.replace('https:','http:'),valid.replace('.ai/','.ai.invalid/'),
   valid.replace('.ai/','.ai:8080/'),valid.replace('pancake','account@pancake'),
   valid.replace('cs_example','cs_other'),valid.replace('/checkout/','/portal/'),
   valid.replace('#token=fixture',''),valid.replace('fixture',''),
   valid.replace('#token','?next=other#token'),valid.replace('pancake','checkout').replace('cs_example','cs_wrong')
 ])await t.test(url,async tt=>{
   const f=setup(tt,'solo-monthly',url);await f.login();
   const res=await f.req('checkout?plan=solo-monthly');
   assert.equal(res.status,503);assert.equal(res.headers.get('location'),null);
   assert.equal((await f.access()).plan,'free');
 });
});

test('a returning Solo customer receives standard pricing without an intro coupon or manual discount',async t=>{
 const f=setup(t);
 f.policy.eligible=false;
 await f.login();
 assert.equal((await f.req('checkout?plan=solo-monthly&offer=solo-monthly-intro')).status,409);
 assert.equal(f.calls.length,0);
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,303);
 assert.equal(Object.hasOwn(f.calls[0],'couponId'),false);
 assert.equal(f.calls[0].allowPromotionCodes,false);
});

for(const [plan,price,legacy] of [['solo-yearly',40,50],['pro-yearly',72,90]]){
 test(plan+' requires fixed USD pricing without coupons on every annual charge',async t=>{
   const f=setup(t,plan);await f.login();f.policy.eligible=false;
   for(const wrong of [{listAmountCents:legacy*100},{listAmountCents:undefined},
      {couponId:'CPN_old'},{coupon:{percentOff:20}},{promotionCode:'OLD'}]){
     const original={...f.product};
     Object.assign(f.product,wrong);
     assert.equal((await f.req('checkout?plan='+plan)).status,503);
     for(const key of Object.keys(wrong))delete f.product[key];
     Object.assign(f.product,original);
   }
   assert.equal(f.calls.length,0);
   assert.equal((await f.req('checkout?plan='+plan)).status,303);
   assert.equal(Object.hasOwn(f.calls[0],'couponId'),false);
   assert.equal(Object.hasOwn(f.calls[0],'promotionCode'),false);
   assert.equal(f.calls[0].allowPromotionCodes,false);
   const first=f.event();
   const total=(price+0.5).toFixed(2);
   assert.equal(first.data.chargedAmount,total);
   first.data.listPrice={total,taxAmount:'0.50',listTotal:(legacy+0.5).toFixed(2),discountAmount:(legacy-price).toFixed(2)};
   assert.equal((await f.send(first)).status,401);
   first.data.listPrice={total,taxAmount:'0.50',listTotal:total,discountAmount:'0.00'};
   assert.equal((await f.send(first)).status,200);
   assert.equal((await f.access()).paidUntilMs,Date.UTC(2029,0,31,12));
   f.time.now=Date.UTC(2029,0,31,12);
   const next=f.event();next.eventId='next-year';
   Object.assign(next.data,{periodNumber:2,paymentId:'renewal',chargedAmount:(legacy+0.5).toFixed(2)});
   assert.equal((await f.send(next)).status,422);
   next.data.chargedAmount=total;
   next.data.listPrice=first.data.listPrice;
   assert.equal((await f.send(next)).status,200);
   assert.equal((await f.access()).paidUntilMs,Date.UTC(2030,0,31,12));
 });
}

test('Solo introductory discount must be scoped to one product and one billing period',async t=>{
 const f=setup(t);await f.login();
 const correct=f.product.coupon;
 for(const bad of [null,{duration:'forever'},{percentOff:20},{environment:'test'},
    {active:false},{id:'CPN_other'},{storeId:'STO_other'},{productIds:['PROD_other']},
    {productIds:['PROD_test','PROD_other']},{percentOff:null,amountOff:{USD:'1.00'}}]){
   f.product.coupon=bad?{...correct,...bad}:null;
   assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 }
 assert.equal(f.calls.length,0);
 f.product.coupon={...correct,percentOff:null,amountOff:{USD:'2.00'}};
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 f.product.coupon=correct;
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,303);
 assert.equal(f.calls[0].couponId,correct.id);
});

test('a renewal notice alone is acknowledged without activating a paid period',async t=>{
 const f=setup(t);await f.login();await f.req('checkout?plan=solo-monthly');
 const notice=f.event('subscription.renewed');
 assert.equal((await f.send(notice,'invalid')).status,401);
 assert.equal((await f.send(notice)).status,200);
 assert.equal((await f.access()).plan,'free');
});

// Exercise the pinned SDK's verifier with a local key pair only.
// This is an interoperability test, never evidence of live provider delivery.
test('SDK signature, clock tolerance, webhook delivery, duplicate and refund',async t=>{
 const f=setup(t,'pro-yearly');await f.login();
 assert.equal((await f.req('checkout?plan=pro-yearly')).status,303);
 const keys=generateKeyPairSync('rsa',{modulusLength:2048});
 const publicKey=keys.publicKey.export({type:'spki',format:'pem'});
 f.client.webhooks.verify=(raw,sig,options)=>{
   assert.equal(options.environment,'prod');
   return verifyWebhook(raw,sig,{...options,publicKeys:{prod:publicKey}});
 };
 function delivery(event,age=0,alter=false){
   const timestamp=String(Date.now()-age),payload=JSON.stringify(event);
   const value=sign('RSA-SHA256',Buffer.from(timestamp+'.'+payload),keys.privateKey).toString('base64');
   return f.req('webhook',{method:'POST',body:alter?payload+' ':payload,
     headers:{'X-Waffo-Signature':'t='+timestamp+',v1='+value}});
 }
 const charge=f.event();
 assert.equal((await delivery(charge,0,true)).status,401);
 assert.equal((await delivery(charge,3600000)).status,401);
 assert.equal((await delivery({...charge,mode:'test'})).status,401);
 assert.equal((await f.access()).plan,'free');
 assert.equal((await delivery(charge)).status,200);
 assert.equal((await (await delivery(charge)).json()).duplicate,true);
 assert.equal((await f.access()).plan,'pro');
 const refund=f.event('refund.succeeded');
 refund.eventId='refund1';
 Object.assign(refund.data,{originalChargedAmount:charge.data.chargedAmount,refundedAmount:charge.data.chargedAmount,refundStatus:'succeeded'});
 assert.equal((await delivery(refund)).status,200);
 assert.equal((await f.access()).plan,'free');
});

test('a settled payment reconciles list, discount, tax and the actual charge',async t=>{
 const f=setup(t,'solo-monthly');await f.login();await f.req('checkout?plan=solo-monthly');
 const e=f.event();
 const price={total:'3.30',taxAmount:'0.30',listTotal:'5.50',discountAmount:'2.20',subtotal:'5.00'};
 Object.assign(e.data,{chargedAmount:'3.30',taxAmount:'0.30'});
 for(const bad of [{total:'3.31'},{discountAmount:'0.00'},{discountAmount:null},{listTotal:'3.30',discountAmount:'0.00'}]){
   e.data.listPrice={...price,...bad};
   assert.equal((await f.send(e)).status,401);
   assert.equal((await f.access()).plan,'free');
 }
 e.data.listPrice=price;
 assert.equal((await f.send(e)).status,200);assert.equal((await f.access()).plan,'solo');
});

test('the portal must be the exact store page with a live token',async t=>{
 const f=setup(t);await f.login();await f.req('checkout?plan=solo-monthly');await f.send(f.event());
 const correct=f.client.auth.createCustomerPortalLink;
 for(const url of ['https://pancake.waffo.ai/other/STO_fixture#token=fixture',
   'https://pancake.waffo.ai/consumer/portal/store/STO_fixture?next=other#token=fixture',
   'https://pancake.waffo.ai/consumer/portal/store/STO_foreign#token=fixture',
   'https://pancake.waffo.ai/consumer/portal/store/STO_fixture']){
   f.client.auth.createCustomerPortalLink=async args=>({...await correct(args),portalUrl:url});
   assert.equal((await f.req('portal')).status,503);
 }
 f.client.auth.createCustomerPortalLink=async args=>({...await correct(args),expiresAt:new Date(f.time.now-1).toISOString()});
 assert.equal((await f.req('portal')).status,503);
});

test('fixed USD 2 Solo offer charges 3 once and requires 5 on renewal',async t=>{
 const f=setup(t);await f.login();
 const coupon={...f.product.coupon,discountType:'fixed_amount',percentOff:null,amountOff:{USD:'2.00'}};
 for(const bad of [{amountOff:{USD:'2.01'}},{amountOff:{USD:'2.00',EUR:'2.00'}},{amountOff:{EUR:'2.00'}},
   {percentOff:40},{duration:'forever'},{promotionCode:'extra'},{productIds:['PROD_other']}]){
   f.product.coupon={...coupon,...bad};
   assert.equal((await f.req('checkout?plan=solo-monthly')).status,503);
 }
 assert.equal(f.calls.length,0);
 f.product.coupon=coupon;
 assert.equal((await f.req('checkout?plan=solo-monthly')).status,303);
 assert.equal(f.calls[0].couponId,coupon.id);
 assert.equal(Object.hasOwn(f.calls[0],'allowPromotionCodes'),false);
 const first=f.event();
 first.data.listPrice={total:'3.50',taxAmount:'0.50',listTotal:'5.50',discountAmount:'2.00'};
 assert.equal((await f.send(first)).status,200);
 assert.equal((await f.access()).plan,'solo');
 f.time.now=Date.UTC(2028,1,29,12);
 const next=f.event();next.eventId='renewal';
 Object.assign(next.data,{periodNumber:2,paymentId:'second',listPrice:first.data.listPrice});
 assert.equal((await f.send(next)).status,401);
 Object.assign(next.data,{chargedAmount:'5.50',listPrice:{total:'5.50',taxAmount:'0.50',listTotal:'5.50',discountAmount:'0.00'}});
 assert.equal((await f.send(next)).status,200);
 assert.equal((await f.access()).paidUntilMs,Date.UTC(2028,2,31,12));
});

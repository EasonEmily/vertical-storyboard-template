import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {pancakeAdapter} from '../backend/waffo.mjs';
import {productionCheckoutOrigin as origin} from '../lib/checkout-readiness.mjs';
import {quoteSubscription} from '../lib/subscription-plans.mjs';
import {createSubscriptionHandler} from '../backend/subscriptions.mjs';

function setup(t,plan='solo-monthly') {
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
 const trust={binding,async readProductionEvidence(scope){return {...scope,...binding,...policy,checkedAtMs:time.now,catalog:{[plan]:product}}},
  async readCustomer(owner){return {...owner,eligibleNewCustomer:true,canSubscribe:true}}};
 const calls=[];
 const client={checkout:{authenticated:{async create(opts){
   calls.push(opts);
   return {checkoutUrl:'https://checkout.waffo.ai/store/test/checkout/cs_example#token=fixture',sessionId:'cs_example',
    expiresAt:new Date(t0+600000).toISOString()};
 }}},auth:{async issueSessionToken({buyerIdentity,storeId,purpose}){
    assert.equal(buyerIdentity,calls[0].buyerIdentity);assert.equal(purpose,'portal');
    return {portalUrl:'https://pancake.waffo.ai/consumer/portal/store/'+storeId,token:'fixture'};
 }},webhooks:{verify(raw,sig,options){
    // Only an SDK boundary double. The production SDK has to validate the signature.
    if(sig!=='fixture-signature'||options.environment!=='prod')throw Error();
    return JSON.parse(raw);
 }}};
 env.SUBSCRIPTION_ADAPTER=pancakeAdapter(env,client,trust);
 const handler=createSubscriptionHandler({publicSalesAllowed:true});
 const value='a'.repeat(43);
 const req=(path,opts={})=>handler(new Request(origin+'/api/pay/'+path,{headers:{cookie:'__Host-vst-session='+value},...opts}),env);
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
 return {calls,req,login,event,send,access,policy,product,time};
}

for(const plan of ['solo-monthly','solo-yearly','pro-monthly','pro-yearly'])test('Pancake SDK boundary, identity, settled charge and refund: '+plan,async t=>{
 const f=setup(t,plan);
 assert.equal((await f.req('checkout?plan='+plan)).status,401);
 await f.login();
 const response=await f.req('checkout?plan='+plan);
 assert.equal(response.status,303);
 assert.equal(f.calls[0].couponId,plan==='solo-monthly'?'CPN_once':undefined);
 assert.equal(f.calls[0].withTrial,false);
 assert.equal(f.calls[0].allowPromotionCodes,false);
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

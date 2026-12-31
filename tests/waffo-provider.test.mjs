import test from 'node:test';
import assert from 'node:assert/strict';
import {directProvider} from '../backend/waffo-provider.mjs';
import {productionCheckoutOrigin as origin} from '../lib/checkout-readiness.mjs';

const storeId='STO_'+'a'.repeat(22),merchantAccountId='MER_'+'b'.repeat(22);
const scope={origin,projectId:'fixture',providerId:'waffo',merchantAccountId,environment:'production'};
const order=['solo-monthly','solo-yearly','pro-monthly','pro-yearly'];
function fixture(){
 const plans={},catalog={},hook={id:'webhook',channel:'http',url:origin+'/api/pay/webhook',testMode:false,
   events:['subscription.payment_succeeded','subscription.past_due','subscription.canceled','refund.succeeded']};
 const site={merchant:{id:merchantAccountId,status:'active',storeMerchants:[{role:'owner',store:{id:storeId,status:'active'}}]},
   store:{id:storeId,website:origin+'/',status:'active',prodEnabled:true,slug:'storyboard',storeWebhooks:[hook]}};
 for(const [i,id] of order.entries()){
   const productId='PROD_'+String(i).repeat(22),versionId='version'+i,couponId='CPN_'+String(i).repeat(22);
   const price={billingPeriod:i%2?'yearly':'monthly',metadata:'{}',
     prices:[{currency:'USD',priceInfo:{amount:['5.00','40.00','9.00','72.00'][i],trialAmount:null}}]};
   plans[id]={productId,versionId};
   catalog['p'+i]={id:productId,storeId,status:'active',...price};
   catalog['v'+i]=[{id:versionId,productId,isProdVersion:true,...JSON.parse(JSON.stringify(price))}];
   if(i===0){
     plans[id].couponId=couponId;
     catalog['c'+i]={id:couponId,storeId,productIds:[productId],status:'active',duration:'once',
       discountType:'percentage',percentOff:40,amountOff:[],maxRedemptions:null,timesRedeemed:0,redeemBy:null};
   }
 }
 const release={...scope,storeId,plans,webhookId:hook.id,acceptanceRef:'test-fixture-only'};
 const config={orders:[],errors:[],warnings:[],queries:[]};
 const env={SHIPSITE_ENVIRONMENT:'production',PAYMENT_MERCHANT_ID:merchantAccountId,VST_WAFFO_STORE_ID:storeId,
   VST_WAFFO_RELEASE:JSON.stringify(release)};
 const client={graphql:{async query({query,variables}){
   config.queries.push(query);
   if(query.includes('StoreBinding')){
     assert.equal(variables.merchant,merchantAccountId);
     assert.equal(variables.store,storeId);
   }else{
     assert.match(query,/LiveCatalog/);
     assert.equal(variables.p3,plans['pro-yearly'].productId);
     assert.equal(variables.c0,plans['solo-monthly'].couponId);
     assert.equal('c1' in variables,false);
     assert.equal('c3' in variables,false);
   }
   return {data:query.includes('StoreBinding')?site:catalog,errors:config.errors,warnings:config.warnings};
 }},auth:{async issueSessionToken(options){
   assert.equal(options.purpose,'portal');assert.equal(options.storeId,storeId);
   assert.equal(options.buyerIdentity,'a'.repeat(64));
   return {token:'offline',expiresAt:new Date(Date.now()+50000).toISOString()};
 }},customer(token,options){
   assert.equal(token,'offline');assert.equal(options.environment,'prod');
   return {graphql:{async query({query,variables}){
     assert.match(query,/subscriptionOrders\(storeId:\$store/);
     assert.equal(variables.store,storeId);
     return {data:{subscriptionOrders:config.orders.slice(variables.offset,variables.offset+variables.limit)}};
   }}};
 }};
 const reader=()=>directProvider(env,client,scope.projectId);
 const proof=()=>reader().readProductionEvidence(scope);
 const ready=async()=>{const facts=await proof();return !!(facts?.acceptanceReleased&&facts.productionCheckoutAvailable&&facts.providerWebhookRegistered)};
 return {site,hook,plans,release,catalog,config,env,reader,ready,proof};
}

test('direct read pins merchant owner, exact site, production webhook and reviewed endpoint',async()=>{
 const f=fixture();
 assert.equal(await f.ready(),true);
 f.site.store.website=origin;assert.equal(await f.ready(),true);
 for(const [item,field,wrong] of [[f.site.store,'website',origin+'/foo'],[f.site.store,'website',origin+'?ref=bad'],
   [f.site.store,'website',origin+'.invalid'],[f.site.store,'prodEnabled',false],[f.site.store,'status','suspended'],
   [f.site.merchant,'id','other'],[f.site.merchant.storeMerchants[0],'role','member'],[f.hook,'testMode',true],
   [f.hook,'channel','slack'],[f.hook,'url',origin+'/api/pay/webhook/'],[f.hook,'id','replaced'],
   [f.hook,'events',f.hook.events.slice(0,3)]]){
   const previous=item[field];item[field]=wrong;
   assert.equal(await f.ready(),false,field);item[field]=previous;
 }
 f.config.errors=[{message:'partial'}];await assert.rejects(f.ready,/incomplete_provider_read/);
 f.config.errors=[];f.config.warnings=[{message:'partial'}];await assert.rejects(f.ready,/incomplete_provider_read/);
 f.env.SHIPSITE_ENVIRONMENT='preview';assert.throws(f.reader,/invalid_store_binding/);
});
test('a store cannot approve itself or reuse a release for a different account',async()=>{
 const f=fixture();
 for(const release of [null,{},true,{...f.release,storeId:'other'},{...f.release,origin:origin+'/'},
   {...f.release,merchantAccountId:'other'},{...f.release,acceptanceRef:''},{...f.release,plans:{}}]){
   f.env.VST_WAFFO_RELEASE=JSON.stringify(release);
   assert.equal(await f.ready(),false);
 }
 f.site.store.storeWebhooks=[];
 const proof=await f.reader().readProductionEvidence(scope,{ownershipOnly:true});
 assert.equal(proof.merchantOwnershipConfirmed,true);
 assert.equal(proof.productionCheckoutAvailable,false);
 assert.ok(f.config.queries.every(x=>x.includes('StoreBinding')));
});
test('every production version, billing period, price and promotion matches the approved catalog',async()=>{
 const f=fixture(),c=f.catalog;
 const verified=await f.proof();
 assert.equal(verified.catalog['solo-yearly'].standard.renewalAmountCents,4000);
 assert.equal(verified.catalog['pro-yearly'].standard.initialAmountCents,7200);
 for(const [item,field,wrong] of [[c.p1,'storeId','foreign'],[c.p2,'billingPeriod','yearly'],[c.p0,'metadata','{"trialDays":30}'],
   [c.p3,'status','inactive'],[c.p3.prices[0],'currency','EUR'],[c.p0.prices[0].priceInfo,'trialAmount','0.50'],
   [c.v2[0],'isProdVersion',false],[c.v1[0],'id','reviewed-elsewhere'],[c.v3[0].prices[0].priceInfo,'amount','90.00'],
   [c.p1.prices[0].priceInfo,'amount','50.00'],[c.c0,'productIds',[c.p3.id]],[c.c0,'duration','forever'],[c.c0,'percentOff',20],
   [c.c0,'status','inactive'],[c.c0,'redeemBy','2000-01-01T00:00:00Z'],[c.c0,'maxRedemptions',0]]){
   const previous=item[field];item[field]=wrong;
   assert.equal(await f.ready(),false,field);item[field]=previous;
 }
 Object.assign(c.c0,{discountType:'fixed_amount',amountOff:[{currency:'USD',display:'2.01'}],percentOff:null});
 assert.equal(await f.ready(),false);
});
test('buyer history is scoped to the signed-in identity, including later pages and unresolved orders',async()=>{
 const f=fixture(),a=f.reader(),owner={...scope,userId:'test',customerId:'a'.repeat(64)};
 const first=await a.readCustomer(owner);
 assert.equal(first.eligibleNewCustomer,true);assert.equal(first.canSubscribe,true);
 const old={id:'old',storeId,testMode:false,status:'expired',merchantProvidedBuyerIdentity:first.customerId};
 f.config.orders=[old];
 assert.equal((await a.readCustomer(owner)).eligibleNewCustomer,false);
 assert.equal((await a.readCustomer(owner)).canSubscribe,true);
 for(const bad of [{testMode:true},{storeId:'other'},{merchantProvidedBuyerIdentity:'other'}]){
   f.config.orders=[{...old,...bad}];assert.equal(await a.readCustomer(owner),null);
 }
 for(const status of ['active','pending','past_due','canceling','unknown']){
   f.config.orders=Array.from({length:50},(_,i)=>({...old,id:'closed'+i}));
   f.config.orders.push({...old,status});
   assert.equal((await a.readCustomer(owner)).canSubscribe,false);
 }
});

test('legacy annual discounts invalidate the reviewed catalog before checkout',async()=>{
 for(const id of ['solo-yearly','pro-yearly']){
   for(const name of ['couponId','promotionCode']){
     const f=fixture();
     f.release.plans[id][name]='CPN_'+'z'.repeat(22);
     f.env.VST_WAFFO_RELEASE=JSON.stringify(f.release);
     assert.equal(await f.ready(),false);
     assert.ok(f.config.queries.every(q=>q.includes('StoreBinding')));
   }
 }
});

test('a verified one-time USD 2 Solo reduction is normalized without accepting ambiguous prices',async()=>{
 const f=fixture(),c=f.catalog.c0;
 const usd={currency:'USD',display:'2.00'};
 Object.assign(c,{discountType:'fixed_amount',amountOff:[usd],percentOff:null});
 const proof=await f.proof();
 assert.deepEqual(proof.catalog['solo-monthly'].coupon.amountOff,{USD:'2.00'});
 assert.equal(proof.catalog['solo-monthly'].intro.initialAmountCents,300);
 assert.equal(proof.catalog['solo-monthly'].intro.renewalAmountCents,500);
 for(const amountOff of [[],null,[null],[usd,usd],[usd,{currency:'EUR',display:'2.00'}],
    [{currency:'EUR',display:'2.00'}],...[2,'2e0','1.99','2.01','2.000','-2.00','2.00 ','$2.00'].map(display=>[{...usd,display}])]){
   c.amountOff=amountOff;
   assert.equal(await f.ready(),false);
 }
 c.amountOff=[usd];
 for(const [field,value] of [['percentOff',40],['discountType','percentage'],['duration','forever'],
    ['productIds',[f.catalog.p1.id]],['status','inactive'],['storeId','other']]){
   const original=c[field];c[field]=value;
   assert.equal(await f.ready(),false,field);c[field]=original;
 }
});

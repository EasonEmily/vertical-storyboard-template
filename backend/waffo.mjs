import {authenticatedCheckoutOrigin,checkoutOrigin as origin,portalOrigin as portal} from './waffo-checkout.mjs';
import {directProvider,providerFetch} from './waffo-provider.mjs';
import {readVisitor} from './visitor-auth.mjs';
import {productionCheckoutOrigin} from '../lib/checkout-readiness.mjs';
import {quoteSubscription,getSubscriptionPlan} from '../lib/subscription-plans.mjs';

const project='prj_d4b03752-417';
const decoder=new TextDecoder('utf-8',{fatal:true});
function cents(s) {
  if(typeof s!=='string'||!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))return null;
  const [units,fraction='']=s.split('.');
  return Number(units)*100+Number(fraction.padEnd(2,'0'));
}
function plusMonths(time,n){
  const d=new Date(time),day=d.getUTCDate();
  d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+n);
  const last=new Date(d);last.setUTCMonth(last.getUTCMonth()+1,0);
  d.setUTCDate(Math.min(day,last.getUTCDate()));return d.getTime();
}
function schedule(id,intro){
  const q=quoteSubscription(id,intro);
  return q&&{...q,intervalCount:1,quantity:1,trialDays:0,autoRenew:true};
}
const matches=(terms,actual)=>terms&&actual&&Object.entries(terms).every(([k,v])=>actual[k]===v);

// Verified provider catalog facts, never taken from checkout query parameters.
// Only the initial Solo month uses a coupon. A fixed price must never
// inherit a legacy annual discount or expose a promotion entry field.
function introductoryCoupon(plan, product) {
  const coupon=product?.coupon;
  if(!plan?.introductory || !coupon || !/^CPN_[a-zA-Z0-9_-]+$/.test(coupon.id) ||
     coupon.id!==product.couponId || coupon.storeId!==product.storeId ||
     coupon.environment!=='production' || coupon.active!==true ||
     !Array.isArray(coupon.productIds) || coupon.productIds.length!==1 ||
     coupon.productIds[0]!==product.productId || coupon.duration!=='once' ||
     (coupon.redeemBy!=null && !(Date.parse(coupon.redeemBy)>Date.now()+660000)) ||
     plan.introductory.cycles!==1 || !matches(schedule(plan.id,false),product.standard))return null;
  const regular=plan.renewalAmountCents;
  const discount=regular-plan.introductory.amountCents;
  if(plan.id!=='solo-monthly'||plan.currency!=='USD'||regular!==500||discount!==200||
     product.promotionCode!=null||coupon.promotionCode!=null)return null;
  const percentage=(coupon.discountType===undefined||coupon.discountType==='percentage')&&
    coupon.amountOff==null&&coupon.percentOff===40;
  const amount=coupon.amountOff;
  const fixed=coupon.discountType==='fixed_amount'&&coupon.percentOff===null&&
    amount&&typeof amount==='object'&&!Array.isArray(amount)&&Object.keys(amount).length===1&&
    Object.hasOwn(amount,'USD')&&cents(amount.USD)===discount;
  return percentage||fixed?coupon.id:null;
}

// Server-only. Read ownership, product terms, registered callback and acceptance
// from the site's trusted verifier, independently of the browser and the SDK.
// A client key, checkout URL or a signed event by itself cannot open buying.
export function pancakeAdapter(env,client,trust){
 const binding=trust.binding;
 const {storeId,merchantAccountId}=binding;
 if(binding.projectId!==project || binding.providerId!=='waffo' ||
    merchantAccountId!==env.PAYMENT_MERCHANT_ID || !/^STO_[a-zA-Z0-9_-]+$/.test(storeId))throw Error('binding');
 const db=env.DB;
 const scope={environment:'production',origin:productionCheckoutOrigin,projectId:project,providerId:'waffo',merchantAccountId};
 async function evidence(expected,{signal,ownershipOnly=false}={}){
   const e=await trust.readProductionEvidence(expected,{signal,ownershipOnly});
   if(!matches(scope,e)||e.storeId!==storeId||e.merchantOwnershipConfirmed!==true)return null;
   return {...e,providerWebhookRegistered:e.providerWebhookRegistered===true &&
     e.webhookUrl===scope.origin+'/api/pay/webhook'};
 }
 async function buyerFor(userId){
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([project,storeId,userId])));
   return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 }
 return {
  binding:{...binding,checkoutOrigin:origin,portalOrigin:portal},
  readProductionEvidence:evidence,
  async verifySession(req){
    const v=await readVisitor(req,env);
    return v?{...scope,userId:v.userId,authenticated:true}:null;
  },
  async readCustomer(owner){
    const customerId=await buyerFor(owner.userId);
    const actual=await trust.readCustomer({...owner,customerId});
    if(!matches({...owner,customerId},actual))return null;
    return actual;
  },
  async createCheckout(input){
    const {terms,userId,customerId}=input;
    const proof=await evidence(scope,{signal:AbortSignal.timeout(2000)});
    const now=Date.now(),intro=terms.introductoryCycles===1;
    const product=proof?.catalog?.[terms.planId];
    const plan=getSubscriptionPlan(terms.planId);
    const annual=plan?.interval==='year';
    const couponId=intro?introductoryCoupon(plan,product):null;
    if(!proof || proof.acceptanceReleased!==true || proof.providerWebhookRegistered!==true ||
       proof.productionCheckoutAvailable!==true || !Number.isSafeInteger(proof.checkedAtMs) ||
       now<proof.checkedAtMs||now-proof.checkedAtMs>300000||!product||product.published!==true ||
       product.storeId!==storeId||!/^PROD_[a-zA-Z0-9_-]+$/.test(product.productId)||
       !matches(schedule(terms.planId,intro),terms)||!matches(terms,intro?product.intro:product.standard)||
       (annual&&(product.listAmountCents!==plan.renewalAmountCents||product.couponId!=null||
         product.coupon!=null||product.promotionCode!=null))||
       (intro&&!/^CPN_[a-zA-Z0-9_-]+$/.test(couponId))||customerId!==await buyerFor(userId))return null;
    // Never store the hosted URL, which contains a short-lived buyer token.
    // Reserve a single active intent before calling the provider. Fail closed
    // after an ambiguous response instead of creating another payable link.
    const id=crypto.randomUUID();
    const slot=await db.prepare('INSERT INTO waffo_checkout_intents SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM waffo_checkout_intents WHERE store_id=? AND user_id=? AND expires_ms>?)')
     .bind(id,storeId,userId,customerId,terms.planId,product.productId,Number(intro),now,now+660000,storeId,userId,now).run();
    if(slot.meta?.changes!==1)return null;
    const response=await client.checkout.authenticated.create({
      buyerIdentity:customerId,productId:product.productId,currency:'USD',withTrial:false,
      // Waffo rejects couponId alongside allowPromotionCodes, even when false.
      ...(couponId?{couponId}:{allowPromotionCodes:false}),orderMerchantExternalId:id,expiresInSeconds:600,
      metadata:{project,ref:id,plan:terms.planId},successUrl:scope.origin+'/pricing/?checkout=success'
    });
    const until=Date.parse(response.expiresAt);
    if(response.warnings?.length||!authenticatedCheckoutOrigin(response.checkoutUrl,response.sessionId)||
       (proof.storeSlug && new URL(response.checkoutUrl).pathname!=='/store/'+proof.storeSlug+'/checkout/'+response.sessionId)||
       until<=now||until>now+660000||!Number.isFinite(until))return null;
    return {...input,checkoutId:id,createdAtMs:now,expiresAtMs:until,
      providerSessionId:response.sessionId,url:response.checkoutUrl};
  },
  async createPortal(input){
    if(input.customerId!==await buyerFor(input.userId))return null;
    const result=await client.auth.createCustomerPortalLink({storeId,buyerIdentity:input.customerId});
    const url=new URL(result.portalUrl);
    if(result.warnings?.length||!(Date.parse(result.expiresAt)>Date.now())||
       url.origin!==portal||url.username||url.password||url.search||
       url.pathname!=='/consumer/portal/store/'+storeId||!/^#token=[A-Za-z0-9._~-]+={0,2}$/.test(url.hash))return null;
    return {...input,url:url.href};
  },
  async verifyNotification({headers,rawBody}){
    let event;
    try{
      const signature=headers.get('X-Waffo-Signature');
      if(!signature)return null;
      event=await client.webhooks.verify(decoder.decode(rawBody),signature,{environment:'prod'});
    }catch{return null}
    if(!event||event.mode!=='prod'||event.storeId!==storeId||!event.eventId)return null;
    const d=event.data;
    const kind=({'subscription.payment_succeeded':'paid','subscription.past_due':'failed',
      'subscription.canceled':'expired','refund.succeeded':'refunded'})[event.eventType];
    // A lifecycle notice alone cannot prove receipt of funds.
    // Only the matching, settled payment may grant the billed period.
    if(['subscription.activated','subscription.renewed','subscription.canceling','subscription.uncanceled','subscription.recovered','refund.failed'].includes(event.eventType))
      return {...scope,verified:true,ignored:true};
    if(!kind||!d?.orderMerchantExternalId||!d.orderId||d.currency!=='USD')return null;
    const x=await db.prepare('SELECT * FROM waffo_checkout_intents WHERE id=? AND store_id=?')
       .bind(d.orderMerchantExternalId,storeId).first();
    if(!x||d.merchantProvidedBuyerIdentity!==x.buyer_id||d.orderMetadata?.project!==project||
       d.orderMetadata?.ref!==x.id||d.orderMetadata?.plan!==x.plan_id|| (d.productId&&d.productId!==x.product_id))return null;
    const terms=schedule(x.plan_id,x.introductory===1);
    const at=Date.parse(event.timestamp);
    if(!terms||!Number.isSafeInteger(at))return null;
    const normal={...scope,verified:true,kind,eventId:event.eventType+':'+event.eventId,
      occurredAtMs:at,revision:at,checkoutId:x.id,subscriptionId:d.orderId,
      customerId:x.buyer_id,userId:x.user_id,terms,currency:'USD'};
    if(kind==='refunded')return {...normal,settled:d.refundStatus==='succeeded',chargeId:d.paymentId,
      refundId:event.eventId,refundedCents:cents(d.refundedAmount),originalCents:cents(d.originalChargedAmount)};
    if(kind!=='paid')return normal;
    const paid=cents(d.chargedAmount),tax=cents(d.listPrice?.taxAmount??d.taxAmount);
    if(d.paymentStatus!=='succeeded'||paid===null||tax===null||paid<=tax||
       !Number.isSafeInteger(d.periodNumber)||d.periodNumber<1||d.periodNumber>12001)return null;
    // Check the settled gross total before comparing net cents to the plan.
    if(d.listPrice!=null){
      const {total,listTotal,discountAmount}=d.listPrice;
      if(cents(total)!==paid || cents(d.listPrice.taxAmount)!==tax)return null;
      if(listTotal!=null||discountAmount!=null){
        const list=cents(listTotal),discount=cents(discountAmount);
        if(list===null||discount===null||list-discount!==paid)return null;
        const discounted=terms.introductoryCycles===1 && d.periodNumber===1;
        if(discounted!==(discount>0))return null;
      }
    }
    const cycle=d.periodNumber-1,months=terms.interval==='year'?12:1;
    const key=JSON.stringify(Object.values(scope));
    const first=cycle?await db.prepare("SELECT anchor_ms FROM subscription_events WHERE scope=? AND checkout_id=? AND subscription_id=? AND kind='paid' AND cycle=0")
      .bind(key,x.id,d.orderId).first():null;
    if(cycle&&!first)throw Error('retry_after_initial_charge');
    const anchorMs=cycle?first.anchor_ms:Date.parse(d.paymentTimestamp);
    return {...normal,settled:true,chargeId:d.paymentId,amountCents:paid-tax,cycle,anchorMs,
      startMs:plusMonths(anchorMs,cycle*months),endMs:plusMonths(anchorMs,(cycle+1)*months)};
  }
 };
}
export async function withPancake(env){
 const trust=env.SUBSCRIPTION_ADAPTER;
 if(env.SHIPSITE_ENVIRONMENT!=='production'||!env.DB||
    !env.PAYMENT_PRIVATE_KEY||!env.PAYMENT_MERCHANT_ID)return env;
 if(trust!=null && (!trust.binding || typeof trust.createCheckout==='function'))return env;
 if(!trust && !env.VST_WAFFO_STORE_ID)return env;
 const {WaffoPancake}=await import('@waffo/pancake-ts');
 const text=env.PAYMENT_PRIVATE_KEY.trim().replace(/\\n/g,'\n');
 const privateKey=text.startsWith('-----BEGIN')?text:'-----BEGIN PRIVATE KEY-----\n'+text+'\n-----END PRIVATE KEY-----';
 const client=new WaffoPancake({merchantId:env.PAYMENT_MERCHANT_ID,privateKey,environment:'prod',fetch:providerFetch});
 return {...env,SUBSCRIPTION_ADAPTER:pancakeAdapter(env,client,trust??directProvider(env,client,project))};
}

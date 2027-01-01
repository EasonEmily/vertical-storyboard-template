// Private Worker integration. Only the provider's signed merchant API can
// confirm store ownership, a registered webhook and current product versions.
// Configuration supplies the review targets, never the observed prices.
import {productionCheckoutOrigin as origin} from '../lib/checkout-readiness.mjs';
import {subscriptionPlans,quoteSubscription} from '../lib/subscription-plans.mjs';

const callback=origin+'/api/pay/webhook';
const requiredEvents=['subscription.payment_succeeded','subscription.past_due','subscription.canceled','refund.succeeded'];
const ownershipQuery='query StoreBinding($merchant:String!,$store:String!){'+
 'merchant(id:$merchant){id status storeMerchants{role store{id status}}} '+
 'store(id:$store){id slug website status prodEnabled storeWebhooks{id channel url events testMode}}}';
const ordersQuery='query BuyerOrders($store:String!,$limit:Int!,$offset:Int!){'+
 'subscriptionOrders(storeId:$store,limit:$limit,offset:$offset){id storeId merchantProvidedBuyerIdentity status testMode}}';
const priceFields='billingPeriod metadata prices{currency priceInfo{amount trialAmount}}';
const couponFields='id storeId status discountType percentOff amountOff{currency display} '+
 'duration productIds maxRedemptions timesRedeemed redeemBy';
const nonempty=s=>typeof s==='string' && s.length>0 && s===s.trim();
const discounts=p=>!!p.introductory;
const exact=(value,scope)=>Object.entries(scope).every(([key,v])=>value?.[key]===v);
const clean=result=>result!=null && [result.errors,result.warnings].every(x=>x==null || (Array.isArray(x)&&!x.length));

export async function providerFetch(url,options){
  if(new URL(url).origin!=='https://api.waffo.ai'||options?.method!=='POST')throw Error('invalid_provider_endpoint');
  const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(4000)});
  if(!response.ok || response.redirected)throw Error('provider_unavailable');
  return response;
}
async function read(client,query,variables,signal){
  signal?.throwIfAborted();
  const result=await client.graphql.query({query,variables});
  signal?.throwIfAborted();
  if(!clean(result)||!result.data)throw Error('incomplete_provider_read');
  return result.data;
}

// Install the approved product/version IDs and the real acceptance record
// reference as a server-only binding after review. Never auto-approve a new
// version, an alternative merchant or a different webhook.
function approvedRelease(raw,scope,storeId){
  let r;
  try{r=JSON.parse(raw)}catch{return null}
  if(!exact(r,{...scope,storeId})||!nonempty(r.acceptanceRef)||!nonempty(r.webhookId)||
     !r.plans||Object.keys(r.plans).length!==subscriptionPlans.length)return null;
  const ids=new Set();
  for(const plan of subscriptionPlans){
    const p=r.plans[plan.id];
    if(!/^PROD_[A-Za-z0-9]{22}$/.test(p?.productId)||!nonempty(p.versionId)||ids.has(p.productId))return null;
    ids.add(p.productId);
    if(discounts(plan)){
      if(!/^CPN_[A-Za-z0-9]{22}$/.test(p.couponId)||ids.has(p.couponId))return null;
      ids.add(p.couponId);
    }else if(p.couponId!=null||p.promotionCode!=null)return null;
  }
  return r;
}
function catalogRequest(plans){
  const fields=[],args=[],variables={};
  subscriptionPlans.forEach((p,i)=>{
    const item=plans[p.id];
    variables['p'+i]=item.productId;
    args.push('$p'+i+':String!');
    fields.push('p'+i+':subscriptionProduct(id:$p'+i+'){id storeId status '+priceFields+'}',
      'v'+i+':subscriptionProductVersions(productId:$p'+i+'){id productId isProdVersion '+priceFields+'}');
    if(discounts(p)){
      variables['c'+i]=item.couponId;
      args.push('$c'+i+':String!');
      fields.push('c'+i+':coupon(id:$c'+i+'){'+couponFields+'}');
    }
  });
  return ['query LiveCatalog('+args.join(',')+'){'+fields.join(' ')+'}',variables];
}
function correctPrice(product,plan){
  if(product?.billingPeriod!==(plan.interval==='year'?'yearly':'monthly')||!Array.isArray(product.prices))return false;
  const metadata=typeof product.metadata==='string'?JSON.parse(product.metadata):product.metadata;
  if(metadata!=null && (typeof metadata!=='object'||Array.isArray(metadata)||
      (metadata.trialDays!=null && ![0,'0'].includes(metadata.trialDays))))return false;
  const usd=product.prices.filter(p=>p.currency==='USD');
  const price=usd[0]?.priceInfo;
  const expected=plan.renewalAmountCents;
  return usd.length===1 && price?.trialAmount==null && typeof price?.amount==='string' &&
    /^\d{1,9}(?:\.\d{1,2})?$/.test(price.amount) && Math.round(Number(price.amount)*100)===expected;
}
function liveCoupon(c,item,storeId,plan){
  if(!exact(c,{id:item.couponId,storeId,status:'active',duration:'once'})||
     !Array.isArray(c.productIds)||c.productIds.length!==1||c.productIds[0]!==item.productId||
     (c.redeemBy!==null && !(plan.introductory && Date.parse(c.redeemBy)>Date.now()+660000))||
     !(c.maxRedemptions===null || (Number.isSafeInteger(c.maxRedemptions)&&Number.isSafeInteger(c.timesRedeemed)&&
       c.timesRedeemed>=0&&c.maxRedemptions>c.timesRedeemed)))return null;
  // Only Solo's first USD month may be discounted. GraphQL supplies a list of
  // currency amounts. Normalize one explicit USD value, never infer a rate.
  if(plan.id!=='solo-monthly'||plan.currency!=='USD'||plan.introductory?.cycles!==1)return null;
  const common={id:c.id,storeId,environment:'production',active:true,duration:c.duration,
    productIds:c.productIds,redeemBy:c.redeemBy,discountType:c.discountType};
  if(c.discountType==='percentage'&&c.percentOff===40&&
     (c.amountOff===null||(Array.isArray(c.amountOff)&&!c.amountOff.length)))
    return {...common,percentOff:c.percentOff};
  if(c.discountType!=='fixed_amount'||c.percentOff!==null||
     !Array.isArray(c.amountOff)||c.amountOff.length!==1)return null;
  const entry=c.amountOff[0];
  if(entry?.currency!=='USD'||typeof entry.display!=='string'||!/^2(?:\.0{1,2})?$/.test(entry.display)||
     plan.renewalAmountCents-plan.introductory.amountCents!==200)return null;
  return {...common,percentOff:null,amountOff:{USD:entry.display}};
}
function liveCatalog(data,plans,storeId){
  const catalog={};
  for(const [i,plan] of subscriptionPlans.entries()){
    const item=plans[plan.id],product=data['p'+i],versions=data['v'+i];
    if(!exact(product,{id:item.productId,storeId,status:'active'})||!correctPrice(product,plan)||!Array.isArray(versions))return null;
    const live=versions.filter(v=>v.isProdVersion===true);
    if(live.length!==1||!exact(live[0],{id:item.versionId,productId:item.productId})||!correctPrice(live[0],plan))return null;
    const coupon=discounts(plan)?liveCoupon(data['c'+i],item,storeId,plan):null;
    if(discounts(plan)&&!coupon)return null;
    const terms=intro=>({...quoteSubscription(plan.id,intro),intervalCount:1,quantity:1,trialDays:0,autoRenew:true});
    catalog[plan.id]={storeId,published:true,productId:item.productId,listAmountCents:plan.renewalAmountCents,
      standard:terms(false),intro:plan.introductory?terms(true):null,couponId:coupon?.id,coupon};
  }
  return catalog;
}

export function directProvider(env,client,projectId){
  const storeId=env.VST_WAFFO_STORE_ID,merchantAccountId=env.PAYMENT_MERCHANT_ID;
  if(env.SHIPSITE_ENVIRONMENT!=='production'||!/^STO_[A-Za-z0-9]{22}$/.test(storeId)||
     !/^MER_[A-Za-z0-9]{22}$/.test(merchantAccountId))throw Error('invalid_store_binding');
  const scope={environment:'production',origin,projectId,providerId:'waffo',merchantAccountId};
  const release=approvedRelease(env.VST_WAFFO_RELEASE,scope,storeId);
  return {
    binding:{projectId,providerId:'waffo',merchantAccountId,storeId},
    async readProductionEvidence(expected,{signal,ownershipOnly=false}={}){
      if(!exact(expected,scope))return null;
      const checkedAtMs=Date.now();
      const {merchant,store}=await read(client,ownershipQuery,{merchant:merchantAccountId,store:storeId},signal);
      if(!exact(merchant,{id:merchantAccountId,status:'active'})||!Array.isArray(merchant.storeMerchants)||
         !merchant.storeMerchants.some(m=>m.role==='owner'&&exact(m.store,{id:storeId,status:'active'}))||
         !exact(store,{id:storeId,status:'active',prodEnabled:true})||![origin,origin+'/'].includes(store.website)||
         !nonempty(store.slug)||!/^[a-zA-Z0-9_-]+$/.test(store.slug))return null;
      const hook=Array.isArray(store.storeWebhooks)&&store.storeWebhooks.find(h=>
        exact(h,{testMode:false,channel:'http',url:callback})&&nonempty(h.id)&&(!release||h.id===release.webhookId)&&
        Array.isArray(h.events)&&requiredEvents.every(type=>h.events.includes(type)));
      const facts={...scope,storeId,storeSlug:store.slug,merchantOwnershipConfirmed:true,sharedAccountAvailable:true,
        checkedAtMs,webhookUrl:hook?.url,providerWebhookRegistered:!!hook,productionCheckoutAvailable:false,acceptanceReleased:false};
      if(ownershipOnly||!release||!hook)return facts;
      const data=await read(client,...catalogRequest(release.plans),signal);
      const catalog=liveCatalog(data,release.plans,storeId);
      return catalog?{...facts,catalog,productionCheckoutAvailable:true,acceptanceReleased:true}:facts;
    },
    async readCustomer(owner){
      if(!exact(owner,scope)||!/^[a-f0-9]{64}$/.test(owner.customerId))return null;
      const session=await client.auth.issueSessionToken({storeId,buyerIdentity:owner.customerId,purpose:'portal'});
      if(!clean(session)||!nonempty(session.token)||!(Date.parse(session.expiresAt)>Date.now()))return null;
      const customer=client.customer(session.token,{environment:'prod'});
      const seen=new Set(),limit=50;
      for(let page=0;page<20;page++){
        const {subscriptionOrders:orders}=await read(customer,ordersQuery,{store:storeId,limit,offset:seen.size});
        if(!Array.isArray(orders)||orders.length>limit)return null;
        for(const order of orders){
          if(!exact(order,{storeId,testMode:false,merchantProvidedBuyerIdentity:owner.customerId})||
             !nonempty(order.id)||seen.has(order.id))return null;
          seen.add(order.id);
          if(!['closed','canceled','expired'].includes(order.status))return {...owner,eligibleNewCustomer:false,canSubscribe:false};
        }
        if(!orders.length)return {...owner,eligibleNewCustomer:!seen.size,canSubscribe:true};
      }
      return null;
    }
  };
}

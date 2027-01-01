import { authenticatedCheckoutOrigin, checkoutOrigin as waffoCheckoutOrigin } from './waffo-checkout.mjs';
import { checkoutHandoff } from '../lib/shipsite-checkout.mjs';
import { productionCheckoutOrigin } from '../lib/checkout-readiness.mjs';
import { getSubscriptionPlan, quoteSubscription, subscriptionPlans } from '../lib/subscription-plans.mjs';

const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});
const fail = (error = 'checkout_unavailable', status = 503) => reply({ error }, status);
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 256 &&
  value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
const timestamp = value => Number.isSafeInteger(value) && value > 0 && value < 8640000000000000;
const same = (object, expected) => !!object && typeof object === 'object' && !Array.isArray(object) &&
  Object.entries(expected).every(([key, value]) => Object.hasOwn(object, key) && object[key] === value);
const methods = ['readProductionEvidence', 'verifySession', 'readCustomer', 'createCheckout', 'createPortal', 'verifyNotification'];

// This is a server-only integration boundary, not a payment wire protocol.
// The imported site has no provider client or session verifier in its source.
// A trusted adapter must independently resolve the expected site binding,
// verify the site's session, and read the provider's actual checkout terms.
// It must create only hosted, account-bound sessions, atomically reserving any
// introductory offer and reusing an outstanding session on retries. It must
// verify the original notification bytes and delivery timestamp with the
// real provider protocol BEFORE normalizing to the facts consumed below.
// Revisions are provider-authoritative per-subscription order, not arrival
// order. No adapter, partial adapter or plain configuration can enable sales.
function context(env, adapter, request) {
  if (env?.SHIPSITE_ENVIRONMENT !== 'production' || new URL(request.url).origin !== productionCheckoutOrigin ||
      !env.DB?.prepare || !adapter || !methods.every(name => typeof adapter[name] === 'function')) return null;
  const { projectId, providerId, merchantAccountId, checkoutOrigin, portalOrigin } = adapter.binding ?? {};
  if (![projectId, providerId, merchantAccountId].every(id)) return null;
  for (const origin of [checkoutOrigin, portalOrigin]) {
    if (typeof origin !== 'string') return null;
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin || url.origin === productionCheckoutOrigin) return null;
  }
  const scope = Object.freeze({ environment: 'production', origin: productionCheckoutOrigin, projectId, providerId, merchantAccountId });
  return { adapter, db: env.DB, scope, key: JSON.stringify(Object.values(scope)), checkoutOrigin, portalOrigin };
}

// Existing customers still need cancellation and notification processing if
// new sales are paused. Require fresh independent ownership evidence for
// those operations, without treating a sales pause as a loss of paid access.
async function ownership(ctx) {
  const signal = AbortSignal.timeout(2000);
  const evidence = await Promise.race([
    ctx.adapter.readProductionEvidence(ctx.scope, { signal, ownershipOnly: true }),
    new Promise(resolve => signal.addEventListener('abort', () => resolve(null), { once: true })),
  ]);
  const age = Date.now() - evidence?.checkedAtMs;
  return same(evidence, ctx.scope) && evidence.merchantOwnershipConfirmed === true &&
    Number.isSafeInteger(evidence.checkedAtMs) && age >= 0 && age <= 300000;
}

async function account(ctx, request) {
  const session = await ctx.adapter.verifySession(request, ctx.scope);
  if (!same(session, { projectId: ctx.scope.projectId, origin: ctx.scope.origin }) ||
      session.authenticated !== true || !id(session.userId)) return null;
  return session.userId;
}

function hostedRedirect(destination, origin) {
  if (typeof destination !== 'string') return fail();
  const url = new URL(destination);
  if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password) return fail();
  return new Response(null, { status: 303, headers: {
    Location: url.href, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer',
  } });
}

function terms(planId, eligible) {
  const quote = quoteSubscription(planId, eligible);
  return quote && Object.freeze({ ...quote, intervalCount: 1, quantity: 1, trialDays: 0, autoRenew: true });
}

// Clamp month-end anchors without allowing the February clamp to change the
// original billing day on later renewals. Provider timestamps are UTC ms.
function boundary(anchor, months) {
  const date = new Date(anchor);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, end.getUTCDate()));
  return date.getTime();
}

function monthlyBucket(anchor, now) {
  const start = new Date(anchor), current = new Date(now);
  const months = (current.getUTCFullYear() - start.getUTCFullYear()) * 12 + current.getUTCMonth() - start.getUTCMonth();
  const candidate = boundary(anchor, months);
  return candidate > now ? boundary(anchor, months - 1) : candidate;
}

async function activePeriod(ctx, userId, now) {
  return ctx.db.prepare(`SELECT * FROM subscription_paid_periods
    WHERE scope = ? AND user_id = ? AND start_ms <= ? AND end_ms > ?
    ORDER BY start_ms DESC, end_ms DESC, checkout_id LIMIT 1`)
    .bind(ctx.key, userId, now, now).first();
}

async function managementBinding(ctx, userId) {
  return ctx.db.prepare(`SELECT c.customer_id, e.subscription_id, e.kind
    FROM subscription_checkouts c JOIN subscription_events e
      ON e.scope = c.scope AND e.checkout_id = c.checkout_id
    WHERE c.scope = ? AND c.user_id = ?
    ORDER BY c.created_ms DESC, e.revision DESC LIMIT 1`).bind(ctx.key, userId).first();
}

async function entitlement(ctx, userId) {
  const now = Date.now();
  const active = await activePeriod(ctx, userId, now);
  const management = await managementBinding(ctx, userId);
  const plan = getSubscriptionPlan(active?.plan_id);
  const base = { signedIn: true, subscription: !!management && management.kind !== 'expired',
    state: management?.kind ?? 'none' };
  if (!plan) return { ...base, plan: 'free', limits: null, paidUntilMs: null };
  const bucket = monthlyBucket(active.anchor_ms, now);
  const used = await ctx.db.prepare(`SELECT
    COUNT(CASE WHEN kind = 'use' AND bucket_ms = ? THEN 1 END) AS usesPerMonth,
    COUNT(CASE WHEN kind = 'copy' AND bucket_ms = ? THEN 1 END) AS copiesPerMonth,
    COUNT(CASE WHEN kind = 'save' THEN 1 END) AS savedProjects
    FROM subscription_usage WHERE scope = ? AND user_id = ?`).bind(bucket, bucket, ctx.key, userId).first();
  return { ...base, plan: plan.tier, planId: plan.id, limits: plan.limits, used,
    paidUntilMs: active.end_ms, allowanceStartMs: bucket };
}

async function customerFor(ctx, userId) {
  const customer = await ctx.adapter.readCustomer({ ...ctx.scope, userId });
  if (!same(customer, { ...ctx.scope, userId }) || !id(customer.customerId) ||
      typeof customer.eligibleNewCustomer !== 'boolean' || typeof customer.canSubscribe !== 'boolean') return null;
  const bound = await ctx.db.prepare(`SELECT user_id, customer_id FROM subscription_customers
    WHERE scope = ? AND (user_id = ? OR customer_id = ?) LIMIT 1`)
    .bind(ctx.key, userId, customer.customerId).first();
  if (bound && (bound.user_id !== userId || bound.customer_id !== customer.customerId)) return null;
  const history = await ctx.db.prepare(`SELECT 1 AS paid FROM subscription_checkouts c
    JOIN subscription_events e ON c.scope = e.scope AND c.checkout_id = e.checkout_id
    WHERE c.scope = ? AND c.user_id = ? AND e.kind = 'paid' LIMIT 1`).bind(ctx.key, userId).first();
  return { customerId: customer.customerId, eligible: customer.eligibleNewCustomer && !history,
    canSubscribe: customer.canSubscribe && !(await activePeriod(ctx, userId, Date.now())) };
}

async function checkout(ctx, userId, url) {
  const query = url.searchParams;
  if (query.getAll('plan').length !== 1 || [...query.keys()].some(key => key !== 'plan' && key !== 'offer') ||
      query.getAll('offer').length > 1) return fail('invalid_plan', 400);
  const plan = getSubscriptionPlan(query.get('plan'));
  const offer = query.get('offer');
  if (!plan || (offer !== null && offer !== plan.id && !(plan.introductory && offer === `${plan.id}-intro`))) {
    return fail('invalid_plan', 400);
  }
  const customer = await customerFor(ctx, userId);
  if (!customer) return fail();
  if (!customer.canSubscribe) return fail('subscription_exists', 409);
  if (offer === `${plan.id}-intro` && !customer.eligible) return fail('offer_ineligible', 409);
  const expected = terms(plan.id, customer.eligible);
  const owner = { ...ctx.scope, userId, customerId: customer.customerId };
  // A database constraint pins a provider customer to exactly one site user.
  await ctx.db.prepare(`INSERT INTO subscription_customers(scope, user_id, customer_id)
    VALUES (?, ?, ?) ON CONFLICT DO NOTHING`).bind(ctx.key, userId, customer.customerId).run();
  const binding = await ctx.db.prepare(`SELECT 1 AS present FROM subscription_customers
    WHERE scope = ? AND user_id = ? AND customer_id = ?`).bind(ctx.key, userId, customer.customerId).first();
  if (!binding) return fail();
  const hosted = await ctx.adapter.createCheckout({ ...owner, terms: expected });
  const now = Date.now();
  if (!same(hosted, owner) || !id(hosted.checkoutId) || !same(hosted.terms, expected) ||
      !timestamp(hosted.createdAtMs) || !timestamp(hosted.expiresAtMs) || hosted.createdAtMs > now ||
      hosted.expiresAtMs <= now || hosted.expiresAtMs <= hosted.createdAtMs) return fail();
  let expectedOrigin = ctx.checkoutOrigin;
  if (ctx.scope.providerId === 'waffo' && expectedOrigin === waffoCheckoutOrigin) {
    expectedOrigin = authenticatedCheckoutOrigin(hosted.url, hosted.providerSessionId);
    if (!expectedOrigin) return fail();
  }
  const redirect = hostedRedirect(hosted.url, expectedOrigin);
  if (redirect.status !== 303) return redirect;
  const intro = expected.introductoryCycles === 1 ? 1 : 0;
  // A second connection cannot replace a checkout's owner or reserve a
  // competing live session. Only an identical provider retry may reuse it.
  await ctx.db.prepare(`INSERT INTO subscription_checkouts
    (scope, checkout_id, user_id, customer_id, plan_id, introductory, created_ms, expires_ms)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM subscription_checkouts c WHERE c.scope = ? AND c.user_id = ?
      AND c.checkout_id <> ? AND c.expires_ms > ?)
    AND NOT EXISTS (SELECT 1 FROM subscription_paid_periods p WHERE p.scope = ? AND p.user_id = ?
      AND p.start_ms <= ? AND p.end_ms > ?)
    AND (? = 0 OR NOT EXISTS (SELECT 1 FROM subscription_checkouts c JOIN subscription_events e
      ON c.scope = e.scope AND c.checkout_id = e.checkout_id
      WHERE c.scope = ? AND c.user_id = ? AND e.kind = 'paid'))
    ON CONFLICT DO NOTHING`).bind(ctx.key, hosted.checkoutId, userId, customer.customerId, plan.id, intro,
      hosted.createdAtMs, hosted.expiresAtMs, ctx.key, userId, hosted.checkoutId, now,
      ctx.key, userId, now, now, intro, ctx.key, userId).run();
  const recorded = await ctx.db.prepare(`SELECT 1 AS present FROM subscription_checkouts c
    WHERE c.scope = ? AND c.checkout_id = ? AND c.user_id = ? AND c.customer_id = ?
      AND c.plan_id = ? AND c.introductory = ? AND c.created_ms = ? AND c.expires_ms = ?
      AND NOT EXISTS (SELECT 1 FROM subscription_events e WHERE e.scope = c.scope AND e.checkout_id = c.checkout_id
        AND e.kind IN ('paid', 'canceled', 'expired'))`).bind(ctx.key, hosted.checkoutId, userId,
      customer.customerId, plan.id, intro, hosted.createdAtMs, hosted.expiresAtMs).first();
  return recorded ? redirect : fail('checkout_conflict', 409);
}

async function portal(ctx, userId) {
  const bound = await managementBinding(ctx, userId);
  if (!bound || bound.kind === 'expired') return fail('subscription_missing', 404);
  const owner = { ...ctx.scope, userId, customerId: bound.customer_id, subscriptionId: bound.subscription_id };
  const session = await ctx.adapter.createPortal(owner);
  if (!same(session, owner)) return fail();
  return hostedRedirect(session.url, ctx.portalOrigin);
}

function validPayment(event, checkout, expected) {
  if (event.settled !== true || !id(event.chargeId) || !Number.isSafeInteger(event.cycle) ||
      event.cycle < 0 || event.cycle > 12000 || !timestamp(event.anchorMs) ||
      event.anchorMs < checkout.created_ms || event.anchorMs > checkout.expires_ms ||
      !timestamp(event.startMs) || !timestamp(event.endMs) || event.occurredAtMs < event.anchorMs) return false;
  const months = expected.interval === 'year' ? 12 : 1;
  return event.amountCents === (event.cycle === 0 ? expected.initialAmountCents : expected.renewalAmountCents) &&
    event.currency === expected.currency && event.startMs === boundary(event.anchorMs, months * event.cycle) &&
    event.endMs === boundary(event.anchorMs, months * (event.cycle + 1));
}

async function rawNotification(request) {
  const max = 1048576;
  if (!request.body || Number(request.headers.get('Content-Length')) > max) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  if (!size) return null;
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function notification(ctx, request) {
  const rawBody = await rawNotification(request);
  if (!rawBody) return fail('invalid_notification', 400);
  // The adapter must return null on authentication failure. Never parse the
  // caller's JSON here or infer the provider from a request header.
  const event = await ctx.adapter.verifyNotification({ scope: ctx.scope, headers: request.headers, rawBody });
  if (!event || event.verified !== true) return fail('invalid_signature', 401);
  if (event.ignored === true && same(event,ctx.scope)) return reply({received:true,ignored:true});
  if (!same(event, ctx.scope) || ![event.eventId, event.checkoutId, event.subscriptionId,
      event.customerId, event.userId].every(id) || !Number.isSafeInteger(event.revision) || event.revision < 0 ||
      !timestamp(event.occurredAtMs) || event.occurredAtMs > Date.now() ||
      !['paid', 'failed', 'canceled', 'expired','refunded'].includes(event.kind)) return fail('invalid_notification', 400);
  const checkout = await ctx.db.prepare(`SELECT * FROM subscription_checkouts
    WHERE scope = ? AND checkout_id = ? AND user_id = ? AND customer_id = ?`)
    .bind(ctx.key, event.checkoutId, event.userId, event.customerId).first();
  if (!checkout || event.occurredAtMs < checkout.created_ms) return fail('unbound_notification', 409);
  const expected = terms(checkout.plan_id, checkout.introductory === 1);
  const paid = event.kind === 'paid';
  if (!expected || !same(event.terms, expected) || (paid && !validPayment(event, checkout, expected))) {
    return fail('payment_mismatch', 422);
  }
  if (event.kind === 'refunded') {
    // The provider reports refunds gross of tax. Revoke just that payment's
    // period once its entire original charge has been returned.
    if (!id(event.refundId) || !id(event.chargeId) || event.currency !== 'USD' || event.settled !== true ||
        !Number.isSafeInteger(event.refundedCents) || !Number.isSafeInteger(event.originalCents) ||
        event.refundedCents < 1 || event.refundedCents > event.originalCents) return fail('refund_mismatch',422);
    const saved=await ctx.db.prepare(`INSERT INTO subscription_refunds
      (scope,refund_id,event_id,subscription_id,checkout_id,charge_id,refunded_cents,original_cents,occurred_ms)
      SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM subscription_events
        WHERE scope=? AND checkout_id=? AND subscription_id=? AND charge_id=? AND kind='paid' AND amount_cents<=?)
      AND NOT EXISTS (SELECT 1 FROM subscription_refunds WHERE scope=? AND charge_id=? AND original_cents<>?)
      AND COALESCE((SELECT SUM(refunded_cents) FROM subscription_refunds WHERE scope=? AND charge_id=?),0)<=?
      ON CONFLICT DO NOTHING`).bind(ctx.key,event.refundId,event.eventId,event.subscriptionId,event.checkoutId,
        event.chargeId,event.refundedCents,event.originalCents,event.occurredAtMs,
        ctx.key,event.checkoutId,event.subscriptionId,event.chargeId,event.originalCents,
        ctx.key,event.chargeId,event.originalCents,ctx.key,event.chargeId,event.originalCents-event.refundedCents).run();
    if (saved.meta?.changes===1) return reply({received:true});
    const duplicate=await ctx.db.prepare(`SELECT 1 AS present FROM subscription_refunds WHERE
      scope=? AND refund_id=? AND subscription_id=? AND checkout_id=? AND charge_id=? AND refunded_cents=? AND original_cents=?`)
      .bind(ctx.key,event.refundId,event.subscriptionId,event.checkoutId,event.chargeId,event.refundedCents,event.originalCents).first();
    return duplicate?reply({received:true,duplicate:true}):fail('refund_unmatched',409);
  }
  const charge = paid ? event.chargeId : null;
  // All conflict checks and the durable receipt are a single SQLite write.
  // The view is the entitlement, so there is no second grant to replay or
  // counter to reset if the provider retries after a lost acknowledgement.
  const result = await ctx.db.prepare(`INSERT INTO subscription_events
    (scope, event_id, checkout_id, subscription_id, revision, occurred_ms, kind,
     charge_id, cycle, anchor_ms, start_ms, end_ms, amount_cents)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (SELECT 1 FROM subscription_events e WHERE e.scope = ? AND
      ((e.checkout_id = ? AND e.subscription_id <> ?) OR (e.subscription_id = ? AND e.checkout_id <> ?)))
    AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM subscription_events e WHERE e.scope = ?
      AND e.subscription_id = ? AND e.kind = 'paid' AND e.anchor_ms <> ?))
    AND (? = 0 OR NOT EXISTS (SELECT 1 FROM subscription_events e JOIN subscription_checkouts c
      ON e.scope = c.scope AND e.checkout_id = c.checkout_id
      WHERE c.scope = ? AND c.user_id = ? AND e.kind = 'paid' AND e.checkout_id <> ?))
    ON CONFLICT DO NOTHING`).bind(ctx.key, event.eventId, event.checkoutId, event.subscriptionId,
      event.revision, event.occurredAtMs, event.kind, charge, paid ? event.cycle : null,
      paid ? event.anchorMs : null, paid ? event.startMs : null, paid ? event.endMs : null,
      paid ? event.amountCents : null, ctx.key, event.checkoutId, event.subscriptionId,
      event.subscriptionId, event.checkoutId, charge, ctx.key, event.subscriptionId,
      paid ? event.anchorMs : null, paid && checkout.introductory === 1 && event.cycle === 0 ? 1 : 0,
      ctx.key, event.userId, event.checkoutId).run();
  if (result.meta?.changes === 1) return reply({ received: true });
  const prior = await ctx.db.prepare(`SELECT * FROM subscription_events WHERE scope = ? AND
    (event_id = ? OR (charge_id IS NOT NULL AND charge_id = ?)) LIMIT 1`).bind(ctx.key, event.eventId, charge).first();
  if (prior && prior.checkout_id === event.checkoutId && prior.subscription_id === event.subscriptionId &&
      prior.kind === event.kind && prior.charge_id === charge &&
      (!paid ? prior.revision === event.revision : prior.cycle === event.cycle && prior.anchor_ms === event.anchorMs)) {
    return reply({ received: true, duplicate: true });
  }
  return fail('notification_conflict', 409);
}

// Only a trusted paid operation handler may supply this command, with a stable
// server execution/project key and the actual board size. No public endpoint
// accepts usage counters, a user ID or an operation to execute. A false result
// must never start another execution (including a replay of an existing key).
export async function recordSubscriptionUse(request, env, { kind, operationId, frames } = {}) {
  try {
    const ctx = context(env, env.SUBSCRIPTION_ADAPTER, request);
    if (!ctx || !id(operationId) || !['use', 'copy', 'save'].includes(kind) ||
        !Number.isSafeInteger(frames) || frames < 1 || !(await ownership(ctx))) return false;
    const userId = await account(ctx, request);
    if (!userId) return false;
    const now = Date.now();
    const period = await activePeriod(ctx, userId, now);
    const plan = getSubscriptionPlan(period?.plan_id);
    if (!plan || frames > plan.limits.framesPerBoard) return false;
    const bucket = kind === 'save' ? 0 : monthlyBucket(period.anchor_ms, now);
    const limit = plan.limits[{ use: 'usesPerMonth', copy: 'copiesPerMonth', save: 'savedProjects' }[kind]];
    const result = await ctx.db.prepare(`INSERT INTO subscription_usage
      (scope, user_id, kind, operation_id, bucket_ms, recorded_ms)
      SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM subscription_paid_periods
        WHERE scope = ? AND user_id = ? AND event_id = ? AND start_ms <= ? AND end_ms > ?)
      AND (SELECT COUNT(*) FROM subscription_usage WHERE scope = ? AND user_id = ?
        AND kind = ? AND bucket_ms = ?) < ? ON CONFLICT DO NOTHING`)
      .bind(ctx.key, userId, kind, operationId, bucket, now, ctx.key, userId, period.event_id,
        now, now, ctx.key, userId, kind, bucket, limit).run();
    return result.meta?.changes === 1;
  } catch { return false; }
}

// Call only after the authenticated project's deletion has succeeded.
export async function releaseSavedProject(request, env, projectKey) {
  try {
    const ctx = context(env, env.SUBSCRIPTION_ADAPTER, request);
    if (!ctx || !id(projectKey) || !(await ownership(ctx))) return false;
    const userId = await account(ctx, request);
    if (!userId) return false;
    const result = await ctx.db.prepare(`DELETE FROM subscription_usage
      WHERE scope = ? AND user_id = ? AND kind = 'save' AND operation_id = ?`)
      .bind(ctx.key, userId, projectKey).run();
    return result.meta?.changes === 1;
  } catch { return false; }
}

async function editor(ctx,request,userId) {
  const period=await activePeriod(ctx,userId,Date.now());
  const plan=getSubscriptionPlan(period?.plan_id);
  if(!plan) return fail('subscription_required',403);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([ctx.key,userId])));
  const library=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  if(request.method==='GET')return reply({library,plan:plan.tier});
  if(request.headers.get('Origin')!==ctx.scope.origin || request.headers.get('X-Requested-With')!=='fetch' ||
    request.headers.get('Content-Type')!=='application/json') return fail('forbidden',403);
  const length=Number(request.headers.get('Content-Length'));
  if(!Number.isSafeInteger(length)||length<1||length>1024)return fail('size',413);
  const op=await request.json().catch(()=>null);
  const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
  if(!op || op.library!==library || !uuid(op.id))return fail('invalid_item',400);
  const {kind,key}=op;
  const db=ctx.db, now=Date.now(), who=[ctx.key,userId];
  const active=`EXISTS(SELECT 1 FROM subscription_paid_periods WHERE scope=? AND user_id=? AND event_id=? AND start_ms<=? AND end_ms>?)`;
  const check=[...who,period.event_id,now,now];
  const bucket=monthlyBucket(period.anchor_ms,now);
  let result;
  if(['folder','preset'].includes(kind)){
    if(plan.tier!=='pro')return fail('pro_required',403);
    result=op.remove===true
      ?await db.prepare('DELETE FROM editor_tools WHERE scope=? AND user_id=? AND kind=? AND item_id=?').bind(...who,kind,op.id).run()
      :await db.prepare(`INSERT INTO editor_tools SELECT ?,?,?,? WHERE ${active}
        AND (SELECT COUNT(*) FROM editor_tools WHERE scope=? AND user_id=? AND kind=?)<? ON CONFLICT DO NOTHING`)
        .bind(...who,kind,op.id,...check,...who,kind,kind==='folder'?20:12).run();
  }else if(kind==='save' && op.remove===true){
    result=await db.prepare("DELETE FROM subscription_usage WHERE scope=? AND user_id=? AND kind='save' AND operation_id=?")
      .bind(...who,op.id).run();
  }else if(kind==='save'||kind==='copy'){
    if(kind==='copy'&&!uuid(key))return fail('invalid_source',400);
    // One statement reserves the new project and its copy allowance together.
    const copy=kind==='copy';
    const count="SELECT COUNT(*) FROM subscription_usage WHERE scope=? AND user_id=? AND kind=? AND bucket_ms=?";
    const source="SELECT 1 FROM subscription_usage WHERE scope=? AND user_id=? AND kind='save' AND operation_id=?";
    result=await db.prepare(`WITH slots(k,b) AS (SELECT 'save',0 UNION ALL SELECT 'copy',? WHERE ?=1)
      INSERT INTO subscription_usage SELECT ?,?,k,?,b,? FROM slots
      WHERE ${active} AND (${count})<? AND (?=0 OR (EXISTS(${source}) AND (${count})<?))
      AND NOT EXISTS (SELECT 1 FROM subscription_usage WHERE scope=? AND user_id=? AND operation_id=?)`)
      .bind(bucket,Number(copy),...who,op.id,now,...check,...who,'save',0,plan.limits.savedProjects,
        Number(copy),...who,copy?key:'',...who,'copy',bucket,plan.limits.copiesPerMonth,...who,op.id).run();
    if(result.meta?.changes===(copy?2:1))return reply({ok:true});
    return fail('project_or_copy_limit',409);
  }else if(kind==='export'&&uuid(key)){
    result=await db.prepare(`INSERT INTO subscription_usage SELECT ?,?,'use',?,?,? WHERE ${active}
      AND EXISTS (SELECT 1 FROM subscription_usage WHERE scope=? AND user_id=? AND kind='save' AND operation_id=?)
      AND (SELECT COUNT(*) FROM subscription_usage WHERE scope=? AND user_id=? AND kind='use' AND bucket_ms=?)<?
      ON CONFLICT DO NOTHING`).bind(...who,op.id,bucket,now,...check,...who,key,...who,bucket,plan.limits.usesPerMonth).run();
  }else return fail('invalid_operation',400);
  return result.meta?.changes===1 ? reply({ok:true}) : fail('limit_or_missing_item',409);
}

async function dispatch(request, env, ctx) {
  const url = new URL(request.url);
  const route = /^\/api\/pay\/(status|checkout|portal|entitlements|webhook|editor)\/?$/.exec(url.pathname)?.[1];
  if (!route) return fail('not_found', 404);
  if (!(route==='editor' && request.method==='POST') && request.method !== (route === 'webhook' ? 'POST' : 'GET')) return fail('method', 405);
  if (route !== 'checkout' && url.search) return fail('invalid_parameters', 400);
  if (!['status', 'checkout'].includes(route) && !(await ownership(ctx))) return fail();
  if (route === 'webhook') return notification(ctx, request);
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if ((origin && origin !== ctx.scope.origin) || (site && !['same-origin', 'none'].includes(site))) {
    return fail('forbidden', 403);
  }
  const userId = await account(ctx, request);
  if (route === 'status') {
    const customer = userId ? await customerFor(ctx, userId) : null;
    if (userId && !customer) return fail();
    return reply({ purchasable: customer?.canSubscribe ?? true, signedIn: !!userId,
      plans: subscriptionPlans.map(plan => terms(plan.id, customer?.eligible === true)) });
  }
  if (!userId) return fail('login_required', 401);
  if (route === 'editor') return editor(ctx,request,userId);
  if (route === 'checkout') return checkout(ctx, userId, url);
  if (route === 'portal') return portal(ctx, userId);
  return reply(await entitlement(ctx, userId));
}

export function createSubscriptionHandler({ publicSalesAllowed = false } = {}) {
  const guarded = checkoutHandoff(dispatch, {
    getServerOptions(env) {
      const adapter = env.SUBSCRIPTION_ADAPTER;
      return { publicSalesAllowed: publicSalesAllowed === true, binding: adapter.binding,
        readProductionEvidence: (scope, options) => adapter.readProductionEvidence(scope, options) };
    },
  });
  return async function subscriptions(request, env) {
    try {
      const ctx = context(env, env?.SUBSCRIPTION_ADAPTER, request);
      if (!ctx) return fail();
      return await guarded(request, env, ctx);
    } catch { return fail(); }
  };
}

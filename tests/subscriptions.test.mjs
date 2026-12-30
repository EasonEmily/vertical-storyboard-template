import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { billingTerms, subscriptionPlans } from '../lib/subscription-plans.mjs';
import worker from '../worker.mjs';
import { createSubscriptionHandler, recordSubscriptionUse, releaseSavedProject } from '../backend/subscriptions.mjs';
import { productionCheckoutOrigin as origin } from '../lib/checkout-readiness.mjs';

const migration = readFileSync(new URL('../migrations/0002_subscriptions.sql', import.meta.url), 'utf8');
const initial = Date.UTC(2028, 0, 31, 12);
const feb = Date.UTC(2028, 1, 29, 12);
const mar = Date.UTC(2028, 2, 31, 12);
const scope = { environment: 'production', origin, projectId: 'test-project', providerId: 'test-provider', merchantAccountId: 'test-merchant' };
const mockOrigin = 'https://billing.invalid';
const signature = bytes => createHmac('sha256', 'offline-fixture-only').update(bytes).digest('hex');

// The only database is a fresh local SQLite database. This tiny facade exposes
// the D1 methods exercised by the worker, preserving real SQL constraints.
function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync(new URL('../migrations/0001_inbox.sql', import.meta.url), 'utf8'));
  sqlite.exec(migration);
  sqlite.exec(migration);
  sqlite.exec(readFileSync(new URL('../migrations/0003_verified_billing.sql', import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    return { bind(...values) { return {
      async first() { return statement.get(...values) ?? null; },
      async run() { return { success: true, meta: { changes: statement.run(...values).changes } }; },
    }; } };
  } };
  return { DB, sqlite };
}

function fixture(t) {
  const { DB, sqlite } = database(t);
  const clock = { now: initial };
  t.mock.method(Date, 'now', () => clock.now);
  const network = t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline tests must not use fetch'); });
  t.after(() => assert.equal(network.mock.callCount(), 0));
  const calls = { checkouts: [], portals: [] };
  const evidence = { ...scope, merchantOwnershipConfirmed: true, productionCheckoutAvailable: true,
    providerWebhookRegistered: true, acceptanceReleased: true, sharedAccountAvailable: true,
    productionPortalAvailable: true, checkoutOrigin: mockOrigin, portalOrigin: mockOrigin,
    webhookUrl: `${origin}/api/pay/webhook`, catalog: subscriptionPlans.flatMap(plan => plan.introductory
      ? [billingTerms(plan.id, true), billingTerms(plan.id, false)] : [billingTerms(plan.id, false)]) };
  const release = { ...scope, versionId: 'offline-version', loginVerified: true, acceptanceReleased: true,
    dependenciesApproved: true, migrationVerified: true, editorVerified: true, lifecycleVerified: true, freePathsVerified: true };
  const events = new Map();
  const authority = { binding: { ...scope, checkoutOrigin: mockOrigin, portalOrigin: mockOrigin },
    async readReleaseEvidence() { return { ...release, checkedAtMs: clock.now }; },
    async readEvent(_scope, eventId) { return events.get(eventId); } };
  const adapter = {
    binding: { ...scope, checkoutOrigin: mockOrigin, portalOrigin: mockOrigin },
    async readProductionEvidence() { return { checkedAtMs: clock.now, ...evidence }; },
    async readCustomer(owner) { return { ...owner, customerId: `customer-${owner.userId}`, eligibleNewCustomer: true, canSubscribe: true }; },
    async createCheckout(input) {
      calls.checkouts.push(input);
      return { ...input, checkoutId: `checkout-${input.userId}`, createdAtMs: initial,
        expiresAtMs: initial + 3600000, url: `${mockOrigin}/checkout/${input.userId}` };
    },
    async createPortal(input) { calls.portals.push(input); return { ...input, url: `${mockOrigin}/portal/${input.userId}` }; },
    // A test-only signature format, deliberately not a real provider protocol.
    async verifyNotification({ headers, rawBody }) {
      const supplied = Buffer.from(headers.get('x-test-signature') ?? '', 'hex');
      const expected = Buffer.from(signature(rawBody), 'hex');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
      return { deliveryMs: clock.now, ...JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(rawBody)), verified: true };
    },
  };
  const env = { SHIPSITE_ENVIRONMENT: 'production', NEXT_PUBLIC_SITE_URL: origin, DB, SUBSCRIPTION_ADAPTER: adapter,
    GOOGLE_CLIENT_ID: 'offline.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'offline-only', CF_VERSION_METADATA: { id: 'offline-version' } };
  const tokens = { alice: 'a'.repeat(43), bob: 'b'.repeat(43) };
  for (const [user, token] of Object.entries(tokens)) {
    sqlite.prepare('INSERT INTO vst_sessions(site_key,token_hash,user_id,email,issued_ms,expires_ms) VALUES (?,?,?,?,?,?)')
      .run(JSON.stringify(['production', origin, env.GOOGLE_CLIENT_ID]), createHash('sha256').update(token).digest('base64url'),
        user, `${user}@example.invalid`, initial, Date.UTC(2030, 0, 1));
  }
  const handler = createSubscriptionHandler({ publicSalesAllowed: true, authority });
  const request = (route, user = 'alice', headers = {}) => new Request(`${origin}/api/pay/${route}`, {
    headers: { ...(user ? { cookie: `__Host-vst-session=${tokens[user]}` } : {}), ...headers },
  });
  const get = (route, user, headers) => handler(request(route, user, headers), env);
  const buy = (plan = 'solo-monthly', user = 'alice') => get(`checkout?plan=${plan}`, user);
  const access = async (user = 'alice') => {
    const response = await get('entitlements', user);
    assert.equal(response.status, 200);
    return response.json();
  };
  const event = (changes = {}) => ({ ...scope, eventId: 'event-1', revision: 1, occurredAtMs: initial,
    userId: 'alice', customerId: 'customer-alice', checkoutId: 'checkout-alice', subscriptionId: 'subscription-alice',
    kind: 'paid', settled: true, chargeId: 'charge-1', cycle: 0, anchorMs: initial, startMs: initial, endMs: feb,
    amountCents: 300, currency: 'USD', terms: calls.checkouts.at(-1)?.terms, ...changes });
  const notify = (data, alter = false) => {
    events.set(data.eventId, data);
    const raw = JSON.stringify(data, null, 2);
    return handler(new Request(`${origin}/api/pay/webhook`, { method: 'POST',
      headers: { 'x-test-signature': signature(raw) }, body: alter ? raw + ' ' : raw }), env);
  };
  const spend = (kind, operationId, frames = 6, user = 'alice') => recordSubscriptionUse(request('entitlements', user), env,
    { kind, operationId, frames }, authority);
  return { env, handler, adapter, authority, release, evidence, clock, sqlite, calls, request, get, buy, access, event, notify, spend };
}

test('independent release, exact catalog, callback, portal and version evidence are mandatory', async t => {
  const f = fixture(t);
  for (const name of ['loginVerified','acceptanceReleased','dependenciesApproved','migrationVerified','editorVerified','lifecycleVerified','freePathsVerified']) {
    f.release[name] = false;
    assert.equal((await f.buy()).status, 503);
    f.release[name] = true;
  }
  for (const [key, value] of Object.entries({ productionPortalAvailable: false, sharedAccountAvailable: false,
    webhookUrl: 'https://other.invalid/api/pay/webhook', portalOrigin: 'https://other.invalid', catalog: [] })) {
    const saved = f.evidence[key];
    f.evidence[key] = value;
    assert.equal((await f.buy()).status, 503);
    f.evidence[key] = saved;
  }
  f.release.versionId = 'old';
  assert.equal((await f.buy()).status, 503);
  f.release.versionId = 'offline-version';
  f.adapter.readProductionEvidence = async () => { throw new Error('offline'); };
  assert.equal((await f.buy()).status, 503);
  assert.equal(f.calls.checkouts.length, 0);
});

test('refund tombstones prevent out-of-order regrant and duplicate refund spending', async t => {
  const f = fixture(t);
  await f.buy();
  const refund = f.event({ eventId: 'refund', kind: 'refunded', revision: 2 });
  assert.equal((await f.notify(refund)).status, 200);
  assert.equal((await f.notify(f.event())).status, 200);
  assert.equal((await f.access()).plan, 'free');
  assert.equal(await f.spend('save', 'revoked'), false);
  assert.equal((await (await f.notify(refund)).json()).duplicate, true);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM subscription_refunds').get().n, 1);
});

test('refund after settlement revokes access; malformed refund and stale delivery do not', async t => {
  const f = fixture(t);
  await f.buy();
  await f.notify(f.event());
  const refund = f.event({ eventId: 'refund', kind: 'refunded', revision: 2 });
  assert.equal((await f.notify({ ...refund, amountCents: 1 })).status, 422);
  assert.equal((await f.notify({ ...refund, deliveryMs: initial - 300001 })).status, 409);
  assert.equal((await f.access()).plan, 'solo');
  assert.equal((await f.notify(refund)).status, 200);
  assert.equal((await f.access()).plan, 'free');
  assert.equal(await f.spend('copy', 'revoked'), false);
});

test('signed envelope must match an independently read provider event', async t => {
  const f = fixture(t);
  await f.buy();
  f.authority.readEvent = async () => f.event({ customerId: 'other' });
  assert.equal((await f.notify(f.event())).status, 409);
  assert.equal((await f.access()).plan, 'free');
  f.authority.readEvent = async () => { throw new Error('offline'); };
  assert.equal((await f.notify(f.event())).status, 503);
  assert.equal(f.sqlite.prepare('SELECT count(*) AS n FROM subscription_events').get().n, 0);
});

test('worker stays closed without trusted services and respects the real site sales policy', async t => {
  const f = fixture(t);
  for (const route of ['status', 'checkout?plan=solo-monthly', 'portal', 'entitlements']) {
    assert.equal((await worker.fetch(f.request(route), { SHIPSITE_ENVIRONMENT: 'production', DB: f.env.DB })).status, 503);
  }
  assert.equal((await worker.fetch(f.request('checkout?plan=solo-monthly'), f.env)).status, 503);
  assert.equal(f.calls.checkouts.length, 0);
  const assetEnv = { SHIPSITE_ENVIRONMENT: 'production', ASSETS: { async fetch() { return new Response('free', { headers: { 'content-type': 'text/html' } }); } } };
  assert.equal(await (await worker.fetch(new Request(`${origin}/`), assetEnv)).text(), 'free');
});

test('shared account health, stale evidence, preview, and missing acceptance cannot enable direct or inline checkout', async t => {
  const f = fixture(t);
  for (const [key, value] of Object.entries({ merchantOwnershipConfirmed: false, productionCheckoutAvailable: false,
    providerWebhookRegistered: false, acceptanceReleased: false, projectId: 'wrong', merchantAccountId: 'wrong', checkedAtMs: initial - 300001 })) {
    const old = f.evidence[key];
    f.evidence[key] = value;
    assert.equal((await f.buy()).status, 503);
    assert.equal((await f.get('checkout?plan=solo-monthly', 'alice', { 'X-Shipsite-Checkout': 'inline-v1' })).status, 503);
    if (old === undefined) delete f.evidence[key]; else f.evidence[key] = old;
  }
  f.env.SHIPSITE_ENVIRONMENT = 'preview';
  assert.equal((await f.buy()).status, 503);
  assert.equal(f.calls.checkouts.length, 0);
});

test('session, parameter whitelist, cross-site requests and restricted offers are enforced on the server', async t => {
  const f = fixture(t);
  assert.equal((await f.buy('solo-monthly', null)).status, 401);
  assert.equal((await f.get('checkout?plan=solo-monthly', null, { cookie: 'shipsite_session_hint=alice', 'x-user-id': 'alice' })).status, 401);
  assert.equal((await f.get('checkout?plan=solo-monthly', 'alice', { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  for (const query of ['plan=other', 'plan=solo-monthly&plan=pro-yearly', 'plan=solo-monthly&amount=1',
    'plan=pro-yearly&userId=bob', 'plan=pro-monthly&offer=solo-monthly-intro', 'plan=solo-monthly&eligible=true']) {
    assert.equal((await f.get(`checkout?${query}`)).status, 400);
  }
  const customer = f.adapter.readCustomer;
  f.adapter.readCustomer = async owner => ({ ...await customer(owner), eligibleNewCustomer: false });
  assert.equal((await f.get('checkout?plan=solo-monthly&offer=solo-monthly-intro')).status, 409);
  assert.equal(f.calls.checkouts.length, 0);
  assert.equal((await f.buy()).status, 303);
  assert.equal(f.calls.checkouts[0].terms.initialAmountCents, 500);
  assert.equal(f.calls.checkouts[0].terms.introductoryCycles, 0);
});

for (const [plan, initialAmount, renewalAmount, interval, introductoryCycles] of [
  ['solo-monthly', 300, 500, 'month', 1], ['solo-yearly', 5000, 5000, 'year', 0],
  ['pro-monthly', 900, 900, 'month', 0], ['pro-yearly', 9000, 9000, 'year', 0],
]) test(`${plan}: checkout and notification must match the full billing schedule`, async t => {
  const f = fixture(t);
  const status = await f.get('status');
  assert.equal(status.headers.get('X-Shipsite-Checkout'), 'inline-v1');
  const response = await f.get(`checkout?plan=${plan}`, 'alice', { 'X-Shipsite-Checkout': 'inline-v1' });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).redirect, `${mockOrigin}/checkout/alice`);
  assert.deepEqual(f.calls.checkouts[0].terms, { planId: plan, initialAmountCents: initialAmount,
    renewalAmountCents: renewalAmount, currency: 'USD', interval, introductoryCycles,
    intervalCount: 1, quantity: 1, trialDays: 0, autoRenew: true });
  const paid = f.event({ amountCents: initialAmount, endMs: interval === 'year' ? Date.UTC(2029, 0, 31, 12) : feb });
  assert.equal((await f.notify(paid)).status, 200);
  assert.equal((await f.access()).planId, plan);
  assert.equal((await f.buy(plan)).status, 409);
});

test('reject an actual hosted price, renewal, owner or destination mismatch before redirect', async t => {
  const f = fixture(t);
  const create = f.adapter.createCheckout;
  for (const change of [{ initialAmountCents: 1 }, { currency: 'EUR' }, { renewalAmountCents: 300 },
    { interval: 'year' }, { intervalCount: 2 }, { autoRenew: false }, { introductoryCycles: 2 }, { trialDays: 1 }]) {
    f.adapter.createCheckout = async input => ({ ...await create(input), terms: { ...input.terms, ...change } });
    assert.equal((await f.buy()).status, 503);
  }
  for (const change of [{ userId: 'bob' }, { merchantAccountId: 'other' }, { url: 'https://elsewhere.invalid/' }]) {
    f.adapter.createCheckout = async input => ({ ...await create(input), ...change });
    assert.equal((await f.buy()).status, 503);
  }
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM subscription_checkouts').get().n, 0);
});

test('raw signature, site, merchant, customer, amount and settled period are independently required', async t => {
  const f = fixture(t);
  await f.buy();
  const paid = f.event();
  assert.equal((await f.notify(paid, true)).status, 401);
  for (const change of [{ projectId: 'other' }, { environment: 'preview' }, { merchantAccountId: 'other' },
    { providerId: 'other' }, { origin: 'https://wrong.invalid' }, { userId: 'bob' }, { customerId: 'customer-bob' },
    { checkoutId: 'unknown' }, { settled: false }, { currency: 'EUR' }, { amountCents: 500 }, { endMs: mar },
    { terms: { ...paid.terms, renewalAmountCents: 300 } }, { terms: { ...paid.terms, interval: 'year' } }]) {
    assert.ok((await f.notify({ ...paid, ...change })).status >= 400);
  }
  assert.equal((await f.get('entitlements?checkout=success')).status, 400);
  assert.equal((await f.get('success?checkout=success')).status, 404);
  assert.equal((await f.access()).plan, 'free');
  assert.equal(await f.spend('use', 'unpaid'), false);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM subscription_events').get().n, 0);
});

test('payment receipts and usage survive retries and duplicate charge notifications', async t => {
  const f = fixture(t);
  await f.buy();
  assert.equal((await f.buy()).status, 303);
  const paid = f.event();
  assert.equal((await f.notify(paid)).status, 200);
  assert.equal(await f.spend('use', 'one'), true);
  assert.equal(await f.spend('use', 'one'), false);
  assert.equal((await (await f.notify(paid)).json()).duplicate, true);
  assert.equal((await (await f.notify({ ...paid, eventId: 'new-envelope', revision: 2 })).json()).duplicate, true);
  assert.equal((await f.notify({ ...paid, eventId: 'other', subscriptionId: 'stolen', chargeId: 'other' })).status, 409);
  assert.equal((await f.access()).used.usesPerMonth, 1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM subscription_events').get().n, 1);
  assert.throws(() => f.sqlite.exec('INSERT INTO subscription_events SELECT * FROM subscription_events'), /UNIQUE/);
});

test('portal and entitlements are limited to the authenticated subscription owner', async t => {
  const f = fixture(t);
  await f.buy();
  await f.notify(f.event());
  assert.equal((await f.access('bob')).plan, 'free');
  assert.equal(await f.spend('use', 'bob-use', 6, 'bob'), false);
  assert.equal((await f.get('portal', null)).status, 401);
  assert.equal((await f.get('portal', 'bob')).status, 404);
  assert.equal((await f.get('portal?userId=alice', 'bob')).status, 400);
  assert.equal((await f.get('portal?merchantAccountId=other')).status, 400);
  assert.equal((await f.get('portal')).status, 303);
  assert.deepEqual(f.calls.portals, [{ ...scope, userId: 'alice', customerId: 'customer-alice', subscriptionId: 'subscription-alice' }]);
  const portal = f.adapter.createPortal;
  f.adapter.createPortal = async input => ({ ...await portal(input), customerId: 'customer-bob' });
  assert.equal((await f.get('portal')).status, 503);
  f.evidence.merchantOwnershipConfirmed = false;
  assert.equal((await f.get('portal')).status, 503);
});

test('a failed initial payment grants nothing; delayed paid receipts, failed renewals and cancellation respect paid time', async t => {
  const f = fixture(t);
  await f.buy();
  assert.equal((await f.notify(f.event({ kind: 'failed', eventId: 'failure', revision: 0 }))).status, 200);
  assert.equal((await f.access()).plan, 'free');
  assert.equal((await f.notify(f.event())).status, 200);
  f.clock.now = feb - 1;
  await f.notify(f.event({ kind: 'failed', eventId: 'failed-renewal', revision: 2, occurredAtMs: feb - 1 }));
  assert.equal((await f.access()).plan, 'solo');
  f.clock.now = feb;
  assert.equal((await f.access()).plan, 'free');
  const renewal = f.event({ eventId: 'renewal', revision: 3, occurredAtMs: feb, chargeId: 'charge-2', cycle: 1,
    startMs: feb, endMs: mar, amountCents: 500 });
  assert.equal((await f.notify({ ...renewal, amountCents: 300 })).status, 422);
  assert.equal((await f.notify(renewal)).status, 200);
  assert.equal((await f.access()).plan, 'solo');
  f.clock.now = feb + 1000;
  await f.notify(f.event({ kind: 'canceled', eventId: 'cancel', revision: 4, occurredAtMs: f.clock.now }));
  assert.equal((await f.access()).paidUntilMs, mar);
  assert.equal((await f.access()).state, 'canceled');
  await f.notify(f.event());
  assert.equal((await f.access()).state, 'canceled');
  f.clock.now = mar;
  await f.notify(f.event({ eventId: 'post-cancel', revision: 5, occurredAtMs: mar, chargeId: 'charge-3', cycle: 2,
    startMs: mar, endMs: Date.UTC(2028, 3, 30, 12), amountCents: 500 }));
  assert.equal((await f.access()).plan, 'free');
  assert.equal(await f.spend('copy', 'expired'), false);
  await f.notify(f.event({ kind: 'expired', eventId: 'expired', revision: 6, occurredAtMs: mar }));
  assert.equal((await f.access()).subscription, false);
  assert.equal((await f.get('checkout?plan=solo-monthly&offer=solo-monthly-intro')).status, 409);
});

test('out-of-order renewals need the original payment; delayed cancellation blocks a later period', async t => {
  const f = fixture(t);
  await f.buy();
  f.clock.now = feb;
  const renewal = f.event({ eventId: 'renewal', revision: 3, occurredAtMs: feb, chargeId: 'charge-2', cycle: 1,
    startMs: feb, endMs: mar, amountCents: 500 });
  assert.equal((await f.notify(renewal)).status, 200);
  assert.equal((await f.access()).plan, 'free');
  await f.notify(f.event());
  assert.equal((await f.access()).plan, 'solo');
  await f.notify(f.event({ kind: 'canceled', eventId: 'cancel', revision: 2, occurredAtMs: feb - 1 }));
  assert.equal((await f.access()).plan, 'free');
  await f.notify(renewal);
  assert.equal((await f.access()).plan, 'free');
});

for (const [plan, amount, uses, slots] of [['solo-yearly', 5000, 40, 20], ['pro-yearly', 9000, 120, 80]]) {
  test(`${plan}: frame, monthly use, copy and persistent saved project limits`, async t => {
    const f = fixture(t);
    await f.buy(plan);
    await f.notify(f.event({ amountCents: amount, endMs: Date.UTC(2029, 0, 31, 12) }));
    assert.equal(await f.spend('use', 'too-many-frames', 7), false);
    for (const [kind, limit] of [['use', uses], ['copy', slots], ['save', slots]]) {
      for (let i = 0; i < limit; i++) assert.equal(await f.spend(kind, `${kind}-${i}`), true);
      assert.equal(await f.spend(kind, `${kind}-over`), false);
    }
    f.clock.now = feb;
    assert.equal(await f.spend('use', 'use-0'), false);
    assert.equal(await f.spend('use', 'new-month'), true);
    assert.equal(await f.spend('copy', 'new-month'), true);
    assert.equal(await f.spend('save', 'new-project'), false);
    assert.equal(await releaseSavedProject(f.request('entitlements', 'bob'), f.env, 'save-0', f.authority), false);
    assert.equal(await releaseSavedProject(f.request('entitlements'), f.env, 'save-0', f.authority), true);
    assert.equal(await f.spend('save', 'new-project'), true);
    const state = await f.access();
    assert.equal(state.used.usesPerMonth, 1);
    assert.equal(state.used.copiesPerMonth, 1);
    assert.equal(state.used.savedProjects, slots);
    f.clock.now = Date.UTC(2029, 0, 31, 12);
    assert.equal((await f.access()).plan, 'free');
  });
}

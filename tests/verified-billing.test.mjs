import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import worker from '../worker.mjs';
import { safeReturnTo } from '../backend/auth.mjs';
import { createSubscriptionHandler } from '../backend/subscriptions.mjs';
import { getCheckoutReadiness, productionCheckoutOrigin as origin } from '../lib/checkout-readiness.mjs';

const sql = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = sql('../migrations/0003_verified_billing.sql');
const rollback = sql('../scripts/rollback-0003-verified-billing.sql');
function database(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys=ON');
  sqlite.exec(sql('../migrations/0001_inbox.sql'));
  sqlite.exec(sql('../migrations/0002_subscriptions.sql'));
  const DB = { prepare(query) {
    const statement = sqlite.prepare(query);
    return { bind(...args) { return {
      async first() { return statement.get(...args) ?? null; },
      async run() { return { meta: { changes: statement.run(...args).changes } }; },
    }; } };
  } };
  return { sqlite, DB };
}

function authFixture(t) {
  const { sqlite, DB } = database(t);
  sqlite.exec(migration);
  const env = { SHIPSITE_ENVIRONMENT: 'production', NEXT_PUBLIC_SITE_URL: origin,
    GOOGLE_CLIENT_ID: 'offline.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'offline-only', DB };
  const request = (route, options = {}) => worker.fetch(new Request(`${origin}/api/auth/${route}`, options), env);
  return { sqlite, env, request };
}

test('incremental schema and manual rollback preserve prior inbox, usage and checkout rows', t => {
  const { sqlite } = database(t);
  sqlite.exec(`INSERT INTO shipsite_contact_messages VALUES ('m','/','{}','old');
    INSERT INTO shipsite_events VALUES ('a','page_view','/','{}','old','');
    INSERT INTO subscription_customers VALUES ('scope','owner','customer');
    INSERT INTO subscription_checkouts VALUES ('scope','checkout','owner','customer','solo-monthly',0,10,20);
    INSERT INTO subscription_usage VALUES ('scope','owner','save','old',0,11);`);
  for (const step of [migration, migration, rollback, migration]) {
    sqlite.exec(step);
    for (const table of ['shipsite_contact_messages', 'shipsite_events', 'subscription_customers', 'subscription_checkouts', 'subscription_usage']) {
      assert.equal(sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 1);
    }
    assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  }
  sqlite.exec(`INSERT INTO subscription_resources(scope,user_id,resource_id,kind,frames,created_ms) VALUES ('scope','owner','new','project',6,11)`);
  assert.throws(() => sqlite.exec(rollback), /CHECK/);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM subscription_resources').get().n, 1);
});

test('return targets cannot replay credentials or change origins', () => {
  for (const target of ['//other.invalid/', '/%2f%2fother.invalid', '/api/pay/checkout', '/a/../b', '/\\other.invalid/', 'https://other.invalid/']) {
    assert.equal(safeReturnTo(target, origin), '/');
  }
  assert.equal(safeReturnTo('/pricing/?code=x&next=bad&tab=plans#solo-monthly', origin), '/pricing/?tab=plans#solo-monthly');
});

test('missing Google binding, forged identity headers, hints and cross-origin logout are refused', async t => {
  const { request, env } = authFixture(t);
  const headers = { cookie: 'shipsite_session_hint=1', 'x-user-id': 'owner', authorization: 'Bearer fabricated' };
  assert.equal((await request('me', { headers })).status, 401);
  assert.equal((await request('logout', { method: 'POST', headers: { ...headers, origin: 'https://other.invalid', 'X-Requested-With': 'fetch' } })).status, 403);
  assert.equal((await request('google/callback?state=bad&code=bad')).status, 400);
  delete env.GOOGLE_CLIENT_SECRET;
  assert.equal((await (await request('config')).json()).sign_in_ready, false);
  assert.equal((await request('google/start')).status, 503);
});

test('server sessions are scoped, expire, and are revoked by logout even if the old cookie is replayed', async t => {
  const { request, sqlite, env } = authFixture(t);
  const token = 'a'.repeat(43), now = Date.now();
  const hash = createHash('sha256').update(token).digest('base64url');
  const site = JSON.stringify(['production', origin, env.GOOGLE_CLIENT_ID]);
  sqlite.prepare(`INSERT INTO vst_sessions(site_key,token_hash,user_id,email,issued_ms,expires_ms) VALUES (?,?,?,?,?,?)`)
    .run(site, hash, 'google:123', 'test@example.invalid', now - 1000, now + 60000);
  const headers = { cookie: `__Host-vst-session=${token}` };
  assert.equal((await (await request('me', { headers })).json()).signedIn, true);
  const id = env.GOOGLE_CLIENT_ID;
  env.GOOGLE_CLIENT_ID = 'other.apps.googleusercontent.com';
  assert.equal((await request('me', { headers })).status, 401);
  env.GOOGLE_CLIENT_ID = id;
  sqlite.prepare('UPDATE vst_sessions SET expires_ms=?').run(now);
  assert.equal((await request('me', { headers })).status, 401);
  sqlite.prepare('UPDATE vst_sessions SET expires_ms=?').run(now + 60000);
  const response = await request('logout', { method: 'POST', headers: { ...headers, origin, 'X-Requested-With': 'fetch' } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await request('me', { headers })).status, 401);
});

test('OAuth state is bound to PKCE cookie, has a fixed redirect, and is single-use on failed exchange', async t => {
  const { request } = authFixture(t);
  const network = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    return Response.json({ error: 'offline' }, { status: 400 });
  });
  const start = await request('google/start?returnTo=%2Fpricing%2F');
  assert.equal(start.status, 303);
  const target = new URL(start.headers.get('location'));
  assert.equal(target.origin, 'https://accounts.google.com');
  assert.equal(target.searchParams.get('redirect_uri'), `${origin}/api/auth/google/callback`);
  assert.equal(target.searchParams.get('code_challenge_method'), 'S256');
  const route = `google/callback?code=offline&state=${target.searchParams.get('state')}`;
  assert.equal((await request(route)).status, 400);
  const headers = { cookie: start.headers.get('set-cookie').split(';')[0] };
  assert.equal((await request(route, { headers })).status, 503);
  assert.equal((await request(route, { headers })).status, 401);
  assert.equal(network.mock.callCount(), 1);
});

test('closed status is explicit; self-reported adapter and request evidence cannot enable production', async t => {
  const { env } = authFixture(t);
  let created = 0;
  env.SUBSCRIPTION_ADAPTER = { binding: { projectId: 'p', merchantAccountId: 'm', providerId: 'w' },
    async readProductionEvidence() { return { acceptanceReleased: true, checkedAtMs: Date.now() }; },
    async createCheckout() { created++; }, async verifySession() { return { authenticated: true }; },
    async readCustomer() {}, async createPortal() {}, async verifyNotification() {} };
  const handler = createSubscriptionHandler({ publicSalesAllowed: true });
  for (const route of ['status', 'checkout?plan=solo-monthly&publicSalesAllowed=true']) {
    const response = await handler(new Request(`${origin}/api/pay/${route}`, { headers: { 'X-Shipsite-Checkout': 'inline-v1', 'X-Acceptance-Released': 'true' } }), env);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).publicSalesAllowed, false);
    assert.equal(response.headers.has('X-Shipsite-Checkout'), false);
  }
  assert.equal(created, 0);
  const status = await getCheckoutReadiness({ environment: 'production', requestOrigin: origin, publicSalesAllowed: true,
    binding: env.SUBSCRIPTION_ADAPTER.binding, readProductionEvidence: env.SUBSCRIPTION_ADAPTER.readProductionEvidence });
  assert.equal(status.publicSalesAllowed, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { library } from '../backend/entitlements.mjs';
import { getSubscriptionPlan } from '../lib/subscription-plans.mjs';

const origin = 'https://verticalstoryboardtemplate.com';
const now = Date.UTC(2028, 0, 31, 12);
const next = Date.UTC(2028, 1, 29, 12);
function fixture(t, tier) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys=ON');
  for (const name of ['0001_inbox', '0002_subscriptions', '0003_verified_billing']) {
    sqlite.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), 'utf8'));
  }
  const plan = getSubscriptionPlan(`${tier}-yearly`);
  for (const user of ['alice', 'bob']) {
    sqlite.prepare('INSERT INTO subscription_customers VALUES (?,?,?)').run('scope', user, `customer-${user}`);
    sqlite.prepare('INSERT INTO subscription_checkouts VALUES (?,?,?,?,?,?,?,?)').run('scope', user, user, `customer-${user}`, plan.id, 0, now, now + 3600000);
    sqlite.prepare('INSERT INTO subscription_events VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run('scope', user, user, user, 1, now, 'paid', user, 0, now, now, Date.UTC(2029, 0, 31, 12), plan.renewalAmountCents);
  }
  const ctx = { key: 'scope', scope: { origin }, db: { prepare(query) {
    const stmt = sqlite.prepare(query);
    return { bind(...args) { return {
      async first() { return stmt.get(...args) ?? null; },
      async run() { return { meta: { changes: stmt.run(...args).changes } }; },
      async all() { return { results: stmt.all(...args) }; },
    }; } };
  } } };
  const action = (body, user = 'alice', bucket = now) => library(new Request(`${origin}/api/pay/library`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
  }), ctx, user, { event_id: user }, plan, bucket, bucket);
  return { action, sqlite, plan };
}

for (const tier of ['solo', 'pro']) test(`${tier} atomic saved slots, owned export, duplicate keys and monthly boundary`, async t => {
  const { action, plan, sqlite } = fixture(t, tier);
  assert.equal((await action({ action: 'save', frames: 7 })).status, 400);
  assert.equal((await action({ action: 'save', frames: 6, userId: 'bob' })).status, 400);
  const first = await action({ action: 'save', frames: 6 });
  assert.equal(first.status, 201);
  const { id } = await first.json();
  assert.equal((await action({ action: 'open', id }, 'bob')).status, 404);
  assert.equal((await action({ action: 'export', id, operationId: 'steal' }, 'bob')).status, 409);
  assert.equal((await action({ action: 'copy', id, operationId: 'steal' }, 'bob')).status, 409);
  assert.equal((await action({ action: 'open', id })).status, 200);
  const exports = await Promise.all(Array.from({ length: plan.limits.usesPerMonth + 3 }, (_, i) => action({ action: 'export', id, operationId: `export-${i}` })));
  assert.equal(exports.filter(result => result.ok).length, plan.limits.usesPerMonth);
  assert.equal((await action({ action: 'export', id, operationId: 'export-0' }, 'alice', next)).status, 409);
  assert.equal((await action({ action: 'export', id, operationId: 'new-month' }, 'alice', next)).status, 200);
  for (let i = 0; i < plan.limits.copiesPerMonth; i++) {
    const result = await action({ action: 'copy', id, operationId: `copy-${i}` });
    assert.equal(result.status, 201);
    const copy = await result.json();
    assert.equal((await action({ action: 'delete', id: copy.id })).status, 200);
  }
  assert.equal((await action({ action: 'copy', id, operationId: 'too-many' })).status, 409);
  assert.equal((await action({ action: 'copy', id, operationId: 'new-copy' }, 'alice', next)).status, 201);
  const saves = await Promise.all(Array.from({ length: plan.limits.savedProjects + 2 }, () => action({ action: 'save', frames: 3 })));
  assert.equal(saves.filter(result => result.ok).length, plan.limits.savedProjects - 2);
  assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM subscription_usage WHERE user_id='alice' AND kind='save'`).get().n, plan.limits.savedProjects);
  assert.equal((await action({ action: 'save', frames: 3 }, 'bob')).status, 201);
  assert.equal((await action({ action: 'delete', id }, 'bob')).status, 409);
  assert.equal((await action({ action: 'update', id, frames: 7 })).status, 400);
});

test('folders and presets enforce pro inventory caps and folder ownership', async t => {
  const solo = fixture(t, 'solo');
  assert.equal((await solo.action({ action: 'folder' })).status, 403);
  assert.equal((await solo.action({ action: 'preset', frames: 6 })).status, 403);
  const { action } = fixture(t, 'pro');
  const folders = await Promise.all(Array.from({ length: 22 }, () => action({ action: 'folder' })));
  assert.equal(folders.filter(row => row.ok).length, 20);
  const presets = await Promise.all(Array.from({ length: 14 }, () => action({ action: 'preset', frames: 6 })));
  assert.equal(presets.filter(row => row.ok).length, 12);
  const { id } = await folders.find(row => row.ok).json();
  assert.equal((await action({ action: 'save', frames: 6, folderId: id }, 'bob')).status, 409);
  assert.equal((await action({ action: 'save', frames: 6, folderId: id })).status, 201);
  assert.equal((await action({ action: 'delete', id })).status, 409);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { getSubscriptionPlan, quoteSubscription } from '../lib/subscription-plans.mjs';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

test('annual prices agree across public copy, first charge and renewal without promotions', () => {
  const pricing = JSON.parse(read('content/pricing.json'));
  const plans = pricing.sections.find(section => section.id === 'plans');
  for (const [tier, dollars] of [['Solo', 40], ['Pro', 72]]) {
    const id = tier.toLowerCase() + '-yearly';
    const plan = getSubscriptionPlan(id);
    assert.ok(plans.body.includes(tier + ' costs $' + dollars + ' per year'));
    assert.equal(plan.discountPercent, undefined);
    assert.equal(plan.listAmountCents, undefined);
    for (const eligible of [true, false]) {
      assert.deepEqual(quoteSubscription(id, eligible), {
        planId: id, currency: 'USD', interval: 'year', initialAmountCents: dollars * 100,
        renewalAmountCents: dollars * 100, introductoryCycles: 0,
      });
    }
  }
  assert.doesNotMatch(JSON.stringify(pricing), /\$(50|90)\b|20%|coupon/i);
});

test('preview has a separate database and matches the Google login origin', () => {
  const config = read('wrangler.toml');
  const section = name => config.split('[[env.' + name + '.d1_databases]]')[1]?.split('[')[0] || '';
  const ids = ['preview', 'production'].map(name => {
    assert.match(section(name), /binding\s*=\s*"DB"/);
    const id = section(name).match(/database_id\s*=\s*"([^"]+)"/)?.[1];
    assert.ok(id);
    return id;
  });
  assert.notEqual(ids[0], ids[1]);
  const preview = config.split('[env.preview.vars]')[1].split('[')[0];
  assert.match(preview, /SHIPSITE_ENVIRONMENT\s*=\s*"preview"/);
  const hostname = 'https://vertical-storyboard-template-preview.bgremoverapp.workers.dev';
  assert.ok(preview.includes(hostname));
  assert.ok(read('backend/visitor-auth.mjs').includes(hostname));
});

// This checks SQLite schema behavior only. A remote D1 restore still needs a separate rehearsal.
test('existing paid data survives a failed upgrade, retry and replay of migrations 0003 through 0006', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(read('migrations/0001_inbox.sql'));
  db.exec(read('migrations/0002_subscriptions.sql'));
  db.exec(`
    INSERT INTO subscription_customers VALUES ('site','owner','customer');
    INSERT INTO subscription_checkouts VALUES ('site','cart','owner','customer','solo-yearly',0,1,10);
    INSERT INTO subscription_events VALUES ('site','paid1','cart','sub',1,2,'paid','charge',0,2,2,999,4000);
    INSERT INTO subscription_usage VALUES ('site','owner','save','board',2,3);
  `);
  const scripts = ['0003_visitor_sessions', '0004_subscription_refunds', '0005_editor_tools', '0006_waffo_checkout']
    .map(name => read('migrations/' + name + '.sql'));
  const schema = () => db.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all();
  const before = schema();
  const verify = () => {
    assert.equal(db.prepare('SELECT count(*) AS n FROM subscription_paid_periods').get().n, 1);
    assert.equal(db.prepare('SELECT amount_cents FROM subscription_events').get().amount_cents, 4000);
    assert.equal(db.prepare('SELECT operation_id FROM subscription_usage').get().operation_id, 'board');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  };
  for (let count = 1; count <= scripts.length; count++) {
    db.exec('SAVEPOINT trial');
    for (const sql of scripts.slice(0, count)) db.exec(sql);
    db.exec('ROLLBACK TO trial; RELEASE trial');
    assert.deepEqual(schema(), before);
    verify();
  }
  for (const sql of scripts) db.exec(sql);
  verify();
  const after = schema();
  db.exec("INSERT INTO subscription_refunds VALUES ('site','refund','event','sub','cart','charge',4000,4000,5)");
  for (const sql of scripts) db.exec(sql);
  assert.deepEqual(schema(), after);
  assert.equal(db.prepare('SELECT count(*) AS n FROM subscription_paid_periods').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM subscription_refunds').get().n, 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('an incompatible refund ledger stops the upgrade before replacing the paid-period view', t => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(read('migrations/0002_subscriptions.sql'));
  db.exec(`
    CREATE TABLE subscription_refunds (
      scope TEXT, event_id TEXT, charge_id TEXT, amount_cents INTEGER,
      PRIMARY KEY(scope,event_id)
    );
    INSERT INTO subscription_refunds VALUES ('site','legacy','charge',4000);
  `);
  const schema = () => db.prepare('SELECT name,sql FROM sqlite_master ORDER BY name').all();
  const before = schema();
  assert.throws(() => db.exec(read('migrations/0004_subscription_refunds.sql')), /no such column: r.refund_id/);
  assert.deepEqual(schema(), before);
  assert.equal(db.prepare('SELECT amount_cents FROM subscription_refunds').get().amount_cents, 4000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM subscription_paid_periods').get().n, 0);
});

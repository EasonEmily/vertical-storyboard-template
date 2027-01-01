-- Record settled refunds without editing the original payment ledger.
CREATE TABLE IF NOT EXISTS subscription_refunds (
 scope TEXT NOT NULL, refund_id TEXT NOT NULL, event_id TEXT NOT NULL, subscription_id TEXT NOT NULL,
 checkout_id TEXT NOT NULL, charge_id TEXT NOT NULL, refunded_cents INTEGER NOT NULL CHECK(refunded_cents>0),
 original_cents INTEGER NOT NULL CHECK(original_cents>=refunded_cents), occurred_ms INTEGER NOT NULL,
 PRIMARY KEY(scope,refund_id), UNIQUE(scope,event_id),
 FOREIGN KEY(scope,checkout_id) REFERENCES subscription_checkouts(scope,checkout_id)
);
-- A legacy table can share this name but lack the fields used by the new
-- ledger. Resolve the columns before changing the existing entitlement view.
SELECT r.scope, r.refund_id, r.event_id, r.subscription_id, r.checkout_id,
       r.charge_id, r.refunded_cents, r.original_cents, r.occurred_ms
FROM subscription_refunds AS r LIMIT 0;
CREATE INDEX IF NOT EXISTS subscription_refunds_charge ON subscription_refunds(scope,charge_id);
DROP VIEW IF EXISTS subscription_paid_periods;
CREATE VIEW subscription_paid_periods AS
SELECT c.scope, c.user_id, c.customer_id, c.plan_id, c.checkout_id,
       e.subscription_id, e.event_id, e.anchor_ms, e.start_ms, e.end_ms
FROM subscription_events e
JOIN subscription_checkouts c ON c.scope = e.scope AND c.checkout_id = e.checkout_id
WHERE e.kind = 'paid'
  AND EXISTS (SELECT 1 FROM subscription_events first_payment
    WHERE first_payment.scope = e.scope AND first_payment.subscription_id = e.subscription_id
      AND first_payment.checkout_id = e.checkout_id AND first_payment.kind = 'paid'
      AND first_payment.cycle = 0 AND first_payment.anchor_ms = e.anchor_ms
      AND first_payment.revision <= e.revision)
  AND NOT EXISTS (SELECT 1 FROM subscription_events terminal
    WHERE terminal.scope = e.scope AND terminal.subscription_id = e.subscription_id
      AND terminal.kind IN ('canceled', 'expired')
      AND (terminal.revision < e.revision OR terminal.occurred_ms < e.occurred_ms))
  AND NOT EXISTS (SELECT 1 FROM subscription_refunds r WHERE r.scope=e.scope
    AND r.charge_id=e.charge_id AND r.checkout_id=e.checkout_id AND r.subscription_id=e.subscription_id
    GROUP BY r.original_cents HAVING SUM(r.refunded_cents)>=r.original_cents);

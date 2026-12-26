-- Subscription records are separate from anonymous analytics. The scope is
-- the canonical tuple of environment, origin, project, provider and merchant.
CREATE TABLE IF NOT EXISTS subscription_customers (
  scope TEXT NOT NULL,
  user_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  PRIMARY KEY (scope, user_id),
  UNIQUE (scope, customer_id)
);

CREATE TABLE IF NOT EXISTS subscription_checkouts (
  scope TEXT NOT NULL,
  checkout_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  introductory INTEGER NOT NULL CHECK (introductory IN (0, 1)),
  created_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL CHECK (expires_ms > created_ms),
  PRIMARY KEY (scope, checkout_id),
  FOREIGN KEY (scope, user_id) REFERENCES subscription_customers(scope, user_id),
  FOREIGN KEY (scope, customer_id) REFERENCES subscription_customers(scope, customer_id)
);
CREATE INDEX IF NOT EXISTS subscription_checkouts_owner ON subscription_checkouts(scope, user_id, created_ms);

-- Append-only provider facts. Neither browser returns nor analytics enter this
-- table. A charge, a subscription cycle and a provider event each have a
-- separate idempotency constraint. Non-payment notifications have no period.
CREATE TABLE IF NOT EXISTS subscription_events (
  scope TEXT NOT NULL,
  event_id TEXT NOT NULL,
  checkout_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision >= 0),
  occurred_ms INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('paid', 'failed', 'canceled', 'expired')),
  charge_id TEXT,
  cycle INTEGER,
  anchor_ms INTEGER,
  start_ms INTEGER,
  end_ms INTEGER,
  amount_cents INTEGER,
  PRIMARY KEY (scope, event_id),
  UNIQUE (scope, subscription_id, revision),
  UNIQUE (scope, charge_id),
  UNIQUE (scope, subscription_id, cycle),
  FOREIGN KEY (scope, checkout_id) REFERENCES subscription_checkouts(scope, checkout_id),
  CHECK ((kind = 'paid' AND charge_id IS NOT NULL AND cycle IS NOT NULL AND cycle >= 0
    AND anchor_ms IS NOT NULL AND start_ms IS NOT NULL AND end_ms IS NOT NULL
    AND end_ms > start_ms AND amount_cents IS NOT NULL AND amount_cents > 0)
    OR (kind <> 'paid' AND charge_id IS NULL AND cycle IS NULL AND anchor_ms IS NULL
    AND start_ms IS NULL AND end_ms IS NULL AND amount_cents IS NULL))
);
CREATE INDEX IF NOT EXISTS subscription_events_checkout ON subscription_events(scope, checkout_id, revision);
CREATE INDEX IF NOT EXISTS subscription_events_lifecycle ON subscription_events(scope, subscription_id, kind, revision);

-- Derive access from settled periods, never from the most recently delivered
-- notification. A late initial payment can unlock an already recorded renewal.
-- A failed attempt cannot extend or shorten a paid period. A terminal event
-- prevents later charges on that subscription from opening another period.
CREATE VIEW IF NOT EXISTS subscription_paid_periods AS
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
      AND (terminal.revision < e.revision OR terminal.occurred_ms < e.occurred_ms));

-- A server operation key is consumed once, even across retries and renewals.
-- Saved project slots are account-wide, not monthly allowances.
CREATE TABLE IF NOT EXISTS subscription_usage (
  scope TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('use', 'copy', 'save')),
  operation_id TEXT NOT NULL,
  bucket_ms INTEGER NOT NULL,
  recorded_ms INTEGER NOT NULL,
  PRIMARY KEY (scope, user_id, kind, operation_id),
  FOREIGN KEY (scope, user_id) REFERENCES subscription_customers(scope, user_id)
);
CREATE INDEX IF NOT EXISTS subscription_usage_bucket ON subscription_usage(scope, user_id, kind, bucket_ms);

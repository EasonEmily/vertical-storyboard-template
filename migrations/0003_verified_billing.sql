-- Additive only: retain inbox, existing customers, receipts and usage keys.
CREATE TABLE IF NOT EXISTS vst_oauth_states (
  site_key TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  verifier_hash TEXT NOT NULL,
  nonce TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_ms INTEGER NOT NULL,
  PRIMARY KEY(site_key,state_hash)
);
CREATE INDEX IF NOT EXISTS vst_oauth_expiry ON vst_oauth_states(expires_ms);
CREATE TABLE IF NOT EXISTS vst_sessions (
  site_key TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT,
  picture TEXT,
  issued_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL CHECK(expires_ms > issued_ms),
  revoked_ms INTEGER,
  PRIMARY KEY(site_key,token_hash)
);
CREATE INDEX IF NOT EXISTS vst_session_expiry ON vst_sessions(expires_ms);

-- 0002 has a closed event-kind CHECK. A parallel immutable receipt table
-- keeps prior facts intact and allows a refund to arrive before its charge.
CREATE TABLE IF NOT EXISTS subscription_refunds (
  scope TEXT NOT NULL,
  event_id TEXT NOT NULL,
  checkout_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision >= 0),
  occurred_ms INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK(kind = 'refunded'),
  charge_id TEXT NOT NULL,
  cycle INTEGER NOT NULL CHECK(cycle >= 0),
  anchor_ms INTEGER NOT NULL,
  start_ms INTEGER NOT NULL,
  end_ms INTEGER NOT NULL CHECK(end_ms > start_ms),
  amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
  PRIMARY KEY(scope,event_id),
  UNIQUE(scope,subscription_id,revision),
  UNIQUE(scope,charge_id),
  UNIQUE(scope,subscription_id,cycle),
  FOREIGN KEY(scope,checkout_id) REFERENCES subscription_checkouts(scope,checkout_id)
);
CREATE INDEX IF NOT EXISTS subscription_refunds_checkout ON subscription_refunds(scope,checkout_id);
CREATE VIEW IF NOT EXISTS verified_receipts AS
  SELECT scope,event_id,checkout_id,subscription_id,revision,occurred_ms,kind,charge_id,cycle,anchor_ms,start_ms,end_ms,amount_cents FROM subscription_events
  UNION ALL
  SELECT scope,event_id,checkout_id,subscription_id,revision,occurred_ms,kind,charge_id,cycle,anchor_ms,start_ms,end_ms,amount_cents FROM subscription_refunds;

CREATE VIEW IF NOT EXISTS verified_paid_periods AS
SELECT p.* FROM subscription_paid_periods p
JOIN subscription_events e ON e.scope = p.scope AND e.event_id = p.event_id
JOIN subscription_customers owner ON owner.scope = p.scope AND owner.user_id = p.user_id AND owner.customer_id = p.customer_id
WHERE NOT EXISTS (SELECT 1 FROM subscription_refunds r WHERE r.scope = p.scope AND r.charge_id = e.charge_id
  AND r.checkout_id = p.checkout_id AND r.subscription_id = p.subscription_id)
AND NOT EXISTS (SELECT 1 FROM subscription_events terminal WHERE terminal.scope = p.scope
  AND terminal.subscription_id = p.subscription_id AND terminal.kind = 'expired');

CREATE TABLE IF NOT EXISTS subscription_resources (
  scope TEXT NOT NULL,
  user_id TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('project','folder','preset')),
  frames INTEGER,
  folder_id TEXT,
  created_ms INTEGER NOT NULL,
  copy_key TEXT,
  copy_bucket_ms INTEGER,
  PRIMARY KEY(scope,user_id,resource_id),
  FOREIGN KEY(scope,user_id) REFERENCES subscription_customers(scope,user_id),
  CHECK((kind = 'folder' AND frames IS NULL) OR (kind <> 'folder' AND frames IS NOT NULL AND frames BETWEEN 1 AND 6)),
  CHECK(kind = 'project' OR folder_id IS NULL),
  CHECK((copy_key IS NULL AND copy_bucket_ms IS NULL) OR (kind = 'project' AND copy_key IS NOT NULL AND copy_bucket_ms IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS subscription_resource_kind ON subscription_resources(scope,user_id,kind);
CREATE TRIGGER IF NOT EXISTS subscription_resource_debit AFTER INSERT ON subscription_resources
WHEN NEW.kind = 'project'
BEGIN
  INSERT INTO subscription_usage(scope,user_id,kind,operation_id,bucket_ms,recorded_ms)
    VALUES(NEW.scope,NEW.user_id,'save',NEW.resource_id,0,NEW.created_ms);
  INSERT INTO subscription_usage(scope,user_id,kind,operation_id,bucket_ms,recorded_ms)
    SELECT NEW.scope,NEW.user_id,'copy',NEW.copy_key,NEW.copy_bucket_ms,NEW.created_ms WHERE NEW.copy_key IS NOT NULL;
END;
CREATE TRIGGER IF NOT EXISTS subscription_resource_release AFTER DELETE ON subscription_resources
WHEN OLD.kind = 'project'
BEGIN
  DELETE FROM subscription_usage WHERE scope = OLD.scope AND user_id = OLD.user_id AND kind = 'save' AND operation_id = OLD.resource_id;
END;

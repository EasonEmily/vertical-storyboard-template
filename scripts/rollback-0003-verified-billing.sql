-- Manual only; never place in migrations/. Stop traffic and back up the DB.
-- Run with stop-on-error / a transactional migration runner. Never silently
-- restore refunded access or discard saved metadata on a populated database.
-- Reconcile those records before attempting an application downgrade.
CREATE TABLE IF NOT EXISTS vst_rollback_guard (remaining INTEGER NOT NULL CHECK(remaining = 0));
INSERT INTO vst_rollback_guard(remaining) SELECT
  (SELECT COUNT(*) FROM subscription_refunds) + (SELECT COUNT(*) FROM subscription_resources);
DROP TABLE vst_rollback_guard;
DROP TRIGGER IF EXISTS subscription_resource_release;
DROP TRIGGER IF EXISTS subscription_resource_debit;
DROP TABLE IF EXISTS subscription_resources;
DROP VIEW IF EXISTS verified_paid_periods;
DROP VIEW IF EXISTS verified_receipts;
DROP TABLE IF EXISTS subscription_refunds;
-- Invalidate all new browser credentials on downgrade, not the 0002 accounts.
DROP TABLE IF EXISTS vst_oauth_states;
DROP TABLE IF EXISTS vst_sessions;

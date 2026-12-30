CREATE TABLE IF NOT EXISTS waffo_checkout_intents (
  id TEXT PRIMARY KEY, store_id TEXT NOT NULL, user_id TEXT NOT NULL,
  buyer_id TEXT NOT NULL, plan_id TEXT NOT NULL, product_id TEXT NOT NULL,
  introductory INTEGER NOT NULL, created_ms INTEGER NOT NULL, expires_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS waffo_intent_owner ON waffo_checkout_intents(store_id,user_id,expires_ms);

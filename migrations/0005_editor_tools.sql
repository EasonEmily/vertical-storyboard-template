-- Only opaque keys are synchronized. No image, filename or shot text leaves the browser.
CREATE TABLE IF NOT EXISTS editor_tools (
 scope TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('folder','preset')),
 item_id TEXT NOT NULL, PRIMARY KEY(scope,user_id,kind,item_id),
 FOREIGN KEY(scope,user_id) REFERENCES subscription_customers(scope,user_id)
);

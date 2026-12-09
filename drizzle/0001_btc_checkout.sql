CREATE TABLE payment_wallet (
  network TEXT PRIMARY KEY NOT NULL CHECK(network IN ('trc20','bep20')),
  address TEXT NOT NULL,
  address_key TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE payment_order (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 366),
  network TEXT NOT NULL CHECK(network IN ('trc20','bep20')),
  address TEXT NOT NULL,
  address_key TEXT NOT NULL,
  amount_micros INTEGER NOT NULL CHECK(amount_micros>0),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  verification_attempt_at INTEGER,
  paid_at INTEGER,
  UNIQUE(network,address_key,amount_micros)
);
--> statement-breakpoint
CREATE INDEX payment_order_account ON payment_order(user_id,created_at);
--> statement-breakpoint
CREATE TABLE payment_receipt (
  network TEXT NOT NULL,
  txid TEXT NOT NULL,
  order_id TEXT NOT NULL UNIQUE REFERENCES payment_order(id),
  chain_paid_at INTEGER NOT NULL,
  credited_at INTEGER NOT NULL,
  PRIMARY KEY(network,txid)
);
--> statement-breakpoint
CREATE TRIGGER apply_verified_btc_payment AFTER INSERT ON payment_receipt
BEGIN
  UPDATE payment_order SET paid_at=NEW.credited_at WHERE id=NEW.order_id;
  INSERT INTO account_access(user_id,created_at,manual_until)
  SELECT user_id,NEW.credited_at,NEW.credited_at+days*86400000 FROM payment_order WHERE id=NEW.order_id
  ON CONFLICT(user_id) DO UPDATE SET manual_until=
    MAX(COALESCE(account_access.manual_until,0),COALESCE(account_access.trial_expires_at,0),NEW.credited_at)
    +(SELECT days*86400000 FROM payment_order WHERE id=NEW.order_id);
END;

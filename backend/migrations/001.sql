-- MVP: one expert, one immutable review and one invoice per case.
CREATE TABLE IF NOT EXISTS cases (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 owner_id text NOT NULL,
 expert_id text,
 language text NOT NULL CHECK (language IN ('kk','ru')),
 vehicle jsonb NOT NULL,
 description text NOT NULL,
 analysis jsonb,
 approved text,
 state text NOT NULL DEFAULT 'DRAFT' CHECK (state IN ('DRAFT','SUBMITTED','REVIEW_READY','PAYMENT_PENDING','UNLOCKED')),
 created_at timestamptz NOT NULL DEFAULT now(),
 review_id text UNIQUE,
 review jsonb,
 reviewed_at timestamptz,
 invoice_id text UNIQUE,
 network text,
 invoice jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS invoice_address ON cases(network, (invoice->>'recipientAddress'));

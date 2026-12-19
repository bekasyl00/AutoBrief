CREATE TABLE reviews (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 case_id text NOT NULL UNIQUE REFERENCES cases(id),
 expert_id text NOT NULL,
 preview text NOT NULL,
 body text NOT NULL,
 price_zat numeric(20,0) NOT NULL CHECK (price_zat > 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE invoices (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 review_id text NOT NULL UNIQUE REFERENCES reviews(id),
 network text NOT NULL CHECK(network IN ('mock','testnet')),
 amount_zat numeric(20,0) NOT NULL CHECK(amount_zat > 0),
 recipient_address text,
 status text CHECK(status IN ('AWAITING_PAYMENT','UNDERPAID','CONFIRMING','CONFIRMED')),
 confirmations bigint NOT NULL DEFAULT 0 CHECK(confirmations >= 0),
 reserved_at timestamptz NOT NULL DEFAULT now(),
 -- Retain the adapter's exact UTC string, including fractional precision.
 created_at text,
 UNIQUE(network,recipient_address),
 CHECK (num_nonnulls(recipient_address,status,created_at) IN (0,3))
);

INSERT INTO reviews(id,case_id,expert_id,preview,body,price_zat,created_at)
 SELECT review_id,id,expert_id,review->>'preview',review->>'body',
        (review->>'priceZat')::numeric,reviewed_at
 FROM cases WHERE review_id IS NOT NULL;

INSERT INTO invoices(id,review_id,network,amount_zat,recipient_address,status,confirmations,created_at)
 SELECT invoice_id,review_id,network,(review->>'priceZat')::numeric,
        invoice->>'recipientAddress',invoice->>'status',
        COALESCE((invoice->>'confirmations')::bigint,0),invoice->>'createdAt'
 FROM cases WHERE invoice_id IS NOT NULL;

UPDATE cases SET state='REVIEW_READY' WHERE state='PAYMENT_PENDING' AND invoice IS NULL;
ALTER TABLE cases DROP COLUMN review_id, DROP COLUMN review, DROP COLUMN reviewed_at,
 DROP COLUMN invoice_id, DROP COLUMN network, DROP COLUMN invoice;

CREATE VIEW invoice_details AS
 SELECT i.id,r.case_id,i.review_id,i.network,i.amount_zat::text AS amount,
 CASE WHEN i.status IS NOT NULL THEN jsonb_build_object(
   'invoiceId',i.id,'caseId',r.case_id,'reviewId',r.id,'network',i.network,
   'amountZat',i.amount_zat::text,'recipientAddress',i.recipient_address,
   'status',i.status,'confirmations',i.confirmations,'createdAt',i.created_at)
 END AS dto
 FROM invoices i JOIN reviews r ON r.id=i.review_id;

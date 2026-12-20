CREATE TABLE vehicle_histories (
 case_id text PRIMARY KEY REFERENCES cases(id) ON DELETE CASCADE,
 history_id text NOT NULL,
 vin_hash text,
 vin_masked text NOT NULL,
 origin text NOT NULL CHECK (origin IN ('LOOKUP', 'UPLOAD')),
 status text NOT NULL CHECK (status IN ('FOUND', 'PARTIAL', 'NOT_FOUND', 'UNAVAILABLE')),
 payload jsonb NOT NULL,
 share_with_expert boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE history_photos (
 case_id text NOT NULL REFERENCES vehicle_histories(case_id) ON DELETE CASCADE,
 photo_id text NOT NULL,
 storage_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (case_id, photo_id)
);

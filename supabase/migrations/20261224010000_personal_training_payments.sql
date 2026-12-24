CREATE TABLE public.personal_training_payments (
  id text PRIMARY KEY,
  client_name text NOT NULL CHECK (length(btrim(client_name)) BETWEEN 1 AND 80),
  amountpaise integer NOT NULL CHECK (amountpaise BETWEEN 1 AND 999999999),
  method text NOT NULL CHECK (method IN ('Cash', 'UPI', 'Bank transfer', 'Card', 'Other')),
  paidon text NOT NULL CHECK (paidon ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$' AND paidon = to_char(paidon::date, 'YYYY-MM-DD')),
  recordedat text NOT NULL,
  recordedby text NOT NULL,
  voidedat text
);

CREATE INDEX personal_training_payments_paidon_idx ON public.personal_training_payments (paidon);

ALTER TABLE public.personal_training_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.personal_training_payments FROM anon, authenticated;

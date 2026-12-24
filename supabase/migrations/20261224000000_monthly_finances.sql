CREATE TABLE public.monthly_finances (
  month text PRIMARY KEY CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  pt_paise integer NOT NULL CHECK (pt_paise BETWEEN 0 AND 999999999),
  rent_paise integer NOT NULL CHECK (rent_paise BETWEEN 0 AND 999999999),
  electricity_paise integer NOT NULL CHECK (electricity_paise BETWEEN 0 AND 999999999),
  trainer_paise integer NOT NULL CHECK (trainer_paise BETWEEN 0 AND 999999999),
  housekeeping_paise integer NOT NULL CHECK (housekeeping_paise BETWEEN 0 AND 999999999),
  maintenance_paise integer NOT NULL CHECK (maintenance_paise BETWEEN 0 AND 999999999),
  revision text NOT NULL
);

ALTER TABLE public.monthly_finances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.monthly_finances FROM anon, authenticated;

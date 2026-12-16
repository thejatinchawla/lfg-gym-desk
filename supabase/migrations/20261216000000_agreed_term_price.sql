ALTER TABLE public.terms
  ADD COLUMN IF NOT EXISTS agreedpricepaise integer
  CHECK (agreedpricepaise > 0);

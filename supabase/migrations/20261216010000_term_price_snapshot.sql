ALTER TABLE public.terms
  ADD COLUMN IF NOT EXISTS listpricepaise integer CHECK (listpricepaise > 0);

-- Preserve the prices that applied before the December 2026 price update.
UPDATE public.terms
SET listpricepaise = CASE plan
  WHEN 'weights-1' THEN 100000
  WHEN 'cardio-1' THEN 120000
  WHEN 'weights-3' THEN 300000
  WHEN 'cardio-3' THEN 330000
  WHEN 'weights-6' THEN 400000
  WHEN 'cardio-6' THEN 450000
  WHEN 'weights-12' THEN 600000
  WHEN 'cardio-12' THEN 650000
  WHEN 'early-12' THEN 600000
END
WHERE listpricepaise IS NULL;

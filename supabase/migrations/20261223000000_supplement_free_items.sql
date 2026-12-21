ALTER TABLE public.supplement_sales
  ADD COLUMN kind text NOT NULL DEFAULT 'sale' CHECK (kind IN ('sale', 'free')),
  ADD COLUMN recipienttype text CHECK (recipienttype IN ('me', 'family')),
  ADD COLUMN recipientname text;

ALTER TABLE public.terms
  ADD COLUMN IF NOT EXISTS fingerprintaccessapprovedat text,
  ADD COLUMN IF NOT EXISTS fingerprintaccessapprovedby text;

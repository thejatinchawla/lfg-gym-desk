ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS whatsappoptin integer NOT NULL DEFAULT 0 CHECK (whatsappoptin IN (0, 1));

CREATE TABLE IF NOT EXISTS public.whatsapp_welcomes (
  member integer PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  attemptedat text NOT NULL,
  sentat text,
  providerid text,
  error text
);

ALTER TABLE public.whatsapp_welcomes ENABLE ROW LEVEL SECURITY;

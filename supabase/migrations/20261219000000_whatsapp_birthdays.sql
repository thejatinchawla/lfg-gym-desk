ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS birthdate text;
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS birthdayoptin integer NOT NULL DEFAULT 0 CHECK (birthdayoptin IN (0, 1));

CREATE TABLE IF NOT EXISTS public.whatsapp_birthdays (
  member integer NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  birthdayyear integer NOT NULL,
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  attemptedat text NOT NULL,
  sentat text,
  providerid text,
  error text,
  PRIMARY KEY (member, birthdayyear)
);

ALTER TABLE public.whatsapp_birthdays ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.whatsapp_tests (
  member integer PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  attemptedat text NOT NULL,
  sentat text,
  providerid text,
  error text
);

ALTER TABLE public.whatsapp_tests ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.members (
  id integer PRIMARY KEY CHECK (id > 0),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  paused integer NOT NULL DEFAULT 0 CHECK (paused IN (0, 1)),
  createkey text UNIQUE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'owner', 'trainer', 'employee')),
  archivedat text,
  fingerprintenrolled integer NOT NULL DEFAULT 0 CHECK (fingerprintenrolled IN (0, 1)),
  fingerprintcheckedat text
);

CREATE TABLE public.terms (
  id text PRIMARY KEY,
  member integer NOT NULL REFERENCES public.members(id),
  plan text NOT NULL,
  start text NOT NULL,
  "end" text NOT NULL,
  UNIQUE (member, start)
);

CREATE TABLE public.payments (
  id text PRIMARY KEY,
  termid text NOT NULL REFERENCES public.terms(id),
  amountpaise integer NOT NULL CHECK (amountpaise > 0),
  method text NOT NULL,
  paidon text NOT NULL,
  recordedby text NOT NULL,
  recordedat text NOT NULL
);
CREATE INDEX payment_term ON public.payments(termid);

CREATE TABLE public.entries (
  id text PRIMARY KEY,
  readerid integer NOT NULL,
  name text NOT NULL,
  source text NOT NULL,
  decision text NOT NULL,
  at text NOT NULL,
  day text NOT NULL
);
CREATE INDEX entry_day ON public.entries(day, source);

CREATE TABLE public.staff (
  email text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('front_desk', 'finance')),
  enabled integer NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1))
);

CREATE TABLE public.k30_receipts (
  id text PRIMARY KEY,
  serial text NOT NULL,
  readerid integer NOT NULL,
  revision text NOT NULL,
  outcome text NOT NULL,
  at text NOT NULL
);
CREATE INDEX k30_receipts_serial_reader ON public.k30_receipts(serial, readerid, at DESC);

CREATE TABLE public.k30_pending_deletions (
  readerid integer PRIMARY KEY,
  requestedat text NOT NULL
);

-- The browser receives data only through Gym Desk's authenticated server routes.
-- These tables have no policies for Supabase's public API roles.
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.k30_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.k30_pending_deletions ENABLE ROW LEVEL SECURITY;

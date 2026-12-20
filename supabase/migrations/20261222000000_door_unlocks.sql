CREATE TABLE IF NOT EXISTS public.door_unlocks (
  id text PRIMARY KEY,
  serial text NOT NULL,
  requestedby text NOT NULL,
  requestedat text NOT NULL,
  expiresat text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'processing', 'opened', 'failed')),
  completedat text
);
CREATE INDEX IF NOT EXISTS door_unlocks_pending ON public.door_unlocks(serial, status, requestedat);
ALTER TABLE public.door_unlocks ENABLE ROW LEVEL SECURITY;

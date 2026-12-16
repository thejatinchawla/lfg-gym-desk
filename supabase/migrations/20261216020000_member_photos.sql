CREATE TABLE IF NOT EXISTS public.member_photos (
  member integer PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  imagebase64 text NOT NULL CHECK (length(imagebase64) <= 64000),
  updatedat text NOT NULL
);

ALTER TABLE public.member_photos ENABLE ROW LEVEL SECURITY;

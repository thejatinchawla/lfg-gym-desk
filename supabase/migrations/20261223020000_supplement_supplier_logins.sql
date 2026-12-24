CREATE TABLE public.supplement_supplier_logins (
  email text PRIMARY KEY,
  supplier text NOT NULL REFERENCES public.supplement_suppliers(id),
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

INSERT INTO public.supplement_supplier_logins (email,supplier)
VALUES ('yadnesh@lfgfitness.com','protein-world');

ALTER TABLE public.supplement_supplier_logins ENABLE ROW LEVEL SECURITY;

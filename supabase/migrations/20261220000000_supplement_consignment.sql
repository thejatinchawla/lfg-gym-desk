CREATE TABLE public.supplement_suppliers (
  id text PRIMARY KEY,
  name text NOT NULL,
  loginemail text NOT NULL UNIQUE,
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

INSERT INTO public.supplement_suppliers (id,name,loginemail)
VALUES ('protein-world','Protein World','yadnesh@proteinworld.in');

CREATE TABLE public.supplement_products (
  id text PRIMARY KEY,
  supplier text NOT NULL REFERENCES public.supplement_suppliers(id),
  name text NOT NULL,
  sku text,
  sellpricepaise integer NOT NULL CHECK (sellpricepaise >= 0),
  supplierpricepaise integer NOT NULL CHECK (supplierpricepaise >= 0),
  active integer NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  createdat text NOT NULL
);
CREATE UNIQUE INDEX supplement_product_supplier_sku ON public.supplement_products(supplier,lower(sku)) WHERE sku IS NOT NULL AND sku <> '';

CREATE TABLE public.supplement_stock_movements (
  id text PRIMARY KEY,
  product text NOT NULL REFERENCES public.supplement_products(id),
  kind text NOT NULL CHECK (kind IN ('received','returned','adjustment')),
  delta integer NOT NULL CHECK (delta <> 0),
  note text NOT NULL DEFAULT '',
  recordedat text NOT NULL,
  recordedby text NOT NULL,
  CHECK ((kind='received' AND delta>0) OR (kind='returned' AND delta<0) OR kind='adjustment')
);
CREATE INDEX supplement_stock_product ON public.supplement_stock_movements(product);

CREATE TABLE public.supplement_sales (
  id text PRIMARY KEY,
  product text NOT NULL REFERENCES public.supplement_products(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  sellunitpaise integer NOT NULL CHECK (sellunitpaise >= 0),
  supplierunitpaise integer NOT NULL CHECK (supplierunitpaise >= 0),
  soldon text NOT NULL,
  recordedat text NOT NULL,
  recordedby text NOT NULL,
  voidedat text,
  voidreason text
);
CREATE INDEX supplement_sales_product ON public.supplement_sales(product);

CREATE TABLE public.supplement_settlements (
  id text PRIMARY KEY,
  supplier text NOT NULL REFERENCES public.supplement_suppliers(id),
  amountpaise integer NOT NULL CHECK (amountpaise > 0),
  paidon text NOT NULL,
  method text NOT NULL,
  note text NOT NULL DEFAULT '',
  recordedat text NOT NULL,
  recordedby text NOT NULL,
  voidedat text,
  voidreason text
);
CREATE INDEX supplement_settlements_supplier ON public.supplement_settlements(supplier);

ALTER TABLE public.supplement_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplement_settlements ENABLE ROW LEVEL SECURITY;

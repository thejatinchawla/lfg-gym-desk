CREATE TABLE public.supplement_product_images (
  product text PRIMARY KEY REFERENCES public.supplement_products(id) ON DELETE CASCADE,
  imagebase64 text NOT NULL,
  updatedat text NOT NULL
);
ALTER TABLE public.supplement_product_images ENABLE ROW LEVEL SECURITY;

UPDATE public.supplement_suppliers
SET loginemail = 'yadnesh@lfgfitness.com'
WHERE id = 'protein-world';

DELETE FROM public.supplement_supplier_logins
WHERE email IN ('yadnesh@proteinworld.com', 'yadnesh@lfgfitness.com');

CREATE TABLE supplement_product_images (product text PRIMARY KEY NOT NULL REFERENCES supplement_products(id), imageBase64 text NOT NULL, updatedAt text NOT NULL);

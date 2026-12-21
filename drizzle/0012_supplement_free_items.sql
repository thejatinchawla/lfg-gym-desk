ALTER TABLE supplement_sales ADD COLUMN kind text NOT NULL DEFAULT 'sale';
ALTER TABLE supplement_sales ADD COLUMN recipientType text;
ALTER TABLE supplement_sales ADD COLUMN recipientName text;

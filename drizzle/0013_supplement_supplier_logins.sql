ALTER TABLE terms ADD COLUMN fingerprintAccessApprovedAt text;
ALTER TABLE terms ADD COLUMN fingerprintAccessApprovedBy text;
CREATE TABLE supplement_supplier_logins (
  email text PRIMARY KEY NOT NULL,
  supplier text NOT NULL REFERENCES supplement_suppliers(id),
  active integer NOT NULL
);

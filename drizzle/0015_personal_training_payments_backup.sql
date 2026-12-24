CREATE TABLE personal_training_payments (
  id text PRIMARY KEY NOT NULL,
  client_name text NOT NULL,
  amountPaise integer NOT NULL,
  method text NOT NULL,
  paidOn text NOT NULL,
  recordedAt text NOT NULL,
  recordedBy text NOT NULL,
  voidedAt text
);

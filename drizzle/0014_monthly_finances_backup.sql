CREATE TABLE monthly_finances (
  month text PRIMARY KEY NOT NULL,
  pt_paise integer NOT NULL,
  rent_paise integer NOT NULL,
  electricity_paise integer NOT NULL,
  trainer_paise integer NOT NULL,
  housekeeping_paise integer NOT NULL,
  maintenance_paise integer NOT NULL,
  revision text NOT NULL
);

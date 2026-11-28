CREATE TABLE `k30_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`serial` text NOT NULL,
	`readerId` integer NOT NULL,
	`revision` text NOT NULL,
	`outcome` text NOT NULL,
	`at` text NOT NULL
);

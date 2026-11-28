CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`termId` text NOT NULL,
	`amountPaise` integer NOT NULL,
	`method` text NOT NULL,
	`paidOn` text NOT NULL,
	`recordedBy` text NOT NULL,
	`recordedAt` text NOT NULL,
	FOREIGN KEY (`termId`) REFERENCES `terms`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payment_term` ON `payments` (`termId`);
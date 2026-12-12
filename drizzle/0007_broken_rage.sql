ALTER TABLE `members` ADD `fingerprintEnrolled` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `members` ADD `fingerprintCheckedAt` text;
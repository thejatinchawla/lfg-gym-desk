ALTER TABLE `members` ADD `createKey` text;--> statement-breakpoint
CREATE UNIQUE INDEX `members_createKey_unique` ON `members` (`createKey`);
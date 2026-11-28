CREATE TABLE `entries` (
	`id` text PRIMARY KEY NOT NULL,
	`readerId` integer NOT NULL,
	`name` text NOT NULL,
	`source` text NOT NULL,
	`decision` text NOT NULL,
	`at` text NOT NULL,
	`day` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `entry_day` ON `entries` (`day`,`source`);--> statement-breakpoint
CREATE TABLE `members` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`paused` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `terms` (
	`id` text PRIMARY KEY NOT NULL,
	`member` integer NOT NULL,
	`plan` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `term_member_start` ON `terms` (`member`,`start`);
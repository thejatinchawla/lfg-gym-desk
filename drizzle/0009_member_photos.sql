ALTER TABLE `terms` ADD COLUMN `agreedPricePaise` integer;
ALTER TABLE `terms` ADD COLUMN `listPricePaise` integer;
CREATE TABLE `member_photos` (
  `member` integer PRIMARY KEY NOT NULL REFERENCES `members`(`id`),
  `imageBase64` text NOT NULL,
  `updatedAt` text NOT NULL
);

CREATE TABLE `door_unlocks` (
 `id` text PRIMARY KEY NOT NULL,
 `serial` text NOT NULL,
 `requestedBy` text NOT NULL,
 `requestedAt` text NOT NULL,
 `expiresAt` text NOT NULL,
 `status` text NOT NULL,
 `completedAt` text
);
CREATE INDEX `door_unlocks_pending` ON `door_unlocks` (`serial`,`status`,`requestedAt`);

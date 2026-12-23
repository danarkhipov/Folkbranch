CREATE TABLE `page_ydocs` (
	`page_id` text PRIMARY KEY NOT NULL,
	`epoch` text NOT NULL,
	`state` blob NOT NULL,
	`json_hash` text NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `page_yupdates` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`page_id` text NOT NULL,
	`epoch` text NOT NULL,
	`update` blob NOT NULL,
	`user_id` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `page_yupdates_page` ON `page_yupdates` (`page_id`,`id`);--> statement-breakpoint
CREATE TABLE `sync_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`at` integer NOT NULL,
	`result` text,
	`temp_id` text,
	`real_id` text
);
--> statement-breakpoint
CREATE INDEX `sync_receipts_at` ON `sync_receipts` (`at`);--> statement-breakpoint
CREATE INDEX `sync_receipts_temp` ON `sync_receipts` (`user_id`,`temp_id`);
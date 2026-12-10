CREATE TABLE `ties` (
	`id` text PRIMARY KEY NOT NULL,
	`a_id` text NOT NULL,
	`b_id` text NOT NULL,
	`kind` text NOT NULL,
	`direction` text DEFAULT 'mutual' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`date_from` text DEFAULT '' NOT NULL,
	`date_to` text DEFAULT '' NOT NULL,
	`source` text DEFAULT '' NOT NULL,
	`certainty` text DEFAULT '' NOT NULL,
	`visibility` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ties_a` ON `ties` (`a_id`);--> statement-breakpoint
CREATE INDEX `ties_b` ON `ties` (`b_id`);--> statement-breakpoint
ALTER TABLE `marker_kinds` ADD `scope` text DEFAULT 'person' NOT NULL;
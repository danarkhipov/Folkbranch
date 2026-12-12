CREATE TABLE `marker_kinds` (
	`id` text PRIMARY KEY NOT NULL,
	`builtin` integer DEFAULT false NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`color` text DEFAULT '' NOT NULL,
	`icon` text DEFAULT '' NOT NULL,
	`sensitive` integer DEFAULT false NOT NULL,
	`hidden` integer DEFAULT false NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `persons` ADD `markers` text DEFAULT '[]' NOT NULL;
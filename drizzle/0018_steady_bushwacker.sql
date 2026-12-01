ALTER TABLE `chronicle` ADD `shape_kind` text;
--> statement-breakpoint
UPDATE `chronicle` SET `shape_kind` = CASE WHEN json_valid(`shape`) THEN json_extract(`shape`, '$.kind') ELSE NULL END WHERE `shape` IS NOT NULL;

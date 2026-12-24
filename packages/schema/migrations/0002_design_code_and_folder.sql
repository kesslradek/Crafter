PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_design` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`intended_use` text,
	`room_conditions` text,
	`folder_path` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "design_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "design_code_check" CHECK((code GLOB '[A-Z][A-Z]-[0-9][0-9][0-9]' OR code GLOB '[A-Z][A-Z][A-Z]-[0-9][0-9][0-9]' OR code GLOB '[A-Z][A-Z][A-Z][A-Z]-[0-9][0-9][0-9]') AND code NOT GLOB '*-000'),
	CONSTRAINT "design_folder_path_check" CHECK((folder_path = 'designs/' || code OR (folder_path GLOB 'designs/' || code || '-[a-z0-9]*' AND substr(folder_path, length(code) + 10) NOT GLOB '*[^a-z0-9-]*'))),
	CONSTRAINT "design_created_at_check" CHECK(created_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z')
);
--> statement-breakpoint
INSERT INTO `__new_design`("id", "code", "name", "intended_use", "room_conditions", "folder_path", "created_at") SELECT "id", "code", "name", "intended_use", "room_conditions", 'designs/' || "code", "created_at" FROM `design`;--> statement-breakpoint
DROP TABLE `design`;--> statement-breakpoint
ALTER TABLE `__new_design` RENAME TO `design`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `design_code_unique` ON `design` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `design_folder_path_unique` ON `design` (`folder_path`);
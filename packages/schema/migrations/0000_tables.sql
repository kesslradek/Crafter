CREATE TABLE `code_counter` (
	`id` text PRIMARY KEY NOT NULL,
	`design_id` text NOT NULL,
	`prefix` text NOT NULL,
	`last_number` integer NOT NULL,
	FOREIGN KEY (`design_id`) REFERENCES `design`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "code_counter_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "code_counter_prefix_check" CHECK(prefix IN ('P', 'J', 'D', 'S', 'C', 'I', 'PH', 'N')),
	CONSTRAINT "code_counter_last_number_check" CHECK(last_number >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `code_counter_design_prefix_unique` ON `code_counter` (`design_id`,`prefix`);--> statement-breakpoint
CREATE TABLE `design` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`intended_use` text,
	`room_conditions` text,
	`created_at` text NOT NULL,
	CONSTRAINT "design_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "design_created_at_check" CHECK(created_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `design_code_unique` ON `design` (`code`);--> statement-breakpoint
CREATE TABLE `layer` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	CONSTRAINT "layer_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "layer_code_check" CHECK(code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9-]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `layer_code_unique` ON `layer` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `layer_sort_order_unique` ON `layer` (`sort_order`);--> statement-breakpoint
CREATE TABLE `material` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`latin_name` text,
	`czech_name` text,
	`is_common` integer NOT NULL,
	`density_kg_m3` real,
	`hardness_kn` real,
	`steam_bending_rating` integer,
	`outdoor_rating` integer,
	`durability_class_min` integer,
	`durability_class_max` integer,
	`outdoor_note` text,
	`caution_note` text,
	`typical_uses` text NOT NULL,
	CONSTRAINT "material_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "material_code_check" CHECK(code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "material_is_common_check" CHECK(is_common IN (0, 1)),
	CONSTRAINT "material_density_check" CHECK(density_kg_m3 > 0),
	CONSTRAINT "material_hardness_check" CHECK(hardness_kn > 0),
	CONSTRAINT "material_steam_bending_check" CHECK(steam_bending_rating BETWEEN 1 AND 4),
	CONSTRAINT "material_outdoor_check" CHECK(outdoor_rating BETWEEN 1 AND 4),
	CONSTRAINT "material_durability_check" CHECK((durability_class_min IS NULL) = (durability_class_max IS NULL) AND durability_class_min BETWEEN 1 AND 5 AND durability_class_max BETWEEN durability_class_min AND 5),
	CONSTRAINT "material_typical_uses_check" CHECK(json_valid(typical_uses) AND json_type(typical_uses) = 'array')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `material_code_unique` ON `material` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `material_name_unique` ON `material` (`name`);--> statement-breakpoint
CREATE TABLE `parameter` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`model_sha256` text NOT NULL,
	`name` text NOT NULL,
	`value_mm` real,
	`value_deg` real,
	`value_number` real,
	`comment` text,
	FOREIGN KEY (`revision_id`,`model_sha256`) REFERENCES `revision`(`id`,`model_sha256`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "parameter_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "parameter_one_value_check" CHECK((value_mm IS NOT NULL) + (value_deg IS NOT NULL) + (value_number IS NOT NULL) = 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `parameter_revision_name_unique` ON `parameter` (`revision_id`,`name`);--> statement-breakpoint
CREATE TABLE `part` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text,
	`material_id` text,
	`same_as_part_id` text,
	`rough_length_mm` real,
	`rough_width_mm` real,
	`rough_thickness_mm` real,
	FOREIGN KEY (`id`) REFERENCES `plan_object`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`material_id`) REFERENCES `material`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`same_as_part_id`) REFERENCES `part`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "part_kind_check" CHECK(kind IN ('made', 'bought', 'natural')),
	CONSTRAINT "part_same_as_check" CHECK(same_as_part_id <> id),
	CONSTRAINT "part_follower_check" CHECK((same_as_part_id IS NULL) = (kind IS NOT NULL) AND (same_as_part_id IS NULL OR (material_id IS NULL AND rough_length_mm IS NULL AND rough_width_mm IS NULL AND rough_thickness_mm IS NULL))),
	CONSTRAINT "part_rough_size_check" CHECK(rough_length_mm > 0 AND rough_width_mm > 0 AND rough_thickness_mm > 0)
);
--> statement-breakpoint
CREATE INDEX `part_material_index` ON `part` (`material_id`);--> statement-breakpoint
CREATE INDEX `part_same_as_index` ON `part` (`same_as_part_id`);--> statement-breakpoint
CREATE TABLE `plan_object` (
	`id` text PRIMARY KEY NOT NULL,
	`revision_id` text NOT NULL,
	`code` text NOT NULL,
	`object_type` text NOT NULL,
	`layer_id` text NOT NULL,
	`trade_id` text,
	`origin_id` text,
	FOREIGN KEY (`revision_id`) REFERENCES `revision`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`layer_id`) REFERENCES `layer`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`trade_id`) REFERENCES `trade`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`origin_id`) REFERENCES `plan_object`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "plan_object_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "plan_object_type_check" CHECK(object_type IN ('part', 'joint', 'dimension', 'step', 'check', 'item', 'placeholder', 'note')),
	CONSTRAINT "plan_object_code_check" CHECK(CASE object_type WHEN 'part' THEN (substr(code, 1, 2) = 'P-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'joint' THEN (substr(code, 1, 2) = 'J-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'dimension' THEN (substr(code, 1, 2) = 'D-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'step' THEN (substr(code, 1, 2) = 'S-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'check' THEN (substr(code, 1, 2) = 'C-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'item' THEN (substr(code, 1, 2) = 'I-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') WHEN 'placeholder' THEN (substr(code, 1, 3) = 'PH-' AND length(substr(code, 4)) >= 3 AND substr(code, 4) NOT GLOB '*[^0-9]*' AND (length(substr(code, 4)) = 3 OR substr(substr(code, 4), 1, 1) <> '0') AND substr(code, 4) <> '000') WHEN 'note' THEN (substr(code, 1, 2) = 'N-' AND length(substr(code, 3)) >= 3 AND substr(code, 3) NOT GLOB '*[^0-9]*' AND (length(substr(code, 3)) = 3 OR substr(substr(code, 3), 1, 1) <> '0') AND substr(code, 3) <> '000') ELSE 0 END),
	CONSTRAINT "plan_object_origin_check" CHECK(origin_id <> id)
);
--> statement-breakpoint
CREATE INDEX `plan_object_layer_index` ON `plan_object` (`layer_id`);--> statement-breakpoint
CREATE INDEX `plan_object_trade_index` ON `plan_object` (`trade_id`);--> statement-breakpoint
CREATE INDEX `plan_object_origin_index` ON `plan_object` (`origin_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `plan_object_revision_code_unique` ON `plan_object` (`revision_id`,`code`);--> statement-breakpoint
CREATE TABLE `revision` (
	`id` text PRIMARY KEY NOT NULL,
	`design_id` text NOT NULL,
	`number` integer NOT NULL,
	`status` text NOT NULL,
	`model_sha256` text,
	`freecad_version` text,
	`created_at` text NOT NULL,
	`released_at` text,
	`snapshot_sha256` text,
	FOREIGN KEY (`design_id`) REFERENCES `design`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "revision_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "revision_number_check" CHECK(number >= 1),
	CONSTRAINT "revision_status_check" CHECK(status IN ('draft', 'released', 'superseded')),
	CONSTRAINT "revision_model_sha256_check" CHECK(length(model_sha256) = 64 AND model_sha256 NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "revision_snapshot_sha256_check" CHECK(length(snapshot_sha256) = 64 AND snapshot_sha256 NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "revision_created_at_check" CHECK(created_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
	CONSTRAINT "revision_released_at_check" CHECK(released_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
	CONSTRAINT "revision_release_check" CHECK((status = 'draft') = (released_at IS NULL) AND (status = 'draft' OR (model_sha256 IS NOT NULL AND snapshot_sha256 IS NOT NULL)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `revision_one_draft_per_design` ON `revision` (`design_id`) WHERE status = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX `revision_design_number_unique` ON `revision` (`design_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `revision_id_model_sha256_unique` ON `revision` (`id`,`model_sha256`);--> statement-breakpoint
CREATE TABLE `trade` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`qualification` text,
	CONSTRAINT "trade_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "trade_code_check" CHECK(code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9-]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trade_code_unique` ON `trade` (`code`);
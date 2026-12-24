PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_part` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text,
	`material_id` text,
	`same_as_part_id` text,
	`rough_length_mm` real,
	`rough_width_mm` real,
	`rough_thickness_mm` real,
	`grain_direction_x` real,
	`grain_direction_y` real,
	`grain_direction_z` real,
	`length_parameter_name` text,
	`typed_length_mm` real,
	`is_standing_alone` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`id`) REFERENCES `plan_object`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`material_id`) REFERENCES `material`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`same_as_part_id`) REFERENCES `part`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "part_kind_check" CHECK(kind IN ('made', 'bought', 'natural')),
	CONSTRAINT "part_same_as_check" CHECK(same_as_part_id <> id),
	CONSTRAINT "part_follower_check" CHECK((same_as_part_id IS NULL) = (kind IS NOT NULL) AND (same_as_part_id IS NULL OR (material_id IS NULL AND rough_length_mm IS NULL AND rough_width_mm IS NULL AND rough_thickness_mm IS NULL AND grain_direction_x IS NULL AND length_parameter_name IS NULL AND typed_length_mm IS NULL AND is_standing_alone = 0))),
	CONSTRAINT "part_rough_size_check" CHECK((rough_length_mm IS NULL) = (rough_width_mm IS NULL) AND (rough_width_mm IS NULL) = (rough_thickness_mm IS NULL) AND rough_length_mm > 0 AND rough_width_mm > 0 AND rough_thickness_mm > 0),
	CONSTRAINT "part_grain_direction_check" CHECK((grain_direction_x IS NULL) = (grain_direction_y IS NULL) AND (grain_direction_y IS NULL) = (grain_direction_z IS NULL) AND abs(grain_direction_x * grain_direction_x + grain_direction_y * grain_direction_y + grain_direction_z * grain_direction_z - 1) < 0.000001),
	CONSTRAINT "part_length_source_check" CHECK((length_parameter_name IS NULL OR typed_length_mm IS NULL) AND length(length_parameter_name) > 0 AND typed_length_mm > 0),
	CONSTRAINT "part_is_standing_alone_check" CHECK(is_standing_alone IN (0, 1))
);
--> statement-breakpoint
INSERT INTO `__new_part`("id", "kind", "material_id", "same_as_part_id", "rough_length_mm", "rough_width_mm", "rough_thickness_mm", "grain_direction_x", "grain_direction_y", "grain_direction_z", "length_parameter_name", "typed_length_mm", "is_standing_alone") SELECT "id", "kind", "material_id", "same_as_part_id", "rough_length_mm", "rough_width_mm", "rough_thickness_mm", NULL, NULL, NULL, NULL, NULL, 0 FROM `part`;--> statement-breakpoint
DROP TABLE `part`;--> statement-breakpoint
ALTER TABLE `__new_part` RENAME TO `part`;--> statement-breakpoint
CREATE INDEX `part_material_index` ON `part` (`material_id`);--> statement-breakpoint
CREATE INDEX `part_same_as_index` ON `part` (`same_as_part_id`);--> statement-breakpoint
CREATE TABLE `__new_material` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`latin_name` text,
	`czech_name` text,
	`is_wood` integer NOT NULL,
	`is_common` integer,
	`density_kg_m3` real,
	`hardness_kn` real,
	`steam_bending_rating` integer,
	`outdoor_rating` integer,
	`durability_class_min` integer,
	`durability_class_max` integer,
	`outdoor_note` text,
	`caution_note` text,
	`typical_uses` text NOT NULL,
	`added_at` text,
	CONSTRAINT "material_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "material_code_check" CHECK(code GLOB '[a-z]*' AND code NOT GLOB '*[^a-z0-9-]*'),
	CONSTRAINT "material_is_common_check" CHECK(is_common IN (0, 1)),
	CONSTRAINT "material_density_check" CHECK(density_kg_m3 > 0),
	CONSTRAINT "material_hardness_check" CHECK(hardness_kn > 0),
	CONSTRAINT "material_steam_bending_check" CHECK(steam_bending_rating BETWEEN 1 AND 4),
	CONSTRAINT "material_outdoor_check" CHECK(outdoor_rating BETWEEN 1 AND 4),
	CONSTRAINT "material_durability_check" CHECK((durability_class_min IS NULL) = (durability_class_max IS NULL) AND durability_class_min BETWEEN 1 AND 5 AND durability_class_max BETWEEN durability_class_min AND 5),
	CONSTRAINT "material_typical_uses_check" CHECK(json_valid(typical_uses) AND json_type(typical_uses) = 'array'),
	CONSTRAINT "material_is_wood_check" CHECK(is_wood IN (0, 1)),
	CONSTRAINT "material_added_at_check" CHECK(added_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
	CONSTRAINT "material_wood_check" CHECK((is_wood = 1) = (is_common IS NOT NULL) AND (added_at IS NULL OR is_wood = 0))
);
--> statement-breakpoint
INSERT INTO `__new_material`("id", "code", "name", "latin_name", "czech_name", "is_wood", "is_common", "density_kg_m3", "hardness_kn", "steam_bending_rating", "outdoor_rating", "durability_class_min", "durability_class_max", "outdoor_note", "caution_note", "typical_uses", "added_at") SELECT "id", "code", "name", "latin_name", "czech_name", 1, "is_common", "density_kg_m3", "hardness_kn", "steam_bending_rating", "outdoor_rating", "durability_class_min", "durability_class_max", "outdoor_note", "caution_note", "typical_uses", NULL FROM `material`;--> statement-breakpoint
DROP TABLE `material`;--> statement-breakpoint
ALTER TABLE `__new_material` RENAME TO `material`;--> statement-breakpoint
CREATE UNIQUE INDEX `material_code_unique` ON `material` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `material_name_unique` ON `material` (`name`);--> statement-breakpoint
CREATE TABLE `__new_design` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`intended_use` text,
	`room_conditions` text,
	`target_moisture_content_pct` real,
	`folder_path` text NOT NULL,
	`created_at` text NOT NULL,
	CONSTRAINT "design_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "design_code_check" CHECK((code GLOB '[A-Z][A-Z]-[0-9][0-9][0-9]' OR code GLOB '[A-Z][A-Z][A-Z]-[0-9][0-9][0-9]' OR code GLOB '[A-Z][A-Z][A-Z][A-Z]-[0-9][0-9][0-9]') AND code NOT GLOB '*-000'),
	CONSTRAINT "design_folder_path_check" CHECK((folder_path = 'designs/' || code OR (folder_path GLOB 'designs/' || code || '-[a-z0-9]*' AND substr(folder_path, length(code) + 10) NOT GLOB '*[^a-z0-9-]*'))),
	CONSTRAINT "design_created_at_check" CHECK(created_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
	CONSTRAINT "design_target_moisture_content_check" CHECK(target_moisture_content_pct BETWEEN 3 AND 30)
);
--> statement-breakpoint
INSERT INTO `__new_design`("id", "code", "name", "intended_use", "room_conditions", "target_moisture_content_pct", "folder_path", "created_at") SELECT "id", "code", "name", "intended_use", "room_conditions", NULL, "folder_path", "created_at" FROM `design`;--> statement-breakpoint
DROP TABLE `design`;--> statement-breakpoint
ALTER TABLE `__new_design` RENAME TO `design`;--> statement-breakpoint
CREATE UNIQUE INDEX `design_code_unique` ON `design` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `design_folder_path_unique` ON `design` (`folder_path`);;--> statement-breakpoint
PRAGMA foreign_keys=ON;
--> statement-breakpoint
-- Hand-written, appended to the generated rebuilds (schema README, "A table rebuild drops its
-- triggers"). The copies above are corrected by hand: every existing material is a seeded wood
-- (is_wood 1, added_at NULL), and the new part and design columns start empty. Rebuilding part
-- dropped its five triggers of migration 0001; they are recreated exactly as they were.
CREATE TRIGGER part_draft_only_insert BEFORE INSERT ON part
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = NEW.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part'); END;
--> statement-breakpoint
CREATE TRIGGER part_draft_only_update BEFORE UPDATE ON part
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = OLD.id) <> 'draft'
  OR (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = NEW.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part'); END;
--> statement-breakpoint
CREATE TRIGGER part_draft_only_delete BEFORE DELETE ON part
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = OLD.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part'); END;
--> statement-breakpoint
CREATE TRIGGER part_object_type_insert BEFORE INSERT ON part
WHEN (SELECT object_type FROM plan_object WHERE id = NEW.id) <> 'part'
BEGIN SELECT RAISE(ABORT, 'crafter:object_type_mismatch:part'); END;
--> statement-breakpoint
CREATE TRIGGER part_id_immutable BEFORE UPDATE OF id ON part
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'crafter:immutable:part'); END;

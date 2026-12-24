CREATE TABLE `part_geometry` (
	`id` text PRIMARY KEY NOT NULL,
	`object_name` text NOT NULL,
	`label` text NOT NULL,
	`shape_fingerprint` text,
	`placement_fingerprint` text,
	`volume_mm3` real,
	`area_mm2` real,
	`centre_x_mm` real,
	`centre_y_mm` real,
	`centre_z_mm` real,
	`finished_size_min_mm` real,
	`finished_size_mid_mm` real,
	`finished_size_max_mm` real,
	`finished_size_axes` text,
	`recorded_at` text NOT NULL,
	FOREIGN KEY (`id`) REFERENCES `part`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "part_geometry_id_check" CHECK(length(id) = 26 AND id NOT GLOB '*[^0-9A-HJKMNP-TV-Z]*'),
	CONSTRAINT "part_geometry_recorded_at_check" CHECK(recorded_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z'),
	CONSTRAINT "part_geometry_measures_check" CHECK((volume_mm3 IS NULL) = (area_mm2 IS NULL) AND volume_mm3 >= 0 AND area_mm2 >= 0),
	CONSTRAINT "part_geometry_centre_check" CHECK((centre_x_mm IS NULL) = (centre_y_mm IS NULL) AND (centre_y_mm IS NULL) = (centre_z_mm IS NULL)),
	CONSTRAINT "part_geometry_finished_size_check" CHECK((finished_size_min_mm IS NULL) = (finished_size_mid_mm IS NULL) AND (finished_size_mid_mm IS NULL) = (finished_size_max_mm IS NULL) AND (finished_size_max_mm IS NULL) = (finished_size_axes IS NULL) AND 0 <= finished_size_min_mm AND finished_size_min_mm <= finished_size_mid_mm AND finished_size_mid_mm <= finished_size_max_mm),
	CONSTRAINT "part_geometry_finished_size_axes_check" CHECK(json_valid(finished_size_axes) AND json_type(finished_size_axes) = 'array' AND json_array_length(finished_size_axes) = 3)
);
--> statement-breakpoint
-- Hand-written, appended to the generated table: guidelines section 8, rule 4, as in
-- migration 0001. part_geometry's id is its part's id, which is the plan_object row,
-- so it finds its revision through the supertype, like part.
CREATE TRIGGER part_geometry_draft_only_insert BEFORE INSERT ON part_geometry
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = NEW.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part_geometry'); END;
--> statement-breakpoint
CREATE TRIGGER part_geometry_draft_only_update BEFORE UPDATE ON part_geometry
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = OLD.id) <> 'draft'
  OR (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = NEW.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part_geometry'); END;
--> statement-breakpoint
CREATE TRIGGER part_geometry_draft_only_delete BEFORE DELETE ON part_geometry
WHEN (SELECT r.status FROM plan_object o JOIN revision r ON r.id = o.revision_id WHERE o.id = OLD.id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:part_geometry'); END;
--> statement-breakpoint
CREATE TRIGGER part_geometry_id_immutable BEFORE UPDATE OF id ON part_geometry
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'crafter:immutable:part_geometry'); END;

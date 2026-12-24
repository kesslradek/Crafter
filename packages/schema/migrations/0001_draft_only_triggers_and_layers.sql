-- Hand-written: drizzle-kit cannot express triggers or seed rows.
-- Guidelines section 8, rule 4: a released revision is read-only. The command
-- layer refuses, and these triggers refuse again. Pattern, repeated for every
-- plan table: three triggers named <table>_draft_only_<insert|update|delete>,
-- each finding the row's revision status and raising
-- 'crafter:revision_not_draft:<table>' unless it is 'draft'. An update checks
-- both the old and the new revision, so a row cannot be moved out of or into
-- a frozen revision. A missing revision gives NULL, the trigger stays quiet,
-- and the foreign key refuses instead.
CREATE TRIGGER plan_object_draft_only_insert BEFORE INSERT ON plan_object
WHEN (SELECT status FROM revision WHERE id = NEW.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:plan_object'); END;
--> statement-breakpoint
CREATE TRIGGER plan_object_draft_only_update BEFORE UPDATE ON plan_object
WHEN (SELECT status FROM revision WHERE id = OLD.revision_id) <> 'draft'
  OR (SELECT status FROM revision WHERE id = NEW.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:plan_object'); END;
--> statement-breakpoint
CREATE TRIGGER plan_object_draft_only_delete BEFORE DELETE ON plan_object
WHEN (SELECT status FROM revision WHERE id = OLD.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:plan_object'); END;
--> statement-breakpoint
-- A subtype of plan_object finds its revision through the supertype row.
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
CREATE TRIGGER parameter_draft_only_insert BEFORE INSERT ON parameter
WHEN (SELECT status FROM revision WHERE id = NEW.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:parameter'); END;
--> statement-breakpoint
CREATE TRIGGER parameter_draft_only_update BEFORE UPDATE ON parameter
WHEN (SELECT status FROM revision WHERE id = OLD.revision_id) <> 'draft'
  OR (SELECT status FROM revision WHERE id = NEW.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:parameter'); END;
--> statement-breakpoint
CREATE TRIGGER parameter_draft_only_delete BEFORE DELETE ON parameter
WHEN (SELECT status FROM revision WHERE id = OLD.revision_id) <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_not_draft:parameter'); END;
--> statement-breakpoint
-- The revision row itself is frozen once it leaves draft. The only change left
-- is released to superseded. A column added to revision later must be added to
-- revision_frozen_update.
CREATE TRIGGER revision_frozen_update BEFORE UPDATE ON revision
WHEN OLD.status <> 'draft' AND (
  NOT (OLD.status = 'released' AND NEW.status = 'superseded')
  OR NEW.id IS NOT OLD.id
  OR NEW.design_id IS NOT OLD.design_id
  OR NEW.number IS NOT OLD.number
  OR NEW.model_sha256 IS NOT OLD.model_sha256
  OR NEW.freecad_version IS NOT OLD.freecad_version
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.released_at IS NOT OLD.released_at
  OR NEW.snapshot_sha256 IS NOT OLD.snapshot_sha256
)
BEGIN SELECT RAISE(ABORT, 'crafter:revision_frozen:revision'); END;
--> statement-breakpoint
CREATE TRIGGER revision_frozen_delete BEFORE DELETE ON revision
WHEN OLD.status <> 'draft'
BEGIN SELECT RAISE(ABORT, 'crafter:revision_frozen:revision'); END;
--> statement-breakpoint
-- A part row must sit on a plan_object of type 'part', and neither side may
-- change identity afterwards.
CREATE TRIGGER part_object_type_insert BEFORE INSERT ON part
WHEN (SELECT object_type FROM plan_object WHERE id = NEW.id) <> 'part'
BEGIN SELECT RAISE(ABORT, 'crafter:object_type_mismatch:part'); END;
--> statement-breakpoint
CREATE TRIGGER part_id_immutable BEFORE UPDATE OF id ON part
WHEN NEW.id IS NOT OLD.id
BEGIN SELECT RAISE(ABORT, 'crafter:immutable:part'); END;
--> statement-breakpoint
CREATE TRIGGER plan_object_type_immutable BEFORE UPDATE OF object_type ON plan_object
WHEN NEW.object_type IS NOT OLD.object_type
BEGIN SELECT RAISE(ABORT, 'crafter:immutable:plan_object'); END;
--> statement-breakpoint
-- The six fixed layers (FR-37; design system README, "Layers"). The app cannot
-- work without them, so the migration inserts them, not library seeding. The
-- code matches the design-system token: layer-<code>.
INSERT INTO layer (id, code, name, sort_order) VALUES
  ('01MAM8ZCJTHK0BC093QCV8C977', 'base', 'Shared base', 1),
  ('01MAM8ZCJVYKT8XK590CBC33W0', 'wood', 'Wood', 2),
  ('01MAM8ZCJVYKT8XK590CBC33W1', 'electrical', 'Electrical', 3),
  ('01MAM8ZCJVYKT8XK590CBC33W2', 'stone', 'Stone and metal', 4),
  ('01MAM8ZCJVYKT8XK590CBC33W3', 'finish', 'Finish', 5),
  ('01MAM8ZCJVYKT8XK590CBC33W4', 'safety', 'Safety', 6);

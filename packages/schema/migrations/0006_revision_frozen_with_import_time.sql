-- `imported_at` (migration 0005) joins the columns a released revision may not change (schema
-- README: a column added to revision is added to revision_frozen_update). Otherwise as migration
-- 0001 wrote it.
DROP TRIGGER revision_frozen_update;
--> statement-breakpoint
CREATE TRIGGER revision_frozen_update BEFORE UPDATE ON revision
WHEN OLD.status <> 'draft' AND (
  NOT (OLD.status = 'released' AND NEW.status = 'superseded')
  OR NEW.id IS NOT OLD.id
  OR NEW.design_id IS NOT OLD.design_id
  OR NEW.number IS NOT OLD.number
  OR NEW.model_sha256 IS NOT OLD.model_sha256
  OR NEW.freecad_version IS NOT OLD.freecad_version
  OR NEW.imported_at IS NOT OLD.imported_at
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.released_at IS NOT OLD.released_at
  OR NEW.snapshot_sha256 IS NOT OLD.snapshot_sha256
)
BEGIN SELECT RAISE(ABORT, 'crafter:revision_frozen:revision'); END;

-- revision.imported_at: when the model the revision holds was last imported (roadmap V1.7, V1.10).
-- Added in place rather than by drizzle-kit's table rebuild: renaming a rebuilt `revision` fails,
-- because the draft-only triggers of the plan tables name it. SQLite takes CHECK constraints on an
-- added column; these are the two table checks of src/tables.ts, written on the column.
ALTER TABLE `revision` ADD COLUMN `imported_at` text
  CONSTRAINT "revision_imported_at_check" CHECK(imported_at GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]T[0-2][0-9]:[0-5][0-9]:[0-5][0-9].[0-9][0-9][0-9]Z')
  CONSTRAINT "revision_imported_check" CHECK(imported_at IS NULL OR freecad_version IS NOT NULL);

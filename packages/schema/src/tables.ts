// The tables of one library database (guidelines sections 5.3 and 6). Column
// names are written out in snake_case; TypeScript sees the same fields in
// camelCase. Triggers live in hand-written migrations (see the README), because
// drizzle-kit cannot express them.
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  real,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import { codePrefixes, partKinds, planObjectTypes, revisionStatuses } from './closed-sets.ts';
import {
  booleanCheck,
  designCodeCheck,
  designFolderCheck,
  inSet,
  lookupCodeCheck,
  planObjectCodeCheck,
  sha256Check,
  ulidCheck,
  utcTimestampCheck,
} from './sql-checks.ts';

/** The primary key of every table: a ULID as text (guidelines section 5.3). */
const id = () => text('id').primaryKey();

// ---------------------------------------------------------------------------
// Library: shared by all designs
// ---------------------------------------------------------------------------

/** The six fixed layers (FR-37). Inserted by the migration, never by the app. */
export const layer = sqliteTable(
  'layer',
  {
    id: id(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().unique(),
  },
  () => [check('layer_id_check', ulidCheck('id')), check('layer_code_check', lookupCodeCheck('code'))],
);

/** Who does the work and the qualification it needs (FR-31). An open list. */
export const trade = sqliteTable(
  'trade',
  {
    id: id(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    qualification: text('qualification'),
  },
  () => [check('trade_id_check', ulidCheck('id')), check('trade_code_check', lookupCodeCheck('code'))],
);

/**
 * Woods and other materials. Seeded from the design system's `wood-types.json`.
 * The wood properties are nullable so that a non-wood material does not need
 * them; every seeded wood has them all. Since migration 0004 (roadmap V1 D12)
 * the owner can add a material: a name and, if known, a density. Such a row has
 * `added_at` set and `is_wood` 0; a seeded wood has `added_at` null and `is_wood` 1.
 */
export const material = sqliteTable(
  'material',
  {
    id: id(),
    code: text('code').notNull().unique(),
    name: text('name').notNull().unique(),
    latinName: text('latin_name'),
    czechName: text('czech_name'),
    /**
     * Whether this is a wood from the design system's wood table (D12, D16): grain and rough
     * size apply only to a made part whose material is a wood. Every owner-added material is not.
     */
    isWood: integer('is_wood', { mode: 'boolean' }).notNull(),
    /** The design system's "Common" group, as opposed to "Specific use". Woods only. */
    isCommon: integer('is_common', { mode: 'boolean' }),
    /** At about 12 % moisture content, typical. */
    densityKgM3: real('density_kg_m3'),
    /** Janka side hardness, typical. */
    hardnessKn: real('hardness_kn'),
    /** 1 poor to 4 very good, for steam bending. */
    steamBendingRating: integer('steam_bending_rating'),
    /** 1 indoors only to 4 excellent. */
    outdoorRating: integer('outdoor_rating'),
    /** EN 350 class of the heartwood against fungi, 1 very durable to 5 not durable. A range such as 3–4 is min 3, max 4; null when not classified. */
    durabilityClassMin: integer('durability_class_min'),
    durabilityClassMax: integer('durability_class_max'),
    outdoorNote: text('outdoor_note'),
    cautionNote: text('caution_note'),
    /** A short list of typical uses: a small value with no links in it (guidelines section 5.3). */
    typicalUses: text('typical_uses', { mode: 'json' }).$type<string[]>().notNull(),
    /** When the owner added it (D12); null for a seeded wood. */
    addedAt: text('added_at'),
  },
  () => [
    check('material_id_check', ulidCheck('id')),
    check('material_code_check', lookupCodeCheck('code')),
    check('material_is_common_check', booleanCheck('is_common')),
    check('material_density_check', sql`density_kg_m3 > 0`),
    check('material_hardness_check', sql`hardness_kn > 0`),
    check('material_steam_bending_check', sql`steam_bending_rating BETWEEN 1 AND 4`),
    check('material_outdoor_check', sql`outdoor_rating BETWEEN 1 AND 4`),
    check(
      'material_durability_check',
      sql`(durability_class_min IS NULL) = (durability_class_max IS NULL) AND durability_class_min BETWEEN 1 AND 5 AND durability_class_max BETWEEN durability_class_min AND 5`,
    ),
    check('material_typical_uses_check', sql`json_valid(typical_uses) AND json_type(typical_uses) = 'array'`),
    check('material_is_wood_check', booleanCheck('is_wood')),
    check('material_added_at_check', utcTimestampCheck('added_at')),
    // A wood carries its group; a material the owner adds is never a wood in V1 (D12).
    check(
      'material_wood_check',
      sql`(is_wood = 1) = (is_common IS NOT NULL) AND (added_at IS NULL OR is_wood = 0)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Design and revision
// ---------------------------------------------------------------------------

/** One lamp design (FR-02). Overall size and weight are derived from the model, so not stored. */
export const design = sqliteTable(
  'design',
  {
    id: id(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    intendedUse: text('intended_use'),
    roomConditions: text('room_conditions'),
    /**
     * The moisture content the wood should be at when it is cut, in per cent (FR-05, D5, D21).
     * One value per design; no default: until the owner sets it the cut list says so.
     */
    targetMoistureContentPct: real('target_moisture_content_pct'),
    /**
     * The design's folder, relative to the library (guidelines 5.2): `designs/HX-001-hex-pendant`.
     * Named once from the code and the name at creation and never renamed, so a later change of
     * name leaves the folder where it is.
     */
    folderPath: text('folder_path').notNull().unique(),
    createdAt: text('created_at').notNull(),
  },
  () => [
    check('design_id_check', ulidCheck('id')),
    check('design_code_check', designCodeCheck('code')),
    check('design_folder_path_check', designFolderCheck('folder_path', 'code')),
    check('design_created_at_check', utcTimestampCheck('created_at')),
    check('design_target_moisture_content_check', sql`target_moisture_content_pct BETWEEN 3 AND 30`),
  ],
);

/** One revision of a design. At most one `draft` per design (guidelines section 8.1). */
export const revision = sqliteTable(
  'revision',
  {
    id: id(),
    designId: text('design_id')
      .notNull()
      .references(() => design.id),
    number: integer('number').notNull(),
    status: text('status', { enum: revisionStatuses }).notNull(),
    /** SHA-256 of the `.FCStd` at the last import. Null until the first import. */
    modelSha256: text('model_sha256'),
    freecadVersion: text('freecad_version'),
    /**
     * When the model the revision holds was last imported (UTC, set by the server): by
     * `importModel`, or by the import a reconcile command runs after its stamp. Null until then,
     * after a new model is attached, and for an import recorded before migration 0005.
     */
    importedAt: text('imported_at'),
    createdAt: text('created_at').notNull(),
    releasedAt: text('released_at'),
    /** SHA-256 of the released snapshot's `manifest.json`. */
    snapshotSha256: text('snapshot_sha256'),
  },
  (t) => [
    unique('revision_design_number_unique').on(t.designId, t.number),
    // The parent key of parameter's (revision_id, model_sha256) foreign key.
    unique('revision_id_model_sha256_unique').on(t.id, t.modelSha256),
    uniqueIndex('revision_one_draft_per_design')
      .on(t.designId)
      .where(sql`status = 'draft'`),
    check('revision_id_check', ulidCheck('id')),
    check('revision_number_check', sql`number >= 1`),
    check('revision_status_check', inSet('status', revisionStatuses)),
    check('revision_model_sha256_check', sha256Check('model_sha256')),
    check('revision_snapshot_sha256_check', sha256Check('snapshot_sha256')),
    check('revision_created_at_check', utcTimestampCheck('created_at')),
    check('revision_released_at_check', utcTimestampCheck('released_at')),
    check('revision_imported_at_check', utcTimestampCheck('imported_at')),
    // An import time belongs to an imported model: never without a FreeCAD version.
    check('revision_imported_check', sql`imported_at IS NULL OR freecad_version IS NOT NULL`),
    check(
      'revision_release_check',
      sql`(status = 'draft') = (released_at IS NULL) AND (status = 'draft' OR (model_sha256 IS NOT NULL AND snapshot_sha256 IS NOT NULL))`,
    ),
  ],
);

/**
 * Mirror of the FreeCAD `Params` sheet: a cache, rebuilt on every import. It
 * carries the model hash it was read from, and a foreign key ties that hash to
 * the revision's current one, so a stale row cannot survive a new import
 * (roadmap G9). Exactly one value column is set, so the unit is in the name.
 */
export const parameter = sqliteTable(
  'parameter',
  {
    id: id(),
    revisionId: text('revision_id').notNull(),
    modelSha256: text('model_sha256').notNull(),
    name: text('name').notNull(),
    valueMm: real('value_mm'),
    valueDeg: real('value_deg'),
    /** A value with no unit, such as a count or a ratio. */
    valueNumber: real('value_number'),
    comment: text('comment'),
  },
  (t) => [
    foreignKey({
      name: 'parameter_revision_model_fk',
      columns: [t.revisionId, t.modelSha256],
      foreignColumns: [revision.id, revision.modelSha256],
    }),
    unique('parameter_revision_name_unique').on(t.revisionId, t.name),
    check('parameter_id_check', ulidCheck('id')),
    check(
      'parameter_one_value_check',
      sql`(value_mm IS NOT NULL) + (value_deg IS NOT NULL) + (value_number IS NOT NULL) = 1`,
    ),
  ],
);

/**
 * The highest number ever handed out per design and code prefix, so a code is
 * never reused after its object is deleted (guidelines section 6.3). A `max()`
 * over existing rows would reuse the number of a deleted last part.
 */
export const codeCounter = sqliteTable(
  'code_counter',
  {
    id: id(),
    designId: text('design_id')
      .notNull()
      .references(() => design.id),
    prefix: text('prefix', { enum: codePrefixes }).notNull(),
    lastNumber: integer('last_number').notNull(),
  },
  (t) => [
    unique('code_counter_design_prefix_unique').on(t.designId, t.prefix),
    check('code_counter_id_check', ulidCheck('id')),
    check('code_counter_prefix_check', inSet('prefix', codePrefixes)),
    check('code_counter_last_number_check', sql`last_number >= 1`),
  ],
);

// ---------------------------------------------------------------------------
// Plan content
// ---------------------------------------------------------------------------

/**
 * The supertype of everything in a plan (guidelines section 6.1). Every part,
 * joint, step and so on has one row here and one row with the same `id` in its
 * own table. Notes, issues and step links point here.
 */
export const planObject = sqliteTable(
  'plan_object',
  {
    id: id(),
    revisionId: text('revision_id')
      .notNull()
      .references(() => revision.id),
    code: text('code').notNull(),
    objectType: text('object_type', { enum: planObjectTypes }).notNull(),
    layerId: text('layer_id')
      .notNull()
      .references(() => layer.id),
    /** Required by the release gate (FR-31), not by the database: an imported part has no trade yet. */
    tradeId: text('trade_id').references(() => trade.id),
    /** The same object in the previous revision (FR-28, FR-53). */
    originId: text('origin_id').references((): AnySQLiteColumn => planObject.id),
  },
  (t) => [
    unique('plan_object_revision_code_unique').on(t.revisionId, t.code),
    index('plan_object_layer_index').on(t.layerId),
    index('plan_object_trade_index').on(t.tradeId),
    index('plan_object_origin_index').on(t.originId),
    check('plan_object_id_check', ulidCheck('id')),
    check('plan_object_type_check', inSet('object_type', planObjectTypes)),
    check('plan_object_code_check', planObjectCodeCheck('code', 'object_type')),
    check('plan_object_origin_check', sql`origin_id <> id`),
  ],
);

/**
 * A part (FR-04, FR-05, FR-10). `id` is also the `plan_object` row. A follower
 * of an identical part sets `same_as_part_id` and leaves its own specification,
 * kind included, empty (guidelines section 6.4).
 *
 * Since migration 0004 (roadmap V1.9, D14, D17, D22):
 * - the grain direction the owner chose, as a unit vector in model axes. It is
 *   matched against the directions of the part's current finished size at every
 *   read (`@crafter/domain`, `matchDirection`), so it survives an import that
 *   reorders the three sizes, and shows as "to choose again" when no current
 *   direction is parallel to it. Null: not chosen.
 * - where the length comes from when the part's box is not its size (D14): a
 *   parameter of the model by name, or a typed length; at most one.
 * - whether the part was split out of an identical group (D22), so it is not
 *   proposed again.
 */
export const part = sqliteTable(
  'part',
  {
    id: text('id')
      .primaryKey()
      .references(() => planObject.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: partKinds }),
    materialId: text('material_id').references(() => material.id),
    sameAsPartId: text('same_as_part_id').references((): AnySQLiteColumn => part.id),
    roughLengthMm: real('rough_length_mm'),
    roughWidthMm: real('rough_width_mm'),
    roughThicknessMm: real('rough_thickness_mm'),
    grainDirectionX: real('grain_direction_x'),
    grainDirectionY: real('grain_direction_y'),
    grainDirectionZ: real('grain_direction_z'),
    /** The `Params` alias the length is read from at every import (D14). Not a foreign key: `parameter` is rebuilt by every import. */
    lengthParameterName: text('length_parameter_name'),
    /** A length the owner typed because the model has none (D14): the one size that is typed, shown as typed. */
    typedLengthMm: real('typed_length_mm'),
    isStandingAlone: integer('is_standing_alone', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [
    index('part_material_index').on(t.materialId),
    index('part_same_as_index').on(t.sameAsPartId),
    check('part_kind_check', inSet('kind', partKinds)),
    check('part_same_as_check', sql`same_as_part_id <> id`),
    check(
      'part_follower_check',
      sql`(same_as_part_id IS NULL) = (kind IS NOT NULL) AND (same_as_part_id IS NULL OR (material_id IS NULL AND rough_length_mm IS NULL AND rough_width_mm IS NULL AND rough_thickness_mm IS NULL AND grain_direction_x IS NULL AND length_parameter_name IS NULL AND typed_length_mm IS NULL AND is_standing_alone = 0))`,
    ),
    check(
      'part_rough_size_check',
      sql`(rough_length_mm IS NULL) = (rough_width_mm IS NULL) AND (rough_width_mm IS NULL) = (rough_thickness_mm IS NULL) AND rough_length_mm > 0 AND rough_width_mm > 0 AND rough_thickness_mm > 0`,
    ),
    check(
      'part_grain_direction_check',
      sql`(grain_direction_x IS NULL) = (grain_direction_y IS NULL) AND (grain_direction_y IS NULL) = (grain_direction_z IS NULL) AND abs(grain_direction_x * grain_direction_x + grain_direction_y * grain_direction_y + grain_direction_z * grain_direction_z - 1) < 0.000001`,
    ),
    check(
      'part_length_source_check',
      sql`(length_parameter_name IS NULL OR typed_length_mm IS NULL) AND length(length_parameter_name) > 0 AND typed_length_mm > 0`,
    ),
    check('part_is_standing_alone_check', booleanCheck('is_standing_alone')),
  ],
);

/**
 * What a part looked like when it was last reconciled (roadmap V1.2): the input against which the
 * next import is compared (guidelines 7.4). `geometry.json` is overwritten by every import, so
 * this is kept here; it is a fact a person accepted, not a cache. One row per part, with the
 * part's id; it goes with the part. Values are those of `geometry.json` at that time, in
 * millimetres; null where the bridge had none (a part that was not one valid solid).
 */
export const partGeometry = sqliteTable(
  'part_geometry',
  {
    id: text('id')
      .primaryKey()
      .references(() => part.id, { onDelete: 'cascade' }),
    /** The FreeCAD object name and label at that time: shown to a person, never used to identify the part. */
    objectName: text('object_name').notNull(),
    label: text('label').notNull(),
    shapeFingerprint: text('shape_fingerprint'),
    placementFingerprint: text('placement_fingerprint'),
    volumeMm3: real('volume_mm3'),
    areaMm2: real('area_mm2'),
    /** Centre of mass. */
    centreXMm: real('centre_x_mm'),
    centreYMm: real('centre_y_mm'),
    centreZMm: real('centre_z_mm'),
    /** The finished size along the part (guidelines 7.2), sorted ascending. None of them is called the length. */
    finishedSizeMinMm: real('finished_size_min_mm'),
    finishedSizeMidMm: real('finished_size_mid_mm'),
    finishedSizeMaxMm: real('finished_size_max_mm'),
    /**
     * The direction of each of the three sizes, in model axes, as three unit vectors: a small
     * value with no links in it (guidelines 5.3).
     */
    finishedSizeAxes: text('finished_size_axes', { mode: 'json' }).$type<
      [[number, number, number], [number, number, number], [number, number, number]]
    >(),
    /** When this geometry was recorded. */
    recordedAt: text('recorded_at').notNull(),
  },
  () => [
    check('part_geometry_id_check', ulidCheck('id')),
    check('part_geometry_recorded_at_check', utcTimestampCheck('recorded_at')),
    check(
      'part_geometry_measures_check',
      sql`(volume_mm3 IS NULL) = (area_mm2 IS NULL) AND volume_mm3 >= 0 AND area_mm2 >= 0`,
    ),
    check(
      'part_geometry_centre_check',
      sql`(centre_x_mm IS NULL) = (centre_y_mm IS NULL) AND (centre_y_mm IS NULL) = (centre_z_mm IS NULL)`,
    ),
    check(
      'part_geometry_finished_size_check',
      sql`(finished_size_min_mm IS NULL) = (finished_size_mid_mm IS NULL) AND (finished_size_mid_mm IS NULL) = (finished_size_max_mm IS NULL) AND (finished_size_max_mm IS NULL) = (finished_size_axes IS NULL) AND 0 <= finished_size_min_mm AND finished_size_min_mm <= finished_size_mid_mm AND finished_size_mid_mm <= finished_size_max_mm`,
    ),
    check(
      'part_geometry_finished_size_axes_check',
      sql`json_valid(finished_size_axes) AND json_type(finished_size_axes) = 'array' AND json_array_length(finished_size_axes) = 3`,
    ),
  ],
);

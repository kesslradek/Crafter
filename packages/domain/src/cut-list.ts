/**
 * The cut list (FR-05, roadmap V1.10; D13, D16 to D18, D21, D25): parts in, rows out. A pure
 * function over plain data; computed on every read, never stored (guidelines 8, rule 5).
 *
 * The rules:
 * - **D13.** Every part of kind "made" is on the list, whatever the stock. Bought and natural parts
 *   are listed once, as not on the list, so that the rows' quantities plus those parts equal the
 *   parts of the design.
 * - **One row per identical group**, with the group's quantity, using the leader's record, named
 *   with what the members' names share (`groupName`). The codes
 *   are a range when there are three or more, all consecutive and all in the row; otherwise listed.
 * - **Sizes** come from the model and the record (`resolvePart`): T × W × L with the length along
 *   the grain; a rough size, or "not entered", which is not incomplete.
 * - **Completeness** per row, from the leader's record, plus the group's own checks: a member with
 *   no measured size (`no-geometry`), a member whose shape differs from the leader's
 *   (`group-shapes-differ`).
 * - **D25.** A row whose measured box equals that of an identical group of two or more with another
 *   shape fingerprint says so ("same size, other shape").
 * - **Order.** Woods first, by name, then by thickness, thickest first (rows with no thickness
 *   last); then other materials by name; then the rows with no material. In a group: by width,
 *   narrowest first, then length, longest first, then code. Unknown sizes sort last.
 * - **D21.** The design's target moisture content once; while it is not set and a wood is on the
 *   list, the list is not complete.
 */
import type {
  CodesLabel,
  CutList,
  CutListRow,
  FinishedDimensions,
  MaterialRef,
  NotOnCutList,
  PartCompletenessReason,
} from '@crafter/schema/api';
import { groupName } from './group-name.ts';
import { followersByLeader } from './identical-groups.ts';
import {
  orderedReasons,
  resolvePart,
  type ModelFacts,
  type ModelParameter,
  type PartRecord,
} from './part-record.ts';
import { compareCodes } from './reconcile.ts';

/** A part of the draft as the cut list sees it. */
export interface CutListPart {
  readonly code: string;
  /** Its label in the model now, or when last seen. */
  readonly name: string;
  /** The leader's code, for a follower. */
  readonly sameAsCode: string | null;
  /** The part's own record; null for a follower, which has none. */
  readonly record: PartRecord | null;
  /** What the last import measured; null when the part is missing from it. */
  readonly model: ModelFacts | null;
}

export interface CutListInput {
  readonly parts: readonly CutListPart[];
  readonly parameters: readonly ModelParameter[];
  readonly targetMoistureContentPct: number | null;
}

const noRecord: PartRecord = {
  kind: null,
  material: null,
  grainDirection: null,
  roughSize: null,
  lengthParameterName: null,
  typedLengthMm: null,
};

const codeNumber = (code: string): { prefix: string; number: number } | null => {
  const match = /^([A-Z]+)-(\d+)$/.exec(code);
  return match === null ? null : { prefix: match[1] ?? '', number: Number(match[2]) };
};

/** One code, a range of three or more consecutive codes, or a list. `codes` must be in code order. */
export function codesLabelOf(codes: readonly string[]): CodesLabel {
  const [first] = codes;
  if (codes.length === 1 && first !== undefined) return { kind: 'single', code: first };
  const parsed = codes.map(codeNumber);
  const isConsecutive =
    codes.length >= 3 &&
    parsed.every(
      (p, i) =>
        p !== null &&
        p.prefix === parsed[0]?.prefix &&
        (i === 0 || p.number === (parsed[i - 1]?.number ?? Number.NaN) + 1),
    );
  const last = codes.at(-1);
  if (isConsecutive && first !== undefined && last !== undefined) {
    return { kind: 'range', firstCode: first, lastCode: last };
  }
  return { kind: 'list', codes: [...codes] };
}

/** The sizes the row sorts by: thickness, width, length; null where unknown. */
function sortSizes(dimensions: FinishedDimensions): { t: number | null; w: number | null; l: number | null } {
  switch (dimensions.kind) {
    case 'measured':
      return { t: dimensions.thicknessMm, w: dimensions.widthMm, l: dimensions.lengthMm };
    case 'unordered':
      return { t: dimensions.sizesMm[0], w: dimensions.sizesMm[1], l: dimensions.sizesMm[2] };
    case 'length-only':
      return { t: null, w: null, l: dimensions.lengthMm };
    case 'no-length':
    case 'no-geometry':
      return { t: null, w: null, l: null };
  }
}

/** Ascending, unknown last. */
const ascending = (a: number | null, b: number | null) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : a - b;
/** Descending, unknown last. */
const descending = (a: number | null, b: number | null) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : b - a;
const byName = (a: string, b: string) => {
  const x = a.toLocaleLowerCase('en');
  const y = b.toLocaleLowerCase('en');
  return x < y ? -1 : x > y ? 1 : 0;
};

/** The box rounded as the shape fingerprint rounds it (0.001 mm), as a key. */
const boxKey = (model: ModelFacts | null): string | null =>
  model?.finishedSize == null ? null : model.finishedSize.sizesMm.map((s) => s.toFixed(3)).join('x');

interface Draft {
  readonly row: Omit<CutListRow, 'sameSizeOtherShapeAs'>;
  readonly box: string | null;
  readonly shape: string | null;
}

type GroupKey =
  | { kind: 'wood'; material: MaterialRef; thicknessMm: number | null }
  | { kind: 'material'; material: MaterialRef }
  | { kind: 'no-material' };

function groupKeyOf(row: Draft['row']): GroupKey {
  if (row.material === null) return { kind: 'no-material' };
  if (!row.material.isWood) return { kind: 'material', material: row.material };
  // To the tenth of a millimetre: one machine set-up serves one thickness.
  const t = sortSizes(row.dimensions).t;
  return { kind: 'wood', material: row.material, thicknessMm: t === null ? null : Math.round(t * 10) / 10 };
}

const keyText = (key: GroupKey): string =>
  key.kind === 'no-material'
    ? 'none'
    : key.kind === 'material'
      ? `m:${key.material.code}`
      : `w:${key.material.code}:${key.thicknessMm ?? '-'}`;

function compareGroups(a: GroupKey, b: GroupKey): number {
  const rank = (key: GroupKey) => (key.kind === 'wood' ? 0 : key.kind === 'material' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (a.kind === 'wood' && b.kind === 'wood') {
    return byName(a.material.name, b.material.name) || descending(a.thicknessMm, b.thicknessMm);
  }
  if (a.kind === 'material' && b.kind === 'material') return byName(a.material.name, b.material.name);
  return 0;
}

function compareRows(a: CutListRow, b: CutListRow): number {
  const x = sortSizes(a.dimensions);
  const y = sortSizes(b.dimensions);
  return ascending(x.w, y.w) || descending(x.l, y.l) || compareCodes(a.leaderCode, b.leaderCode);
}

/** The cut list of a draft's parts. See the module comment for the rules. */
export function buildCutList(input: CutListInput): CutList {
  const byCode = new Map(input.parts.map((p) => [p.code, p]));
  const followers = followersByLeader(
    input.parts.map((p) => ({
      code: p.code,
      sameAsCode: p.sameAsCode,
      isStandingAlone: false,
      shapeFingerprint: null,
    })),
  );
  // A follower whose leader is not among the parts cannot happen with the schema's foreign key;
  // should it, it stands as a row of its own with no record, so it is still counted.
  const leaders = input.parts
    .filter((p) => p.sameAsCode === null || !byCode.has(p.sameAsCode))
    .sort((a, b) => compareCodes(a.code, b.code));

  const drafts: Draft[] = [];
  const notOnList: NotOnCutList[] = [];
  for (const leader of leaders) {
    const record = leader.sameAsCode === null ? (leader.record ?? noRecord) : noRecord;
    const members = [leader.code, ...(followers.get(leader.code) ?? [])].sort(compareCodes);
    const codesLabel = codesLabelOf(members);
    // A name true of every member, not the leader's own (`groupName`).
    const name = groupName(
      leader.name,
      members.filter((code) => code !== leader.code).map((code) => byCode.get(code)?.name ?? code),
    );
    if (record.kind === 'bought' || record.kind === 'natural') {
      notOnList.push({
        leaderCode: leader.code,
        codes: members,
        codesLabel,
        quantity: members.length,
        name,
        kind: record.kind,
        sizesMm: leader.model?.finishedSize?.sizesMm ?? null,
      });
      continue;
    }
    const resolved = resolvePart(record, leader.model, input.parameters);
    const extra: PartCompletenessReason[] = [];
    for (const code of members) {
      if (code === leader.code) continue;
      const model = byCode.get(code)?.model ?? null;
      if (model?.finishedSize == null) extra.push('no-geometry');
      if ((model?.shapeFingerprint ?? null) !== (leader.model?.shapeFingerprint ?? null)) {
        extra.push('group-shapes-differ');
      }
    }
    const missing = orderedReasons([...resolved.missing, ...extra]);
    drafts.push({
      row: {
        leaderCode: leader.code,
        codes: members,
        codesLabel,
        quantity: members.length,
        name,
        material: record.material,
        dimensions: resolved.dimensions,
        roughSize: resolved.roughSize,
        grain: resolved.grain,
        missing,
        isComplete: missing.length === 0,
      },
      box: boxKey(leader.model),
      shape: leader.model?.shapeFingerprint ?? null,
    });
  }

  // D25: same box as a group of two or more, another shape.
  const rows: CutListRow[] = drafts.map((draft) => ({
    ...draft.row,
    sameSizeOtherShapeAs: drafts
      .filter(
        (other) =>
          other !== draft &&
          other.row.quantity >= 2 &&
          draft.box !== null &&
          other.box === draft.box &&
          other.shape !== draft.shape,
      )
      .map((other) => ({ leaderCode: other.row.leaderCode, codesLabel: other.row.codesLabel })),
  }));

  const groups = new Map<string, { heading: GroupKey; rows: CutListRow[] }>();
  for (const row of rows) {
    const heading = groupKeyOf(row);
    const key = keyText(heading);
    const group = groups.get(key) ?? { heading, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  const sortedGroups = [...groups.values()]
    .sort((a, b) => compareGroups(a.heading, b.heading))
    .map((group) => {
      const sortedRows = [...group.rows].sort(compareRows);
      return {
        heading: group.heading,
        pieceCount: sortedRows.reduce((sum, row) => sum + row.quantity, 0),
        rows: sortedRows,
      };
    });

  const incompleteRows = rows.filter((row) => !row.isComplete);
  const reasonCounts = new Map<PartCompletenessReason, number>();
  for (const row of incompleteRows) {
    for (const reason of row.missing) reasonCounts.set(reason, (reasonCounts.get(reason) ?? 0) + 1);
  }
  const hasWood = rows.some((row) => row.material?.isWood === true);
  const listReasons: CutList['listReasons'] =
    hasWood && input.targetMoistureContentPct === null ? ['moisture-content-not-set'] : [];
  const onListPartCount = rows.reduce((sum, row) => sum + row.quantity, 0);
  const notOnListPartCount = notOnList.reduce((sum, entry) => sum + entry.quantity, 0);

  return {
    targetMoistureContentPct: input.targetMoistureContentPct,
    groups: sortedGroups,
    notOnList,
    counts: {
      partCount: input.parts.length,
      onListPartCount,
      notOnListPartCount,
      rowCount: rows.length,
      incompleteRowCount: incompleteRows.length,
    },
    incompleteReasons: orderedReasons(reasonCounts.keys()).map((reason) => ({
      reason,
      rowCount: reasonCounts.get(reason) ?? 0,
    })),
    listReasons,
    isComplete: incompleteRows.length === 0 && listReasons.length === 0,
  };
}

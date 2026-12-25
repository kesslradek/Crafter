/**
 * Identical parts (guidelines 6.4, roadmap V1.9, D22): proposing groups, confirming one, splitting
 * a part out, and who leads when the leader goes. Pure functions over plain data.
 *
 * The rules:
 * - A group is a leader and its followers; a follower names the leader (`sameAsCode`) and has no
 *   record of its own. A follower never leads.
 * - **Proposed** from equal shape fingerprints in the last import, among parts that are not standing
 *   alone and not already grouped: two or more such parts make a new group; one or more with the
 *   shape of a confirmed group's leader are proposed to join it. A mirror image has the same
 *   fingerprint, so a proposal is only a proposal.
 * - **Confirmed** by the owner: every part named has the same, known fingerprint; none follows
 *   another group; at most one leads a group already, and it stays the leader; otherwise the
 *   lowest code leads.
 * - **Split out** (D22): the part is marked as standing alone and not proposed again. A follower
 *   leaves; when the leader leaves, the next member by code leads.
 * - **Succession** when a leader is deleted: the same, the next member by code leads.
 */
import { compareCodes } from './reconcile.ts';

/** A part as the group rules see it. */
export interface GroupMember {
  readonly code: string;
  /** The leader's code, for a follower. */
  readonly sameAsCode: string | null;
  readonly isStandingAlone: boolean;
  /** In the last import; null when the part is missing from it or has no solid. */
  readonly shapeFingerprint: string | null;
}

export interface IdenticalProposal {
  readonly shapeFingerprint: string;
  /** The parts to group, in code order. */
  readonly codes: readonly string[];
  /** The confirmed group they would join, by its leader; null for a new group. */
  readonly joinsLeaderCode: string | null;
}

const byCode = (a: string, b: string) => compareCodes(a, b);

/** Each leader's followers, in code order. */
export function followersByLeader(members: readonly GroupMember[]): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const member of members) {
    if (member.sameAsCode === null) continue;
    groups.set(member.sameAsCode, [...(groups.get(member.sameAsCode) ?? []), member.code]);
  }
  for (const codes of groups.values()) codes.sort(byCode);
  return groups;
}

/** Groups proposed from the last import. See the module comment. In order of their first code. */
export function proposeIdenticalGroups(members: readonly GroupMember[]): IdenticalProposal[] {
  const followers = followersByLeader(members);
  const leaderByShape = new Map<string, string>();
  for (const member of [...members].sort((a, b) => byCode(a.code, b.code))) {
    if (member.shapeFingerprint === null || !followers.has(member.code)) continue;
    if (!leaderByShape.has(member.shapeFingerprint)) leaderByShape.set(member.shapeFingerprint, member.code);
  }
  const free = new Map<string, string[]>();
  for (const member of members) {
    const isGrouped = member.sameAsCode !== null || followers.has(member.code);
    if (isGrouped || member.isStandingAlone || member.shapeFingerprint === null) continue;
    free.set(member.shapeFingerprint, [...(free.get(member.shapeFingerprint) ?? []), member.code]);
  }
  const proposals: IdenticalProposal[] = [];
  for (const [shapeFingerprint, codes] of free) {
    const joinsLeaderCode = leaderByShape.get(shapeFingerprint) ?? null;
    if (joinsLeaderCode === null && codes.length < 2) continue;
    proposals.push({ shapeFingerprint, codes: [...codes].sort(byCode), joinsLeaderCode });
  }
  return proposals.sort((a, b) =>
    byCode(a.joinsLeaderCode ?? a.codes[0] ?? '', b.joinsLeaderCode ?? b.codes[0] ?? ''),
  );
}

export type ConfirmGroupPlan =
  | { readonly ok: true; readonly leaderCode: string; readonly newFollowerCodes: readonly string[] }
  | {
      readonly ok: false;
      readonly reason: 'part-not-found' | 'not-identical' | 'already-grouped';
      readonly codes: readonly string[];
    };

/** What confirming a group of these parts does, or why it is refused. See the module comment. */
export function planConfirmGroup(
  members: readonly GroupMember[],
  codes: readonly string[],
): ConfirmGroupPlan {
  const byCodeMap = new Map(members.map((member) => [member.code, member]));
  const unknown = codes.filter((code) => !byCodeMap.has(code));
  if (unknown.length > 0) return { ok: false, reason: 'part-not-found', codes: unknown };
  const chosen = codes.map((code) => byCodeMap.get(code)).filter((m) => m !== undefined);
  const shapes = new Set(chosen.map((member) => member.shapeFingerprint));
  if (shapes.has(null) || shapes.size !== 1) {
    const first = chosen.find((member) => member.shapeFingerprint !== null)?.shapeFingerprint ?? null;
    const odd = chosen
      .filter((m) => m.shapeFingerprint === null || m.shapeFingerprint !== first)
      .map((m) => m.code);
    return { ok: false, reason: 'not-identical', codes: odd.length > 0 ? odd : [...codes] };
  }
  const followers = followersByLeader(members);
  const followingOthers = chosen.filter((member) => member.sameAsCode !== null).map((member) => member.code);
  const leaders = chosen.filter((member) => followers.has(member.code)).map((member) => member.code);
  if (followingOthers.length > 0) return { ok: false, reason: 'already-grouped', codes: followingOthers };
  if (leaders.length > 1) return { ok: false, reason: 'already-grouped', codes: leaders };
  const sorted = [...codes].sort(byCode);
  const leaderCode = leaders[0] ?? sorted[0] ?? '';
  return { ok: true, leaderCode, newFollowerCodes: sorted.filter((code) => code !== leaderCode) };
}

export type SplitPlan =
  | {
      readonly ok: true;
      /** The part leaves, keeps (or takes) a record of its own, and stands alone from now on. */
      readonly code: string;
      /** Whose record the part leaving starts from: its leader's, or its own when it led. */
      readonly recordFromCode: string;
      /** After the split: the group's leader, or null when no follower is left to lead. */
      readonly leaderCode: string | null;
      /** A new leader that must take the record over from the part leaving; null otherwise. */
      readonly newLeaderCode: string | null;
      readonly followerCodes: readonly string[];
    }
  | { readonly ok: false; readonly reason: 'part-not-found' | 'not-grouped' };

/** What splitting a part out of its group does (D22). */
export function planSplit(members: readonly GroupMember[], code: string): SplitPlan {
  const member = members.find((m) => m.code === code);
  if (member === undefined) return { ok: false, reason: 'part-not-found' };
  const followers = followersByLeader(members);
  if (member.sameAsCode !== null) {
    const rest = (followers.get(member.sameAsCode) ?? []).filter((c) => c !== code);
    return {
      ok: true,
      code,
      recordFromCode: member.sameAsCode,
      leaderCode: rest.length > 0 ? member.sameAsCode : null,
      newLeaderCode: null,
      followerCodes: rest,
    };
  }
  const own = followers.get(code);
  if (own === undefined || own.length === 0) return { ok: false, reason: 'not-grouped' };
  const succession = planSuccession(members, code);
  return {
    ok: true,
    code,
    recordFromCode: code,
    leaderCode:
      succession === null || succession.followerCodes.length === 0 ? null : succession.newLeaderCode,
    newLeaderCode: succession?.newLeaderCode ?? null,
    followerCodes: succession?.followerCodes ?? [],
  };
}

/**
 * D22: when a leader leaves its group (split out or deleted), the next member by code leads and the
 * others follow it. Null when the part leads no group.
 */
export function planSuccession(
  members: readonly GroupMember[],
  leaderCode: string,
): { readonly newLeaderCode: string; readonly followerCodes: readonly string[] } | null {
  const [next, ...rest] = followersByLeader(members).get(leaderCode) ?? [];
  if (next === undefined) return null;
  return { newLeaderCode: next, followerCodes: rest };
}

export type LayerChangePlan =
  | { readonly ok: true; readonly codes: readonly string[] }
  | { readonly ok: false; readonly reason: 'part-not-found' }
  | { readonly ok: false; readonly reason: 'part-is-follower'; readonly leaderCode: string };

/**
 * Which parts a change of layer moves (FR-31, FR-37). A group is one specification and one row of
 * the cut list, so one trade's layer: a follower is on its leader's layer and has none to set of
 * its own (`part-is-follower`), and a leader's change moves the whole group, the leader first, then
 * its followers in code order. A part in no group moves alone. A part split out of a group keeps
 * the layer it had and from then on has its own.
 */
export function planLayerChange(members: readonly GroupMember[], code: string): LayerChangePlan {
  const member = members.find((m) => m.code === code);
  if (member === undefined) return { ok: false, reason: 'part-not-found' };
  if (member.sameAsCode !== null)
    return { ok: false, reason: 'part-is-follower', leaderCode: member.sameAsCode };
  return { ok: true, codes: [code, ...(followersByLeader(members).get(code) ?? [])] };
}

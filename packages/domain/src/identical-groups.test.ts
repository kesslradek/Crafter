// Identical parts (guidelines 6.4, D22), on plain data.
import { describe, expect, test } from 'vitest';
import {
  planConfirmGroup,
  planLayerChange,
  planSplit,
  planSuccession,
  proposeIdenticalGroups,
  type GroupMember,
} from './identical-groups.ts';

const m = (
  code: string,
  shapeFingerprint: string | null,
  values: Partial<GroupMember> = {},
): GroupMember => ({
  code,
  sameAsCode: null,
  isStandingAlone: false,
  shapeFingerprint,
  ...values,
});

// The hex pendant's ring: P-001 has a cable hole, P-002 to P-006 share a shape.
const ring = [m('P-001', 'hole'), ...['P-002', 'P-003', 'P-004', 'P-005', 'P-006'].map((c) => m(c, 'seg'))];

describe('proposing', () => {
  test('equal shapes among free parts make a group; a part of another shape is not in it', () => {
    expect(proposeIdenticalGroups(ring)).toEqual([
      {
        shapeFingerprint: 'seg',
        codes: ['P-002', 'P-003', 'P-004', 'P-005', 'P-006'],
        joinsLeaderCode: null,
      },
    ]);
  });

  test('a lone shape, a part with no solid and a part standing alone are not proposed', () => {
    expect(proposeIdenticalGroups([m('P-001', 'a'), m('P-002', null), m('P-003', null)])).toEqual([]);
    expect(proposeIdenticalGroups([m('P-002', 'seg'), m('P-003', 'seg', { isStandingAlone: true })])).toEqual(
      [],
    );
  });

  test('a confirmed group is not proposed again; a free part of its shape is proposed to join it', () => {
    const confirmed = [
      m('P-002', 'seg'),
      m('P-003', 'seg', { sameAsCode: 'P-002' }),
      m('P-004', 'seg', { sameAsCode: 'P-002' }),
    ];
    expect(proposeIdenticalGroups(confirmed)).toEqual([]);
    expect(proposeIdenticalGroups([...confirmed, m('P-005', 'seg')])).toEqual([
      { shapeFingerprint: 'seg', codes: ['P-005'], joinsLeaderCode: 'P-002' },
    ]);
  });

  test('a part split out (standing alone) is not proposed to join either (D22)', () => {
    expect(
      proposeIdenticalGroups([
        m('P-002', 'seg'),
        m('P-003', 'seg', { sameAsCode: 'P-002' }),
        m('P-004', 'seg', { isStandingAlone: true }),
      ]),
    ).toEqual([]);
  });
});

describe('confirming', () => {
  test('the lowest code leads a new group', () => {
    expect(planConfirmGroup(ring, ['P-004', 'P-002', 'P-003'])).toEqual({
      ok: true,
      leaderCode: 'P-002',
      newFollowerCodes: ['P-003', 'P-004'],
    });
  });

  test('a leader among them stays the leader, even with a higher code', () => {
    const members = [m('P-002', 'seg'), m('P-004', 'seg'), m('P-005', 'seg', { sameAsCode: 'P-004' })];
    expect(planConfirmGroup(members, ['P-002', 'P-004'])).toEqual({
      ok: true,
      leaderCode: 'P-004',
      newFollowerCodes: ['P-002'],
    });
  });

  test('refused: another shape, no solid, a follower of another group, two leaders, an unknown part', () => {
    expect(planConfirmGroup(ring, ['P-001', 'P-002'])).toMatchObject({ ok: false, reason: 'not-identical' });
    expect(planConfirmGroup([m('P-002', 'seg'), m('P-003', null)], ['P-002', 'P-003'])).toEqual({
      ok: false,
      reason: 'not-identical',
      codes: ['P-003'],
    });
    const grouped = [
      m('P-002', 'seg'),
      m('P-003', 'seg', { sameAsCode: 'P-002' }),
      m('P-004', 'seg'),
      m('P-005', 'seg', { sameAsCode: 'P-004' }),
    ];
    expect(planConfirmGroup(grouped, ['P-003', 'P-004'])).toEqual({
      ok: false,
      reason: 'already-grouped',
      codes: ['P-003'],
    });
    expect(planConfirmGroup(grouped, ['P-002', 'P-004'])).toEqual({
      ok: false,
      reason: 'already-grouped',
      codes: ['P-002', 'P-004'],
    });
    expect(planConfirmGroup(ring, ['P-002', 'P-099'])).toEqual({
      ok: false,
      reason: 'part-not-found',
      codes: ['P-099'],
    });
  });

  test('a part standing alone can still be grouped by the owner', () => {
    expect(
      planConfirmGroup([m('P-002', 'seg'), m('P-003', 'seg', { isStandingAlone: true })], ['P-002', 'P-003']),
    ).toMatchObject({ ok: true, leaderCode: 'P-002' });
  });
});

describe('splitting out and succession (D22)', () => {
  const group = [
    m('P-002', 'seg'),
    m('P-003', 'seg', { sameAsCode: 'P-002' }),
    m('P-004', 'seg', { sameAsCode: 'P-002' }),
    m('P-005', 'seg', { sameAsCode: 'P-002' }),
  ];

  test('a follower leaves with a copy of the leader’s record', () => {
    expect(planSplit(group, 'P-004')).toEqual({
      ok: true,
      code: 'P-004',
      recordFromCode: 'P-002',
      leaderCode: 'P-002',
      newLeaderCode: null,
      followerCodes: ['P-003', 'P-005'],
    });
  });

  test('the leader leaves: the next member by code leads and takes the record', () => {
    expect(planSplit(group, 'P-002')).toEqual({
      ok: true,
      code: 'P-002',
      recordFromCode: 'P-002',
      leaderCode: 'P-003',
      newLeaderCode: 'P-003',
      followerCodes: ['P-004', 'P-005'],
    });
  });

  test('the last follower leaves: no group is left', () => {
    const pair = [m('P-002', 'seg'), m('P-003', 'seg', { sameAsCode: 'P-002' })];
    expect(planSplit(pair, 'P-003')).toMatchObject({ ok: true, leaderCode: null, followerCodes: [] });
    expect(planSplit(pair, 'P-002')).toMatchObject({ ok: true, leaderCode: null, newLeaderCode: 'P-003' });
  });

  test('refused for a part in no group or not in the plan', () => {
    expect(planSplit(ring, 'P-001')).toEqual({ ok: false, reason: 'not-grouped' });
    expect(planSplit(ring, 'P-099')).toEqual({ ok: false, reason: 'part-not-found' });
  });

  test('succession for a deleted leader; none for a part that leads nothing', () => {
    expect(planSuccession(group, 'P-002')).toEqual({
      newLeaderCode: 'P-003',
      followerCodes: ['P-004', 'P-005'],
    });
    expect(planSuccession(group, 'P-003')).toBeNull();
  });
});

describe('a change of layer (FR-31, FR-37)', () => {
  // P-002 leads P-003 to P-006 (P-004 split out and standing alone); P-001 is in no group.
  const grouped = [
    m('P-001', 'hole'),
    m('P-002', 'seg'),
    m('P-003', 'seg', { sameAsCode: 'P-002' }),
    m('P-004', 'seg', { isStandingAlone: true }),
    m('P-006', 'seg', { sameAsCode: 'P-002' }),
    m('P-005', 'seg', { sameAsCode: 'P-002' }),
  ];

  test('a leader moves its whole group, leader first, then its followers in code order', () => {
    expect(planLayerChange(grouped, 'P-002')).toEqual({
      ok: true,
      codes: ['P-002', 'P-003', 'P-005', 'P-006'],
    });
  });

  test('a part in no group, and one split out of a group, move alone', () => {
    expect(planLayerChange(grouped, 'P-001')).toEqual({ ok: true, codes: ['P-001'] });
    expect(planLayerChange(grouped, 'P-004')).toEqual({ ok: true, codes: ['P-004'] });
  });

  test('a follower has no layer of its own to set: refused, naming its leader', () => {
    expect(planLayerChange(grouped, 'P-005')).toEqual({
      ok: false,
      reason: 'part-is-follower',
      leaderCode: 'P-002',
    });
    expect(planLayerChange(grouped, 'P-099')).toEqual({ ok: false, reason: 'part-not-found' });
  });
});

// The name of an identical-part group (FR-05), on plain names.
import { describe, expect, test } from 'vitest';
import { groupName } from './group-name.ts';

describe('a group is named by what its members share', () => {
  test('numbered names: the words they share', () => {
    const profiles = ['LED profile 2', 'LED profile 3', 'LED profile 4', 'LED profile 5', 'LED profile 6'];
    expect(groupName('LED profile 1', profiles)).toBe('LED profile');
    expect(groupName('Ring segment 2', ['Ring segment 3', 'Ring segment 4'])).toBe('Ring segment');
    expect(groupName('Oak plank 1', ['Oak plank 2', 'Oak plank 3', 'Oak plank 4'])).toBe('Oak plank');
  });

  test('whole words, case ignored, in the leader’s order and spelling', () => {
    expect(groupName('Oak plank 1', ['plank 2, OAK'])).toBe('Oak plank');
    // "planks" is not "plank".
    expect(groupName('Oak plank 1', ['Oak planks 2'])).toBe('Oak');
    // Not at the start of the leader's name: capitalised as a name is.
    expect(groupName('Left leg', ['Right leg'])).toBe('Leg');
    expect(groupName('Profile, 1 m', ['Profile, 1 m (spare)'])).toBe('Profile 1 m');
  });

  test('nothing shared: the leader’s name with how many others, never a name true of one only', () => {
    expect(groupName('Ring segment 2', ['Segment', 'Arc 4', 'Piece 5', 'Bow 6'].slice(1))).toBe(
      'Ring segment 2 and 3 more',
    );
    expect(groupName('Plank', ['Board'])).toBe('Plank and 1 more');
  });

  test('one member, or every name the same: that name', () => {
    expect(groupName('Canopy', [])).toBe('Canopy');
    expect(groupName('Cable gripper', ['Cable gripper', 'Cable gripper'])).toBe('Cable gripper');
  });
});

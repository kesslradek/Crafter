import { describe, expect, test } from 'vitest';
import { createUlidGenerator, isUlid, ulid, ulidPattern, ulidTimeMs } from './ulid.ts';

const crockford = /^[0-9A-HJKMNP-TV-Z]+$/;

/** A generator with a clock the test moves by hand. */
const fixedClock = (startMs: number, fill: (bytes: Uint8Array) => void = (bytes) => bytes.fill(7)) => {
  let nowMs = startMs;
  const next = createUlidGenerator({ nowMs: () => nowMs, fillRandom: fill });
  return {
    next,
    set: (ms: number) => {
      nowMs = ms;
    },
  };
};

describe('ulid', () => {
  test('is 26 characters of Crockford base32', () => {
    for (let i = 0; i < 1000; i += 1) {
      const id = ulid();
      expect(id).toHaveLength(26);
      expect(id).toMatch(crockford);
      expect(id).toMatch(ulidPattern);
      expect(isUlid(id)).toBe(true);
    }
    expect(isUlid('01ARZ3NDEKTSV4RRFFQ69G5FAI')).toBe(false); // I is not in the alphabet
    expect(isUlid('81ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(false); // beyond 48 bits of time
  });

  test('encodes the time and sorts by it', () => {
    const clock = fixedClock(1_469_918_176_385);
    const first = clock.next();
    // The example from the ULID specification.
    expect(first.slice(0, 10)).toBe('01ARYZ6S41');
    expect(ulidTimeMs(first)).toBe(1_469_918_176_385);

    const ids: string[] = [];
    for (const ms of [1_000, 31, 32, 1_000_000, 2 ** 48 - 1]) {
      clock.set(ms);
      ids.push(clock.next());
    }
    const byTime = [...ids].sort((a, b) => ulidTimeMs(a) - ulidTimeMs(b));
    expect([...ids].sort()).toEqual(byTime);
  });

  test('is strictly increasing within one millisecond', () => {
    const clock = fixedClock(1_798_120_000_000, (bytes) => {
      bytes.fill(0);
      bytes[15] = 31;
    });
    const ids = Array.from({ length: 2000 }, () => clock.next());
    for (let i = 1; i < ids.length; i += 1) expect((ids[i] ?? '') > (ids[i - 1] ?? '')).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => ulidTimeMs(id) === 1_798_120_000_000)).toBe(true);
    // The last random digit starts at Z, so the second id carries into the next digit.
    expect(ids[0]?.slice(10)).toBe('000000000000000Z');
    expect(ids[1]?.slice(10)).toBe('0000000000000010');
  });

  test('refuses to wrap the random part within one millisecond', () => {
    const clock = fixedClock(1_000, (bytes) => bytes.fill(31));
    expect(clock.next().slice(10)).toBe('ZZZZZZZZZZZZZZZZ');
    expect(() => clock.next()).toThrow(RangeError);
  });

  test('stays increasing when the clock steps back', () => {
    const clock = fixedClock(5_000);
    const before = clock.next();
    clock.set(4_000);
    const after = clock.next();
    expect(after > before).toBe(true);
    expect(ulidTimeMs(after)).toBe(5_000);
  });

  test('ids from the default generator are increasing too', () => {
    const ids = Array.from({ length: 500 }, () => ulid());
    expect([...ids].sort()).toEqual(ids);
  });

  test('refuses a time it cannot encode', () => {
    const clock = fixedClock(2 ** 48);
    expect(() => clock.next()).toThrow(RangeError);
  });
});

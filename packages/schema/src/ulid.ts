// ULID (https://github.com/ulid/spec): 48 bits of milliseconds since the Unix
// epoch, then 80 random bits, written as 26 characters of Crockford base32.
// Written here instead of adding the `ulid` package (roadmap D5).
import { getRandomValues } from 'node:crypto';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const timeLength = 10;
const randomLength = 16;
const maxTimeMs = 2 ** 48 - 1;

export const ulidPattern = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

export interface UlidSources {
  /** Milliseconds since the Unix epoch. */
  nowMs: () => number;
  /** Fills the array with random bytes. */
  fillRandom: (bytes: Uint8Array<ArrayBuffer>) => void;
}

const defaultSources: UlidSources = {
  nowMs: () => Date.now(),
  fillRandom: (bytes) => {
    getRandomValues(bytes);
  },
};

const encodeTime = (timeMs: number): string => {
  let rest = timeMs;
  let out = '';
  for (let i = 0; i < timeLength; i += 1) {
    out = (alphabet[rest % 32] ?? '') + out;
    rest = Math.floor(rest / 32);
  }
  return out;
};

/**
 * Returns a ULID generator. IDs from one generator are strictly increasing: within
 * one millisecond, and if the clock steps back, the random part of the previous
 * ID is incremented by one instead of drawn again.
 */
export const createUlidGenerator = (sources: UlidSources = defaultSources): (() => string) => {
  let lastTimeMs = -1;
  // The random part as 16 base-32 digits, most significant first.
  let lastRandom: number[] = [];

  return () => {
    const nowMs = sources.nowMs();
    if (!Number.isInteger(nowMs) || nowMs < 0 || nowMs > maxTimeMs) {
      throw new RangeError(`ULID time out of range: ${nowMs}`);
    }
    if (nowMs > lastTimeMs) {
      const bytes = new Uint8Array(randomLength);
      sources.fillRandom(bytes);
      // 256 is a multiple of 32, so the low five bits of a byte are uniform.
      lastRandom = Array.from(bytes, (byte) => byte & 31);
      lastTimeMs = nowMs;
    } else {
      let i = randomLength - 1;
      while (i >= 0 && lastRandom[i] === 31) {
        lastRandom[i] = 0;
        i -= 1;
      }
      if (i < 0) throw new RangeError('ULID random part overflowed within one millisecond');
      lastRandom[i] = (lastRandom[i] ?? 0) + 1;
    }
    return encodeTime(lastTimeMs) + lastRandom.map((digit) => alphabet[digit] ?? '').join('');
  };
};

/** The process-wide generator. */
export const ulid: () => string = createUlidGenerator();

export const isUlid = (value: string): boolean => ulidPattern.test(value);

/** The millisecond timestamp of a ULID. */
export const ulidTimeMs = (value: string): number => {
  let timeMs = 0;
  for (const char of value.slice(0, timeLength)) timeMs = timeMs * 32 + alphabet.indexOf(char);
  return timeMs;
};

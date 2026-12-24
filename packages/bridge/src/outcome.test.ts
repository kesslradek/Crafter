import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { interpretRun, type ProcessEnd } from './outcome.ts';

const version = ['26', '3', '0', 'build'];
const header = { resultSchemaVersion: 1, freecad: { version, majorMinor: '26.3' } };
const cleanExit: ProcessEnd = { exitCode: 0, signal: null, timedOut: false };
const valueSchema = z.object({ n: z.number() });

function run(resultText: string | null, end: ProcessEnd = cleanExit, expected = '26.3') {
  return interpretRun({ end, timeoutMs: 1000, resultText, expectedMajorMinor: expected, valueSchema });
}

describe('interpretRun', () => {
  test('a clean exit with an ok result is a success', () => {
    const outcome = run(JSON.stringify({ ...header, outcome: 'ok', value: { n: 1 } }));
    expect(outcome).toEqual({ ok: true, value: { n: 1 }, freecadVersion: version });
  });

  test('a timeout wins over anything in the result file', () => {
    const text = JSON.stringify({ ...header, outcome: 'ok', value: { n: 1 } });
    const outcome = run(text, { exitCode: null, signal: 'SIGTERM', timedOut: true });
    expect(outcome).toMatchObject({ ok: false, reason: 'timeout' });
  });

  test('exit code 0 without a result file is a failure (freecadcmd exits 0 on errors)', () => {
    const outcome = run(null);
    expect(outcome).toMatchObject({ ok: false, reason: 'no-result-file' });
  });

  test('an ok result with a non-zero exit code is not trusted', () => {
    const text = JSON.stringify({ ...header, outcome: 'ok', value: { n: 1 } });
    const outcome = run(text, { exitCode: 3, signal: null, timedOut: false });
    expect(outcome).toMatchObject({ ok: false, reason: 'unexpected-exit' });
  });

  test('a result that is not JSON, or of the wrong shape, is invalid', () => {
    expect(run('{')).toMatchObject({ ok: false, reason: 'invalid-result' });
    const wrong = run(JSON.stringify({ ...header, outcome: 'maybe' }));
    expect(wrong).toMatchObject({ ok: false, reason: 'invalid-result' });
    const badValue = run(JSON.stringify({ ...header, outcome: 'ok', value: { n: 'one' } }));
    expect(badValue).toMatchObject({ ok: false, reason: 'invalid-result' });
  });

  test('the entry refusing a version is a version mismatch', () => {
    const text = JSON.stringify({ ...header, outcome: 'version-mismatch', expected: '26.2' });
    const outcome = run(text, { exitCode: 1, signal: null, timedOut: false }, '26.2');
    expect(outcome).toMatchObject({ ok: false, reason: 'version-mismatch', expected: '26.2', found: '26.3' });
  });

  test('an ok result from another FreeCAD version is refused by the wrapper too', () => {
    const text = JSON.stringify({ ...header, outcome: 'ok', value: { n: 1 } });
    const outcome = run(text, cleanExit, '27.0');
    expect(outcome).toMatchObject({ ok: false, reason: 'version-mismatch', expected: '27.0', found: '26.3' });
  });

  test('job failures and script errors keep their details', () => {
    const failed = run(
      JSON.stringify({ ...header, outcome: 'job-failed', code: 'x', message: 'm', details: { a: 1 } }),
      { exitCode: 1, signal: null, timedOut: false },
    );
    expect(failed).toMatchObject({ ok: false, reason: 'job-failed', code: 'x', details: { a: 1 } });
    const crashed = run(
      JSON.stringify({
        ...header,
        outcome: 'script-error',
        errorType: 'KeyError',
        message: 'k',
        traceback: 't',
      }),
      { exitCode: 1, signal: null, timedOut: false },
    );
    expect(crashed).toMatchObject({ ok: false, reason: 'script-error', errorType: 'KeyError' });
  });
});

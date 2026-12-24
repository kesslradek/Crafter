// The "check my model" codes live in two places on purpose: the bridge owns their meaning
// (`geometry.ts`), `@crafter/schema/api` is the client's contract. This test fails when the two
// drift, at run time; `modelCheckOf` in reconcile.ts fails to compile when a bridge code or field
// type is not assignable to the API's. The server is the one workspace that may import both.
import {
  bridgeStampFailureReasons,
  conventionFindingCodes,
  conventionFindingSchema as apiFindingSchema,
  unsupportedObjectReasons,
} from '@crafter/schema/api';
import {
  conventionFindingSchema as bridgeFindingSchema,
  unsupportedReasonSchema,
  type StampFailure,
} from '@crafter/bridge';
import { describe, expect, test } from 'vitest';

/** Each code of a discriminated union of objects, with the sorted names of its fields. */
function fieldsByCode(schema: typeof bridgeFindingSchema | typeof apiFindingSchema) {
  return Object.fromEntries(
    schema.options.map((option) => [option.shape.code.value, Object.keys(option.shape).sort()]),
  );
}

describe('the API knows every code the bridge can report', () => {
  test('unsupported-object reasons: the same set', () => {
    expect([...unsupportedObjectReasons].sort()).toEqual([...unsupportedReasonSchema.options].sort());
  });

  test('convention finding codes: the same set, each with the same fields', () => {
    const bridge = fieldsByCode(bridgeFindingSchema);
    expect([...conventionFindingCodes].sort()).toEqual(Object.keys(bridge).sort());
    expect(fieldsByCode(apiFindingSchema)).toEqual(bridge);
  });

  test('stamp failure reasons: every one has a place in the closed set', () => {
    // The compiler checks the direction that matters (a bridge reason the API lacks); this lists
    // them for a reader, and fails if the API keeps one the bridge dropped.
    const fromBridge: Record<StampFailure['reason'], true> = {
      'freecad-not-found': true,
      timeout: true,
      'no-result-file': true,
      'invalid-result': true,
      'version-mismatch': true,
      'script-error': true,
      'unexpected-exit': true,
      'invalid-input': true,
      'model-not-found': true,
      'model-unreadable': true,
      'model-changed': true,
      'model-stale': true,
      'operations-refused': true,
      'recompute-failed': true,
      'geometry-changed': true,
      'invalid-parts': true,
      'duplicate-ids': true,
      'interface-data-conflict': true,
      'verification-failed': true,
      'swap-failed': true,
    };
    expect([...bridgeStampFailureReasons].sort()).toEqual(Object.keys(fromBridge).sort());
  });
});

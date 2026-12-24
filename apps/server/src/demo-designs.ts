/**
 * Development only: the committed reference fixtures as designs of a temporary library.
 *
 * `CRAFTER_DEMO_DESIGNS=1` (with `CRAFTER_TEMP_LIBRARY=1`, never with a real library:
 * `config.ts` refuses) makes the server take each fixture below through the product's own
 * commands, in process and in this order: `createDesign`, `attachModel`, `importModel`, the
 * reconciliation read, `adoptParts`. So the designs list of a throwaway library opens with the
 * hex pendant, the two floor lamps, the wave shelf and the square beam pendant, each imported and adopted exactly as the
 * screens would do it. Every fixture carries its part IDs, so nothing is stamped. Nothing under
 * `fixtures/` is ever written: the model reaches the library as an upload, like any other.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adoptPartsResponseSchema,
  apiFailureSchema,
  attachModelFields,
  attachModelResponseSchema,
  designDetailSchema,
  importModelResponseSchema,
  reconciliationResponseSchema,
  type CreateDesignRequest,
} from '@crafter/schema/api';
import type { Hono } from 'hono';
import type { z } from 'zod';

const fixturePath = (relative: string): string =>
  fileURLToPath(new URL(`../../../fixtures/${relative}`, import.meta.url));

export interface DemoDesign {
  readonly code: string;
  readonly name: string;
  readonly intendedUse: string;
  /** The committed fixture model. Read, never written. */
  readonly modelPath: string;
}

/** The reference fixtures that carry part IDs, in the order they are added. */
export const demoDesigns: readonly DemoDesign[] = [
  {
    code: 'HX-001',
    name: 'Hex pendant',
    intendedUse: 'Pendant over a dining table. Test fixture: dimensions are estimates from a photo.',
    modelPath: fixturePath('hex-pendant/hex_pendant_test.FCStd'),
  },
  {
    code: 'TW-001',
    name: 'Twist floor lamp',
    intendedUse: 'Floor lamp beside an armchair. Test fixture: dimensions are estimates from a photo.',
    modelPath: fixturePath('twist-floor-lamp/twist_floor_lamp_test.FCStd'),
  },
  {
    code: 'AR-001',
    name: 'Arc floor lamp',
    intendedUse: 'Floor lamp beside an armchair. Test fixture: dimensions are estimates from a photo.',
    modelPath: fixturePath('arc-floor-lamp/arc_floor_lamp_test.FCStd'),
  },
  {
    code: 'WS-001',
    name: 'Wave shelf',
    intendedUse: 'Wall shelf of flat slats. Test fixture: dimensions are estimates from a photo.',
    modelPath: fixturePath('wave-shelf/wave_shelf_test.FCStd'),
  },
  {
    code: 'SQ-001',
    name: 'Square beam pendant',
    intendedUse: 'Pendant over a dining table. Test fixture: dimensions are estimates from a picture.',
    modelPath: fixturePath('square-beam-pendant/square_beam_pendant_test.FCStd'),
  },
];

/** The step of the walk a design stopped at. */
export type DemoDesignStep =
  'readFixture' | 'createDesign' | 'attachModel' | 'importModel' | 'reconciliation' | 'adoptParts';

export type DemoDesignOutcome =
  | {
      readonly ok: true;
      readonly code: string;
      readonly name: string;
      /** Parts adopted into the draft. */
      readonly partCount: number;
      /** Solids the import found without an ID: left for the reconcile screen. */
      readonly unlinkedSolidCount: number;
      /** Import hints that did not map onto a layer, a kind or a seeded material. */
      readonly unmappedHintCount: number;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly name: string;
      readonly step: DemoDesignStep;
      /** The API's reason, or `unreadable-answer` when the answer is not the API's contract. */
      readonly reason: string;
      readonly message: string;
    };

type Answer<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string; readonly message: string };

/** One request through the app's own routes, its answer parsed with the API's schema. */
async function ask<T>(app: Hono, schema: z.ZodType<T>, url: string, init?: RequestInit): Promise<Answer<T>> {
  const response = await app.request(url, init);
  const body: unknown = await response.json().catch(() => null);
  const good = schema.safeParse(body);
  if (response.ok && good.success) return { ok: true, value: good.data };
  const refusal = apiFailureSchema.safeParse(body);
  return refusal.success
    ? { ok: false, reason: refusal.data.reason, message: refusal.data.message }
    : {
        ok: false,
        reason: 'unreadable-answer',
        message: `${url} answered ${String(response.status)} with a body that is not the API's contract.`,
      };
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function addOne(app: Hono, design: DemoDesign): Promise<DemoDesignOutcome> {
  const { code, name } = design;
  const stoppedAt = (
    step: DemoDesignStep,
    answer: { reason: string; message: string },
  ): DemoDesignOutcome => ({
    ok: false,
    code,
    name,
    step,
    reason: answer.reason,
    message: answer.message,
  });

  // The fixture is read first, so one that is missing leaves no empty design behind.
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = new Uint8Array(await readFile(design.modelPath));
  } catch (error) {
    return stoppedAt('readFixture', {
      reason: 'fixture-unreadable',
      message: `The fixture ${design.modelPath} cannot be read: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  const created = await ask(
    app,
    designDetailSchema,
    '/api/commands/createDesign',
    postJson({ code, name, intendedUse: design.intendedUse } satisfies CreateDesignRequest),
  );
  if (!created.ok) return stoppedAt('createDesign', created);

  const form = new FormData();
  form.set(attachModelFields.designCode, code);
  form.set(attachModelFields.file, new File([bytes], path.basename(design.modelPath)));
  const attached = await ask(app, attachModelResponseSchema, '/api/commands/attachModel', {
    method: 'POST',
    body: form,
  });
  if (!attached.ok) return stoppedAt('attachModel', attached);

  const imported = await ask(
    app,
    importModelResponseSchema,
    '/api/commands/importModel',
    postJson({ designCode: code }),
  );
  if (!imported.ok) return stoppedAt('importModel', imported);

  const read = await ask(app, reconciliationResponseSchema, `/api/designs/${code}/reconciliation`);
  if (!read.ok) return stoppedAt('reconciliation', read);
  const { reconciliation } = read.value;
  if (reconciliation.status === 'stopped') {
    return stoppedAt('reconciliation', {
      reason: 'import-stopped',
      message: `The import stopped on duplicated IDs: ${reconciliation.duplicateIds.map((d) => d.crafterId).join(', ')}.`,
    });
  }

  const codes = reconciliation.toAdopt.filter((part) => part.hasValidCode).map((part) => part.code);
  if (codes.length === 0) {
    return {
      ok: true,
      code,
      name,
      partCount: 0,
      unlinkedSolidCount: reconciliation.unlinked.length,
      unmappedHintCount: 0,
    };
  }
  const adopted = await ask(
    app,
    adoptPartsResponseSchema,
    '/api/commands/adoptParts',
    postJson({ designCode: code, codes }),
  );
  if (!adopted.ok) return stoppedAt('adoptParts', adopted);
  return {
    ok: true,
    code,
    name,
    partCount: adopted.value.adopted.length,
    unlinkedSolidCount: reconciliation.unlinked.length,
    unmappedHintCount: adopted.value.unmapped.length,
  };
}

/** One line for the server's log. */
export function describeDemoOutcome(outcome: DemoDesignOutcome): string {
  if (!outcome.ok) {
    return `Demo design ${outcome.code} ${outcome.name}: stopped at ${outcome.step} (${outcome.reason}). ${outcome.message}`;
  }
  const unlinked =
    outcome.unlinkedSolidCount === 0
      ? ''
      : `, ${String(outcome.unlinkedSolidCount)} solids without an ID left to settle`;
  return `Demo design ${outcome.code} ${outcome.name}: ${String(outcome.partCount)} parts imported and adopted${unlinked}`;
}

/**
 * Adds the designs one after another (FreeCAD runs one job at a time anyway). A design that
 * stops does not stop the next; an expected failure is an outcome, never a rejection.
 */
export async function addDemoDesigns(
  app: Hono,
  options: {
    readonly designs?: readonly DemoDesign[];
    /** Called as each design ends, in order. */
    readonly onOutcome?: (outcome: DemoDesignOutcome) => void;
  } = {},
): Promise<DemoDesignOutcome[]> {
  const outcomes: DemoDesignOutcome[] = [];
  for (const design of options.designs ?? demoDesigns) {
    const outcome = await addOne(app, design);
    outcomes.push(outcome);
    options.onOutcome?.(outcome);
  }
  return outcomes;
}

import {
  apiFailureReasons,
  bridgeImportFailureReasons,
  bridgeStampFailureReasons,
  conventionFindingCodes,
  unsupportedObjectReasons,
  type ApiFailure,
  type ConventionFinding,
} from '@crafter/schema/api';
import { describe, expect, test } from 'vitest';
import type { ApiFailureResult } from '../../api/client.ts';
import {
  commandFailureNotice,
  findingSentence,
  findingSubject,
  importFailureNotice,
  readFailureNotice,
  unsupportedSentence,
} from './wording.ts';

const failure = (reason: ApiFailure['reason'], extra: Partial<ApiFailure> = {}): ApiFailureResult => ({
  ok: false,
  reason,
  message: `The server says ${reason}.`,
  detail: { ok: false, reason, message: `The server says ${reason}.`, ...extra },
});

/** A finding of each code, with the fields the bridge gives it. */
const findings: Record<ConventionFinding['code'], ConventionFinding> = {
  'part-no-solid': { code: 'part-no-solid', severity: 'blocking', crafterId: 'P-001', objectName: 'Box' },
  'part-several-solids': {
    code: 'part-several-solids',
    severity: 'blocking',
    crafterId: 'P-001',
    objectName: 'Box',
  },
  'part-invalid-shape': {
    code: 'part-invalid-shape',
    severity: 'blocking',
    crafterId: 'P-001',
    objectName: 'Box',
  },
  'id-inside-body': {
    code: 'id-inside-body',
    severity: 'blocking',
    crafterId: 'P-003',
    objectName: 'ShelfPad',
    bodyName: 'Shelf',
  },
  'repeat-object-has-id': {
    code: 'repeat-object-has-id',
    severity: 'blocking',
    crafterId: 'P-001',
    objectName: 'Link',
  },
  'placed-by-container': {
    code: 'placed-by-container',
    severity: 'blocking',
    crafterId: null,
    objectName: 'Drawer',
    containerName: 'Cabinet',
  },
  'no-params-sheet': { code: 'no-params-sheet', severity: 'warning', sheetNames: [] },
  'param-without-alias': { code: 'param-without-alias', severity: 'warning', cell: 'B8' },
  'param-without-comment': {
    code: 'param-without-comment',
    severity: 'warning',
    alias: 'foot_height',
    cell: 'B7',
  },
  'literal-dimension': {
    code: 'literal-dimension',
    severity: 'warning',
    objectName: 'Plinth',
    property: 'Height',
    valueMm: 30,
    aliases: ['plinth_height'],
  },
  'body-without-solid': { code: 'body-without-solid', severity: 'warning', objectName: 'EmptyBody' },
  'unit-system-not-mm': { code: 'unit-system-not-mm', severity: 'warning', unitSystem: 'MKS (m, kg, s, °)' },
  'not-at-z-zero': { code: 'not-at-z-zero', severity: 'warning', minZMm: 5, maxZMm: 45 },
};

describe('"check my model" in the bridge README\'s wording', () => {
  test('every finding code has a sentence that names its object or cell', () => {
    for (const code of conventionFindingCodes) {
      const finding = findings[code];
      const sentence = findingSentence(finding);
      expect(sentence.length).toBeGreaterThan(20);
      expect(sentence).not.toContain('!');
      const subject = findingSubject(finding);
      if (subject.isCode && code !== 'no-params-sheet') expect(sentence).toContain(subject.text);
    }
    expect(findingSentence(findings['id-inside-body'])).toBe(
      'P-003 is on ShelfPad, a feature inside the body Shelf. Crafter reads that feature, which lacks every later feature and ignores where the body is placed. The ID belongs on Shelf.',
    );
    expect(findingSentence(findings['literal-dimension'])).toContain(
      'enter the expression Params.plinth_height',
    );
  });

  test('every unsupported object has a sentence with its name and what it repeats', () => {
    for (const reason of unsupportedObjectReasons) {
      const sentence = unsupportedSentence({
        objectName: 'Array001',
        label: 'Rung array',
        typeId: 'Part::FeaturePython',
        reason,
        sourceObjectNames: ['Rung'],
        solidCount: 4,
      });
      expect(sentence).toContain('Rung array (Array001)');
    }
    expect(
      unsupportedSentence({
        objectName: 'LooseTwins',
        label: 'LooseTwins',
        typeId: 'PartDesign::Body',
        reason: 'several-solids',
        sourceObjectNames: [],
        solidCount: 2,
      }),
    ).toBe(
      'LooseTwins holds 2 separate solids. Crafter needs one solid per piece. Split it into one object per piece, or join the solids if they are one piece.',
    );
  });
});

describe('every typed failure says what happened and what to do next', () => {
  test('an import failure of each bridge reason; a stop is left to the screen', () => {
    for (const bridgeReason of bridgeImportFailureReasons) {
      const notice = importFailureNotice('HX-001', failure('import-failed', { bridgeReason }));
      if (bridgeReason === 'duplicate-ids') {
        expect(notice).toBeNull();
        continue;
      }
      expect(notice).toMatchObject({ tone: 'danger', badge: 'Import failed' });
      expect(notice?.body).toContain('still shows the import before');
    }
    expect(
      importFailureNotice('HX-001', failure('import-failed', { bridgeReason: 'version-mismatch' }))?.title,
    ).toBe('FreeCAD is not the version Crafter is set up for');
    expect(
      importFailureNotice('HX-001', failure('import-failed', { bridgeReason: 'freecad-not-found' }))?.title,
    ).toBe('FreeCAD was not found');
    expect(importFailureNotice('HX-001', failure('import-failed', { bridgeReason: 'timeout' }))?.action).toBe(
      'import-again',
    );
    expect(importFailureNotice('HX-001', failure('design-busy'))?.title).toBe(
      'Crafter is already writing the model of HX-001',
    );
  });

  test('a stamp failure of each bridge reason says nothing was written', () => {
    for (const stampReason of bridgeStampFailureReasons) {
      const notice = commandFailureNotice('HX-001', failure('stamp-failed', { stampReason }));
      expect(notice.body).toContain('Nothing was written');
    }
  });

  test('stamping switched off for a real library: why, and what still works', () => {
    const notice = commandFailureNotice('HX-001', failure('stamping-disabled'));
    expect(notice.tone).toBe('open');
    expect(notice.title).toBe('Crafter does not write model files in this library yet');
    expect(notice.body).toContain('Nothing was written');
    expect(notice.body).toContain('adopting parts');
  });

  test('the model changed since the import: import again', () => {
    const notice = commandFailureNotice('HX-001', failure('model-changed-since-import'));
    expect(notice).toMatchObject({ title: 'model.FCStd changed since the import', action: 'import-again' });
  });

  test('every reason the API has gives a notice with a title and a sentence, for a command and for a read', () => {
    for (const reason of [...apiFailureReasons, 'unreachable', 'unexpected-response'] as const) {
      const result: ApiFailureResult =
        reason === 'unreachable' || reason === 'unexpected-response'
          ? { ok: false, reason, message: 'No answer.' }
          : failure(reason);
      for (const notice of [commandFailureNotice('HX-001', result), readFailureNotice('HX-001', result)]) {
        expect(notice.title.length).toBeGreaterThan(5);
        expect(notice.body.length).toBeGreaterThan(5);
        expect(`${notice.title} ${notice.body}`).not.toMatch(/!|please|oops/i);
        if (notice.tone === 'danger') expect(notice.badge).toBeDefined();
      }
    }
  });
});

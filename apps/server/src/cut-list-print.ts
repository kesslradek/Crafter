/**
 * The print data of the cut list (roadmap V1.10, FR-01, D3, D18, D20): the cut list and its title
 * block. The browser lays out the A4 sheets and prints them (D3, D19), so the sheet count and
 * numbers are the print page's; everything else on the title block comes from here. The issue
 * date and time is made by the server at the moment of the request (guidelines 10.2).
 */
import type { Library } from '@crafter/schema';
import type { CutListPrintResponse } from '@crafter/schema/api';
import { modelFileName } from './design-files.ts';
import { failure, type Failure } from './designs.ts';
import { readCutList } from './part-records.ts';
import { readLibrarySettings } from './start-library.ts';
import { requireDesign, requireDraft } from './designs.ts';

/** `GET /api/designs/:code/cut-list/print`. */
export function readCutListPrint(
  library: Library,
  designCode: string,
  now: Date,
): CutListPrintResponse | Failure {
  const settings = readLibrarySettings(library.folderPath);
  if (!settings.ok) return failure('settings-invalid', settings.message);
  const cutList = readCutList(library, designCode);
  if (!cutList.ok) return cutList;
  const found = requireDesign(library.db, designCode);
  if (!found.ok) return found;
  const draft = requireDraft(library.db, found.design);
  if (!draft.ok) return draft;
  const list = cutList.cutList;
  return {
    ...cutList,
    titleBlock: {
      document: 'Cut list',
      designCode: found.design.code,
      designName: found.design.name,
      revisionNumber: draft.revision.number,
      revisionStatus: draft.revision.status,
      isDraft: draft.revision.status === 'draft',
      issuedAt: now.toISOString(),
      author: settings.settings.author,
      units: 'mm',
      modelFileName,
      isIncomplete: !list.isComplete,
      rowCount: list.counts.rowCount,
      incompleteRowCount: list.counts.incompleteRowCount,
    },
  };
}

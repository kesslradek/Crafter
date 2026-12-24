// Where the reconcile and cut-list pages link to. The real router serves these paths (another
// branch builds it); the pages use plain `<a href>` and `location.assign`.
const design = (designCode: string) => `/designs/${encodeURIComponent(designCode)}`;

/** The model view with a part selected: the selection is shared through the same parameter (FR-55). */
export const modelViewHref = (designCode: string, partCode: string) =>
  `${design(designCode)}?part=${encodeURIComponent(partCode)}`;

/** The printable sheets of the cut list. */
export const cutListPrintHref = (designCode: string) => `${design(designCode)}/cut-list/print`;

/** The cut list on screen. */
export const cutListHref = (designCode: string) => `${design(designCode)}/cut-list`;

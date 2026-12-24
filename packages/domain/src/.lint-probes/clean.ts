// Lint probe (eslint.config.test.ts): the rules package importing what it may. Nothing in it may be reported.
import type { Reconciliation } from '@crafter/schema/api';
import { partKinds } from '@crafter/schema/closed-sets';

export type Probe = Reconciliation['status'];
export const kinds = partKinds;

// Lint probe (eslint.config.test.ts): client code importing what it may: a type from the root of @crafter/schema, a value
// from its closed sets. Nothing in it may be reported.
import type { Library } from '@crafter/schema';
import { partKinds } from '@crafter/schema/closed-sets';

export type Probe = Library;
export { partKinds };

// Lint probe (eslint.config.test.ts): the rules package stays pure (guidelines section 8, rule 3).
// The line after each "rejected:" comment must be reported by the rule it names, and nothing else.

// rejected: no-restricted-imports
import 'drizzle-orm';
// rejected: no-restricted-imports
import 'node:fs';
// rejected: no-restricted-imports
import '@crafter/server';

export const probe = true;

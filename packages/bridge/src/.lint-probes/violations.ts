// Lint probe (eslint.config.test.ts): a package importing from an app (guidelines section 9).
// The line after each "rejected:" comment must be reported by the rule it names, and nothing else.

// rejected: no-restricted-imports
import '@crafter/server';
// rejected: no-restricted-imports
import '../../../../apps/server/src/http.ts';

export const probe = true;

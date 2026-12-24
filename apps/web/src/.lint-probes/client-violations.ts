// Lint probe (eslint.config.test.ts): client code reads no file and no database (guidelines
// section 8, rule 1). The line after each "rejected:" comment must be reported by the rule it
// names, and nothing else.

// rejected: no-restricted-imports
import 'node:fs';
// rejected: no-restricted-imports
import 'better-sqlite3';
// rejected: @typescript-eslint/no-restricted-imports
import { design } from '@crafter/schema';

export { design };

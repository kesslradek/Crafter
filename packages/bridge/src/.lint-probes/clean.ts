// Lint probe (eslint.config.test.ts): a package importing what it may. Nothing in it may be reported.
import { geometrySchemaVersion } from '../geometry.ts';

export const probe = geometrySchemaVersion;

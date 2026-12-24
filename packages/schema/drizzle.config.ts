// drizzle-kit configuration. Used only to generate migrations from src/tables.ts;
// the app runs them through src/library.ts, never through drizzle-kit.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/tables.ts',
  out: './migrations',
  strict: true,
  verbose: true,
});

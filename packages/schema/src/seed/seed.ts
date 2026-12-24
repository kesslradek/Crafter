// Library seeding: the rows a new library starts with that the app could live
// without. Run once at library creation; safe to run again.
import type { CrafterDatabase } from '../database.ts';
import { material } from '../tables.ts';
import { ulid } from '../ulid.ts';
import { materialSeeds } from './materials.ts';

/**
 * Inserts the seeded materials that are missing, matched by `code`. Existing rows are left alone.
 * Every seed is a wood from the design system's table (`is_wood`, D12, D16).
 */
export const seedLibrary = (db: CrafterDatabase): void => {
  db.transaction((tx) => {
    for (const seed of materialSeeds) {
      tx.insert(material)
        .values({ id: ulid(), ...seed, isWood: true })
        .onConflictDoNothing({ target: material.code })
        .run();
    }
  });
};

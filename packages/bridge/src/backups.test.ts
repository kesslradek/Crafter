// The one backup convention (guidelines 5.2), without FreeCAD: the name a backup gets and which
// backups the rotation deletes. `stamp.test.ts` shows the stamp keeping five with real files.
import { describe, expect, test } from 'vitest';
import {
  defaultBackupsKept,
  modelBackupFileName,
  modelBackupsOldestFirst,
  modelBackupsToRemove,
  modelStem,
} from './backups.ts';

const at = new Date('2026-12-24T09:05:03.007Z');

describe('backup names', () => {
  test('<stem>.<YYYYMMDD-HHMMSS-mmm>.FCStd in UTC, and -n for another in the same millisecond', () => {
    expect(modelBackupFileName('model.FCStd', at)).toBe('model.20261224-090503-007.FCStd');
    expect(modelBackupFileName('model.FCStd', at, 2)).toBe('model.20261224-090503-007-2.FCStd');
    expect(modelBackupFileName('lampa větrník.fcstd', at)).toBe('lampa větrník.20261224-090503-007.FCStd');
    expect(modelStem('model.FCStd')).toBe('model');
    expect(modelStem('model.FCSTD')).toBe('model');
  });

  test('a name the rule makes is a backup of that model and of no other', () => {
    const name = modelBackupFileName('model.FCStd', at);
    expect(modelBackupsOldestFirst([name], 'model.FCStd')).toEqual([name]);
    expect(modelBackupsOldestFirst([name], 'other.FCStd')).toEqual([]);
    expect(modelBackupsOldestFirst([name], 'mod.FCStd')).toEqual([]);
  });
});

describe('the rotation', () => {
  test('keeps the newest five of the model, oldest deleted first; other files are never named', () => {
    const backups = [3, 1, 6, 2, 5, 4].map((s) => `model.20261224-09050${String(s)}-000.FCStd`);
    const others = [
      'notes.txt',
      'model.FCStd',
      'model-2026-12-24T09-05-03.000Z.FCStd',
      'other.20261224-090501-000.FCStd',
    ];
    expect(defaultBackupsKept).toBe(5);
    expect(modelBackupsToRemove([...backups, ...others], 'model.FCStd')).toEqual([
      'model.20261224-090501-000.FCStd',
    ]);
    expect(modelBackupsToRemove([...backups, ...others], 'model.FCStd', 2)).toEqual([
      'model.20261224-090501-000.FCStd',
      'model.20261224-090502-000.FCStd',
      'model.20261224-090503-000.FCStd',
      'model.20261224-090504-000.FCStd',
    ]);
    expect(modelBackupsToRemove(others, 'model.FCStd')).toEqual([]);
  });

  test('two in the same millisecond are ordered by their number', () => {
    const names = [modelBackupFileName('m.FCStd', at, 2), modelBackupFileName('m.FCStd', at)];
    expect(modelBackupsOldestFirst(names, 'm.FCStd')).toEqual([
      'm.20261224-090503-007.FCStd',
      'm.20261224-090503-007-2.FCStd',
    ]);
  });
});

// Lint probe (eslint.config.test.ts): the line after each "rejected:" comment must be reported by
// the rule it names, and nothing else in this file may be. Never imported; never compiled by
// `pnpm typecheck`; ignored by `pnpm lint`.

// rejected: @typescript-eslint/no-explicit-any
export type Loose = any;

// rejected: @typescript-eslint/no-non-null-assertion
export const first = (items: readonly string[]): string => items[0]!;

type Shape = 'box' | 'cylinder' | 'sphere';

export function faceCount(shape: Shape): number {
  // rejected: @typescript-eslint/switch-exhaustiveness-check
  switch (shape) {
    case 'box':
      return 6;
    case 'cylinder':
      return 3;
  }
  return 0;
}

export function faceCountOrZero(shape: Shape): number {
  // A default does not stand in for a member of a union.
  // rejected: @typescript-eslint/switch-exhaustiveness-check
  switch (shape) {
    case 'box':
      return 6;
    default:
      return 0;
  }
}

export function sizeOf(name: string): number {
  // A switch over a type that is not a union needs a default.
  // rejected: @typescript-eslint/switch-exhaustiveness-check
  switch (name) {
    case 'small':
      return 1;
  }
  return 0;
}

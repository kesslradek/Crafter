// Lint probe (eslint.config.test.ts): the same code written as the guidelines ask. Nothing in it may be reported.

export type Strict = unknown;

export const first = (items: readonly string[]): string | undefined => items[0];

type Shape = 'box' | 'cylinder' | 'sphere';

export function faceCount(shape: Shape): number {
  switch (shape) {
    case 'box':
      return 6;
    case 'cylinder':
      return 3;
    case 'sphere':
      return 1;
  }
}

export function sizeOf(name: string): number {
  switch (name) {
    case 'small':
      return 1;
    default:
      return 0;
  }
}

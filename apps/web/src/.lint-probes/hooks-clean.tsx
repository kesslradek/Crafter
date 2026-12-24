// Lint probe (eslint.config.test.ts): the same component with its hooks in order and its dependencies listed. Nothing
// in it may be reported.
import { useEffect, useState } from 'react';

export function Probe({ isOpen }: { isOpen: boolean }) {
  const [opened] = useState(isOpen);
  const [count] = useState(1);
  useEffect(() => {
    document.title = `${String(count)} ${String(opened)}`;
  }, [count, opened]);
  return null;
}

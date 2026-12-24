// Lint probe (eslint.config.test.ts): the rules of hooks. The line after each "rejected:" comment
// must be reported by the rule it names, and nothing else.
import { useEffect, useState } from 'react';

export function Probe({ isOpen }: { isOpen: boolean }) {
  if (isOpen) {
    // rejected: react-hooks/rules-of-hooks
    useState(0);
  }
  const [count] = useState(1);
  useEffect(() => {
    document.title = String(count);
    // rejected: react-hooks/exhaustive-deps
  }, []);
  return null;
}

import { useEffect } from 'react';
import { fromHash } from '../../lib/check/share.ts';
import type { Input } from '../../lib/check/types.ts';

/** Takes the value of a shared address, on arrival and when the address is edited. */
export function useShared(active: boolean, onInput: (input: Input) => void) {
  useEffect(() => {
    if (!active) return undefined;
    const read = () => {
      const shared = fromHash(location.hash);
      if (shared) onInput(shared);
    };
    read();
    addEventListener('hashchange', read);
    return () => removeEventListener('hashchange', read);
  }, [active, onInput]);
}

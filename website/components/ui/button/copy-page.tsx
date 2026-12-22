'use client';

import { CopyButton } from './copy-button.tsx';

async function read(address: string): Promise<string> {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  return response.text();
}

/** The Markdown is a file of its own: the page does not carry it twice. */
export function CopyPage({ address }: { address: string }) {
  return (
    <CopyButton text={() => read(address)} what="to the clipboard">
      Copy as Markdown
    </CopyButton>
  );
}

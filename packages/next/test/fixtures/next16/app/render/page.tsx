import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { connection } from 'next/server';
import { Suspense } from 'react';

// A page rendered on every request that reads a file while it renders: the
// page the cost of the `fs` hook is measured on.
async function Rows() {
  await connection();
  const text = await readFile(join(process.cwd(), 'data', 'notes.txt'), 'utf8');
  const rows = Array.from({ length: 200 }, (_, index) => `${text.trim()} ${index}`);
  return (
    <ul id="rows">
      {rows.map((row) => (
        <li key={row}>{row}</li>
      ))}
    </ul>
  );
}

export default function Render() {
  return (
    <Suspense fallback={null}>
      <Rows />
    </Suspense>
  );
}

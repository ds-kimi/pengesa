import { execSync } from 'node:child_process';

// Vulnerable on purpose: the row count goes into a shell command line.
export function GET(request: Request) {
  const rows = new URL(request.url).searchParams.get('rows') ?? '10';
  const csv = execSync(`head -n ${rows} data/orders.csv`).toString();
  return new Response(csv, { headers: { 'content-type': 'text/csv' } });
}

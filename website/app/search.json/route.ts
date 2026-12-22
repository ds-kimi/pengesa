import { searchEntries } from '../../lib/search/entries.ts';

export const dynamic = 'force-static';

export function GET() {
  return Response.json(searchEntries());
}

import { hookReport } from 'pengesa/next';
import { lastAction } from '@/lib/last-action';

export async function GET(request: Request) {
  // Reading the request keeps this route dynamic.
  const url = new URL(request.url);
  return Response.json({ path: url.pathname, report: hookReport(), lastAction: lastAction() });
}

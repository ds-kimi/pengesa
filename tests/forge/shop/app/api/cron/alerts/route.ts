import { fail } from '@/lib/http';
import { matchAlerts } from '@/lib/store/alerts';

export function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`)
    return fail(401, 'not the scheduler');
  return Response.json({ ran: matchAlerts() });
}

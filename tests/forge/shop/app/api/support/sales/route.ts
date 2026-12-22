import { salesByCustomer } from '@/lib/orders/support';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(salesByCustomer());
}

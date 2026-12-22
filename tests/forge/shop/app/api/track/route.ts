import { fail } from '@/lib/http';
import { trackOrder } from '@/lib/orders/read';

export function GET(request: Request) {
  const order = trackOrder(Number(new URL(request.url).searchParams.get('number')));
  return order ? Response.json(order) : fail(404, 'no such order');
}

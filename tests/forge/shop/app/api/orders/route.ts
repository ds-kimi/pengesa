import { currentUser } from '@/lib/auth/session';
import { fail, readJson } from '@/lib/http';
import { createOrder, type Destination, type OrderLine } from '@/lib/orders/create';
import { ordersOf } from '@/lib/orders/read';

export async function GET() {
  const user = await currentUser();
  return user ? Response.json(ordersOf(user.id)) : fail(401, 'sign in first');
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const { items, city, postcode } = await readJson<{ items: OrderLine[] } & Destination>(request);
  if (!Array.isArray(items) || !items.length || !city || !postcode)
    return fail(400, 'items, city and postcode are needed');
  return Response.json(createOrder(user.id, items, { city, postcode }), { status: 201 });
}

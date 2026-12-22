import { currentUser } from '@/lib/auth/session';
import { fail, type Params, readJson } from '@/lib/http';
import { applyCoupon } from '@/lib/orders/change';
import { orderOf } from '@/lib/orders/read';

export async function POST(request: Request, { params }: Params<'id'>) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const order = orderOf(user.id, Number((await params).id));
  if (!order) return fail(404, 'no such order');
  const { code } = await readJson<{ code: string }>(request);
  const total = applyCoupon(order, String(code));
  return total === undefined ? fail(404, 'no such coupon') : Response.json({ total });
}

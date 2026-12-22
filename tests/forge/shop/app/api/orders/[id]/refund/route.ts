import { currentUser } from '@/lib/auth/session';
import { fail, type Params, readJson } from '@/lib/http';
import { refundOrder } from '@/lib/orders/change';
import { orderOf } from '@/lib/orders/read';

export async function POST(request: Request, { params }: Params<'id'>) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const order = orderOf(user.id, Number((await params).id));
  if (!order) return fail(404, 'no such order');
  const { amount, reason } = await readJson<{ amount: number; reason: string }>(request);
  if (typeof amount !== 'number' || amount <= 0) return fail(400, 'an amount is needed');
  refundOrder(order, amount, String(reason ?? ''));
  return Response.json({ refunded: amount });
}

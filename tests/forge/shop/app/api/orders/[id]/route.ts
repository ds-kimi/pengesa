import { currentUser } from '@/lib/auth/session';
import { fail, type Params } from '@/lib/http';
import { orderOf } from '@/lib/orders/read';

export async function GET(_request: Request, { params }: Params<'id'>) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const order = orderOf(user.id, Number((await params).id));
  return order ? Response.json(order) : fail(404, 'no such order');
}

import { currentUser } from '@/lib/auth/session';
import { fail, type Params } from '@/lib/http';
import { findInvoice } from '@/lib/orders/read';

export async function GET(_request: Request, { params }: Params<'id'>) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const invoice = findInvoice(Number((await params).id));
  return invoice ? Response.json(invoice) : fail(404, 'no such invoice');
}

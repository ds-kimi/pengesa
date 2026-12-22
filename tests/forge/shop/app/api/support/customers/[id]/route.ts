import { currentStaff } from '@/lib/auth/session';
import { fail, type Params } from '@/lib/http';
import { customerFile } from '@/lib/orders/support';

export async function GET(_request: Request, { params }: Params<'id'>) {
  if (!(await currentStaff())) return fail(403, 'support only');
  const file = customerFile(Number((await params).id));
  return file ? Response.json(file) : fail(404, 'no such customer');
}

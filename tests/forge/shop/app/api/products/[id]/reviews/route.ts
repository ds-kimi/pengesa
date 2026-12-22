import { currentUser } from '@/lib/auth/session';
import { fail, type Params, readJson } from '@/lib/http';
import { addReview, findProduct } from '@/lib/store/products';

export async function POST(request: Request, { params }: Params<'id'>) {
  const user = await currentUser();
  if (!user) return fail(401, 'sign in first');
  const product = findProduct(Number((await params).id));
  if (!product) return fail(404, 'no such product');
  const { body } = await readJson<{ body: string }>(request);
  addReview(product.id, user.id, String(body));
  return Response.json({ saved: true }, { status: 201 });
}

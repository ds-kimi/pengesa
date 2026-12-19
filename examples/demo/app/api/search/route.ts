import { searchProducts } from '@/lib/shop/queries';

export function GET(request: Request) {
  const text = new URL(request.url).searchParams.get('q') ?? '';
  return Response.json(searchProducts(text));
}

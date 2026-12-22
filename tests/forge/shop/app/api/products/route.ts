import { searchProducts } from '@/lib/store/products';

export function GET(request: Request) {
  return Response.json(searchProducts(new URL(request.url).searchParams.get('q') ?? ''));
}

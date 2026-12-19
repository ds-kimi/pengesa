import { cartDiscount } from '@/lib/shop/queries';

export function GET() {
  return Response.json({ discount: cartDiscount() });
}

import { cartDiscount } from '@/lib/shop/queries';
import { redeemCoupon } from './actions';

export const dynamic = 'force-dynamic';

export default function CouponPage() {
  return (
    <main>
      <h1>Coupon</h1>
      <p>Current discount: {cartDiscount()}%</p>
      <form action={redeemCoupon}>
        <input name="code" placeholder="WELCOME10" />
        <button type="submit">Apply</button>
      </form>
    </main>
  );
}

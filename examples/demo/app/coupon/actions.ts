'use server';

import { applyCoupon } from '@/lib/shop/queries';

// A server action is a public POST endpoint: anyone can call it with any
// value, whatever the form in the page allows.
export async function redeemCoupon(form: FormData): Promise<void> {
  applyCoupon(String(form.get('code') ?? ''));
}

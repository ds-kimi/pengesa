'use server';

import { revalidatePath } from 'next/cache';
import { moveAppointment } from '@/server/desk/bookings';
import { only } from '@/server/session/session';

export async function move(form: FormData): Promise<void> {
  const patient = await only('patient');
  if (!patient) throw new Error('patients only');
  moveAppointment(Number(form.get('id')), String(form.get('startsAt')));
  revalidatePath('/appointments');
}

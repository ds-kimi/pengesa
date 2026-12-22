import { freeSlots } from '@/server/desk/bookings';
import { refuse } from '@/server/reply';
import { whoIsIt } from '@/server/session/session';

export async function GET() {
  const person = await whoIsIt();
  return person ? Response.json(freeSlots(person.clinic_id)) : refuse(401, 'sign in first');
}

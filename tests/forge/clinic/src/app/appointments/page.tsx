import { appointmentsOf } from '@/server/desk/bookings';
import { only } from '@/server/session/session';
import { move } from './actions';

export default async function Appointments() {
  const patient = await only('patient');
  if (!patient?.patient_id) return <main>Please sign in.</main>;
  return (
    <main>
      <h1>Your appointments</h1>
      {appointmentsOf(patient.patient_id).map(({ id, starts_at, reason }) => (
        <form key={id} action={move}>
          <input type="hidden" name="id" value={id} />
          <label>
            {reason} <input name="startsAt" type="datetime-local" defaultValue={starts_at} />
          </label>
          <button type="submit">Move</button>
        </form>
      ))}
    </main>
  );
}

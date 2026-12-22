import { many, one, run } from '../db/open';

interface Target {
  id: number;
  notify_host: string;
  notify_port: number;
}

export function setTarget(clinicId: number, host: string, port: number): void {
  run('UPDATE clinics SET notify_host = ?, notify_port = ? WHERE id = ?', host, port, clinicId);
}

export function targetOf(clinicId: number) {
  return one('SELECT notify_host, notify_port, last_answer FROM clinics WHERE id = ?', clinicId);
}

async function tell({ notify_host, notify_port }: Target): Promise<string> {
  try {
    const answer = await fetch(`http://${notify_host}:${notify_port}/bookings`, {
      signal: AbortSignal.timeout(3_000),
    });
    return `${answer.status} ${(await answer.text()).slice(0, 200)}`;
  } catch {
    return 'no answer';
  }
}

/** Calls the booking system of every clinic that has one, and keeps its answer. */
export async function notifyAll(): Promise<number> {
  const targets = many<Target>(
    'SELECT id, notify_host, notify_port FROM clinics WHERE notify_host IS NOT NULL',
  );
  for (const target of targets)
    run('UPDATE clinics SET last_answer = ? WHERE id = ?', await tell(target), target.id);
  return targets.length;
}

import type { Client } from '../../support/client.ts';
import type { Target } from '../../support/types.ts';

export const patient = (target: Target, n: number) =>
  target.visitor().login(`patient${n}@mail.example`);
export const doctor = (target: Target, n: number) =>
  target.visitor().login(`doctor${n}@northgate.example`);
export const reception = (target: Target, n: number) =>
  target.visitor().login(`reception${n}@northgate.example`);

/** Sends the form of the appointments page, the way a browser without JavaScript does. */
export async function moveForm(client: Client, id: number, startsAt: string): Promise<number> {
  const page = await client.get('/appointments');
  const field = /\$ACTION_ID_[0-9a-f]+/.exec(page.text)?.[0];
  if (!field) throw new Error('no form on the appointments page');
  const body = new FormData();
  body.set(field, '');
  body.set('id', String(id));
  body.set('startsAt', startsAt);
  const headers = { origin: 'https://www.northgate.example' };
  return (await client.send('POST', '/appointments', { body, headers })).status;
}

export async function startOf(client: Client): Promise<unknown> {
  return (await client.get('/api/appointments')).json?.[0]?.starts_at;
}

export function runJob(target: Target) {
  return target
    .visitor()
    .json('POST', '/api/jobs/notify', {}, { 'x-job-key': target.secrets.cron });
}

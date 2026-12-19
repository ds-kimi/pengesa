import type { NextServer } from './server.ts';

// Requests the Next end-to-end tests send, and the data they expect back.

export const SEED = `
  CREATE TABLE users (id serial PRIMARY KEY, name text NOT NULL);
  INSERT INTO users (name) VALUES ('alice'), ('bob'), ('zz-secret-admin'), ('O''Brien');
`;
export const ATTACK = "x' OR '1'='1";
export const ALL_USERS: string[] = ['alice', 'bob', 'zz-secret-admin', "O'Brien"];

export interface Status {
  report: { hooks: Array<{ name: string; status: string }>; callsWithoutContext: number };
  lastAction: number | null;
}

export async function names(response: Response): Promise<string[]> {
  return ((await response.json()) as Array<{ name: string }>).map((user) => user.name);
}

export function usersUrl(server: NextServer, name: string, extra = ''): string {
  return `${server.url}/api/users?name=${encodeURIComponent(name)}${extra}`;
}

/** Posts the form of `page` the way a browser without JavaScript does. */
export async function submitAction(
  server: NextServer,
  name: string,
  page = '/act',
): Promise<Response> {
  const html = await (await fetch(`${server.url}${page}`)).text();
  const field = /\$ACTION_ID_[0-9a-f]+/.exec(html)?.[0];
  if (!field) throw new Error('no server action field in the page');
  const form = new FormData();
  form.set(field, '');
  form.set('name', name);
  return fetch(`${server.url}${page}`, {
    method: 'POST',
    body: form,
    headers: { origin: server.url },
  });
}

export function postJson(
  server: NextServer,
  path: string,
  body: unknown,
  ip: string,
): Promise<Response> {
  return fetch(`${server.url}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
}

export async function status(server: NextServer): Promise<Status> {
  return (await (await fetch(`${server.url}/api/status`)).json()) as Status;
}

import { describe, expect, it } from 'vitest';
import { guardAction, guardRoute } from '../src/edge.ts';
import { nameSchema } from './support/schema.ts';

function form(fields: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields))
    for (const one of [value].flat()) data.append(key, one);
  return data;
}

describe('guardAction', () => {
  it('validates a direct call and passes the parsed input', async () => {
    const rename = guardAction(nameSchema, async ({ name }) => `hello ${name}`);
    expect(await rename({ name: 'ada' })).toBe('hello ada');
  });

  it('reads a form, dropping the fields Next adds and keeping repeated ones', async () => {
    const seen: unknown[] = [];
    const action = guardAction(async (input) => void seen.push(input));
    await action(form({ $ACTION_ID_abc: '', name: 'ada', tag: ['a', 'b'] }));
    expect(seen).toEqual([{ name: 'ada', tag: ['a', 'b'] }]);
  });

  it('takes the form from the last argument, as useActionState and bind pass it', async () => {
    const action = guardAction(
      nameSchema,
      async ({ name }, previous) => `${String(previous)}:${name}`,
    );
    expect(await action('before', form({ name: 'ada' }))).toBe('before:ada');
  });

  it('throws PENGESA_INVALID_INPUT with the issues when the schema refuses', async () => {
    const action = guardAction(nameSchema, async () => 'ran');
    await expect(action({ name: '' })).rejects.toMatchObject({
      code: 'PENGESA_INVALID_INPUT',
      issues: [{ path: ['name'] }],
    });
  });

  it('returns what onRefused gives instead of throwing', async () => {
    const action = guardAction(nameSchema, async () => ({ ok: true as const }), {
      onRefused: (refusal) => ({ ok: false as const, code: refusal.code }),
    });
    expect(await action({})).toEqual({ ok: false, code: 'PENGESA_INVALID_INPUT' });
  });

  it('refuses the call when auth says no, before validating', async () => {
    let validated = 0;
    const schema = {
      '~standard': {
        version: 1 as const,
        validate: (value: unknown) => {
          validated++;
          return { value };
        },
      },
    };
    const action = guardAction(schema, async () => 'ran', { auth: () => false });
    await expect(action({})).rejects.toMatchObject({ code: 'PENGESA_UNAUTHORIZED' });
    expect(validated).toBe(0);
  });

  it('lets other errors of the action through untouched', async () => {
    const action = guardAction(
      async () => {
        throw new Error('app error');
      },
      { onRefused: () => 'refused' },
    );
    await expect(action()).rejects.toThrow('app error');
  });

  it('refuses a bad rate limit when it is built', () => {
    expect(() => guardAction(async () => 1, { rateLimit: { limit: 0, window: '1m' } })).toThrow(
      /rate limit/,
    );
  });
});

describe('guardRoute', () => {
  const url = 'https://app.example/api/users';

  it('passes the request, the context and the validated body', async () => {
    const route = guardRoute(
      async (request, context: { params: string }, input) =>
        Response.json({ method: request.method, params: context.params, input }),
      { schema: nameSchema },
    );
    const request = new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ada' }),
    });
    const res = (await route(request, { params: 'p' })) as Response;
    expect(await res.json()).toEqual({ method: 'POST', params: 'p', input: { name: 'ada' } });
  });

  it('leaves the body readable by the handler', async () => {
    const route = guardRoute(async (request) => new Response(await request.text()), {
      schema: nameSchema,
    });
    const body = JSON.stringify({ name: 'ada' });
    const request = new Request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    expect(await ((await route(request, {})) as Response).text()).toBe(body);
  });

  it('validates the query of a GET', async () => {
    const route = guardRoute(async (_request, _context, input) => Response.json(input), {
      schema: nameSchema,
    });
    const res = (await route(new Request(`${url}?name=bob`), {})) as Response;
    expect(await res.json()).toEqual({ name: 'bob' });
  });

  it('answers 400 with the issues, and 401 when auth says no', async () => {
    const route = guardRoute(async () => new Response('ran'), {
      schema: nameSchema,
      auth: (request) => request.headers.get('authorization') === 'yes',
    });
    const signedIn = { authorization: 'yes' };
    const invalid = (await route(new Request(url, { headers: signedIn }), {})) as Response;
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: 'invalid input',
      issues: [{ path: ['name'] }],
    });
    expect(((await route(new Request(`${url}?name=a`), {})) as Response).status).toBe(401);
  });
});

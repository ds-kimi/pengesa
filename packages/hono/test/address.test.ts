import { afterEach, describe, expect, it } from 'vitest';
import { addressOf } from '../src/address.ts';

const request = new Request('http://app.test/', {
  headers: { 'cf-connecting-ip': '198.51.100.4' },
});
const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'navigator', original);
});

describe('client address per runtime', () => {
  it('takes the address Cloudflare saw, on Workers only', () => {
    expect(addressOf({ req: { raw: request } })).toBeUndefined();
    Object.defineProperty(globalThis, 'navigator', {
      value: { userAgent: 'Cloudflare-Workers' },
      configurable: true,
    });
    expect(addressOf({ req: { raw: request } })).toBe('198.51.100.4');
  });

  it('takes the socket peer on Node, Deno and Bun', () => {
    const raw = request;
    const node = { incoming: { socket: { remoteAddress: '10.0.0.1' } } };
    const deno = { remoteAddr: { hostname: '10.0.0.2' } };
    const bun = {
      server: '10.0.0.3',
      requestIP(this: { server: string }) {
        return { address: this.server };
      },
    };
    expect(addressOf({ req: { raw }, env: node })).toEqual({ socketIp: '10.0.0.1' });
    expect(addressOf({ req: { raw }, env: deno })).toEqual({ socketIp: '10.0.0.2' });
    expect(addressOf({ req: { raw }, env: bun })).toEqual({ socketIp: '10.0.0.3' });
    expect(addressOf({ req: { raw }, env: {} })).toBeUndefined();
  });
});

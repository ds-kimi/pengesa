import type { Handle } from '@sveltejs/kit';
import { pengesa } from 'pengesa/fetch';

// Built once, when the server starts. Probe rules are previews, so block
// mode alone would only flag them: this example opts one in to show a 403.
const guard = pengesa(
  process.env.PENGESA_EXAMPLE_MODE === 'block'
    ? { mode: 'block', rules: { 'probe.dotenv': 'block' } }
    : { mode: 'monitor' },
);

// `getClientAddress()` is the address the adapter vouches for (the socket,
// or the header set by `ADDRESS_HEADER` on adapter-node), so rate limits
// can count on it.
export const handle: Handle = async ({ event, resolve }) =>
  (await guard.check(event.request, event.getClientAddress())) ?? resolve(event);

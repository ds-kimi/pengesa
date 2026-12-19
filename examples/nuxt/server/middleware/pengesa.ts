import { pengesa } from 'pengesa/fetch';

// Built once, when the server starts. Probe rules are previews, so block
// mode alone would only flag them: this example opts one in to show a 403.
const guard = pengesa(
  process.env.PENGESA_EXAMPLE_MODE === 'block'
    ? { mode: 'block', rules: { 'probe.dotenv': 'block' } }
    : { mode: 'monitor' },
);

// Nitro runs server middleware first on every request, pages and API
// routes alike. Returning a response ends the request there; returning
// nothing lets it go on. `getRequestIP` without `xForwardedFor` is the
// socket's address, which a client cannot forge.
export default defineEventHandler(async (event) => {
  const blocked = await guard.check(toWebRequest(event), getRequestIP(event));
  if (blocked) return blocked;
});

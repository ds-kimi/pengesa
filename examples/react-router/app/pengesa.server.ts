import { pengesa } from 'pengesa/fetch';

// Built once, when the server starts. Probe rules are previews, so block
// mode alone would only flag them: this example opts one in to show a 403.
export const guard = pengesa(
  process.env.PENGESA_EXAMPLE_MODE === 'block'
    ? { mode: 'block', rules: { 'probe.dotenv': 'block' } }
    : { mode: 'monitor' },
);

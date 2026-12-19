import { ABUSE } from './attacks/abuse.mjs';
import { EVASION } from './attacks/evasion.mjs';
import { FORGED } from './attacks/forged.mjs';
import { INJECTION } from './attacks/injection.mjs';
import { NORMAL } from './normal.mjs';

export const ATTACKS = [...INJECTION, ...ABUSE, ...EVASION, ...FORGED];

// The stdout sink writes an event once the request is done; give the pipe
// a moment so the last event of an attack is not counted with the next one.
const settle = () => new Promise((resolve) => setTimeout(resolve, 250));

/** Runs `step` and returns what it returned plus the events it caused. */
async function observed(shop, step) {
  const before = shop.events().length;
  const value = await step();
  await settle();
  return { value, events: shop.events().slice(before) };
}

const mentions = (event, rule) => event.findings.some((finding) => finding.ruleId === rule);

/**
 * Normal traffic first, then each attack in turn, against one running shop.
 * Detected means an event names the attack's rule; blocked means that event
 * stopped the request.
 */
export async function runAll(shop, internal) {
  const normal = await observed(shop, async () => {
    let ok = 0;
    for (const visit of NORMAL) ok += (await visit(shop)) ? 1 : 0;
    return ok;
  });
  const attacks = [];
  for (const attack of ATTACKS) {
    const { value, events } = await observed(shop, () => attack.run(shop, internal));
    const own = events.filter((event) => mentions(event, attack.rule));
    attacks.push({
      exploited: value,
      detected: own.length > 0,
      blocked: own.some((event) => event.type === 'block'),
    });
  }
  return { normal: { ok: normal.value, events: normal.events.length }, attacks };
}

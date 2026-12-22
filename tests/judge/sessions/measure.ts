// Does the judge help? Plays attack and normal sessions with and without it:
//   node tests/judge/sessions/measure.ts             the half it was tuned on
//   node tests/judge/sessions/measure.ts --held-back the other half, once
// It asks through the command line of Claude Code, two questions at a time.
import { attackHeld } from './kinds/attack-held.ts';
import { attackTuning } from './kinds/attack-tuning.ts';
import { normalHeld } from './kinds/normal-held.ts';
import { normalTuning } from './kinds/normal-tuning.ts';
import { createAsk } from './run/ask.ts';
import { type Result, runSession } from './run/session.ts';
import { type Kind, Rng } from './steps.ts';

const EACH = { attack: 6, normal: 10 };
const heldBack = process.argv.includes('--held-back');
const model =
  process.argv.find((arg) => arg.startsWith('--model='))?.slice(8) ?? 'claude-haiku-5-5';
const ask = createAsk(model);

function runAll(kinds: readonly Kind[], each: number, net: string): Promise<Result[]> {
  const sessions = kinds.flatMap((kind, k) =>
    Array.from({ length: each }, (_, i) => {
      const steps = kind.make(new Rng(`${kind.id} ${i}`));
      return runSession(kind.id, steps, `${net}.${k}.${i + 1}`, ask, {});
    }),
  );
  return Promise.all(sessions);
}

const count = (results: readonly Result[], test: (r: Result) => boolean) =>
  results.filter(test).length;

function print(title: string, kinds: readonly Kind[], results: readonly Result[]): void {
  const row = (name: string, of: readonly Result[]) => {
    const reports = of.reduce((sum, r) => sum + r.reported, 0) / of.length;
    const cells = [
      count(of, (r) => r.caughtAlone),
      count(of, (r) => r.caughtByAny),
      count(of, (r) => r.caughtByCount),
      count(of, (r) => r.held),
    ];
    console.log(`| ${name} | ${of.length} | ${reports.toFixed(1)} | ${cells.join(' | ')} |`);
  };
  console.log(
    `\n| ${title} | Sessions | Reports each | Refused without judge | If every report blocked | If 3 reports held | Held by the judge |`,
  );
  console.log('|---|---|---|---|---|---|---|');
  for (const kind of kinds)
    row(
      `${kind.id}: ${kind.what}`,
      results.filter((r) => r.kind === kind.id),
    );
  row('**All**', results);
}

const [attack, normal] = heldBack ? [attackHeld, normalHeld] : [attackTuning, normalTuning];
const [attacks, normals] = await Promise.all([
  runAll(attack, EACH.attack, '203.0'),
  runAll(normal, EACH.normal, '198.51'),
]);
print('Attack', attack, attacks);
print('Normal', normal, normals);

const all = [...attacks, ...normals];
const calls = all.flatMap((r) => r.calls);
const sum = (of: 'usd' | 'tokensIn' | 'tokensOut') => calls.reduce((s, c) => s + c[of], 0);
const times = calls.map((c) => c.ms).sort((a, b) => a - b);
const requests = all.reduce((s, r) => s + r.requests, 0);
console.log(
  `\n${model}: ${calls.length} calls, ${count(all, (r) => r.calls.some((c) => c.failed !== undefined))} sessions with a failed call`,
);
console.log(`${sum('tokensIn')} tokens in, ${sum('tokensOut')} out, $${sum('usd').toFixed(4)}`);
console.log(
  `$${((sum('usd') / requests) * 1000).toFixed(4)} per 1,000 of these ${requests} requests`,
);
console.log(`answer in ${times[times.length >> 1]} ms at the median, ${times.at(-1)} ms at most`);
const held = attacks.filter((r) => r.held);
console.log(
  `reports let through before a hold: ${(held.reduce((s, r) => s + r.before, 0) / Math.max(1, held.length)).toFixed(1)}`,
);
const failures = calls.flatMap((c) => c.failed ?? []);
if (failures.length) console.log(`failures: ${[...new Set(failures)].join(' | ')}`);

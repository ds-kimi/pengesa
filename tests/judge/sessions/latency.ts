// What a request nobody reported pays for having the judge there:
//   node tests/judge/sessions/latency.ts
// One process per run, with and without in turn, since pengesa installs once.
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { judge } from '../../../packages/judge/src/index.ts';
import { install } from '../../../packages/node/src/index.ts';
import { serverRules } from '../../../packages/rules/src/index.ts';
import { config, detectors } from './shop.ts';

const REQUESTS = 15_000;
const WARM_UP = 5_000;
const ROUNDS = 8;

function once(agent: http.Agent, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = http.get({ agent, port, path: '/products/12?color=red' }, (res) => {
      res.resume().on('end', resolve);
    });
    req.on('error', reject);
  });
}

/** Microseconds per request, at the median and the 99th percentile. */
async function measure(withJudge: boolean): Promise<[number, number]> {
  let asked = 0;
  const ask = async () => {
    asked++;
    return '';
  };
  const reviewer = withJudge
    ? { reviewer: judge({ ask, wait: { routes: ['/products/:id'], timeoutMs: 1000 } }) }
    : {};
  install(config, {
    log: false,
    status: false,
    rules: serverRules,
    detectors,
    sinks: [],
    ...reviewer,
  });
  const server = http.createServer((_req, res) => res.end('ok'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const times: number[] = [];
  for (let i = 0; i < WARM_UP + REQUESTS; i++) {
    const start = performance.now();
    await once(agent, port);
    if (i >= WARM_UP) times.push((performance.now() - start) * 1000);
  }
  agent.destroy();
  server.close();
  if (asked) throw new Error('the model was asked about a request nobody reported');
  times.sort((a, b) => a - b);
  return [times[times.length >> 1] as number, times[Math.floor(times.length * 0.99)] as number];
}

const one = process.argv[2];
if (one) {
  console.log(JSON.stringify(await measure(one === 'with')));
} else {
  const runs: Record<string, [number, number][]> = { without: [], with: [] };
  for (let i = 0; i < ROUNDS; i++)
    for (const arm of i % 2 ? ['with', 'without'] : ['without', 'with'])
      runs[arm]?.push(
        JSON.parse(
          execFileSync(process.execPath, [import.meta.filename, arm], { encoding: 'utf8' }),
        ),
      );
  for (const [arm, results] of Object.entries(runs)) {
    const column = (at: 0 | 1) => results.map((r) => r[at]).sort((a, b) => a - b);
    const show = (list: number[]) =>
      `${(((list[3] as number) + (list[4] as number)) / 2).toFixed(1)} (${list[0]?.toFixed(1)} to ${list.at(-1)?.toFixed(1)})`;
    console.log(`${arm} judge: median ${show(column(0))} µs, p99 ${show(column(1))} µs`);
  }
}

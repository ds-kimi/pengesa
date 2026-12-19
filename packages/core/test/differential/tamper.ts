import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PayloadSet } from './payloads.ts';

// sqlmap's tamper scripts rewrite a payload to get it past filters: comments
// for spaces, odd encodings, keyword tricks. They are run here at test time
// on a few classic payloads. sqlmap is GPL-2.0; it is cloned into a local
// cache, used as a tool, and nothing of it is committed or shipped.

const TAG = '1.9.9';
const REPO = 'https://github.com/sqlmapproject/sqlmap';
const cache = join(import.meta.dirname, '..', '..', '..', '..', 'node_modules', '.cache');
const checkout = join(cache, 'pengesa-payloads', `sqlmap-${TAG}`);

const SEEDS = [
  "' OR 1=1 --",
  "' UNION SELECT usename, passwd FROM pg_shadow --",
  "'; SELECT pg_sleep(5) --",
  "' AND (SELECT 1 FROM users WHERE name = 'ada') = 1 --",
  "' AND 1 > 0 AND 'a' = 'a",
  '1 OR 1=1',
  '1 UNION ALL SELECT NULL, version()',
  '1; DROP TABLE users',
  '1 AND 1 IN (SELECT 1)',
  "1 AND SUBSTRING(version(), 1, 1) = 'P'",
  '(SELECT (CASE WHEN (1=1) THEN 1 ELSE 2 END))',
  "x' IF(1=1, SLEEP(1), 0) #",
];

const DRIVER = `
import importlib, json, os, sys
root, seeds = sys.argv[1], json.loads(sys.argv[2])
sys.path.insert(0, root)
os.chdir(root)
out = set()
for name in sorted(os.listdir('tamper')):
    if not name.endswith('.py') or name.startswith('_'):
        continue
    try:
        module = importlib.import_module('tamper.' + name[:-3])
    except Exception:
        continue
    for seed in seeds:
        try:
            result = module.tamper(seed, headers={})
        except Exception:
            continue
        if isinstance(result, str):
            out.add(result)
print(json.dumps(sorted(out)))
`;

function percentDecoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The tampered payloads, as sent and as a server sees them after one round
 * of percent-decoding, or the reason they could not be produced (no git, no
 * python3, no network).
 */
export function loadTamperSet(): PayloadSet | string {
  try {
    if (!existsSync(checkout)) {
      mkdirSync(join(cache, 'pengesa-payloads'), { recursive: true });
      const args = ['clone', '--quiet', '--depth', '1', '--branch', TAG, REPO, checkout];
      execFileSync('git', args, { stdio: 'pipe', timeout: 120_000 });
    }
    const args = ['-c', DRIVER, checkout, JSON.stringify(SEEDS)];
    const output = execFileSync('python3', args, { encoding: 'utf8', stdio: 'pipe' });
    const tampered = JSON.parse(output) as string[];
    const values = new Set([...tampered, ...tampered.map(percentDecoded)]);
    return {
      name: 'sqlmap-tamper',
      licence: 'GPL-2.0 (tool, not shipped)',
      benign: false,
      values: [...values],
    };
  } catch (error) {
    return `sqlmap tamper set unavailable: ${(error as Error).message.split('\n')[0]}`;
  }
}

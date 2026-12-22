import { pathToFileURL } from 'node:url';
import { cli, json, project } from '../../support/project.ts';

const CORE = pathToFileURL(new URL('../../../../core/src/index.ts', import.meta.url).pathname).href;

/** `pengesa` as an application has it installed, standing for the sources of this repository. */
export const PENGESA: Record<string, string> = {
  'package.json': json({ name: 'shop', type: 'module' }),
  'node_modules/pengesa/package.json': json({ name: 'pengesa', type: 'module', exports: './i.js' }),
  'node_modules/pengesa/i.js': `export * from ${JSON.stringify(CORE)};\n`,
};

/** A detector that does right by its cases. */
export const OWNER = `import { defineDetector } from 'pengesa';

export default defineDetector({
  id: 'app.invoice-owner',
  on: 'sql',
  routes: ['GET /api/invoices/:id'],
  why: 'An invoice is read without checking who owns it',
  check({ call, user }) {
    if (!call.tables.includes('invoices')) return;
    if (user && call.shape?.includes('owner_id = ?')) return;
    return { reason: 'no filter on the owner' };
  },
});
`;

const ALL = 'SELECT * FROM invoices WHERE id = $1';
const OWN = `${ALL} AND owner_id = $2`;

/** The steps of a case, as the source of a cases file has them. */
export const reads = (name: string, id: number | string, text: string, user = 'ann'): object => ({
  name,
  request: { url: `/api/invoices/${id}` },
  user,
  call: { text, values: [id, user] },
});

export const ATTACKS: object[] = [
  reads('ann opens the invoice of bob', 2, ALL),
  reads('eve walks through the ids', 3, ALL, 'eve'),
];
export const NORMAL: object[] = [1, 2, 3, 4, 5].map((id) => reads(`own invoice ${id}`, id, OWN));

/** A cases file for `./<name>`. */
export function cases(
  name: string,
  attacks: object[] = ATTACKS,
  normal: object[] = NORMAL,
): string {
  return `import { defineCases } from 'pengesa';
import detector from './${name}';

export default defineCases(detector, ${json({ attacks, normal })});
`;
}

export interface Checked {
  code: number;
  ok: boolean;
  verdicts: Record<string, string>;
  reasons: string;
  json: {
    detectors: Array<{ id: string; verdict: string; reasons: string[]; traffic: object[] }>;
    changes?: Array<{ id: string; answered: boolean; detectors: string[]; what: string[] }>;
  };
}

/** Runs `forge check --json` in a new app holding `files`, given from `pengesa/detectors/`. */
export async function check(files: Record<string, string>, ...argv: string[]): Promise<Checked> {
  const own = Object.entries(files).map(([name, text]) => [`pengesa/detectors/${name}`, text]);
  return checkIn(project({ ...PENGESA, ...Object.fromEntries(own) }), ...argv);
}

export async function checkIn(root: string, ...argv: string[]): Promise<Checked> {
  const { code, stdout, stderr } = await cli(root, 'forge', 'check', '--json', ...argv);
  if (!stdout) throw new Error(stderr);
  const result = JSON.parse(stdout) as Checked['json'] & { ok: boolean };
  return {
    code,
    ok: result.ok,
    verdicts: Object.fromEntries(result.detectors.map(({ id, verdict }) => [id, verdict])),
    reasons: result.detectors.flatMap(({ reasons }) => reasons).join('\n'),
    json: result,
  };
}

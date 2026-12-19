import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Payload sets written by other people. They are downloaded at test time at a
// pinned commit and kept in a local cache; nothing from them is committed.

export interface PayloadSet {
  name: string;
  licence: string;
  /** True when the set is meant to hold harmless text. */
  benign: boolean;
  values: string[];
}

interface Source {
  name: string;
  licence: string;
  benign: boolean;
  base: string;
  files: readonly string[];
  /** The files hold form-encoded request values. */
  formEncoded: boolean;
}

const LIBINJECTION =
  'https://raw.githubusercontent.com/libinjection/libinjection/40946c5c6a0800a6d6c77d829635e66a6353a934/data/';
const PATT =
  'https://raw.githubusercontent.com/swisskyrepo/PayloadsAllTheThings/22a2a5f0a3016efd5ecf83d77512d5db2d01ce0a/SQL%20Injection/Intruder/';

const SOURCES: readonly Source[] = [
  {
    name: 'libinjection',
    licence: 'BSD-3-Clause',
    benign: false,
    base: LIBINJECTION,
    formEncoded: true,
    files: [
      'sqli-misc.txt',
      'sqli-phpids.txt',
      'sqli-fuzz-ischi.txt',
      'sqli-forums.txt',
      'sqli-sqlmap.txt',
      'sqli-sqlmap-20160724.txt',
      'sqli-hackers.txt',
      'sqli-isc_sans.txt',
      'sqli-rsalgado-bhusa2013.txt',
      'sqli-spiderlabs-201205.txt',
      'sqli-wordpress_rbarnett.txt',
      'sqli-fullqueries.txt',
      'sqli-arithmetic_variations.txt',
      'sqli-insert_attacks.txt',
    ],
  },
  {
    name: 'libinjection-false-positives',
    licence: 'BSD-3-Clause',
    benign: true,
    base: LIBINJECTION,
    formEncoded: false,
    files: ['false_positives.txt'],
  },
  {
    name: 'PayloadsAllTheThings',
    licence: 'MIT',
    benign: false,
    base: PATT,
    formEncoded: false,
    files: [
      'Auth_Bypass.txt',
      'Auth_Bypass2.txt',
      'FUZZDB_Postgres_Enumeration.txt',
      'Generic_ErrorBased.txt',
      'Generic_Fuzz.txt',
      'Generic_TimeBased.txt',
      'Generic_UnionSelect.txt',
      'SQL-Injection',
      'SQLi_Polyglots.txt',
      'payloads-sql-blind-MySQL-WHERE',
      'payloads-sql-blind-MySQL-ORDER_BY',
    ],
  },
];

const cacheDir = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'node_modules',
  '.cache',
  'pengesa-payloads',
);

async function download(source: Source, file: string): Promise<string> {
  const cached = join(cacheDir, `${source.name}--${file}`);
  if (existsSync(cached)) return readFileSync(cached, 'utf8');
  const response = await fetch(source.base + file, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${source.base}${file}: HTTP ${response.status}`);
  const text = await response.text();
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(cached, text);
  return text;
}

function formDecode(line: string): string {
  try {
    return decodeURIComponent(line.replaceAll('+', ' '));
  } catch {
    return line;
  }
}

function linesOf(text: string, source: Source): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => line.length > 0 && !(source.formEncoded && line.startsWith('#')))
    .map((line) => (source.formEncoded ? formDecode(line) : line));
}

/** Every `step`-th value, so a sample is the same on every run. */
function sample(values: string[], max: number): string[] {
  if (values.length <= max) return values;
  const step = values.length / max;
  return Array.from({ length: max }, (_, i) => values[Math.floor(i * step)] as string);
}

/**
 * The external sets, or the reason they could not be loaded. `perSet` caps
 * each set with an even sample; `Infinity` takes everything.
 */
export async function loadExternalSets(perSet: number): Promise<PayloadSet[] | string> {
  try {
    const sets: PayloadSet[] = [];
    for (const source of SOURCES) {
      const values = new Set<string>();
      for (const file of source.files) {
        for (const line of linesOf(await download(source, file), source)) values.add(line);
      }
      const { name, licence, benign } = source;
      sets.push({ name, licence, benign, values: sample([...values], perSet) });
    }
    return sets;
  } catch (error) {
    return `external payload sets unavailable: ${(error as Error).message}`;
  }
}

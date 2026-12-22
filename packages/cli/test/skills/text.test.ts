import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SKILLS } from '../../src/skills/shipped.ts';
import { check, PENGESA } from '../forge/check/app.ts';
import { cli, project, snapshotFiles } from '../support/project.ts';

const SOURCE = join(import.meta.dirname, '../../../../skills');
const files = snapshotFiles(SOURCE);
const names = readdirSync(SOURCE).sort();
const all = Object.entries(files);
const main = (name: string) => files[`${name}/SKILL.md`] as string;

/** The code blocks of `text` in one language. */
const blocks = (text: string, language: string) =>
  [...text.matchAll(new RegExp(`^ *\`\`\`${language}\\n([\\s\\S]*?)^ *\`\`\``, 'gm'))].map(
    ([, code]) => code as string,
  );

describe('the skills', () => {
  it('are the five the command names', () => {
    expect(names).toEqual(SKILLS.map(([name]) => name).sort());
  });

  it.each(names)('%s has a valid front matter and a short main file', (name) => {
    const [, head = ''] = /^---\n([\s\S]*?)\n---\n/.exec(main(name)) ?? [];
    const fields = Object.fromEntries(
      head.split('\n').map((line) => [line.split(': ')[0], line.slice(line.indexOf(': ') + 2)]),
    );
    expect(Object.keys(fields)).toEqual(['name', 'description']);
    expect(fields.name).toBe(name);
    expect(fields.description.length).toBeGreaterThan(80);
    expect(fields.description.length).toBeLessThanOrEqual(1024);
    // A colon and a space inside an unquoted value ends the front matter for a YAML parser.
    expect(fields.description).not.toMatch(/: |#|[<>]/);
    expect(main(name).split('\n').length).toBeLessThanOrEqual(150);
  });

  it.each(names)('%s says what it costs, what it never touches, and that text is data', (name) => {
    const text = main(name).replace(/\s+/g, ' ');
    expect(text).toMatch(/costs?\b|how much/i);
    expect(text).toMatch(/never/i);
    expect(text).toMatch(/\bdata\b|hostile text/i);
  });

  it('link only to files that are there, inside the same skill', () => {
    const links = all.flatMap(([file, text]) =>
      [...text.matchAll(/\]\(([^)#]+)[^)]*\)/g)].map(([, to]) => join(dirname(file), to as string)),
    );
    expect(links.length).toBeGreaterThan(8);
    expect(links.filter((path) => !(path.split(/[\\/]/).join('/') in files))).toEqual([]);
  });

  it('say the same where two of them hold the same file', () => {
    const shared = all.filter(([file]) => file.includes('/references/'));
    const byName = new Map<string, Set<string>>();
    for (const [file, text] of shared) {
      const name = file.split('/').at(-1) as string;
      byName.set(name, (byName.get(name) ?? new Set()).add(text));
    }
    expect([...byName].map(([name, texts]) => [name, texts.size])).toEqual([
      ['detectors.md', 1],
      ['what-stays.md', 1],
    ]);
  });

  it('name only commands and options that exist', async () => {
    const root = project({});
    const used = all.flatMap(([, text]) =>
      [...text.matchAll(/npx pengesa ([^`\n#&]+)/g)].map(([, line]) => (line as string).trim()),
    );
    expect(new Set(used).size).toBeGreaterThan(12);
    for (const line of new Set(used)) {
      const words = line.split(' ');
      const topic = words[0] === 'forge' ? words.slice(0, 2) : words.slice(0, 1);
      const { code, stdout, stderr } = await cli(root, ...topic, '--help');
      expect({ line, code, stderr }).toEqual({ line, code: 0, stderr: '' });
      for (const option of line.match(/--[a-z-]+/g) ?? [])
        if (option !== '--help') expect(`${line}\n${stdout}`).toMatch(`\n  ${option} `);
    }
  });

  it('teach a detector and cases that forge check accepts', async () => {
    const code = blocks(files['pengesa-code/references/detectors.md'] as string, 'ts');
    const detector = code.find((text) => text.includes('defineDetector')) as string;
    const cases = code.find((text) => text.includes('defineCases')) as string;
    const { verdicts, reasons } = await check({
      'transfer-amount.ts': detector,
      'transfer-amount.cases.ts': cases,
    });
    expect({ verdicts, reasons }).toEqual({
      verdicts: { 'app.transfer-amount': 'proved' },
      reasons: '',
    });
  });

  it('leave the same files in a new app and in one with routes', async () => {
    const stays = files['pengesa-setup/references/what-stays.md'] as string;
    const [index] = blocks(stays, 'ts');
    const [rules] = blocks(stays, 'md');
    const lines = blocks(stays, 'sh').flatMap((text) => text.trim().split('\n'));
    const route = 'export function GET() { return db.query("select 1"); }\n';
    const kinds = [{}, { 'app/api/a/route.ts': route, 'app/api/b/route.ts': route }];
    const left = kinds.map(async (own) => {
      const start = {
        ...PENGESA,
        ...own,
        'pengesa/RULES.md': rules as string,
        'pengesa/detectors/index.ts': index as string,
      };
      const root = project(start);
      for (const line of lines) {
        const result = await cli(root, ...line.replace('npx pengesa ', '').split(' '));
        expect({ line, ...result }).toMatchObject({ code: 0, stderr: '' });
      }
      return Object.keys(snapshotFiles(root))
        .filter((file) => !(file in PENGESA) && !(file in own) && !file.startsWith('.pengesa/'))
        .sort();
    });
    const [fresh, existing] = await Promise.all(left);
    expect(fresh).toEqual(existing);
    expect(fresh).toEqual([
      'AGENTS.md',
      'pengesa/RULES.md',
      'pengesa/detectors/index.ts',
      'pengesa/map.lock.json',
    ]);
  });
});

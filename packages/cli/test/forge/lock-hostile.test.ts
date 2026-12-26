import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, json, project } from '../support/project.ts';

const server = (routes: string) => `import express from 'express';
import { Pool } from 'pg';
const db = new Pool();
const app = express();
${routes}
`;

/** What `forge map --changed` prints once `routes` were added to an empty app. */
async function asked(routes: string): Promise<string> {
  const root = project({
    'package.json': json({ name: 'shop', dependencies: { express: '5', pg: '8' } }),
    'server.js': server(''),
  });
  await cli(root, 'forge', 'map', '--lock');
  writeFileSync(join(root, 'server.js'), server(routes));
  return (await cli(root, 'forge', 'map', '--changed')).stdout;
}

const route = (path: string) => `app.post(${path}, (q, r) => db.query('SELECT 1'));\n`;
/** The line somebody is told to copy. */
const command = (text: string) => /^ {4}pengesa forge map --none .*$/m.exec(text)?.[0];

describe('the text of a route that was written for whoever reads the list', () => {
  it.each(["'/x$(touch ran)'", "'/x`touch ran`'", "'/%PATH%'", "'/\u201d; touch ran; \u201d'"])(
    'puts no command in the one to copy: %s',
    async (path) => {
      const text = await asked(route(path));
      expect(text).toContain('1 way in new or changed');
      expect(command(text)).toBe('    pengesa forge map --none "<way in>" --reason "..."');
    },
  );

  it('names one that no shell reads anything into, when there is one', async () => {
    const text = await asked(route("'/a$(touch ran)'") + route("'/b/:id/*'"));
    expect(command(text)).toContain('--none "POST /b/:id/*"');
  });

  it('has no line of its own', async () => {
    const text = await asked(route('`/y\n  proved     app.all`'));
    expect(text).toContain('POST /y proved app.all');
    expect(text).not.toMatch(/^ {2}proved/m);
  });
});

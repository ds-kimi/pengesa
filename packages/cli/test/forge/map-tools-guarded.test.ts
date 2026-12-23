import { describe, expect, it } from 'vitest';
import { buildMap } from '../../src/forge/map/build.ts';
import type { MapWay } from '../../src/forge/map/types.ts';
import { cli, json, project } from '../support/project.ts';
import { PENGESA } from './check/app.ts';

// `JOB /name` of a detector is the name given to guardTool() or guardJob(). A
// tool without one runs in the request that asks for it, or in nothing at all.
const CALL = "exec('git diff ' + a)";
const HEAD = `import { exec } from 'node:child_process';
import { guardJob, guardTool } from 'pengesa/node';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
const server = new McpServer({});
`;
const manifest = (...names: string[]) =>
  json({
    name: 'x',
    type: 'module',
    dependencies: Object.fromEntries(names.map((name) => [name, '1.0.0'])),
  });
const APP = { 'package.json': manifest('@modelcontextprotocol/sdk', 'ai', 'bullmq', 'pengesa') };
const waysOf = (files: Record<string, string>): MapWay[] =>
  buildMap(project({ ...APP, ...files }), 'x').ways;
const names = (ways: MapWay[]) => ways.map(({ id, runsAs }) => [id, ...(runsAs ?? [])].join(' > '));

describe('the name a tool runs under', () => {
  it('is the one of guardTool, around the handler, in a constant or in a function', () => {
    const ways = waysOf({
      'wrap.ts': `import { guardTool } from 'pengesa/express';
export const wrap = (name, run) => guardTool(name, run);`,
      'a.ts': `${HEAD}import { wrap } from './wrap';
const run = guardTool('kept', async ({ a }) => ${CALL});
server.registerTool('bare', {}, async ({ a }) => ${CALL});
server.registerTool('same', {}, guardTool('same', async ({ a }) => ${CALL}));
server.registerTool('other', {}, guardTool('its_own', async ({ a }) => ${CALL}));
server.registerTool('by_name', {}, run);
server.registerTool('by_app', {}, wrap('by_app', async ({ a }) => ${CALL}));`,
    });
    expect(names(ways)).toEqual([
      'tool bare',
      'tool by_app > by_app',
      'tool by_name > kept',
      'tool kept > kept',
      'tool other > its_own',
      'tool same > same',
    ]);
  });

  it('is the one of guardJob for a job, whatever its queue is called', () => {
    const ways = waysOf({
      'a.ts': `${HEAD}import { Worker } from 'bullmq';
new Worker('mail', async ({ a }) => ${CALL});
new Worker('digest', guardJob('weekly', async ({ a }) => ${CALL}));`,
    });
    expect(names(ways)).toEqual([
      'job guardJob weekly > weekly',
      'job Worker digest > weekly',
      'job Worker mail',
    ]);
  });
});

const DETECTOR = `import { defineDetector } from 'pengesa';
export default defineDetector({
  id: 'app.log', routes: ['JOB /get_log'], jobs: true, on: 'shell', why: 'w', fix: 'f',
  check: () => undefined,
});`;

describe('forge map --changed', () => {
  it.each([
    ['a tool in guardTool', `guardTool('get_log', async ({ a }) => ${CALL})`, 'watched by app.log'],
    ['a tool with nothing around it', `async ({ a }) => ${CALL}`, 'no detector names it'],
  ])('says who watches %s', async (_, handler, answer) => {
    const files = {
      ...PENGESA,
      ...APP,
      'pengesa.config.ts': `import log from './pengesa/detectors/log.ts';
export default { detectors: [log] };`,
      'pengesa/detectors/log.ts': DETECTOR,
      'pengesa/map.lock.json': json({ schema: 1, ways: {} }),
      'a.ts': `${HEAD}server.registerTool('get_log', {}, ${handler});`,
    };
    const { stdout, stderr } = await cli(project(files), 'forge', 'map', '--changed');
    expect(stderr).toBe('');
    expect(stdout).toContain('tool get_log');
    expect(stdout).toContain(answer);
  });
});

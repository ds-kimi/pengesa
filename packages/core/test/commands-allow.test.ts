import { describe, expect, it } from 'vitest';
import { programsIn, programsOf, resolveConfig } from '../src/index.ts';

describe('commands.allow', () => {
  it('is read from the configuration, and refuses what is not a program', () => {
    expect(resolveConfig({}).commandsAllow).toBeUndefined();
    const allow = ['ffmpeg', '/opt/My App/x'];
    expect(resolveConfig({ commands: { allow } }).commandsAllow).toEqual(allow);
    for (const entry of ['', ' git', 'git status'])
      expect(() => resolveConfig({ commands: { allow: [entry] } })).toThrow(/commands.allow: "/);
    expect(() => resolveConfig({ commands: {} })).toThrow(/must be a list of programs/);
    expect(() => resolveConfig({ commands: [] as never })).toThrow(/must be an object/);
    expect(() => resolveConfig({ commands: { allow: [], deny: [] } as never })).toThrow(/"deny"/);
  });
});

describe('the programs of a line', () => {
  it.each<[string, string[]]>([
    ['ffmpeg -i "a b.mp4" out.webm', ['ffmpeg']],
    ['ffmpeg -i $FILE ${OUT} *.png ~/x', ['ffmpeg']],
    ['ffmpeg -i a 2>&1 >/dev/null </dev/null', ['ffmpeg']],
    ['> out.txt ffmpeg -i a', ['ffmpeg']],
    ['2>err ffmpeg', ['ffmpeg']],
    [
      'cat a | grep b && true || false; id & ls\nwc',
      ['cat', 'grep', 'true', 'false', 'id', 'ls', 'wc'],
    ],
    ['ffmpeg a &> log', ['ffmpeg']],
    ['ffmpeg a >| log |& tee b', ['ffmpeg', 'tee']],
    ['ff"mpe"\'g\' a', ['ffmpeg']],
    ['f\\fmpeg a \\; id', ['ffmpeg']],
    ['ffm\\\npeg a', ['ffmpeg']],
    ['"a\\b" x', ['a\\b']],
    ['ffmpeg a # ; id', ['ffmpeg']],
    ['ffmpeg a#b; id', ['ffmpeg', 'id']],
    ['# ffmpeg\nid', ['id']],
    ['"2">x id', ['2']],
    ['/tmp/ffmpeg', ['/tmp/ffmpeg']],
    ['if true; then id; fi', ['if', 'then', 'fi']],
    ["sh -c 'id; ls'", ['sh', 'id', 'ls']],
    ['ssh host reboot', ['ssh']],
  ])('%s', (line, programs) => {
    expect(programsIn(line, 'sh')).toEqual(programs);
  });

  it.each([
    'ffmpeg $(id)',
    'ffmpeg "$(id)"',
    'ffmpeg `id`',
    'ffmpeg "`id`"',
    'ffmpeg <(id)',
    '(id)',
    '{ id; }',
    '! id',
    '$CMD a',
    'ffmpeg$IFS-i',
    '/bin/i?',
    'PATH=/tmp ffmpeg',
    'LD_PRELOAD=/tmp/x.so ffmpeg',
    'ffmpeg ${X:-$(id)}',
    "ffmpeg $'a\\'; id; \\''",
    'ffmpeg <<E\nid\nE',
    'ffmpeg <<<x',
    'ffmpeg "a',
    "ffmpeg 'a",
    'ffmpeg >; id',
    'ffmpeg a\n>&-id',
    'ffmpeg <->&id',
    'ffmpeg a\r; id',
    'ffmpeg() { id; }; ffmpeg',
    'sh -c "$X"',
    '> /tmp/x',
    '',
  ])('does not claim to read %j', (line) => {
    expect(programsIn(line, 'sh')).toBeUndefined();
  });

  it('does not read quotes of cmd.exe as those of sh', () => {
    expect(programsIn("ffmpeg 'a & calc'", 'C:\\Windows\\system32\\cmd.exe')).toBeUndefined();
    expect(programsIn('ffmpeg # & calc', 'cmd.exe')).toBeUndefined();
    expect(programsIn('ffmpeg a & calc', 'cmd.exe')).toEqual(['ffmpeg', 'calc']);
  });
});

it('does not read the typographic quotes of PowerShell as text', () => {
  const line = 'ffmpeg "a\u201d ; calc ; \u201cb"';
  for (const shell of ['powershell.exe', 'C:\\Program Files\\PowerShell\\7\\pwsh.exe'])
    expect(programsIn(line, shell)).toBeUndefined();
  expect(programsIn(line, 'sh')).toEqual(['ffmpeg']);
});

describe('the programs of a list of arguments', () => {
  it('does not take a quote that Node escapes for one that `cmd` pairs', () => {
    for (const args of [
      ['/c', 'ffmpeg', 'a" & calc "b'],
      ['/d', '/s', '/c', 'ffmpeg "a & calc"'],
    ])
      expect(programsOf('cmd.exe', args)).toBeUndefined();
    expect(programsOf('cmd', ['/c', 'ffmpeg', '-i', 'a.mp4'])).toEqual(['cmd', 'ffmpeg']);
  });

  it('names the program, and those of the line a shell is given', () => {
    expect(programsOf('git', ['-c', 'x'])).toEqual(['git']);
    expect(programsOf('sh', ['-c', 'ffmpeg a; id'])).toEqual(['sh', 'ffmpeg', 'id']);
    expect(programsOf('bash', ['-c', 'echo $(id)'])).toBeUndefined();
    expect(programsOf('sh', ['script.sh'])).toEqual(['sh']);
  });

  it('gives up on shells nested without end', () => {
    const args = Array.from({ length: 20_000 }, (_, i) => (i % 2 ? 'cmd' : '/c'));
    expect(programsOf('cmd', args)).toBeUndefined();
  });
});

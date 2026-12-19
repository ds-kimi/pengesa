import { describe, expect, it } from 'vitest';
import { buildCandidates, detectShellInjection, tokenizeShell } from '../src/index.ts';

const read = (command: string) =>
  tokenizeShell(command)
    .filter((t) => t.kind !== 'space')
    .map((t) => `${t.kind}:${command.slice(t.start, t.end)}`);

const check = (command: string, value: string) =>
  detectShellInjection(command, buildCandidates([{ source: 'query', key: 'q', value }]));

describe('shell tokenizer', () => {
  it('covers the command end to end', () => {
    const command = 'a "b $(c \'d\') e" `f` | g > h # i\\';
    const tokens = tokenizeShell(command);
    expect(tokens[0]?.start).toBe(0);
    expect(tokens.at(-1)?.end).toBe(command.length);
    tokens.forEach((token, i) => {
      if (i > 0) expect(token.start).toBe(tokens[i - 1]?.end);
    });
  });

  it('reads quotes as text and everything else with a meaning as syntax', () => {
    expect(read('echo \'a;b\' "c d" e')).toEqual([
      'word:echo',
      "syntax:'",
      'single:a;b',
      "syntax:'",
      'syntax:"',
      'double:c d',
      'syntax:"',
      'word:e',
    ]);
  });

  it('reads a command substitution inside double quotes as a command', () => {
    expect(read('"a $(b;c) d"')).toEqual([
      'syntax:"',
      'double:a ',
      'syntax:$(',
      'word:b',
      'syntax:;',
      'word:c',
      'syntax:)',
      'double: d',
      'syntax:"',
    ]);
  });

  it('does not leave a substitution at the first inner parenthesis', () => {
    const tokens = read('"$( (a) b;c )"');
    expect(tokens).toContain('syntax:;');
    expect(tokens).not.toContain('double: b;c ');
  });
});

describe('detectShellInjection', () => {
  it('finds a value that is more than one word', () => {
    expect(check('ping -c 1 8.8.8.8; id', '8.8.8.8; id')?.reason).toMatch(/more than one/);
    expect(check('ls a b', 'a b')).toBeDefined();
  });

  it('finds an expansion inside double quotes', () => {
    expect(check('echo "$(id)"', '$(id)')).toBeDefined();
    expect(check('echo "$HOME"', '$HOME')).toBeDefined();
    expect(check('echo "a\\"', 'a\\')).toBeDefined();
  });

  it('finds a value in a nested command, where a space separates again', () => {
    expect(check('echo "$(cat a b)"', 'a b')).toBeDefined();
  });

  it('leaves a value that stays one piece of text', () => {
    expect(check('ping -c 1 example.com', 'example.com')).toBeUndefined();
    expect(check("grep 'a;b|c' f", 'a;b|c')).toBeUndefined();
    expect(check('echo "it\'s a #1 hit"', "it's a #1 hit")).toBeUndefined();
    expect(check('echo hello', 'no such value; id')).toBeUndefined();
  });
});

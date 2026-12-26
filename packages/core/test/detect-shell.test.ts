import { describe, expect, it } from 'vitest';
import {
  buildCandidates,
  detectArgumentInjection,
  detectShellInjection,
  shellLineOf,
  shellStartOf,
  tokenizeShell,
} from '../src/index.ts';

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

describe('what the application wrote around the value', () => {
  it('looks past any number of places where the value is harmless', () => {
    expect(check(`echo ${"'a;id' ".repeat(40)} a;id`, 'a;id')).toBeDefined();
  });

  it('does not let an apostrophe in a comment hide the next line', () => {
    expect(check("# don't stop\nls x;id", 'x;id')).toBeDefined();
    expect(check("ls # it's x;y", 'x;y')).toBeUndefined();
    expect(check("echo `ls # it's` x;id", 'x;id')).toBeDefined();
    expect(check('ls # x\nid', 'x\nid')).toBeDefined();
  });

  it('reads a "#" after a substitution as part of the word', () => {
    for (const before of ['$(date)', '`date`', '"$(date)"', '$((1 + 1))']) {
      const value = '1; reboot';
      expect(check(`tag v-${before}#${value}`, value), before).toBeDefined();
    }
    expect(check('(date)# a b', 'a b')).toBeUndefined();
  });

  it('reads a comment after a continued line', () => {
    const value = ';reboot;';
    expect(check(`ls a \\\n# it's\nls "$(ls ${value})"`, value)).toBeDefined();
    expect(check(`ls a \\\n# it's\nls '${value}'`, value)).toBeUndefined();
  });

  it('leaves a value whose first character was escaped or quoted for the shell', () => {
    expect(check('echo \\$5', '$5')).toBeUndefined();
    for (const value of ['C:\\app\\x.txt', '\\d+ (a|b)', '\\'])
      expect(check(`grep "${value} "`, value)).toBeUndefined();
    expect(check('echo \\@bob', '@bob')).toBeUndefined();
    expect(check("echo ''\\''tis so'", "'tis so")).toBeUndefined();
    expect(check(`echo ''"'"'tis so'`, "'tis so")).toBeUndefined();
  });

  it('still finds the rest of a value after an escaped character', () => {
    expect(check('echo \\$5;id', '$5;id')).toBeDefined();
  });
});

describe('a value in the JSON an application writes again', () => {
  const post = (value: string) => `curl -d '${JSON.stringify({ a: value })}' http://internal/hook`;

  it.each([`say "a"'; id; '`, `a\n'; id; '`, `a\\'; id; '`])('is found: %j', (value) => {
    expect(check(post(value), value)).toBeTruthy();
  });

  it('is left alone in double quotes, where the shell reads its escapes', () => {
    const quoted = (value: string) => `git commit -m ${JSON.stringify(value)}`;
    for (const value of ['fix the "save" button', 'C:\\tmp\\a "b"', 'one\ntwo & "three"'])
      expect(check(quoted(value), value), value).toBeUndefined();
    for (const value of ['"a" $(id)', '"a" `id`', '"a" $HOME'])
      expect(check(quoted(value), value), value).toBeTruthy();
    expect(check('echo a\\"b;id\\"', 'a"b;id"')).toBeTruthy();
  });

  it('is left alone where it stays text', () => {
    const value = 'say "hi"\nand go; now | then';
    expect(check(post(value), value)).toBeUndefined();
    expect(check(`printf %s "${value.replaceAll('"', '\\"')}"`, value)).toBeUndefined();
  });
});

describe('arguments of a program started without a shell', () => {
  const found = (args: string[], value: string) =>
    detectArgumentInjection(args, buildCandidates([{ source: 'query', key: 'v', value }]))?.reason;

  it('finds a value the application split into arguments', () => {
    expect(found(['/srv', '-name', 'x', '-exec', 'rm', ';'], '-name x -exec rm ;')).toBeDefined();
    expect(found(['-o', '/tmp/x', 'in.png'], ' -o   /tmp/x ')).toBeDefined();
  });

  it('finds one of many words, or with two spaces in a row', () => {
    const long = `${'a '.repeat(500)}-delete`;
    expect(found(['/srv', ...long.split(' ')], long)).toBeDefined();
    expect(found(['/srv', ...'x  -delete'.split(' ')], 'x  -delete')).toBeDefined();
    expect(found(['/srv', '-delete', ...'a '.repeat(500).split(' ')], long)).toBeUndefined();
  });

  it('does not take long over a value sent twice, almost the same', () => {
    const args = [...'a '.repeat(200_000).split(' '), '-x'];
    const start = performance.now();
    found(args, `${'a '.repeat(100_000)}-x b`);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it('leaves alone text that mentions an option the developer wrote', () => {
    expect(found(['-n', '5', 'notes.txt'], 'use head -n to see the top')).toBeUndefined();
    expect(found(['-n', '5', 'notes.txt'], 'notes.txt')).toBeUndefined();
  });

  it('finds the line of a shell started through another program', () => {
    expect(shellLineOf('/usr/bin/env', ['sh', '-c', 'echo a'])).toBe('echo a');
    expect(shellLineOf('docker', ['exec', 'web', 'bash', '-lc', 'echo a'])).toBe('echo a');
    expect(shellLineOf('git', ['commit', '-c', 'HEAD'])).toBeUndefined();
    expect(shellLineOf('cmd.exe', ['/d', '/c', 'dir', 'a&b'])).toBe('dir a&b');
  });

  it('does not take a "--" from the request for the end of the options', () => {
    const values = ['--', '--evil=1'].map(
      (value) => ({ source: 'body', key: 'v', value }) as const,
    );
    const args = ['-o', '--', '--evil=1'];
    expect(detectArgumentInjection(args, buildCandidates(values))).toBeDefined();
    expect(found(['--', '--evil=1'], '--evil=1')).toBeUndefined();
  });
});

describe('values that act together, and shells started another way', () => {
  const many = (command: string, ...sent: string[]) =>
    detectShellInjection(
      command,
      buildCandidates(sent.map((value) => ({ source: 'query', key: 'q', value }))),
    );

  it('finds a word after an operator that is a value too', () => {
    for (const operator of [';', '&', '|', '\n'])
      expect(many(`ping -c ${operator} reboot`, operator, 'reboot')).toBeDefined();
    expect(many('convert "`reboot`"', '`', 'reboot')).toBeDefined();
  });

  it('finds that word in quotes, which only say where it ends', () => {
    for (const line of ['ping ; "reboot"', "ping ;'reboot'", 'ping ; re"boot"'])
      expect(many(line, ';', 'reboot')).toBeDefined();
    expect(many('ping ";" "reboot"', ';', 'reboot')).toBeUndefined();
    expect(many('ping x; "reboot now"', ';', 'reboot')).toBeUndefined();
  });

  it('leaves the operators of the application alone', () => {
    expect(many('cd /tmp; convert in.csv', ';', 'in.csv')).toBeUndefined();
    expect(many("cut -d ';' in.csv", ';', 'in.csv')).toBeUndefined();
    expect(many('cd /tmp; report', 'report')).toBeUndefined();
  });

  it('ends a substitution at a backtick inside single quotes, as the shell does', () => {
    expect(many("echo `echo 'x`id;`'`", 'x`id;`')).toBeDefined();
    expect(many("echo `echo 'a b'` 'c;d'", 'a b', 'c;d')).toBeUndefined();
  });

  it('finds the line whatever stands with -c', () => {
    const line = 'ls x; id';
    expect(shellLineOf('bash', ['-ceu', line])).toBe(line);
    expect(shellLineOf('bash', ['-ceuo', 'pipefail', line])).toBe(line);
    expect(shellLineOf('bash', ['--rcfile', 'f', '-c', '--', line])).toBe(line);
    expect(shellLineOf('C:\\Git\\bin\\bash.exe', ['-lc', line])).toBe(line);
    expect(shellLineOf('busybox', ['sh', '-ce', line])).toBe(line);
    expect(shellLineOf('su', ['app', '-c', line])).toBe(line);
    expect(shellLineOf('su', ['-', 'app', '-c', line])).toBe(line);
    expect(shellLineOf('sh', ['-c', '-', line])).toBe(line);
    expect(shellLineOf('bash', ['-oc', 'pipefail', line])).toBe(line);
    expect(shellLineOf('bash', ['build.sh', '-force', 'a b'])).toBeUndefined();
    // Every `o` of a group takes a word, wherever it stands in it.
    expect(shellLineOf('bash', ['-oec', 'pipefail', line])).toBe(line);
    expect(shellLineOf('bash', ['-oeuc', 'pipefail', line])).toBe(line);
    expect(shellLineOf('bash', ['-oOc', 'pipefail', 'extglob', line])).toBe(line);
    expect(shellLineOf('bash', ['-rcfile', 'f', '-c', line])).toBe(line);
    expect(shellLineOf('bash', ['-norc', '-noprofile', '-login', '-ec', line])).toBe(line);
  });

  it('reads each argument once, however many shells a value names', () => {
    const args = Array.from({ length: 60_000 }, (_, i) => (i % 2 ? 'sh' : '-o'));
    const values = Array.from({ length: 4_000 }, (_, i) => `-o sh x${i}`);
    const start = performance.now();
    expect(shellStartOf('convert', args)).toBeUndefined();
    const sent = values.map((text) => ({
      text,
      original: text,
      source: 'body' as const,
      key: 'v',
    }));
    // Past what is compared, a value counts as the arguments it resembles.
    expect(detectArgumentInjection(args, sent)).toBeDefined();
    expect(performance.now() - start).toBeLessThan(2_000);
    expect(shellStartOf('env', [...args, 'sh', '-ec', 'id'])?.line).toBe('id');
    expect(shellStartOf('env', ['sh', '-c', 'a', 'sh', '-c', 'b'])?.line).toBe('a');
  });

  it('reads the line of Windows PowerShell that no option announces', () => {
    const line = 'Get-Service a; calc';
    for (const before of [
      [],
      ['-NoProfile', '-NonInteractive'],
      ['-ExecutionPolicy', 'Bypass'],
      ['-ep', 'Bypass', '-w', 'Hidden', '-v', '5.1'],
    ])
      expect(shellStartOf('powershell.exe', [...before, line]), before.join()).toEqual({
        line,
        before: [...before, line],
      });
    expect(shellStartOf('powershell', ['Get-Service', 'a; calc'])?.line).toBe(line);
    // Neither is where `-Command` of PowerShell stands.
    expect(shellStartOf('powershell', ['find', 'a; calc', '-c', 'x'])?.line).toBe(
      'find a; calc -c x',
    );
    expect(shellStartOf('powershell', ['-NoProfile', '-Command', line])).toEqual({
      line,
      before: ['-NoProfile', '-Command'],
    });
    // What only looks like an option belongs to the line.
    for (const start of ['/a; calc', '-x; calc', '-w; calc']) {
      expect(shellStartOf('powershell', ['-Command', start, 'x'])?.line).toBe(`${start} x`);
      expect(shellStartOf('powershell', ['-NoProfile', start])?.line).toBe(start);
    }
    expect(shellStartOf('powershell', ['-File', 'a.ps1', 'a b'])).toBeUndefined();
    expect(shellStartOf('powershell', ['-e', 'YQA='])).toBeUndefined();
    expect(shellStartOf('powershell', ['-NoLogo'])).toBeUndefined();
    expect(shellStartOf('pwsh', ['a.ps1', 'a b'])).toBeUndefined();
    expect(shellStartOf('git', ['commit', '-m', 'powershell', 'a b'])).toBeUndefined();
  });

  it('reads what ssh sends to the other machine as a line', () => {
    expect(shellLineOf('ssh', ['-p', '22', 'app@host', 'tail', 'x; id'])).toBe('tail x; id');
    expect(shellLineOf('/usr/bin/ssh', ['-tp', '22', 'host', '-v', 'ls'])).toBe('ls');
    expect(shellLineOf('ssh', ['-N', 'host'])).toBeUndefined();
  });
});

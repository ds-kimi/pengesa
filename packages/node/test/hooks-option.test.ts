import childProcess from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { hookReport, install } from '../src/index.ts';

const before = {
  readFile: fs.readFile,
  promiseReadFile: fs.promises.readFile,
  exec: childProcess.exec,
  connect: net.Socket.prototype.connect,
  Function: globalThis.Function,
  runInNewContext: vm.runInNewContext,
};

install(
  {},
  { log: false, hooks: { fs: false, childProcess: false, outbound: false, code: false } },
);

describe('install with hooks turned off', () => {
  it('leaves those modules untouched', () => {
    expect(fs.readFile).toBe(before.readFile);
    expect(fs.promises.readFile).toBe(before.promiseReadFile);
    expect(childProcess.exec).toBe(before.exec);
    expect(net.Socket.prototype.connect).toBe(before.connect);
    expect(globalThis.Function).toBe(before.Function);
    expect(vm.runInNewContext).toBe(before.runInNewContext);
    const builtins = ['child_process', 'net.connect', 'dns.lookup', 'fs', 'Function', 'vm'];
    const names = hookReport().hooks.map((hook) => hook.name);
    expect(names).toContain('http.dispatch');
    expect(names.filter((name) => builtins.includes(name))).toEqual([]);
  });
});

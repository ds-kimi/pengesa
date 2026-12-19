import childProcess from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { hookReport, install } from '../src/index.ts';

const before = {
  readFile: fs.readFile,
  promiseReadFile: fs.promises.readFile,
  exec: childProcess.exec,
  connect: net.Socket.prototype.connect,
};

install({}, { log: false, hooks: { fs: false, childProcess: false, outbound: false } });

describe('install with hooks turned off', () => {
  it('leaves those modules untouched', () => {
    expect(fs.readFile).toBe(before.readFile);
    expect(fs.promises.readFile).toBe(before.promiseReadFile);
    expect(childProcess.exec).toBe(before.exec);
    expect(net.Socket.prototype.connect).toBe(before.connect);
    const builtins = ['child_process', 'net.connect', 'dns.lookup', 'fs'];
    const names = hookReport().hooks.map((hook) => hook.name);
    expect(names).toContain('http.dispatch');
    expect(names.filter((name) => builtins.includes(name))).toEqual([]);
  });
});

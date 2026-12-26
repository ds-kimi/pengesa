import { describe, expect, it } from 'vitest';
import { IpList, normalizeIp, parseCidr, resolveClientIp } from '../src/index.ts';

describe('parsing', () => {
  it('normalises the forms seen in sockets and headers', () => {
    expect(normalizeIp('1.2.3.4:80')).toBe('1.2.3.4');
    expect(normalizeIp('[::1]:443')).toBe('::1');
    expect(normalizeIp('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(normalizeIp('fe80::1%eth0')).toBe('fe80::1');
    expect(normalizeIp('2001:DB8:0:0:1:0:0:1')).toBe('2001:db8::1:0:0:1');
    expect(normalizeIp('1:2:3:4:5:6:7:8')).toBe('1:2:3:4:5:6:7:8');
  });

  it('rejects what is not an address', () => {
    for (const bad of [
      '010.0.0.1',
      '1.2.3',
      '256.0.0.1',
      '1::2::3',
      ':::',
      '1:2:3:4:5:6:7:8:9',
      'x',
      '[::1',
    ]) {
      expect(normalizeIp(bad)).toBeNull();
    }
  });
});

describe('CIDR', () => {
  it('matches v4, v6 and mapped prefixes', () => {
    const list = new IpList(['10.0.0.0/8', 'fd00::/8', '::ffff:192.168.0.0/112', '1.2.3.4', 'bad']);
    expect(list.size).toBe(4);
    expect(list.has('10.200.1.1')).toBe(true);
    expect(list.has('11.0.0.1')).toBe(false);
    expect(list.has('fdab::1')).toBe(true);
    expect(list.has('192.168.7.7')).toBe(true);
    expect(list.has('::ffff:1.2.3.4')).toBe(true);
    expect(list.has(undefined)).toBe(false);
    expect(parseCidr('10.0.0.0/33')).toBeNull();
    expect(parseCidr('10.0.0.0/x')).toBeNull();
    expect(parseCidr('10.1.0.0/12')?.prefix).toBe(12);
  });
});

describe('resolveClientIp', () => {
  const src = { socketIp: '10.0.0.2', forwardedFor: '6.6.6.6, 1.1.1.1, 10.0.0.1' };

  it('ignores forwarded headers by default', () => {
    expect(resolveClientIp(src)).toBe('10.0.0.2');
    expect(resolveClientIp({ ...src, platformIp: '9.9.9.9' }, true)).toBe('9.9.9.9');
    expect(resolveClientIp({})).toBeUndefined();
  });

  it('follows a list of proxies the application changes', () => {
    const proxies = ['10.0.0.0/8'];
    expect(resolveClientIp(src, proxies)).toBe('1.1.1.1');
    expect(resolveClientIp(src, proxies)).toBe('1.1.1.1');
    proxies[0] = '192.168.0.0/16';
    expect(resolveClientIp(src, proxies)).toBe('10.0.0.2');
    proxies.push('10.0.0.0/8', '1.1.1.1');
    expect(resolveClientIp(src, proxies)).toBe('6.6.6.6');
  });

  it('walks a hop count', () => {
    expect(resolveClientIp(src, 1)).toBe('10.0.0.1');
    expect(resolveClientIp(src, 2)).toBe('1.1.1.1');
    expect(resolveClientIp(src, 9)).toBe('6.6.6.6');
    expect(resolveClientIp({ socketIp: '10.0.0.2', forwardedFor: 'junk, 1.1.1.1' }, 5)).toBe(
      '1.1.1.1',
    );
  });

  it('counts a proxy behind a Unix socket, which has no address', () => {
    const forwardedFor = '6.6.6.6, 1.1.1.1';
    expect(resolveClientIp({ forwardedFor }, 1)).toBe('1.1.1.1');
    expect(resolveClientIp({ forwardedFor }, 2)).toBe('6.6.6.6');
    expect(resolveClientIp({}, 1)).toBeUndefined();
  });

  it('walks a trusted proxy list', () => {
    expect(resolveClientIp(src, ['10.0.0.0/8'])).toBe('1.1.1.1');
    expect(resolveClientIp(src, ['10.0.0.0/8', '1.1.1.1'])).toBe('6.6.6.6');
    expect(resolveClientIp({ socketIp: '1.1.1.1', forwardedFor: '2.2.2.2' }, ['10.0.0.0/8'])).toBe(
      '1.1.1.1',
    );
  });

  it('takes the left-most address when every hop is trusted', () => {
    expect(resolveClientIp(src, true)).toBe('6.6.6.6');
    expect(resolveClientIp({ forwardedFor: 'junk' }, true)).toBeUndefined();
  });
});

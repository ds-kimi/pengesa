import { formatIp } from '../../ip/format.ts';
import { addressOf } from '../ssrf/host.ts';

/**
 * What URL parsing drops from a host or turns into another character, and a
 * name that starts with its dot. That name ends where another can start: a
 * megabyte of ` .` would be read to its end from each dot.
 */
const RESPELLED = String.raw`[\t\n\r\x80-\uffff]|(?:^|[/\\@\s])\.[^/\\@\s]*[a-z]`;
/** The ways to write an address other than the usual one: hexadecimal, octal, dotted, IPv6. */
const NUMBERS = String.raw`0x[\da-f]|(?:^|\D)0\d|\d\.\d|:[\da-f]*:`;

/**
 * Matches every text that may name `host`, and few others. An address can be
 * one number, and an import is full of numbers: only its own is looked for.
 */
export function hostPattern(host: string): RegExp {
  const ip = addressOf(host);
  const name = (ip ? formatIp(ip) : host.trim().replace(/\.$/, '')).replace(/[^\w]/g, '\\$&');
  if (!ip) return new RegExp(`${name}|${RESPELLED}`, 'i');
  const number = ip.bytes.reduce((sum, byte) => sum * 256 + byte, 0);
  return new RegExp(`${name}|(?:^|\\D)${number}(?:\\D|$)|${NUMBERS}|${RESPELLED}`, 'i');
}

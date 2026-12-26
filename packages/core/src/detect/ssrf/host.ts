import { type ParsedIp, parseIp } from '../../ip/parse.ts';
import { web } from '../../web.ts';

// The address a host name stands for when it is an address in disguise.
// `inet_aton`, which browsers, curl and Node's resolver follow, reads one
// to four numbers, each decimal, octal (leading 0) or hexadecimal (0x), the
// last one filling the bytes that are left: 127.1, 0177.0.0.1, 0x7f000001
// and 2130706433 are all 127.0.0.1. https://url.spec.whatwg.org/#ipv4-number-parser

function numberOf(part: string): number | null {
  if (/^0[xX][0-9a-fA-F]*$/.test(part)) return part.length > 2 ? Number.parseInt(part, 16) : 0;
  if (/^0[0-7]*$/.test(part)) return Number.parseInt(part, 8);
  return /^[1-9]\d*$/.test(part) ? Number(part) : null;
}

/** IPv4 from the number forms above; null when `host` is not one. */
function looseV4(host: string): ParsedIp | null {
  const parts = host.replace(/\.$/, '').split('.');
  if (parts.length > 4) return null;
  const numbers = parts.map(numberOf);
  if (numbers.some((n) => n === null)) return null;
  const last = numbers.pop() as number;
  if (numbers.some((n) => (n as number) > 255) || last >= 256 ** (4 - numbers.length)) return null;
  const bytes = new Uint8Array(4);
  numbers.forEach((n, i) => {
    bytes[i] = n as number;
  });
  for (let i = 3, rest = last; i >= numbers.length; i--, rest = Math.floor(rest / 256)) {
    bytes[i] = rest % 256;
  }
  return { version: 4, bytes };
}

/**
 * IPv4 carried inside an IPv6 address that a translator turns back into
 * IPv4: NAT64 `64:ff9b::/96` and 6to4 `2002::/16`.
 */
function embeddedV4(ip: ParsedIp): ParsedIp {
  const b = ip.bytes;
  if (ip.version !== 6) return ip;
  const nat64 = b[0] === 0 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b;
  if (nat64 && b.slice(4, 12).every((x) => x === 0)) return { version: 4, bytes: b.slice(12) };
  if (b[0] === 0x20 && b[1] === 0x02) return { version: 4, bytes: b.slice(2, 6) };
  return ip;
}

/**
 * The address `host` is, in any spelling: dotted, a single number, octal or
 * hexadecimal parts, bracketed IPv6, IPv4-mapped or translated IPv6. Null
 * for a name that has to be resolved.
 */
export function addressOf(host: string): ParsedIp | null {
  const text = host.trim().toLowerCase();
  const loose = looseV4(text);
  if (loose) return loose;
  const ip = text.includes(':') ? parseIp(text.startsWith('[') ? text : `[${text}]`) : null;
  return ip && embeddedV4(ip);
}

/**
 * A host name as it is dialled: lowercase, and without the characters that
 * URL parsing (UTS #46) maps to others or drops. `127\u30020.0.1` is
 * 127.0.0.1, `local\u00adhost` is localhost, and a name in another script
 * becomes its `xn--` form.
 */
export function asciiHost(host: string): string {
  const name = host.toLowerCase();
  // The parser would end the host there, and a resolver does not:
  // `api.example.com/é.evil.test` is a name of `evil.test`.
  if (/[/\\?#@:]/.test(name)) return name;
  // A space is refused by the parser, and is what tells prose from a host.
  if (!/[^\0-\x7f]/.test(name) || name.includes(' ')) return name;
  try {
    return new web.URL(`http://${name}/`).hostname;
  } catch {
    return name;
  }
}

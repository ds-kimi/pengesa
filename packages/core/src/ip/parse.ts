export interface ParsedIp {
  version: 4 | 6;
  /** 4 or 16 bytes, network order. IPv4-mapped IPv6 is folded to IPv4. */
  bytes: Uint8Array;
}

function parseV4(text: string): Uint8Array | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  const bytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) {
    const part = parts[i] as string;
    // Decimal only, no leading zeros: "010" is octal in some parsers.
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    bytes[i] = n;
  }
  return bytes;
}

/** Hex groups of one side of `::`; null if one is not 1 to 4 hex digits. */
function hexGroups(side: string): number[] | null {
  if (side === '') return [];
  const groups: number[] = [];
  for (const g of side.split(':')) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    groups.push(Number.parseInt(g, 16));
  }
  return groups;
}

/** The eight 16-bit groups of an IPv6 address without zone or IPv4 tail. */
function v6Groups(input: string): number[] | null {
  const halves = input.split('::');
  if (halves.length > 2) return null;
  const head = hexGroups(halves[0] as string);
  const rest = halves.length === 2 ? hexGroups(halves[1] as string) : [];
  if (!head || !rest) return null;
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  return [...head, ...new Array<number>(halves.length === 2 ? missing : 0).fill(0), ...rest];
}

function parseV6(text: string): Uint8Array | null {
  let input = text.split('%')[0] as string;
  if (input.length < 2 || !/^[0-9a-fA-F:.]+$/.test(input)) return null;
  let tail: Uint8Array | null = null;
  const lastColon = input.lastIndexOf(':');
  if (input.includes('.', lastColon)) {
    tail = parseV4(input.slice(lastColon + 1));
    if (!tail) return null;
    input = `${input.slice(0, lastColon + 1)}0:0`;
  }
  const groups = v6Groups(input);
  if (!groups) return null;
  const bytes = new Uint8Array(16);
  groups.forEach((g, i) => {
    bytes[i * 2] = g >> 8;
    bytes[i * 2 + 1] = g & 0xff;
  });
  if (tail) bytes.set(tail, 12);
  return bytes;
}

/**
 * Parses an address as it appears in sockets and forwarding headers:
 * `1.2.3.4`, `1.2.3.4:8080`, `::1`, `[::1]:443`, `fe80::1%eth0`. Returns
 * null for anything else. IPv4-mapped IPv6 (`::ffff:1.2.3.4`) becomes IPv4.
 */
export function parseIp(input: string): ParsedIp | null {
  let text = input.trim();
  if (text.startsWith('[')) {
    const end = text.indexOf(']');
    if (end === -1) return null;
    text = text.slice(1, end);
  } else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(text)) {
    text = text.slice(0, text.lastIndexOf(':'));
  }
  const v4 = parseV4(text);
  if (v4) return { version: 4, bytes: v4 };
  const v6 = parseV6(text);
  if (!v6) return null;
  const mapped = v6.slice(0, 10).every((b) => b === 0) && v6[10] === 0xff && v6[11] === 0xff;
  return mapped ? { version: 4, bytes: v6.slice(12) } : { version: 6, bytes: v6 };
}

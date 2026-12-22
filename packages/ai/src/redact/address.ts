// Addresses, of a client or of a mailbox, are personal data. What a model
// needs from them is only "the same one or not": a pseudonym keeps that and
// nothing else.
export function pseudonyms(kind: string): (address: string) => string {
  const names = new Map<string, string>();
  return (address) => {
    const name = names.get(address) ?? `${kind}-${names.size + 1}`;
    names.set(address, name);
    return name;
  };
}

/**
 * Finds the address where it stands alone. In `10.0.0.12`, the client
 * `10.0.0.1` would leave `client-12`, the name of somebody else. The digits
 * of an escape (`%20`) belong to no address.
 */
export function standing(ip: string): RegExp {
  const digit = ip.includes(':') ? '[\\da-f]' : '\\d';
  const literal = ip.replace(/[^\da-z:]/gi, '\\$&');
  return new RegExp(`(?:(?<=%[\\da-f]{2})|(?<!${digit}))${literal}(?!${digit})`, 'gi');
}

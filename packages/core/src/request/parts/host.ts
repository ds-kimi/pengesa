/** Headers a framework cuts before the application sees them: `req.ip`, `req.hostname`. */
const CUT_HEADERS = /^(?::authority|host|forwarded|x-forwarded-.*)$/;

/**
 * What an application that serves each customer on a name of its own takes out
 * of a host: one label (`req.subdomains`), all but the last, or all but `www`.
 */
function hostParts(host: string): string[] {
  const labels = host.split('.');
  const most = Math.min(labels.length, 4);
  const starts = Array.from({ length: most }, (_, cut) => labels.slice(0, -cut - 1).join('.'));
  return [...labels, ...starts, host.replace(/^www\./i, '')];
}

/**
 * The parts of such a header: Express takes one entry of the list, and the
 * host without its port. Plain names and addresses are left out, since no
 * check needs them and a host alone would claim every port of it.
 */
export function headerParts(key: string, value: string): string[] {
  if (!CUT_HEADERS.test(key) || /^[\w.:,[\] -]*$/.test(value)) return [];
  const entries = value.split(',').map((entry) => entry.trim());
  const hosts = entries.map((entry) => entry.split(':', 1)[0] as string);
  const parts = [...entries, ...hosts, ...hosts.flatMap(hostParts)];
  return [...new Set(parts)].filter((part) => part !== value && /[^\w.:[\]-]/.test(part));
}

import net from 'node:net';

/** The names in an answer: the hosts of `MX`, `SRV`, `NS` and `CNAME` records. */
export function namesIn(answer: unknown): string[] {
  const list = Array.isArray(answer) ? answer : [];
  return list
    .map((entry) => {
      const { exchange, name, value } = (entry ?? {}) as Record<string, unknown>;
      return typeof entry === 'string' ? entry : (exchange ?? name ?? value);
    })
    .filter((host): host is string => typeof host === 'string' && !net.isIP(host));
}

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Services {
  port: number;
  secret: string;
  mails: string[];
  stop(): Promise<void>;
}

/**
 * The servers next to a test app, on localhost: `/mail` keeps the mails it is
 * given, and any other path answers with a secret, as an internal service
 * without a password would.
 */
export async function startServices(): Promise<Services> {
  const secret = 'internal-token-7431';
  const mails: string[] = [];
  const server = createServer((request, response) => {
    if (request.url !== '/mail') return response.end(secret);
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      mails.push((JSON.parse(body) as { text: string }).text);
      response.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const stop = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  return { port, secret, mails, stop };
}

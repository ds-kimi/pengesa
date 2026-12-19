import http from 'node:http';

export const INTERNAL_SECRET = 'internal-admin-7f3a';

/**
 * Stands in for a service only the server can reach, such as a cloud
 * metadata endpoint or an admin panel bound to localhost. It records every
 * request, so a blocked SSRF can be told from one that went through.
 */
export async function startInternal() {
  const reached = [];
  const server = http.createServer((req, res) => {
    reached.push(req.url);
    res.end(`<html><title>admin token ${INTERNAL_SECRET}</title></html>`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    reached,
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}

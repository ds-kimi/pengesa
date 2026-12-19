import { execFileSync } from 'node:child_process';

const IMAGE = 'postgres:17-alpine';

function docker(args: string[], input?: string): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe', input });
}

/** True when a Docker daemon answers. */
export function dockerAvailable(): boolean {
  try {
    docker(['info', '--format', '{{.ServerVersion}}']);
    return true;
  } catch {
    return false;
  }
}

async function waitUntilReady(name: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      // The server restarts once during first start; a query is the real test.
      docker(['exec', name, 'psql', '-U', 'postgres', '-h', '127.0.0.1', '-c', 'SELECT 1']);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error('Postgres did not become ready');
}

export interface Postgres {
  url: string;
  stop(): void;
}

/**
 * Starts a real Postgres in Docker on a free local port and runs `seed`.
 * `serverArgs` go to the server itself (`-c name=value`).
 */
export async function startPostgres(seed: string, serverArgs: string[] = []): Promise<Postgres> {
  const name = `pengesa-e2e-${process.pid}-${Date.now()}`;
  const publish = '127.0.0.1::5432';
  const env = ['-e', 'POSTGRES_PASSWORD=pw'];
  docker(['run', '-d', '--rm', '--name', name, ...env, '-p', publish, IMAGE, ...serverArgs]);
  const stop = () => {
    try {
      docker(['rm', '-f', '-v', name]);
    } catch {
      // Already gone.
    }
  };
  try {
    await waitUntilReady(name);
    docker(['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1'], seed);
    const port = docker(['port', name, '5432/tcp']).trim().split('\n')[0]?.split(':').pop();
    return { url: `postgres://postgres:pw@127.0.0.1:${port}/postgres`, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

import { execFileSync } from 'node:child_process';

const IMAGE = 'mysql:8.4';

function docker(args: string[], input?: string): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe', input });
}

const CLIENT = ['mysql', '-uroot', '-ppw', '-h127.0.0.1', '--protocol=tcp'];

async function waitUntilReady(name: string): Promise<void> {
  for (let attempt = 0; attempt < 240; attempt++) {
    try {
      // The image starts a temporary server without TCP first; a query over
      // TCP only answers once the real one is up.
      docker(['exec', name, ...CLIENT, '-e', 'SELECT 1']);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error('MySQL did not become ready');
}

export interface Mysql {
  url: string;
  stop(): void;
}

/**
 * Starts a real MySQL in Docker on a free local port and runs `seed` in the
 * database `app`. `serverArgs` go to the server itself (`--name=value`).
 */
export async function startMysql(seed: string, serverArgs: string[] = []): Promise<Mysql> {
  const name = `pengesa-e2e-mysql-${process.pid}-${Date.now()}`;
  const env = ['-e', 'MYSQL_ROOT_PASSWORD=pw', '-e', 'MYSQL_DATABASE=app'];
  const publish = ['-p', '127.0.0.1::3306'];
  docker(['run', '-d', '--rm', '--name', name, ...env, ...publish, IMAGE, ...serverArgs]);
  const stop = () => {
    try {
      docker(['rm', '-f', '-v', name]);
    } catch {
      // Already gone.
    }
  };
  try {
    await waitUntilReady(name);
    docker(['exec', '-i', name, ...CLIENT, 'app'], seed);
    const port = docker(['port', name, '3306/tcp']).trim().split('\n')[0]?.split(':').pop();
    return { url: `mysql://root:pw@127.0.0.1:${port}/app`, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

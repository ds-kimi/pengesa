import { execFileSync } from 'node:child_process';

const IMAGE = 'mongo:8';

function docker(args: string[]): string {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: 'pipe' });
}

async function waitUntilReady(name: string): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      docker(['exec', name, 'mongosh', '--quiet', '--eval', 'db.runCommand({ ping: 1 }).ok']);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error('MongoDB did not become ready');
}

export interface Mongo {
  url: string;
  stop(): void;
}

/** Starts a real MongoDB in Docker on a free local port. */
export async function startMongo(): Promise<Mongo> {
  const name = `pengesa-e2e-mongo-${process.pid}-${Date.now()}`;
  docker(['run', '-d', '--rm', '--name', name, '-p', '127.0.0.1::27017', IMAGE]);
  const stop = () => {
    try {
      docker(['rm', '-f', '-v', name]);
    } catch {
      // Already gone.
    }
  };
  try {
    await waitUntilReady(name);
    const port = docker(['port', name, '27017/tcp']).trim().split('\n')[0]?.split(':').pop();
    return { url: `mongodb://127.0.0.1:${port}/app`, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

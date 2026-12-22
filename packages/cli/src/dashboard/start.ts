import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { runningApp } from '../doctor/status.ts';
import { readEvents } from '../events/read/files.ts';
import { follow } from '../events/read/follow.ts';
import { startServer } from './server/http.ts';
import { createStore, type EventStore } from './server/store.ts';

export interface DashboardOptions {
  /** JSON Lines files to load and follow. */
  files: readonly string[];
  /** Names of the files as the user typed them, for the header. */
  labels?: readonly string[];
  port: number;
  /** Turns on `POST /ingest` with this bearer secret. */
  secret?: string | undefined;
  /** Folder of the app whose status file gives the detectors and routes panels. */
  root?: string;
}

export interface Dashboard {
  url: string;
  store: EventStore;
  close(): Promise<void>;
}

/** A secret long enough that guessing it over a local port is not a plan. */
export function newSecret(): string {
  return randomBytes(24).toString('base64url');
}

function closeServer(server: Server): Promise<void> {
  // Open live streams would otherwise keep `close` waiting forever.
  server.closeAllConnections();
  return new Promise((done) => server.close(() => done()));
}

/** Loads the files, follows them and serves the page until `close()`. */
export async function startDashboard(options: DashboardOptions): Promise<Dashboard> {
  const store = createStore();
  store.add(readEvents(options.files));
  const stops = options.files.map((file) => follow(file, (events) => store.add(events)));
  const names = (options.labels ?? options.files).join(', ');
  const sources = [names, options.secret ? 'ingest port' : ''].filter(Boolean).join(' + ');
  const root = options.root;
  const app = root ? () => runningApp(root) : undefined;
  const stop = () => {
    for (const one of stops) one();
  };
  const serverOptions = { store, sources, secret: options.secret, app };
  const server = await startServer(serverOptions, options.port).catch((error: unknown) => {
    // Files still followed would keep the command alive after its error.
    stop();
    throw error;
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : options.port;
  return {
    url: `http://127.0.0.1:${port}`,
    store,
    async close() {
      stop();
      await closeServer(server);
    },
  };
}

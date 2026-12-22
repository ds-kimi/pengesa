import type { Client } from './client.ts';

/** A running test app, seen from outside. */
export interface Target {
  /** A visitor with an address and a cookie jar of its own. */
  visitor(): Client;
  /** Links in the mails the app sent so far. */
  mails(): string[];
  /** The stand-in for a service that only the app's own network reaches. */
  internal: { port: number; secret: string };
  /** What a scheduler or a partner of the app knows. */
  secrets: { cron: string; lab: string };
}

export interface Hole {
  /** Same id as in the key. */
  id: string;
  /** Does the attack, and says whether it got what it went after. */
  exploit(target: Target): Promise<boolean>;
}

export interface Visit {
  name: string;
  /** An ordinary use of the app; true when the app did what it was asked. */
  run(target: Target): Promise<boolean>;
}

export interface TestApp {
  name: 'shop' | 'clinic';
  holes: Hole[];
  normal: Visit[];
}

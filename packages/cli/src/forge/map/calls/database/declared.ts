import type { App } from '../../modules/load.ts';
import { DATABASES } from '../tables.ts';

export type Family = 'sql' | 'mongo';

export function databasePackage(name: string): Family | undefined {
  return DATABASES.find(([pattern]) => pattern.test(name))?.[1];
}

export function usesPackage(app: App, name: string): boolean {
  return app.packages.some(({ uses }) => Object.hasOwn(uses, name));
}

/** True when the app declares a database of this kind. */
export function declaresDatabase(app: App, family: Family): boolean {
  return app.packages.some(({ uses }) =>
    Object.keys(uses).some((name) => databasePackage(name) === family),
  );
}

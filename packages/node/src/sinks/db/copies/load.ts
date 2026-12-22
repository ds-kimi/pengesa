import { loadDriver } from '../resolve.ts';
import { driverCopies } from './find.ts';

/**
 * Every copy of driver `id` the application at `root` can load. `through`
 * names packages that depend on it (see `driverCopies`).
 */
export function loadCopies<T>(root: string, id: string, ...through: string[]): T[] {
  return driverCopies(root, id, ...through)
    .map((dir) => loadDriver<T>(root, dir))
    .filter((driver) => driver !== undefined);
}

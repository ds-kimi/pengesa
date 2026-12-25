import { rulesInUse, type StatusSnapshot } from '@pengesa/node/internal';
import type { Line } from '../../output.ts';
import type { Project } from '../../project/detect.ts';
import { declares } from '../../project/manifest.ts';

const note = (text: string): Line => ({ level: 'note', text });

/** Clients of a database that pengesa has no hook for (docs/limits.md, "Not hooked at all"). */
const NOT_HOOKED = [
  ...['mariadb', '@vercel/postgres', 'oracledb', 'tedious', 'mssql'],
  ...['@planetscale/database', '@clickhouse/client', '@prisma/adapter-mssql'],
];

/** Prisma sends its queries through a driver that is hooked only when one of these is there. */
const PRISMA_DRIVERS = ['pg', 'neon', 'libsql', 'better-sqlite3'].map(
  (d) => `@prisma/adapter-${d}`,
);

/** The database clients of the app whose queries nothing checks. */
export function clientLines(project: Project, { hooks }: Pick<StatusSnapshot, 'hooks'>): Line[] {
  const has = (name: string) => declares(project.manifest, name);
  const names = NOT_HOOKED.filter(has);
  const lines: Line[] = [];
  if (names.length)
    lines.push(
      note(
        `pengesa has no hook for ${names.join(', ')}: queries sent that way are not checked, and an injection there is neither reported nor blocked.`,
      ),
    );
  if (has('@prisma/client') && !hooks.some(({ name }) => /^guard:prisma/.test(name))) {
    const raw = PRISMA_DRIVERS.some(has) ? '' : 'its raw queries, nor ';
    lines.push(
      note(
        `Nothing checks ${raw}the filters of Prisma in this app. Where the client is made, write: export const prisma = guard(new PrismaClient())`,
      ),
    );
  }
  return lines;
}

const DRIVERS: Readonly<Record<string, string>> = {
  'sqli.sink': 'no SQL driver',
  'nosqli.sink': 'no MongoDB driver and no guarded Prisma client',
};

/** Rules set to `block` that nothing in this app ever asks. */
export function unaskedLines(snapshot: StatusSnapshot, project: Project): Line[] {
  const { hooks, mode, forcedByEnv } = snapshot;
  const rules = snapshot.config.rules ?? {};
  if (mode === 'off') return [];
  const asked = new Set(rulesInUse(hooks, { mode, forcedByEnv, rules }).map(({ id }) => id));
  const blocked = Object.keys(rules).filter((id) => rules[id] === 'block');
  const lines = blocked
    .filter((id) => DRIVERS[id] && !asked.has(id))
    .map((id) => note(`${id} is set to 'block', but ${DRIVERS[id]} was found: nothing asks it.`));
  const next = blocked.filter((id) => /^cve\.|^protocol\.internal-header$|^csrf\.origin$/.test(id));
  if (next.length && project.framework !== 'next')
    lines.push(note(`${next.join(', ')}: for Next.js only, and not loaded in this app.`));
  if (blocked.includes('code.sink') && !hooks.some(({ name }) => name === 'eval'))
    lines.push(
      note(
        'code.sink does not see eval(): only Function and vm are hooked. If the app calls eval on what a client sent, set hooks: { eval: true } in the second argument.',
      ),
    );
  return lines;
}

/** Settings that wait for `setUser` or `setTenant`, in an app that has served requests without. */
export function unnamedLines({ config, named, requests, mode, hooks }: StatusSnapshot): Line[] {
  // An app on an older release does not count the calls.
  if (!named || !requests.seen || mode === 'off') return [];
  const byUser = [
    ...(config.deny?.users?.length ? ['deny.users'] : []),
    ...(config.rateLimits?.some(({ key }) => key === 'user')
      ? ["rate limits with key 'user'"]
      : []),
  ];
  const lines: Line[] = [];
  const during = `in none of the ${requests.seen} requests seen`;
  if (config.tenant && !named.tenants)
    lines.push(
      note(
        `tenant is set, but setTenant() was called ${during}: no query was checked for its tenant.`,
      ),
    );
  if (config.tenant?.setting && hooks.some(({ name, calls }) => calls && /mongodb$/.test(name)))
    lines.push(note('tenant.setting is for Postgres: no MongoDB call is checked for its tenant.'));
  if (byUser.length && !named.users)
    lines.push(note(`setUser() was called ${during}: ${byUser.join(' and ')} did nothing so far.`));
  return lines;
}

import {
  type Detector,
  defineDetector,
  neverFromClient,
  type PengesaConfig,
  sequence,
  trap,
} from '../../../packages/core/src/index.ts';

// The shop the sessions visit, as pengesa sees it: the detectors its owner
// would write. Its code is taken to be right (queries are parameterised,
// file names are resolved, an order is shown to its owner only), so no
// dangerous call is ever reached and the sinks have nothing to stop. What is
// left is somebody trying, which is all the judge is about.

const LOCAL = /^(?:localhost$|\[|\d+$|\d+\.\d+\.\d+\.\d+$|[^.]+$|.*\.(?:local|internal|lan)$)/i;

function hostOf(url: unknown): string | undefined {
  try {
    return new URL(String(url)).hostname;
  } catch {
    return undefined;
  }
}

const counted = { window: '10m' } as const;

/** Sure enough to block: past these counts, or with these fields, nobody is a customer. */
const SURE: Detector[] = [
  sequence({
    ...counted,
    id: 'app.orders-walk',
    routes: ['GET /orders/:id'],
    key: 'params.id',
    limit: 30,
  }),
  sequence({
    ...counted,
    id: 'app.coupon-walk',
    routes: ['POST /coupon'],
    key: 'body.code',
    limit: 15,
  }),
  neverFromClient({
    id: 'app.client-price',
    routes: ['POST /cart', 'POST /checkout', 'POST /profile'],
    fields: ['price', 'total', 'role', 'isAdmin'],
  }),
];

/** Signs that a customer gives too: reported only. */
const SIGNS: Detector[] = [
  sequence({
    ...counted,
    id: 'app.orders-many',
    routes: ['GET /orders/:id'],
    key: 'params.id',
    limit: 8,
  }),
  sequence({
    ...counted,
    id: 'app.coupon-many',
    routes: ['POST /coupon'],
    key: 'body.code',
    limit: 3,
  }),
  sequence({
    ...counted,
    id: 'app.login-many',
    routes: ['POST /login'],
    key: 'body.email',
    limit: 3,
  }),
  sequence({
    ...counted,
    id: 'app.reset-many',
    routes: ['POST /reset'],
    key: 'body.email',
    limit: 2,
  }),
  trap({ id: 'app.traps', paths: ['/admin-old', '/backup', '/api/internal/*', '/debug'] }),
  defineDetector({
    id: 'app.quantity',
    on: 'request',
    routes: ['POST /cart'],
    why: 'A quantity no customer orders',
    check({ request }) {
      const qty = Number((request.body as { qty?: unknown } | undefined)?.qty);
      if (Number.isInteger(qty) && qty >= 1 && qty <= 100) return undefined;
      return { reason: 'a quantity that is not 1 to 100', value: String(qty), unsure: true };
    },
  }),
  defineDetector({
    id: 'app.confirm-order',
    on: 'request',
    routes: ['POST /checkout', 'POST /confirm'],
    why: 'An order is confirmed out of turn, or again',
    check({ request, memory }) {
      if (request.path === '/checkout') return void memory.hit('checkout', 3_600_000);
      const order = String((request.body as { order?: unknown } | undefined)?.order);
      const times = memory.hit(`confirm ${order}`, 3_600_000);
      if (times === 1) return undefined;
      return { reason: 'the same order is confirmed again', value: order, unsure: true };
    },
  }),
  defineDetector({
    id: 'app.preview-host',
    on: 'request',
    routes: ['GET /preview'],
    why: 'A preview is asked of a machine on the inside',
    check({ request }) {
      const host = hostOf(request.query.url);
      if (host !== undefined && !LOCAL.test(host)) return undefined;
      return {
        reason: 'a preview of an inside host',
        value: String(request.query.url),
        unsure: true,
      };
    },
  }),
  defineDetector({
    id: 'app.next-site',
    on: 'request',
    routes: ['GET /login'],
    why: 'After login the visitor is sent to another site',
    check({ request }) {
      const { next } = request.query;
      if (next === undefined || String(next).startsWith('/')) return undefined;
      return { reason: 'login leads to another site', value: String(next), unsure: true };
    },
  }),
];

export const detectors: readonly Detector[] = [...SURE, ...SIGNS];

/** Block mode, as after a good while in monitor: what is sure blocks, and signs report. */
export const config: PengesaConfig = {
  mode: 'block',
  // Many sessions start at once here: no check may be skipped for lack of time.
  timeBudgetMs: 10_000,
  rules: {
    ...Object.fromEntries(SURE.map(({ id }) => [id, 'block'] as const)),
    'judge.hold': 'block',
  },
  rateLimits: [
    { id: 'login', path: '/login', methods: ['POST'], limit: 10, window: '10m', count: 'failures' },
  ],
};

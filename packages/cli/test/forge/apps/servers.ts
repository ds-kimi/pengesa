import { json } from '../../support/project.ts';
import type { Fixture } from './fixture.ts';

/** CommonJS, controllers, nested routers, a function that takes the app, Mongoose. */
export const EXPRESS: Fixture = {
  files: {
    'package.json': json({ name: 'api', dependencies: { express: '5.0.0', mongoose: '9.0.0' } }),
    'app.js': `const express = require('express');
const { requireUser } = require('./auth');
const orders = require('./routes/orders');
const app = express();
app.set('port', 3000);
app.get('/', (req, res) => res.send(app.get('port')));
app.use('/api', express.json(), require('./routes'));
app.use('/admin', requireUser);
app.get('/admin/stats', (req, res) => res.json({}));
app.get('/adminless', (req, res) => res.json({}));
app.use('/orders', requireUser, orders);
require('./legacy')(app);
module.exports = app;`,
    'auth.js': `exports.requireUser = (req, res, next) => (req.user ? next() : res.sendStatus(401));`,
    'routes/index.js': `const { Router } = require('express');
const users = require('../controllers/users');
const router = Router();
router.route('/users/:id').get(users.show).delete(users.remove);
router.post('/users', users.create);
module.exports = router;`,
    'routes/orders.js': `const router = require('express').Router();
const { exec } = require('child_process');
router.get('/:id/pdf', (req, res) => { exec(\`pdf \${req.params.id}\`, () => res.end()); });
module.exports = router;`,
    'controllers/users.js': `const User = require('../models/user');
exports.show = async (req, res) => res.json(await User.findById(req.params.id));
exports.remove = async (req, res) => {
  const user = await User.findOne({ _id: req.params.id });
  await user.deleteOne();
  res.end();
};
exports.create = async (req, res) => res.json(await User.create(req.body));`,
    'models/user.js': `const mongoose = require('mongoose');
const schema = new mongoose.Schema({ name: String });
module.exports = mongoose.model('User', schema);`,
    'legacy.js': `const path = require('path');
module.exports = function (server) {
  server.get(['/old', '/older'], (req, res) => res.sendFile(path.join('files', req.query.name)));
};`,
  },
  key: {
    'GET /': [],
    'GET /admin/stats': ['check requireUser'],
    'GET /adminless': [],
    'GET /api/users/:id': ['mongo User.findById'],
    'DELETE /api/users/:id': ['mongo User.findOne', 'mongo user.deleteOne'],
    'POST /api/users': ['mongo User.create'],
    'GET /orders/:id/pdf': ['shell exec built', 'check requireUser'],
    'GET /old': ['file res.sendFile'],
    'GET /older': ['file res.sendFile'],
  },
};

/** Plugins with prefixes, `route({ … })`, a class as a service, a queue worker. */
export const FASTIFY: Fixture = {
  files: {
    'package.json': json({
      name: 'svc',
      dependencies: { fastify: '5.0.0', pg: '8.0.0', bullmq: '5.0.0' },
    }),
    'src/server.ts': `import Fastify from 'fastify';
import { items } from './items.ts';
const app = Fastify({ logger: true });
app.register(items, { prefix: '/v1' });
app.register(async (scope) => {
  scope.addHook('preHandler', scope.authenticate);
  scope.get('/me', async () => ({}));
}, { prefix: '/private' });
await app.listen({ port: 3000 });`,
    'src/items.ts': `import type { FastifyInstance } from 'fastify';
import { ItemService } from './service.ts';
const service = new ItemService();
export async function items(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: { id: string } }>('/items/:id', async (request) => service.find(request.params.id));
  fastify.route({ method: ['PUT', 'PATCH'], url: '/items/:id', handler: async () => service.touch() });
}`,
    'src/service.ts': `import { Pool } from 'pg';
export class ItemService {
  private readonly db = new Pool();
  async find(id: string) { return this.load('SELECT * FROM items WHERE id = $1', [id]); }
  async touch() { return globalThis.fetch('http://search.test/reindex'); }
  private load(text: string, values: unknown[]) { return this.db.query(text, values); }
}`,
    'src/worker.ts': `import { Worker } from 'bullmq';
import { writeFile } from 'node:fs/promises';
new Worker('reports', async (job) => { await writeFile('/tmp/' + job.id, 'x'); });`,
  },
  key: {
    'GET /v1/items/:id': ['sql this.db.query'],
    'PUT /v1/items/:id': ['outbound globalThis.fetch'],
    'PATCH /v1/items/:id': ['outbound globalThis.fetch'],
    'GET /private/me': ['check scope.authenticate'],
    'job Worker reports': ['file writeFile'],
  },
};

/** Chained routes, a sub-app, a base path, Drizzle, a tagged query. */
export const HONO: Fixture = {
  files: {
    'package.json': json({
      name: 'edge',
      dependencies: { hono: '4.0.0', 'drizzle-orm': '1.0.0', postgres: '3.0.0' },
    }),
    'src/index.ts': `import { Hono } from 'hono';
import { jwt } from 'hono/jwt';
import books from './books';
const app = new Hono().basePath('/api');
app.use('/books/*', jwt({ secret: 's' }));
app.route('/books', books);
app.on(['GET', 'POST'], '/echo', (c) => c.text('x'));
export default app;`,
    'src/books.ts': `import { Hono } from 'hono';
import { db, sql } from './db';
import { books } from './schema';
const app = new Hono()
  .get('/', async (c) => c.json(await db.select().from(books)))
  .get('/:id', async (c) => c.json(await sql\`select * from books where id = \${c.req.param('id')}\`));
export default app;`,
    'src/db.ts': `import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
export const sql = postgres();
export const db = drizzle(sql);`,
    'src/schema.ts': `export const books = {};`,
  },
  key: {
    'GET /api/books': ['sql db.select', 'check jwt'],
    'GET /api/books/:id': ['sql sql', 'check jwt'],
    'GET /api/echo': [],
    'POST /api/echo': [],
  },
};

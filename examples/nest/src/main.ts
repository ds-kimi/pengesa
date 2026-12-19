import 'reflect-metadata';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { pengesa } from 'pengesa/express';
import { AppModule } from './app.module.js';
import { PengesaFilter } from './pengesa.filter.js';

// Install before the app is created, so the request layer and the sink
// hooks are in place before the first request and the first query.
const middleware = pengesa({
  mode: process.env.PENGESA_EXAMPLE_MODE === 'block' ? 'block' : 'monitor',
  rules: { 'sqli.sink': 'block' },
});

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
app.use(middleware);
app.useGlobalFilters(new PengesaFilter(app.get(HttpAdapterHost).httpAdapter));
await app.listen(Number(process.env.PORT ?? 3000), '127.0.0.1');

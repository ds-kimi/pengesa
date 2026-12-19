import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import Database from 'better-sqlite3';
import { guard } from 'pengesa/express';

const db = guard(new Database(':memory:'));
db.exec("CREATE TABLE users (name TEXT); INSERT INTO users VALUES ('ann'), ('bob')");

// The query is built by string concatenation on purpose: it is the bug
// pengesa is there to catch. Real code passes `name` as a parameter.
function find(name: string): unknown[] {
  return db.prepare(`SELECT name FROM users WHERE name = '${name}'`).all();
}

@Controller('users')
export class UsersController {
  @Get()
  byQuery(@Query('name') name = ''): unknown[] {
    return find(name);
  }

  @Post()
  byBody(@Body() body: { name?: string }): unknown[] {
    return find(body.name ?? '');
  }
}

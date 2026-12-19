// `hono4` is Hono 4 installed under another name, for the tests that run
// against both majors.
declare module 'hono4' {
  export { Hono } from 'hono';
}

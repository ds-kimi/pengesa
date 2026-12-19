Files laid over the `next16` fixture to make a Next 15 app: the test
support copies `next16`, removes `proxy.ts` (a Next 16 file) and copies these
on top. The middleware runs on the Edge runtime, as Next 15 runs it by default.

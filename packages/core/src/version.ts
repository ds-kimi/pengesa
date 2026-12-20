/** Version of the engine: the published package's, which tests/version.test.ts holds it to. */
export const VERSION: string = '0.3.0';

/**
 * Key of the shared state on `globalThis`. A bundler may load two copies of
 * pengesa; both find the same state through this registered symbol.
 */
export const STATE_KEY: symbol = Symbol.for('pengesa');

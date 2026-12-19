/** Version of the engine. Replaced at release time. */
export const VERSION: string = '0.0.0';

/**
 * Key of the shared state on `globalThis`. A bundler may load two copies of
 * pengesa; both find the same state through this registered symbol.
 */
export const STATE_KEY: symbol = Symbol.for('pengesa');

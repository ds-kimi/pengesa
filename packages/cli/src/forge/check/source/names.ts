/** Globals a check may use: they compute, and reach nothing outside. */
const FREE = new Set([
  ...['undefined', 'NaN', 'Infinity', 'Object', 'Array', 'String', 'Number', 'Boolean', 'BigInt'],
  ...['Symbol', 'Math', 'Date', 'JSON', 'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Intl'],
  ...['Error', 'TypeError', 'RangeError', 'SyntaxError', 'EvalError', 'URIError'],
  ...['ReferenceError', 'AggregateError', 'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder'],
  ...['parseInt', 'parseFloat', 'isNaN', 'isFinite', 'atob', 'btoa', 'structuredClone'],
  ...['encodeURI', 'encodeURIComponent', 'decodeURI', 'decodeURIComponent', 'escape', 'unescape'],
  ...['ArrayBuffer', 'DataView', 'Uint8Array', 'Uint16Array', 'Uint32Array', 'Int8Array'],
  ...['Int16Array', 'Int32Array', 'Float32Array', 'Float64Array', 'Uint8ClampedArray'],
  ...['Iterator'],
]);

/** What another runtime, or a CommonJS file, adds to the globals of this one. */
const OTHERS = [
  ...['require', 'module', 'exports', '__dirname', '__filename', 'global', 'globalThis', 'window'],
  ...['self', 'document', 'Bun', 'Deno', 'XMLHttpRequest', 'EventSource', 'WebSocket', 'Worker'],
  ...['SharedWorker', 'WebAssembly', 'eval', 'Function', 'fetch', 'process', 'Promise', 'Proxy'],
  ...['Reflect', 'console', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask'],
  ...['crypto', 'performance', 'navigator', 'localStorage', 'sessionStorage', 'caches'],
];

/**
 * Names a detector may not use: every global of this Node but the ones
 * above, so that one added by a later version is refused until it is known.
 */
export const REFUSED: ReadonlySet<string> = new Set(
  [...Object.getOwnPropertyNames(globalThis), ...OTHERS].filter((name) => !FREE.has(name)),
);

/** Properties that lead from any value to `Function`, which runs text as code. */
export const LEADS_OUT: ReadonlySet<string> = new Set([
  ...['constructor', '__proto__', 'prototype', 'getPrototypeOf', 'setPrototypeOf'],
  ...['getOwnPropertyDescriptor', 'getOwnPropertyDescriptors', 'getOwnPropertyNames'],
]);

/**
 * What URL parsing removes before it reads anything: tabs and line breaks
 * anywhere, control characters and spaces at either end. `127.0.\t0.1` is
 * dialled as 127.0.0.1. https://url.spec.whatwg.org/#concept-basic-url-parser
 */
export function stripped(url: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the control characters are the point.
  return url.replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '');
}

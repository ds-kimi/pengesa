import { createHash } from 'node:crypto';

const SCRIPT = /<script([^>]*)>([\s\S]*?)<\/script>/g;

/** The scripts written in a page that a browser runs, which leaves out structured data. */
function inlineScripts(html) {
  return [...html.matchAll(SCRIPT)]
    .filter(([, attributes, text]) => text && !/\bsrc=|application\/ld\+json/.test(attributes))
    .map(([, , text]) => text);
}

const hash = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/**
 * What one page may load and run: files of this site, and the scripts that the build wrote in
 * it, by their hash. Next writes the content of a page in its scripts, so every page has its own.
 */
export function policyOf(html) {
  const scripts = [...new Set(inlineScripts(html).map(hash))];
  return [
    "default-src 'none'",
    ["script-src 'self'", ...scripts].join(' '),
    // The pieces of a query and the bars of a chart are placed with attributes. No `<style>`.
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "media-src 'self'",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

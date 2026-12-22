import type { Candidate } from '../candidates.ts';
import { firstMatch, type SinkMatch } from '../match.ts';

// Server-side template injection. An expression in a request value is only
// dangerous when the value becomes part of a template source; a template
// that prints the value as data never evaluates it.

/**
 * What opens or closes code in the common template languages, including the
 * directives of Velocity and FreeMarker and Razor's `@(`, which have no braces.
 */
const DELIMITER =
  /\{\{|\}\}|\{%|%\}|<%|%>|\$\{|#\{|\*\{|@\{|\{#|#\}|<#|@\(|#(?:set|if|foreach|parse|include|evaluate)\s*\(/;

// An expression that computes or reaches into the runtime, between
// delimiters. A bare placeholder such as `{{ name }}` is documentation far
// more often than an attack and is left alone at the request layer.
const INNER = '[^{}<>%]{0,200}';
const ACTIVE =
  '(?:\\d\\s*[*+-]\\s*[\'"]?\\d|\\(|\\[|__\\w{1,64}__|\\bconstructor\\b|\\bprocess\\b|\\brequire\\b|\\bglobal\\b|\\bself\\b|\\bconfig\\b|\\bpayload\\b|\\|\\s*\\w+)';
// The closing delimiter is not asked for: an expression may hold braces of
// its own (`#{function(){...}()}`), and what opens it is what matters.
const EJS = 'expression in <% %>';
const SIGNATURES: ReadonlyArray<readonly [RegExp, string]> = [
  [new RegExp(`\\{\\{${INNER}${ACTIVE}`), 'expression in {{ }}'],
  [new RegExp(`[$#*@]\\{${INNER}${ACTIVE}`), 'expression in an interpolation brace'],
  [new RegExp(`<%[=-]?${INNER}${ACTIVE}`), EJS],
  [/\{%\s*(?:import|include|extends|set|for|if|debug)\b/, 'statement in {% %}'],
  [/<#(?:assign|import|include)\b|#set\s*\(\s*\$/, 'Freemarker or Velocity directive'],
];

/**
 * Says whether a string looks like a template injection attempt, and why.
 * Request layer: a match flags the request, it never blocks it.
 */
export function looksLikeTemplateInjection(value: string): string | undefined {
  if (value.length < 5) return undefined;
  for (const [pattern, reason] of SIGNATURES) {
    // `<%` alone is prose now and then. Its `%>` is looked for on its own: in
    // the pattern, every way to reach it would be tried again.
    if (reason === EJS && !value.includes('%>')) continue;
    if (pattern.test(value)) return reason;
  }
  return undefined;
}

/**
 * Looks for a request value that brings template syntax into a template
 * source about to be compiled (`ejs.render`, `Handlebars.compile`,
 * `nunjucks.renderString`, `pug.render`).
 */
export function detectTemplateInjection(
  source: string,
  candidates: readonly Candidate[],
): SinkMatch | undefined {
  return firstMatch(source, candidates, (text) =>
    DELIMITER.test(text) ? 'value brings template syntax into a template source' : undefined,
  );
}

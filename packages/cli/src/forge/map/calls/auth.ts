import type { App, Module } from '../modules/load.ts';
import type { Chain, Step } from '../read/chains.ts';
import type { Source } from '../read/lex/tokens.ts';
import { namedAt } from './named.ts';

// A name says who is calling, or what they may do, in one of three ways.
const OF_ACCESS = new Set(
  'auth authenticate authenticated authorize authorized permission permissions acl rbac ability abilities jwt'.split(
    ' ',
  ),
);
const VERBS = /^(?:require|assert|ensure|check|verify|validate|is|has|current|protect)$/;
const OF_CALLER = new Set(
  'user session viewer token jwt role roles admin owner member login logged signed access identity'.split(
    ' ',
  ),
);
const MAY = /^(?:can|may)[A-Z]/;

// Names that hold such a word and check nothing: they build or send something.
const NOT_A_CHECK =
  /^(?:create|delete|destroy|sign|generate|clear|remove|new|reset|revoke|send|parse|format|log|render|use|set|add|update|save|find|list|build|make)[A-Z]|(?:headers?|url|uri|client|provider|config|options|error|callback|state|code|secret|key|page|form|link|label|name|response|result|data|decode|routes|router|limiter|schema)$/i;

function wordsOf(name: string): string[] {
  const words = name.split(/[_$-]|(?<=[a-z\d])(?=[A-Z])|(?=[A-Z][a-z])/);
  return words.filter(Boolean).map((word) => word.toLowerCase());
}

const CALLER =
  /^get(?:Server|Current|Auth|Optional|Verified)*(?:Session|Auth|(?<=Current|Auth|Verified)User|Viewer)$/;

/** `getUser()` is the caller; `getUser(id)` is anyone. */
function getsCaller({ toks }: Source, { name, call }: Step): boolean {
  if (CALLER.test(name)) return true;
  return name === 'getUser' && call !== undefined && toks[call + 1]?.v === ')';
}

function speaksOfAccess(source: Source, step: Step): boolean {
  const { name } = step;
  if (NOT_A_CHECK.test(name) || /^[A-Z_\d]+$/.test(name)) return false;
  if (MAY.test(name)) return true;
  const [first = '', ...rest] = wordsOf(name);
  if (first === 'get') return getsCaller(source, step);
  if ([first, ...rest].some((word) => OF_ACCESS.has(word))) return true;
  return VERBS.test(first) && rest.some((word) => OF_CALLER.has(word));
}

/**
 * The checks of who is calling, or of what they may do, that `chain` calls.
 * First the one with a name that says so: `auth()`, `requireUser()`,
 * `jwt.verify()`, `canViewInvoice()`. That is a guess, for a person or an agent
 * to confirm: the map says which names it saw, not that they are enough. Then
 * those the app named itself, each as it is written there, so that the lock
 * holds one name whatever the import calls it. `passed` also takes names
 * handed over uncalled, as middleware is.
 */
export function accessChecks(app: App, module: Module, chain: Chain, passed = false): string[] {
  const { source } = module;
  const steps = [chain.root, ...chain.steps];
  const runs = (i: number) =>
    steps[i]?.call !== undefined || (passed && !chain.made && i === steps.length - 1);
  // `new demand()` makes something. What is called on it later may be a check.
  const named = steps.map((_, i) =>
    runs(i) && !(chain.made && i === 0) ? namedAt(app, module, steps, i) : undefined,
  );
  const isJwt = /^(?:jwt|jose|jsonwebtoken)$/i.test(chain.root.name);
  const at = steps.findIndex(
    (step, i) => runs(i) && (speaksOfAccess(source, step) || (isJwt && step.name === 'verify')),
  );
  const isGuess = at >= 0 && !chain.made && named[at] === undefined;
  const guess = steps.slice(0, at + 1).map(({ name }) => name);
  return [...(isGuess ? [guess.join('.')] : []), ...named.filter((name) => name !== undefined)];
}

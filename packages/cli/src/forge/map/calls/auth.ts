import type { Chain, Step } from '../read/chains.ts';
import type { Source } from '../read/lex/tokens.ts';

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
  /^(?:create|delete|destroy|sign|generate|clear|remove|new|reset|revoke|send|parse|format|log|render|use|set|add|update|save|find|list|build|make)[A-Z]|(?:headers?|url|uri|client|provider|config|options|error|callback|state|code|secret|key|page|form|link|label|name|response|result|data|decode)$/i;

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
 * The name of the call that looks like a check of who is calling, or of what
 * they may do: `auth()`, `requireUser()`, `jwt.verify()`, `canViewInvoice()`.
 * A guess from the name alone, for a person or an agent to confirm: the map
 * says which names it saw, not that they are enough. `passed` also takes
 * names handed over uncalled, as middleware is.
 */
export function accessCheck(source: Source, chain: Chain, passed = false): string | undefined {
  if (chain.made) return undefined;
  const names = [chain.root, ...chain.steps];
  const isJwt = /^(?:jwt|jose|jsonwebtoken)$/i.test(chain.root.name);
  const at = names.findIndex((step, i) => {
    const runs = step.call !== undefined || (passed && i === names.length - 1);
    return runs && (speaksOfAccess(source, step) || (isJwt && step.name === 'verify'));
  });
  if (at < 0) return undefined;
  return names
    .slice(0, at + 1)
    .map(({ name }) => name)
    .join('.');
}

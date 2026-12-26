import { parseSync } from 'oxc-parser';
import type { Script } from '../../markdown/tree.ts';

// Names that reach the network, a file, the rest of the page, or code made from text.
const NAMES = new Set(
  `fetch XMLHttpRequest WebSocket WebSocketStream WebTransport EventSource Worker SharedWorker
  RTCPeerConnection Image Audio navigator location history open postMessage importScripts eval
  Function Reflect Proxy window self top parent frames globalThis global document process require
  module exports Buffer localStorage sessionStorage indexedDB caches cookieStore
  constructor __proto__ prototype innerHTML outerHTML insertAdjacentHTML ownerDocument
  defaultView contentWindow sendBeacon dangerouslySetInnerHTML srcDoc`.split(/\s+/),
);
const TAGS = new Set(
  'script iframe frame object embed img video audio source link meta base style form image foreignObject'.split(
    ' ',
  ),
);
const IMPORTS =
  /^(?:react|\.\/[\w-]+(?:\.tsx?|\.json|\.module\.css)|\.\.\/\.\.\/\.\.\/(?:components\/(?:blog|check|ui)|lib\/check)\/[\w/-]+\.tsx?)$/;

// `image-set()` takes a bare address: it loads one without the word `url`.
const ADDRESS = /(?:url|image-set)\(|^\s*(?:(?:javascript|data|https?):|\/\/\w)/i;

function importProblem(node: Script): string | undefined {
  const source = node.source as Script | null | undefined;
  if (!source) return undefined;
  const from = String(source.value);
  return IMPORTS.test(from)
    ? undefined
    : `imports ${from}: only react, this folder and the components of the site are allowed`;
}

function textProblem(text: string): string | undefined {
  if (NAMES.has(text)) return `has the text '${text}'`;
  return ADDRESS.test(text) ? `has an address in '${text}'` : undefined;
}

function nodeProblem(node: Script): string | undefined {
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration':
      return importProblem(node);
    case 'ImportExpression':
      return 'loads code with import()';
    case 'MetaProperty':
      return 'uses import.meta';
    case 'Identifier':
    case 'JSXIdentifier':
      if (TAGS.has(String(node.name)) && node.type === 'JSXIdentifier')
        return `has a <${node.name}>`;
      return NAMES.has(String(node.name)) ? `uses ${node.name}` : undefined;
    case 'Literal':
      return textProblem(String(node.value));
    case 'TemplateElement':
      return textProblem(String((node.value as { cooked?: string }).cooked));
    default:
      return undefined;
  }
}

function* scripts(value: unknown): Generator<Script> {
  if (typeof value !== 'object' || value === null) return;
  if (typeof (value as Script).type === 'string') yield value as Script;
  for (const part of Object.values(value)) yield* scripts(part);
}

/**
 * What the code beside a post must not do. It stops mistakes and plain attempts: code can
 * always hide what it does, so a person reads every scene before it is merged.
 */
export function codeProblems(file: string, source: string): string[] {
  const { program, errors } = parseSync(file, source);
  if (errors.length) return errors.map(({ message }) => `cannot be read: ${message}`);
  const found = [...scripts(program)].flatMap((node) => {
    const problem = nodeProblem(node);
    const line = source.slice(0, Number(node.start)).split('\n').length;
    return problem ? [`${line}: ${problem}`] : [];
  });
  return [...new Set(found)];
}

import type { Block } from '../../../../../tests/support/docs.ts';
import { codeParts } from '../../../code/parts.ts';
import type { Problem, Read } from '../../../list.ts';
import { failed, PAGE } from './failed.ts';

/** An event has the shape and the rules of today. */
function eventProblems(all: Block[], rules: string[]): Problem[] {
  return all
    .filter(({ lang }) => lang === 'json')
    .flatMap((block) => {
      const ids = [...block.code.matchAll(/"ruleId":"([^"]+)"/g)].map((m) => m[1] ?? '');
      const known = JSON.parse(block.code).pengesa?.schema === 1 && ids.length > 0;
      return known && ids.every((id) => rules.includes(id))
        ? []
        : [failed(block, 'It is not an event of today.')];
    });
}

/** The commands and the event that the page names. */
export function namedProblems(all: Block[], read: Read): Problem[] {
  const { commands, rules } = codeParts(read);
  const scripts = Object.keys(JSON.parse(read('package.json')).scripts);
  const text = read(PAGE);
  const own = [...text.matchAll(/npx pengesa ([a-z]+(?: (?:map|check|report)\b)?)/g)].map(
    (m) => m[1] ?? '',
  );
  const ours = [...text.matchAll(/`pnpm ([a-z][\w:]*)/g)].map((m) => m[1] ?? '');
  return [
    ...own
      .filter((name) => !commands.includes(name))
      .map((name) => `${PAGE}: npx pengesa ${name} is not a command.`),
    ...ours
      .filter((name) => !scripts.includes(name))
      .map((name) => `${PAGE}: pnpm ${name} is not in package.json.`),
    ...eventProblems(all, rules),
  ];
}

import { listOf, number, oneOf, type Test, text, yes } from './tests.ts';

interface Rule {
  needs?: Record<string, Test>;
  may?: Record<string, Test>;
  /** The only blocks that can be directly inside, and that exist nowhere else. */
  holds?: string;
}

/** The components that every post can use without an import, and what each one takes. */
export const blockRules = {
  Summary: { may: { title: text } },
  Note: { may: { title: text } },
  Callout: { may: { title: text, kind: oneOf('note', 'caution', 'limit') } },
  Steps: {},
  Timeline: {},
  Quote: { needs: { by: text } },
  Term: { needs: { means: text } },
  Compare: { holds: 'Side' },
  Change: { needs: { about: text }, holds: 'Side' },
  Side: { needs: { title: text } },
  Tabs: { needs: { about: text }, holds: 'Tab' },
  Tab: { needs: { title: text } },
  Figure: {
    needs: { caption: text },
    may: { points: listOf({ x: number, y: number, text }) },
  },
  Quiz: { needs: { question: text }, holds: 'Option' },
  Option: { needs: { why: text }, may: { right: yes } },
  Checklist: { needs: { title: text }, holds: 'Task' },
  Task: {},
  Chart: { needs: { file: text } },
  Slider: {
    needs: {
      label: text,
      min: number,
      max: number,
      start: number,
      results: listOf({ name: text, base: number, each: number }),
    },
    may: { step: number },
  },
  LiveCheck: {
    needs: { value: text },
    may: {
      way: oneOf('pasted', 'doubled', 'number', 'parameter'),
      dialect: oneOf('postgres', 'mysql', 'sqlite'),
    },
  },
} satisfies Record<string, Rule>;

export type BlockName = keyof typeof blockRules;

export function ruleOf(name: string | null | undefined): Rule | undefined {
  return Object.hasOwn(blockRules, name ?? '') ? blockRules[name as BlockName] : undefined;
}

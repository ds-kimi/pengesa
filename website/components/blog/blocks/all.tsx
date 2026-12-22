import type { BlockName } from '../../../lib/blog/blocks/rules.ts';
import { Callout } from '../../ui/callout/callout.tsx';
import { Checklist } from './choose/checklist.tsx';
import { Figure } from './choose/figure.tsx';
import { Quiz } from './choose/quiz.tsx';
import { Change, Tabs } from './choose/tabs.tsx';
import { chartBlock } from './data/chart.tsx';
import { Compare } from './data/compare.tsx';
import { Slider } from './data/later.tsx';
import { LiveCheck } from './data/live.tsx';
import { Part } from './parts.ts';
import { Note, Summary } from './text/asides.tsx';
import { Steps, Timeline } from './text/lists.tsx';
import { Quote } from './text/quote.tsx';
import { Term } from './text/term.tsx';

/** One for each name that has a rule: the type keeps the two lists the same. */
export function blocksOf(slug: string) {
  return {
    Summary,
    Note,
    Callout,
    Steps,
    Timeline,
    Quote,
    Term,
    Compare,
    Change,
    Side: Part,
    Tabs,
    Tab: Part,
    Figure,
    Quiz,
    Option: Part,
    Checklist,
    Task: Part,
    Chart: chartBlock(slug),
    Slider,
    LiveCheck,
  } satisfies Record<BlockName, unknown>;
}

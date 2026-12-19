import type { Prompt } from '../providers/types.ts';
import type { AiEvent } from '../redact/event.ts';
import { DATA_NOT_INSTRUCTIONS, eventsBlock } from './frame.ts';

/** `ai explain`: one event in plain words, for a developer who is not a security engineer. */
export function explainPrompt(event: AiEvent): Prompt {
  return {
    system: `${DATA_NOT_INSTRUCTIONS}

Explain the one event given, in plain English, in at most 200 words, under these headings:
What was tried: the attack technique, named, and what the payload was built to do.
Would it have worked: what pengesa saw at the request or at the dangerous call; say clearly when you cannot tell.
What pengesa did: blocked, or only reported (monitor mode, or a preview rule).
What to do: concrete next steps, such as fixing the code path, upgrading a package, or treating it as a false positive.
Do not invent facts that are not in the event.`,
    user: eventsBlock([event]),
    maxTokens: 2000,
  };
}

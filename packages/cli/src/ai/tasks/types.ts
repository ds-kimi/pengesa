import type { Prompt } from '@pengesa/ai';
import type { SecurityEvent } from '@pengesa/core';
import type { Selection } from '../select.ts';

/** One `ai` task: the prompt to send, and how to show the answer. */
export interface Task {
  prompt: Prompt;
  render(answer: string): string;
}

/** Builds a task from the selected events. Only redacted events go into a prompt. */
export type Build = (events: SecurityEvent[], selection: Selection, period: string) => Task;

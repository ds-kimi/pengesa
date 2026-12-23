import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCRIPT } from '../../src/dashboard/view/script.ts';

/** The page's script with a page of its own: what it shows, and answers given by hand. */
function open() {
  const main = { innerHTML: 'first' };
  const live = { textContent: '', classList: { add() {}, remove() {} } };
  const source: Record<string, () => void> = {};
  const answers: ((text: string) => void)[] = [];
  runInNewContext(SCRIPT, {
    document: {
      querySelector: (name: string) => (name === 'main' ? main : live),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    location: { search: '' },
    URLSearchParams,
    setTimeout,
    EventSource: function EventSource() {
      return source;
    },
    fetch: () =>
      new Promise((done) =>
        answers.push((text) => done({ ok: true, text: () => Promise.resolve(text) })),
      ),
  });
  return { main, source, answers };
}

describe('the open page', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('looks again for an event that arrives while it asks for the last ones', async () => {
    const { main, source, answers } = open();
    source.onmessage?.();
    await vi.advanceTimersByTimeAsync(300);
    source.onmessage?.();
    answers[0]?.('one event');
    await vi.advanceTimersByTimeAsync(300);
    expect(answers).toHaveLength(2);
    answers[1]?.('two events');
    await vi.advanceTimersByTimeAsync(0);
    expect(main.innerHTML).toBe('two events');
  });

  it('keeps the newer of two answers that cross', async () => {
    const { main, source, answers } = open();
    for (let i = 0; i < 2; i++) {
      source.onmessage?.();
      await vi.advanceTimersByTimeAsync(300);
    }
    answers[1]?.('two events');
    await vi.advanceTimersByTimeAsync(0);
    answers[0]?.('one event');
    await vi.advanceTimersByTimeAsync(0);
    expect(main.innerHTML).toBe('two events');
  });

  it('catches up when it is connected again', async () => {
    const { source, answers } = open();
    source.onopen?.();
    await vi.advanceTimersByTimeAsync(300);
    expect(answers).toHaveLength(1);
  });
});

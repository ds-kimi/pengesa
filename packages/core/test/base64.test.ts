import { describe, expect, it } from 'vitest';
import { base64Texts } from '../src/index.ts';

const NONE = { texts: [], asIs: [] };

/** Numbers that look random and are the same in every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

/** What the bytes hold by the rules of the guide, with the platform's decoder as the judge. */
function expected(bytes: string) {
  const text = new TextDecoder().decode(Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
  const isText =
    !text.includes('\ufffd') && ![...text].some((c) => c < '\t' || (c > '\r' && c < ' '));
  const readable = /[ -~]{3}/.test(bytes);
  if (!readable && (!isText || bytes.length > 64)) return NONE;
  const readings = text === bytes ? [text] : [text, bytes];
  return isText ? { texts: [text], asIs: readings.slice(1) } : { texts: [], asIs: readings };
}

describe('what a value holds as base64', () => {
  // Most values are turned away before they are decoded; none that holds text may be.
  it('is what the decoder says, for bytes of every kind', () => {
    const next = numbers(5);
    const kinds = [
      () => next(256),
      () => 32 + next(95),
      () => (next(8) ? 32 + next(95) : next(256)),
      () => 128 + next(128),
    ];
    for (let i = 0; i < 20_000; i++) {
      const kind = kinds[i % kinds.length] as () => number;
      const bytes = String.fromCharCode(...Array.from({ length: 6 + next(80) }, kind));
      expect(base64Texts(btoa(bytes)), JSON.stringify(bytes)).toEqual(expected(bytes));
    }
  });

  it.each(['Zoë', '東京都の人', '👍👍', "' OR é"])('is text in every script: %s', (text) => {
    const bytes = String.fromCharCode(...new TextEncoder().encode(text));
    expect(base64Texts(btoa(bytes)).texts.concat(base64Texts(btoa(bytes)).asIs)).toContain(text);
  });
});

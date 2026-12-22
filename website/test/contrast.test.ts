import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

const RED_OF_THE_MARK = '#c8161d';
const READ = 4.5;
const SEEN = 3;

/** Foreground, backgrounds it is used on, and the least contrast WCAG 2.2 AA allows. */
const USES: [string, string[], number][] = [
  ['ink', ['page', 'chart', 'raised', 'rule', 'quiet-hover'], 7],
  ['ink', ['thread-tint', 'weld-tint', 'breach-tint'], 7],
  ['muted', ['page', 'chart', 'raised', 'rule'], READ],
  ['thread', ['page', 'chart', 'raised', 'thread-tint'], READ],
  ['thread-strong', ['page', 'chart', 'raised'], READ],
  ['breach-text', ['page', 'chart', 'raised', 'breach-tint'], READ],
  ['weld-text', ['page', 'weld-tint'], READ],
  ['on-thread', ['thread'], READ],
  ['on-breach', ['breach'], READ],
  ['on-button', ['button', 'button-hover', 'button-active'], READ],
  ['page', ['edge', 'ink'], SEEN],
  ['edge', ['page', 'chart', 'raised'], SEEN],
  ['breach', ['page', 'chart'], SEEN],
  [RED_OF_THE_MARK, ['page'], SEEN],
];

function colour(name: string, theme: 0 | 1): string {
  if (name.startsWith('#')) return name;
  const value = css.match(new RegExp(`--${name}: ([^;]+);`))?.[1] ?? '';
  const pair = value.match(/#[0-9a-f]{6}/g) ?? [];
  const found = pair[theme] ?? pair[0];
  assert.ok(found, `--${name} has no colour`);
  return found;
}

function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

for (const theme of [0, 1] as const) {
  test(`every colour can be read in the ${theme ? 'dark' : 'light'} theme`, () => {
    const low = USES.flatMap(([front, backs, least]) =>
      backs
        .map((back) => ({ back, ratio: contrast(colour(front, theme), colour(back, theme)) }))
        .filter(({ ratio }) => ratio < least)
        .map(({ back, ratio }) => `${front} on ${back}: ${ratio.toFixed(2)}, needs ${least}`),
    );
    assert.deepEqual(low, []);
  });
}

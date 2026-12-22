import type { Answer, Setting } from './types.ts';

type Words = Omit<Answer, 'lines' | 'reason'>;

const NAME = /^[\p{L} .-]+'[\p{L} .-]+$/u;

export const NOTHING: Words = {
  reported: false,
  headline: 'Nothing to check yet',
  detail: 'Type a value, or take one of the examples.',
};

export const STILL_ONE: Words = {
  reported: false,
  headline: 'Passes: still one value',
  detail: 'Whatever it says, the database reads it as one value. The query runs.',
};

export const PARAMETER: Words = {
  reported: false,
  headline: 'Passes: not in the query',
  detail: 'The driver sends the value on its own, so it cannot become code. Always prefer this.',
};

export const TOO_SIMPLE: Words = {
  reported: false,
  headline: 'Passes: too short to do harm',
  detail:
    'One character, or only letters and digits, can make this query fail, but not do something else. pengesa does not check it.',
};

export const MISSED: Words = {
  reported: false,
  headline: 'Passes: pengesa misses it',
  detail:
    'The value became code. But it is not in what this request sent, in any form that pengesa looks for, so nothing links the two.',
};

export const SAME_WORDS: Words = {
  reported: true,
  headline: 'Reported, by mistake',
  detail:
    'The value is still one piece, but the same text is also in the query the application wrote. pengesa cannot tell which one came from the visitor.',
};

export function reported(value: string, { way }: Setting): Words {
  const name = way === 'pasted' && NAME.test(value);
  return {
    reported: true,
    headline: 'Reported: the value became code',
    detail: name
      ? 'No attack here, but the apostrophe ends the string and the query is broken. Double the quotes, or send a parameter, and the same name passes.'
      : 'Set the rule sqli.sink to block, and this query never reaches the database.',
  };
}

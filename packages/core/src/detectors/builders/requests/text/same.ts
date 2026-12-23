// Marks and invisible characters: MySQL finds `SAVE10` with `SÁVE10`.
const IGNORED = /[\p{Mn}\p{Me}\p{Cf}\p{Cc}]/gu;
const DIGIT = /\p{Nd}/u;
const DIGITS = /[^\P{Nd}0-9]/gu;

/** Letters that MySQL holds equal to plain ones and that Unicode does not take apart. */
const LETTERS: Readonly<Record<string, string>> = {
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ħ: 'h',
  ł: 'l',
  ı: 'i',
};
const LETTER = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g');

/** `٣` is 3: the ten digits of a script follow each other, from its zero on. */
function digitOf(char: string): string {
  const code = char.codePointAt(0) as number;
  let value = 0;
  while (value < 9 && DIGIT.test(String.fromCodePoint(code - value - 1))) value++;
  return String(value);
}

/**
 * One spelling for all the texts a database is likely to find the same row
 * with, so that a code written in other digits is not another code. Measured
 * against the collations of MySQL 8.4, whose default ignores the most.
 */
export function oneSpelling(text: string): string {
  return text
    .normalize('NFKD')
    .replace(IGNORED, '')
    .replace(DIGITS, digitOf)
    .trim()
    .toLowerCase()
    .replace(LETTER, (letter) => LETTERS[letter] as string);
}

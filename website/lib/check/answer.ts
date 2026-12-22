import { structureChange } from '../../../packages/core/src/detect/sql/structure/occurrence.ts';
import { judge, serverOf, tokensOf } from './judge.ts';
import { drawParameter, drawQuery } from './pieces/draw.ts';
import { PLACEHOLDER, type WrittenQuery, writeQuery } from './query.ts';
import type { Answer, Setting } from './types.ts';
import {
  MISSED,
  NOTHING,
  PARAMETER,
  reported,
  SAME_WORDS,
  STILL_ONE,
  TOO_SIMPLE,
} from './words.ts';

/** Whether the value itself is in pieces, spaces around it left out as the detector does. */
function isBroken(query: Required<WrittenQuery>, tokens: ReturnType<typeof tokensOf>): boolean {
  const { sql, value } = query;
  const text = sql.slice(value.start, value.end);
  const start = value.start + text.length - text.trimStart().length;
  const end = value.end - text.length + text.trimEnd().length;
  return structureChange(sql, tokens, start, end) !== undefined;
}

/**
 * What pengesa answers when the application writes `value`, and the query drawn to show why.
 * `sent` is what the request held, when the application changed it before.
 */
export function answer(value: string, setting: Setting, sent: string = value): Answer {
  const query = writeQuery(value, setting);
  const { sql, value: place } = query;
  if (!place) {
    return { ...PARAMETER, lines: drawParameter(sql, value, PLACEHOLDER[setting.dialect]) };
  }
  const tokens = tokensOf(sql, setting.dialect);
  const check = (known: string) =>
    judge(sql, [{ source: 'query', key: 'q', value: known }], serverOf(setting.dialect));
  const reason = check(sent);
  const broken = isBroken({ sql, value: place }, tokens);
  const draw = (inPieces: boolean, label: string) =>
    drawQuery({ sql, value: place }, tokens, inPieces, label);
  if (reason && broken) return { ...reported(value, setting), reason, lines: draw(true, '') };
  if (reason) return { ...SAME_WORDS, reason, lines: draw(false, 'still one value') };
  if (!value) return { ...NOTHING, lines: draw(false, '') };
  if (broken && check(value)) return { ...MISSED, lines: draw(true, '') };
  if (broken) return { ...TOO_SIMPLE, lines: draw(false, 'not checked') };
  return { ...STILL_ONE, lines: draw(false, 'still one value') };
}

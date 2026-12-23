// The arrangements of mark, name and slogan. Each takes its colours and
// returns `{ width, height, body }`, so that every colour of a form has
// exactly the same shape. Text is outlined (wordmark.mjs).
import { SLOGAN } from '../../copy.mjs';
import { markPath } from '../mark.mjs';
import { glyphs, outline } from '../wordmark.mjs';

// The x-height of the name sits on the middle of the mark: at 72 units the
// letters run from 0.51 x size above the baseline to 0.2 x size below.
const NAME_SIZE = 72;
// The mark is drawn larger than the x-height so it is not lost next to the
// letters; 84 units lines its steps up with the top and foot of the name.
const MARK_SIZE = 84;
const GAP = 16;

const onlyMark = ({ mark }) => ({ width: 64, height: 64, body: markPath(mark) });

function wordmark({ name }) {
  const text = outline('pengesa', NAME_SIZE);
  return {
    width: Math.ceil(text.width),
    height: Math.ceil(text.bottom - text.top),
    body: glyphs(text, name, -text.left, -text.top),
  };
}

function horizontal({ mark, name }) {
  const text = outline('pengesa', NAME_SIZE);
  const baseline = MARK_SIZE / 2 + 0.255 * NAME_SIZE;
  return {
    width: Math.ceil(MARK_SIZE + GAP + text.width),
    height: Math.max(MARK_SIZE, Math.ceil(baseline + text.bottom)),
    body: `${markPath(mark, 0, 0, MARK_SIZE)}${glyphs(text, name, MARK_SIZE + GAP - text.left, baseline)}`,
  };
}

function stacked({ mark, name }) {
  const text = outline('pengesa', NAME_SIZE);
  const size = 160;
  const width = Math.ceil(text.width);
  const baseline = size + GAP + 0.51 * NAME_SIZE;
  return {
    width,
    height: Math.ceil(baseline + text.bottom),
    body: `${markPath(mark, (width - size) / 2, 0, size)}${glyphs(text, name, -text.left, baseline)}`,
  };
}

function slogan({ mark, name }) {
  const text = outline('pengesa', NAME_SIZE);
  const line = outline(SLOGAN, 27, 400);
  const size = 128;
  const x = size + 20;
  return {
    width: Math.ceil(x + Math.max(text.width, line.width)),
    height: size,
    body: `${markPath(mark, 0, 0, size)}${glyphs(text, name, x - text.left, 58)}${glyphs(line, name, x - line.left, 110)}`,
  };
}

export const FORMS = { mark: onlyMark, wordmark, horizontal, stacked, slogan };

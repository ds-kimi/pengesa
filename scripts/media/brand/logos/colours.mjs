// The colours a logo may have, by the name its file carries.
import { INK, PAPER, RED } from '../mark.mjs';

const one = (colour) => ({ mark: colour, name: colour });

export const COLOURWAYS = {
  'on-light': { mark: RED, name: INK },
  'on-dark': { mark: RED, name: PAPER },
  black: one(INK),
  white: one('#FFFFFF'),
  red: one(RED),
};

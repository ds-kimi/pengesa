// The guide shows files of the kit by their names. Its picture and its PDF
// are drawn from a page without an address, where a name leads nowhere: there
// each image is written into the page.
import { DRAWINGS } from '../drawings.mjs';
import { FORMATS } from '../formats/index.mjs';

function drawn(file) {
  const format = FORMATS.find((one) => one.file === file);
  if (!format) throw new Error(`the guide shows ${file}, which is not in the list of formats`);
  return Buffer.from(DRAWINGS.get(format.draw)(format)).toString('base64');
}

/** The page with `src="folder/name.svg"` turned into data. */
export const withImages = (html) =>
  html.replace(
    /src="([\w/-]+\.svg)"/g,
    (_, file) => `src="data:image/svg+xml;base64,${drawn(file)}"`,
  );

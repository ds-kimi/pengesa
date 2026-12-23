// The browser signs its PDFs with its own name and the hour. Both are
// overwritten with spaces, byte for byte, because the table at the end of a
// PDF holds the position of every object.
const SIGNED = /\/(Creator|Producer|CreationDate|ModDate) ?\(((?:\\.|[^\\)])*)\)/g;

/** The same PDF without the name of the tool that wrote it. */
export function unsignPdf(bytes) {
  const text = Buffer.from(bytes)
    .toString('latin1')
    .replace(SIGNED, (whole) => ' '.repeat(whole.length));
  return Buffer.from(text, 'latin1');
}

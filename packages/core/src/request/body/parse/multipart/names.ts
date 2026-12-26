/**
 * A name as sent, and as `formData()` gives it: browsers write a quote and a
 * line break as these three escapes, and it resolves them and no other.
 */
export function unescapedName(name: string): string[] {
  const plain = name.replace(/%0a/gi, '\n').replace(/%0d/gi, '\r').replace(/%22/g, '"');
  return plain === name ? [name] : [name, plain];
}

/** A file name in those forms and without its folders, which busboy and formidable cut off. */
export function fileNames(sent: string): string[] {
  return unescapedName(sent).flatMap((name) => [
    name,
    name.replace(/^.*[/\\]/s, ''),
    name.replace(/^.*\\/s, ''),
  ]);
}

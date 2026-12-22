const TEXTUAL = new Set([
  '',
  'application/json',
  'application/x-www-form-urlencoded',
  'multipart/form-data',
  'application/xml',
  'application/graphql',
  'application/x-ndjson',
]);

/** Media type without parameters, lowercase. */
export function mediaType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? '';
}

/** Content types whose body is read and inspected. Others are left alone. */
export function isTextual(contentType: string): boolean {
  const type = mediaType(contentType);
  return (
    TEXTUAL.has(type) || type.startsWith('text/') || type.endsWith('+json') || type.endsWith('+xml')
  );
}

/** Reads a parameter such as `boundary` or `filename` from a header value. */
export function headerParam(header: string, name: string): string | undefined {
  const re = new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;]*))`, 'i');
  const m = re.exec(header);
  if (!m) return undefined;
  return (m[1] ?? m[2] ?? '').trim();
}

/** True for the start of an object, a list or a text, after any blanks. */
export function startsJson(body: string): boolean {
  return /^[[{"]/.test(body.trimStart());
}

const TEXTUAL = new Set([
  'application/json',
  'application/x-www-form-urlencoded',
  'application/xml',
  'application/graphql',
  'application/x-ndjson',
]);

/** Media type without parameters, lowercase. */
export function mediaType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? '';
}

/**
 * Every type of a header that lists several. `request.formData()` goes by
 * the last one, body parsers by the first, and the client writes the list.
 */
export function mediaTypes(contentType: string): string[] {
  return contentType.split(',').map(mediaType);
}

/** True when some parser takes the body for multipart: formidable looks for the word anywhere. */
export function isMultipart(contentType: string): boolean {
  return /multipart/i.test(contentType);
}

/** Content types whose body is read and inspected. Others are left alone. */
export function isTextual(contentType: string): boolean {
  if (!mediaType(contentType) || isMultipart(contentType)) return true;
  return mediaTypes(contentType).some(
    (type) => TEXTUAL.has(type) || type.startsWith('text/') || /\+(?:json|xml)$/.test(type),
  );
}

/** True for the start of an object, a list or a text, after any blanks. */
export function startsJson(body: string): boolean {
  return /^[[{"]/.test(body.trimStart());
}

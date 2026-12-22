import { buildCandidates, normalizeRequest } from '@pengesa/core';
import { describe, expect, it } from 'vitest';
import { requestLikeOf } from '../src/inbound/read.ts';

const ATTACK = "x' OR 1=1 --";
const FORM = 'multipart/form-data; boundary=b';
const disposition = 'Content-Disposition: form-data; name="a"';
const body = `--b\r\nX-A: 1\r\n${disposition}\r\n\r\n${ATTACK}\r\n--b--\r\n`;

// `Headers` joins a type sent twice with a comma, and the client can write the comma itself.
describe('a list of content types', () => {
  it.each([
    FORM,
    `text/plain, ${FORM}`,
    `application/json, ${FORM}`,
    `image/png, ${FORM}`,
    `application/x-www-form-urlencoded, ${FORM}`,
    `${FORM}, x`,
  ])('%s is read as `formData()` reads it', async (type) => {
    const init = { method: 'POST', headers: { 'content-type': type }, body };
    const request = new Request('http://localhost/', init);
    const { values } = normalizeRequest(await requestLikeOf(request, 1_000_000));
    expect((await request.formData()).get('a')).toBe(ATTACK);
    expect(buildCandidates(values).map(({ text }) => text)).toContain(ATTACK);
  });
});

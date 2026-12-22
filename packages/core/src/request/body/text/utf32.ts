export function utf32(bytes: Uint8Array, bigEndian: boolean): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength - (bytes.length % 4));
  let out = '';
  for (let i = 0; i < view.byteLength; i += 4) {
    const point = view.getUint32(i, !bigEndian);
    out += point <= 0x10ffff ? String.fromCodePoint(point) : '\ufffd';
  }
  return out;
}

import { percentDecode } from '../../../decode/percent.ts';
import { web } from '../../../web.ts';
import { stripped } from '../../stripped.ts';
import { isFileUrl } from './absolute.ts';

/**
 * The path in a value that is read as part of a URL, when that differs from
 * the value: `new URL(value, base)` drops tabs, line breaks and what is in
 * front, and ends the path at `?` or `#`, so `../key#` and `.\t./key` both
 * lead to `../key`. So does `file:../key`: next to a base that is a file too,
 * a scheme with no slash after it changes nothing. The escapes are decoded
 * after that, since `%3f` ends nothing.
 */
export function pathInUrl(value: string): string | undefined {
  const [path = ''] = stripped(value)
    .replace(/^file:(?![\\/])/i, '')
    .split(/[?#]/, 1);
  return path === value ? undefined : percentDecode(path);
}

/**
 * `fs` accepts a `file:` URL object, so `new URL(value)` from a request
 * names a file by its path part. Both sides are read the way the URL parser
 * and `fs` read them: `\` is `/`, `.` and `..` are applied, `%xx` is
 * decoded, and a drive letter loses the slash before it, so
 * `file://C:\x\y`, `file:///C:/x/y` and `C:/x/y` are one file.
 */
export function withoutFileScheme(value: string): string {
  if (!isFileUrl(value)) return value;
  let pathname: string;
  try {
    pathname = new web.URL(value).pathname;
  } catch {
    return value;
  }
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // A stray `%`: `fs` refuses such a URL, so the path as written will do.
  }
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path;
}

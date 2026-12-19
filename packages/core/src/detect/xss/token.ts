/**
 * What a piece of HTML is, as far as the reflection check needs to know.
 * A request value is harmless only while it stays inside one `text`,
 * `comment` or `raw` token, or inside one `value` token of an attribute
 * that takes neither code nor a URL.
 */
export type HtmlTokenKind =
  | 'text'
  /** Tag names, attribute names, quotes, brackets. */
  | 'markup'
  /** Content of an attribute value, without its quotes. */
  | 'value'
  /** Content of `<script>`, `<style>`, `<textarea>` or `<title>`. */
  | 'raw'
  | 'comment';

export interface HtmlToken {
  kind: HtmlTokenKind;
  /** Offsets in the document; `end` is exclusive. */
  start: number;
  end: number;
  /** Lowercase attribute name, on a `value` token. */
  attribute?: string;
}

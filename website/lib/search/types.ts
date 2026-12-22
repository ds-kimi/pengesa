/** One place an answer can be: a page, or a section of it. */
export interface Entry {
  href: string;
  page: string;
  /** Empty for the top of the page. */
  heading: string;
  text: string;
}

export interface Hit {
  entry: Entry;
  /** The words around the match. The odd ones were asked for. */
  extract: string[];
}

const MARK = /<!-- sync:([\w.-]+) -->([\s\S]*?)<!-- \/sync -->/g;

export interface Marked {
  name: string;
  text: string;
}

export function markedParts(page: string): Marked[] {
  return [...page.matchAll(MARK)].map(([, name = '', text = '']) => ({ name, text }));
}

/** The page with each marked part written again. What is outside the marks is never touched. */
export function fill(page: string, write: (name: string) => string | undefined): string {
  return page.replace(MARK, (whole, name: string) => {
    const text = write(name);
    return text === undefined ? whole : `<!-- sync:${name} -->${text}<!-- /sync -->`;
  });
}

/** The page without its marked parts: what a person wrote. */
export const byHand = (page: string): string => page.replace(MARK, '');

/** A mark that was opened and not closed would hide the next one. */
export function brokenMarks(page: string): boolean {
  return (
    /<!-- \/?sync/.test(byHand(page)) ||
    markedParts(page).some(({ text }) => text.includes('<!-- sync:'))
  );
}

/** A small app, and what a person who read it says the map must hold. */
export interface Fixture {
  files: Record<string, string>;
  /** For each way in, by id: its calls as `kind call`, with `built`, then `check name`. */
  key: Record<string, string[]>;
}

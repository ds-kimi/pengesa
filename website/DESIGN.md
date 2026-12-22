# Design

What the site looks like, and why. `brand/` comes first, then this file, then taste.
Every part in every state: `pnpm dev`, then <http://localhost:3000/design>. That page is
not in the build.

## The idea

A kilim is woven on a grid, one cell at a time, and so is a query. pengesa asks one
question: is the value from the visitor still one piece?

- **It is:** the value is one long lozenge, blue.
- **It is not:** the value is several lozenges, red, and each one says what it does.

The lozenge has the stepped edge of the mark. You can read the verdict from the number of
pieces, before the colour and without it. This picture is the one loud thing on the site.
Everything around it stays quiet.

What we do not do, because every security tool does: a centred title, one coloured word in
it, two buttons side by side, and a drawing of a dashboard. We show the query.

## Colour

Tokens are in `styles/tokens.css`, light and dark in one line. `test/contrast.test.ts`
checks each pair that is used, at WCAG 2.2 AA.

| Token | Means |
|---|---|
| `page`, `chart`, `raised` | The page; what lies on the grid, and code; fields |
| `ink`, `muted` | Text; text that can be skipped |
| `thread` | A value that stayed a value, links, focus |
| `breach` | A value that became code, or something refused |
| `weld` | Careful. Yellow, from the plant kilims were dyed with |

- **Red means one thing.** Outside the mark, it marks what broke out or was refused. A red
  button would say "danger" about the wrong thing, so the main button is ink.
- **Dark is indigo, not black.** Red on near-black is what half of security looks like, and
  the red of the mark is hard to see there. The night page is the blue of the dye.
- Paper is the `#FAFAF7` of the brand: almost white, no cream.
- The mark never changes colour. The red of the pieces is a little lighter in the dark.

## Type

- **Atkinson Hyperlegible Next** for everything that is read, titles included.
- **Atkinson Hyperlegible Mono** for code, queries and values.

They were drawn so that no letter is taken for another: `0` and `O`, `1`, `l` and `I`. The
whole product is about one character read as something else.

Space Grotesk is the voice of the logo and stays in it. Three files, about 90 kB, and the
italic is only fetched by pages that use it. Body 18 px, lines of at most `--measure`.
Mono is for code, never for labels or decoration.

## Shape and space

- The stepped edge is the class `stepped`, with `--fill` and `--step`. It is for things
  that carry a meaning or an action: pieces, buttons, callouts. Fields, code and tables are
  plain rectangles.
- No shadow, no gradient, no blur, no rounded corner. The lines of the chart are drawn with
  `linear-gradient`, but nothing fades.
- The chart is measured in `ch`: one cell is one character. A line of 33 characters fills
  a phone.
- Text starts at the left. Spaces come from the `--space-*` scale.

## Parts

| Part | Rules |
|---|---|
| `Button`, `ButtonLink` | One `main` per view. The rest is `quiet`. `busy` keeps the width and says what it is doing |
| `CopyButton` | Says "Copied" where it said "Copy" |
| `Callout` | `note`, `caution`, `limit`. The title says the kind in words |
| `CodeBlock` | Always named: a file, or "Terminal". Four roles of colour |
| `Table` | Numbers to the right, with `data-number`. Scrolls in its own box |
| `Field` | The label is always visible. The error says what is wrong, under the field |
| `Check` | The live check: field, query, verdict with its gate, examples, settings. `plays` on the home page, `shares` on the playground |
| `Panel` | A list beside the text: the pages, the headings. Where there is no room, a button opens it over the page |
| `Search` | `/` or Ctrl+K. The window and the texts are loaded when somebody uses it. A lens on a phone, the word elsewhere |
| `Choice` | A native `select`, with the rules of `Field` |
| `Query` | At most 33 characters a line; a value is never cut, a long one wraps in its own shape. What a value hides is struck through. A label is two to four words, and says what the piece does |

## Kits of the blog

Each article has a look, from a thing that its subject resembles. A kit changes colours, lines,
headings, lists, the ground of figures and the cover. It never changes the typeface, the grid,
the header or what red means: side by side, two articles differ, and both are pengesa.

| Kit | World | Signs |
|---|---|---|
| `weave` | A loom, wool dyed green with indigo over weld | Woven edge above headings, thick lines, bars made of threads |
| `trace` | A capture of the network | An axis of time under headings, arrows, thin lines, no filled ground |
| `case` | A manila folder, words struck out | Headings on a tab, letters for numbers, paper on card |
| `blueprint` | A drawing for the builder, white on blue at night | Dimension lines, double frame, hatched bars |
| `ledger` | A book of measurements in copying pencil, violet | Double rules, lined lists, no boxes |
| `gate` | Stone and iron, no colour | The heaviest type, bars of 12 px, deep steps |

- The cover is the title, drawn word by word: lozenges, packets, struck lines, stones, tally marks
  or gates. The longest word is the red one. Nobody has to make a picture.
- A kit is one file of `components/blog/kits/`, with the names of `styles/tokens.css`. The
  contrast test reads it like the site's own colours. `blueprint`, `case` and `gate` have a red of
  their own where the red of the site could not be seen.
- Blocks work without a script: tabs and quizzes are radio buttons, a term is a popover. Only the
  slider and the live check have code, loaded by the articles that use them.
- A chart or a timeline draws itself once, if it was below the window when the page opened.
- Every block in every kit: <http://localhost:3000/design/kits>.

## Motion

It answers an action, in 140 ms: a colour under the pointer, a window or a list that opens, one
page that takes the place of another while the header holds still. `styles/motion.css` has all of
it but the colours. Only `opacity` and `transform` move, so nothing around has to be laid out again.

The one exception is the live check on the home page, once: the value arrives in the query, its
pieces say what they do, and the door of the gate shuts. It stops at the first key. The page
without it is the finished drawing, so nothing waits for it. With reduced motion nothing moves, and
every state is shown complete.

## Pictures for sharing

1200 by 630, drawn at build in the light colours: the chart above, the title, the logo. The value
on the chart is in red pieces for pages about an attack, and one blue piece for the others. An
article has its own cover there. The title is the search title of the page.

## Links

Plain `<a>`, no client router: each page is a file, and the browser loads it.

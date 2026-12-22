# Audit before the first release

Made on 2026-12-22, on the built site served by `pnpm start`: its 53 pages, and nine more that
exist once the three draft articles have a date. A script read every page. The words, metadata and
structured data of the home page, the quick start, one rule, one vulnerability and two articles were
also read in full.

## Found and fixed

| Severity | What | Now |
|---|---|---|
| High | The quick start had a `<details>` inside a paragraph. The browser moves it, React sees another page than the one it was given, and draws all of it again | The recording stands outside the paragraph, and a test holds every document to it |
| High | No content security policy: one was planned and not written | `headers.json`, one policy for each page, no `unsafe-inline` for scripts. A test compares it with the pages |
| Medium | Each code block and table was a landmark, so a screen reader listed up to thirty of one name | They are named figures |
| Medium | Phones showed an empty box where the recording is, until somebody played it | It has a still picture, and nothing of the video is loaded before |
| Low | The empty corner of a table was announced as a heading | It is an ordinary cell |
| Low | The playground was the one page without breadcrumbs | It has them |
| Low | Seven descriptions of 51 to 66 characters said less than they could | Rewritten, 97 to 127 characters |
| Low | No `/.well-known/security.txt` | Written by the build, with an end one year later |

## Figures

Lighthouse, mobile profile, one run for each of 12 templates.

| | Before | After |
|---|---|---|
| Pages with an error in the console | 1 | 0 |
| axe: kinds of violation, on all pages and the 404, two widths, two themes | 2, in 440 places | 0 |
| Lighthouse: performance, accessibility, best practices, SEO | not run on all | 100 in each, on 12 of 12 |
| Largest contentful paint | not run on all | 905 to 1,356 ms |
| Layout shift | not run on all | 0 |
| Total blocking time | not run on all | 9 to 31 ms |
| Dead links and anchors inside the site | 0 | 0 |
| Known vulnerabilities in the dependencies (`pnpm audit`) | 0 | 0 |
| Requests to another site | 0 | 0 |

axe cannot judge the contrast of a text over a drawn background. Those were measured on
pictures of 10 pages in both themes: 130 texts, none under the limit.

Of the links that leave the site, GitHub refused to answer for about a dozen after many requests.
The files they name were looked up in the repository instead. Two others point to files that are
in the repository and not yet on its public branch.

## Read, and not followed

Tools for search engines give advice for every kind of site. These do not fit this one:

- **Longer pages, a share of keywords, a reading score, 134 to 167 words in each passage.** A rule
  page answers one question in 500 words, and stops.
- **An address and a telephone number, reviews, a company in the structured data.** There is no
  company. The author is a person, and the data says only what the page shows.
- **A structured FAQ.** Google has stopped showing them.
- **Refusing the robots that train models.** The site lets everybody read, on purpose.
- **Links that open a new tab.** The reader decides.
- **Unused JavaScript, 53 kB, and 14 kB for old browsers.** It is React and Next: an empty page has it
  too. What the site adds is held to 30 kB by `pnpm budgets`.
- **The style sheet blocks the first paint.** Without it the page would show unstyled first. The first
  paint is inside the budget.
- **Captions for the recording.** It has no sound. Its text is under it.
- **Styles in attributes are allowed by the policy.** The pieces of a query are placed with them.
  They cannot run a script.

## Only a live address can show

- Search Console and Bing Webmaster Tools: what is indexed, and the sitemap as they read it.
- The speed that real visitors get.
- The structured data in Google's own test, and the sharing pictures on each network.
- The headers as the host sends them.
- A real screen reader, and Safari on a phone.

# Write for the blog

Anybody can propose an article, by pull request. It appears on `pengesa.dev/blog` under your
name, on a day that you choose.

## What fits

- It is about the security of applications, or about pengesa.
- It is useful to somebody who does not use pengesa.
- It is your own work. The code in it runs, and you ran it.
- Each figure has its source beside it: a file, a measurement that others can repeat, a paper.
- It says what did not work, too.

## What does not

- Adverts, affiliate links, tracking of any kind.
- A vulnerability that is not fixed yet. Report it to the people concerned first.
- An attack on a site or an account that is not yours.
- A subject in which you or your employer has an interest, without saying so. Say it in the
  field `interest`: that is all it takes.

An agent may help you to write. You answer for every line.

Not sure about a subject? [Propose it](https://github.com/ds-kimi/pengesa/issues/new?template=blog-post.yml)
before you write.

## From nothing to a pull request

You need Node 22.18 or later, and pnpm.

```sh
git clone https://github.com/ds-kimi/pengesa.git
cd pengesa/website
pnpm install
pnpm post new "How I found it"
pnpm dev
```

`post new` makes the folder `content/blog/how-i-found-it`, with an example to write over, the
first free day and a look that the articles around it do not have. Your page is at
<http://localhost:3000/blog/how-i-found-it>.

1. Add yourself in `content/authors/<your GitHub name>.json`, and put the same name in `author`:

   ```json
   {
     "name": "Ada Example",
     "github": "ada-example",
     "about": "Keeps the servers of a small shop running."
   }
   ```

2. Write in `index.mdx`. Replace each `TODO` in the first lines.
3. Remove the line `draft: true`. Then:

   ```sh
   pnpm post check
   ```

   It says what to correct, with the file and the line.
4. Open the pull request with
   [the list for articles](https://github.com/ds-kimi/pengesa/compare?template=blog-post.md).

## The first lines

| Field | What it is |
|---|---|
| `title` | 10 to 70 characters: a longer one is cut in the results of a search |
| `description` | What the reader will know, in 50 to 160 characters |
| `date` | The day it goes live, as `2027-01-12` |
| `updated` | The day of a later correction. Leave it out at first |
| `author` | Your GitHub name |
| `tags` | One to four: `[sql-injection, node]` |
| `kit` | The look: `weave`, `trace`, `case`, `blueprint`, `ledger` or `gate` |
| `cover` | What the picture at the top shows, for a person who cannot see it. The kit draws it from the words of your title, the longest one in red |
| `interest` | Your interest in the subject, if you have one |
| `draft` | `true` while you write |

Each field is on one line.

## The day

- An article goes live at 09:00 in Paris on its day. There is one a day at most.
- `pnpm post dates` shows the coming days, and who has them. It asks GitHub for the open pull
  requests, without an account. Do `git pull` first.
- When two pull requests want the same day, the one opened first keeps it.
- **This repository is public. Whoever looks can read an article here before its day.**

## The text

Markdown, with headings from `##`. Links to the site start with `/`, as in `/docs/limits`.
Images are PNG or WebP files in your folder, at most 300 kB: `![what it shows](./name.png)`.

### Blocks

They need no import. `pnpm dev` shows them all at <http://localhost:3000/blog/_blocks>, and in the
six looks at <http://localhost:3000/design/kits>. Copy from `content/blog/_blocks/index.mdx`.

| Block | For |
|---|---|
| `<Summary>` | What to keep if one reads nothing else |
| `<Note title>` | What can be skipped |
| `<Callout kind title>` | What cannot: `note`, `caution` or `limit` |
| `<Steps>`, `<Timeline>` | Around a numbered list, or a list whose items start with a date in bold |
| `<Compare>` with `<Side title>` | Two or three things side by side |
| `<Change about>` with `<Side title>` | One thing before and after, in the same place |
| `<Tabs about>` with `<Tab title>` | The same thing for several cases |
| `<Figure caption points>` | A picture. Each point has `x`, `y` (from 0 to 100) and `text`, six at most |
| `<Chart file="./name.json">` | Numbers from a file of your folder, with their source |
| `<Slider label min max start results>` | A number to move, and results: `base + each × number` |
| `<Term means>` | A word with its meaning one click away |
| `<Quiz question>` with `<Option why right>` | One question. Each answer says why |
| `<Checklist title>` with `<Task>` | Boxes to tick |
| `<Quote by>` | The words of somebody, and where they are from |
| `<LiveCheck value way dialect>` | The check of the home page, on your value |

A line `---` is a divider. A block of code whose first line is `// app/users.js` takes that name.
With ` ```console `, lines that start with `$ ` are commands, and only they are copied.

Use what the subject needs: two or three blocks, not all of them.

**A figure that the reader can act on** says more than a picture. It is a React component in
your folder, as `scene.tsx` in the example:

- It is finished and readable before any script runs.
- It has a `description` that says what one learns from it. This is what a feed reader, an agent
  or a blind person gets.
- It works with the keyboard and on a phone. Nothing moves for who asked for less motion.
- After a new `import`, start `pnpm dev` again.

An article is code that runs in the browser of others, so little is allowed. In the text, braces
hold data and no code, and imports come from your folder. In a figure, imports come from React,
your folder and the components of this site. No network, no storage, no frame, no script, no
address of another site. `pnpm post check` refuses the rest, and a person reads every figure
before it is merged.

## When the code changes later

An article says what was true on its day, and is not rewritten when the code changes. When a
statement in it is no longer true, it gets a `<Note>` at the top with the day and what changed, and
the field `updated`.

## What happens then

Kimi Kuc reads it, may ask for changes, may correct the language or move the day, and decides. The
text is published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): others may
reuse it when they name you. The code in it is under Apache-2.0, like the rest of this repository.

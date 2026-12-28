# app/looks — candidate looks and their checks

*Static pages of candidate looks for the site, a script that takes their screenshots and checks them, and the stylesheet of the chosen one. As of release 7.*

The pages here are not the app: no chat, no database, no script that calls anything. One file is used by the app: `grand/grand.css`, which `src/readers.ts` imports as text and serves as it is. See [design/look.md](../../design/look.md) and [app/README.md](../README.md).

## Layout

| Path | What it holds |
|---|---|
| `package.json`, `package-lock.json` | this folder's own small package: Playwright only, pinned; `node_modules/` is git-ignored |
| `shoot.mjs` | screenshots and checks of one candidate |
| `shared/expected.json` | every page's words, copied by id from [conversation.md](../../design/conversation.md) and `look.md`, plus made-up sample lines, so the candidates carry the same words |
| `shared/*.svg` | made-up placeholder photos drawn in code; the soup has none, on purpose |
| `livre/`, `fiche/`, `magazine/` | the first round, not chosen |
| `clair/`, `vitrine/`, `grand/` | the second round; `grand` was chosen |

Each candidate of the first round holds `home.html`, `recette.html`, `gratin.html`, `elle.html`, `elle-liste.html` and `vide.html`, with one stylesheet. `grand/` holds more pages (the code screen, photos) and a `shots.mjs` of its own.

## Commands

From the repository's top.

| Command | What it does |
|---|---|
| `npm install --prefix app/looks` | once |
| `node app/looks/shoot.mjs livre` | opens each page of `expected.json` for that candidate, saves `design/look/<name>-<page>.png` and prints one JSON report. Exit 0: every check passed; 1: a check failed; 2: a setup error |
| `--scale css` | one image pixel per CSS px, about 250 KB each instead of about 2 MB |
| `--browser webkit` | needs a system Playwright ships WebKit for, after `npx --prefix app/looks playwright install webkit` |
| `--root <dir>`, `--out <dir>` | other folders for the pages and the screenshots |

By default the script drives the installed Google Chrome through Playwright's `chrome` channel, and the report names the browser it ran. The device is Playwright's phone descriptor (scale 3, touch), with a viewport of 393 × 852 CSS px, French locale, light colours. A desktop browser at a phone's size is not a test on a phone.

Screenshots of some of them are in [design/look/](../../design/look/) and in `grand/shots/`.

## The checks

- Every required line of `expected.json` is present, character for character (white space collapsed, CSS `text-transform` set aside), read as a screen reader reads it.
- No visible text under 16 px; a warning between 16 and 18 px.
- Every button at least 48 px tall; each word marked `tap` sits on a button or a link.
- The four recipes on the home, each a link; none on the empty home.
- Nothing listed under « never »: no « Étapes » on the gratin's page, no « Brouillon » or « À compléter » on public pages.
- One place to type in her section, none on public pages.
- No sideways scroll, nothing wider than the screen, a viewport that never forbids zooming.
- Every image and font loaded.

## Versions and licences

| Package | Version | Licence |
|---|---|---|
| `playwright`, with `playwright-core` | 1.66.1, pinned | Apache-2.0 |

The SVGs are drawn here; nothing is downloaded. The handwriting in one of them uses a system cursive font, named and not embedded, so it may differ between computers.

# The product

What the app is, the principles it holds to, every feature with its files, and what was left out on purpose. As of release 7.

See also [conversation.md](conversation.md), [look.md](look.md), [architecture.md](architecture.md). Paths below are in [`app/`](../app/).

## What it is

A recipe website whose only editor is a chat with an AI agent. There is one cook. She writes to the agent in French, from a phone, by dictating or typing, and she sends photos of dishes or of recipes written on paper. The agent writes the recipes. She reads each one and decides whether it goes on the site. Readers open the site with no account.

It is one Cloudflare Worker with a database (D1), a file bucket (R2) and a Durable Object that runs the model calls. Pages for readers are drawn by the server and never call the model. The agent is the Claude API called by a hand-written tool loop.

| Who | What they can do |
|---|---|
| The cook | Chat, send photos, publish, withdraw, restore, choose a look, search her recipes and messages. She enters with a sign-in with a six-digit code. |
| Readers | Read published recipes, search them, print, follow a recipe while cooking, say they cooked it. No login. |
| The owner (builds and runs it) | Approves changes to the code, is told of failures, can read what she writes. |

The site asks search engines not to index it. It is in French.

## Principles

| Principle | What it means in the code |
|---|---|
| **The chat is the only editor** | No recipe form, no field, no settings screen. Every change to a recipe is a message. |
| **The agent proposes, the cook decides** | Publishing is never a tool. Publish, withdraw, restore and keeping a look happen only by her tap on a card (`src/her.ts`). |
| **Nothing is lost** | Every change to a recipe is a new version. Database triggers refuse `DELETE` on the tables that hold her words and recipes. A message is stored before the model reads it. |
| **No form, no software words** | The agent does not say « champ », « valider », « sauvegarder » or « version ». |
| **Never a dead end** | A failed turn shows a fixed sentence and « Réessayer ». A recipe with gaps can be published. « Plus tard » is always an answer. |
| **Her words are not rewritten** | Ingredients, figures, tips and stories stay as she said them. A figure is never invented. |
| **Readers never see half a change** | They see the last published version, whole. A newer draft stays private until « Publier ». |
| **A stranger cannot spend the model budget** | The chat is behind the sign-in, and each UTC day has a spend cap, reserved before each call (`src/cap.ts`). |

## Cards, versions, states

A recipe is `brouillon` (draft), `publiée` or `retirée`. Each save writes a new version and a **card** in the chat that shows the whole recipe.

| Card | Its buttons |
|---|---|
| Recipe | « Publier », « Corriger », then « Voir sur ton site » |
| Withdrawal (`retrait`) | « Retirer » |
| Restore (`remise`) | « Remettre » |

A card is `ouverte` (open), then `faite` (done) or `remplacée` (replaced by a newer one). Its state line reads « Brouillon », « Sur ton site », « Changement à publier », « Ancienne » or « Mise de côté ». A second tap changes nothing and says « C'est déjà fait. ».

The site address of a recipe (its slug) is given at first publication and kept. A withdrawn recipe's address answers 404 with a page of its own.

Files: `src/recipes.ts`, `src/data.ts`, `src/her.ts`, `src/her-page.ts`, `src/page/cuisine.mjs`, `migrations/`.

## Features

### Writing a recipe

From dictated words, a photo of a dish, or one or more photos of a handwritten page. Only a title is required. A recipe holds a category, servings, time, ingredients, steps, a tip, a story and up to five photos. Photos are re-encoded on the phone (longest side 2,048 px) before upload, and the server strips metadata again (`src/jpeg.ts`), so no location travels. « Retirer cette photo » takes a photo off a recipe. A photo of a paper page opens full screen (`src/paper.ts`). How the agent does all this: [conversation.md](conversation.md). Files: `src/prompt.ts`, `src/tools.ts`, `src/turn.ts`.

### « À compléter »

A list of what recipes still lack: a figure to check, ingredients, steps, servings, time, a dish photo, a tip, a story. It is computed from the recipes, not typed by anyone. A touch shows the recipe card with one fixed question, with no model call. « Plus tard » and « ne plus demander » are remembered. At a quiet moment the chat may add one sentence recalling the oldest waiting recipe, once per opening and once per version (`recipes.recall`). A step that states a duration counts the time as not missing.

### Wishes, and the loop with a coding agent

She can ask for the site to look different, or report that something does not work.

1. The five built-in look settings are tried first (below).
2. Otherwise the agent offers a card: « Je le note pour … ? » with « Oui, note-le ». Nothing is recorded as a wish until that yes. A spoken yes counts only right after the card, which the server checks.
3. The page « Mes souhaits » shows each wish and its state. She can say « Je n'en veux plus » and later « Finalement, je le veux ».
4. A runner outside the app claims one wish at a time over an HTTP contract written at the top of `src/wishes.ts`. A coding agent writes a **stylesheet variant**: one file, at most 150 lines, no import, address or script, plus one registry line. The runner checks the diff itself, outside the agent, and runs the test gate.
5. The owner receives six before-and-after pictures through a Telegram bot and approves or refuses. The buttons are single use and die after 48 hours.
6. Once deployed, she sees « Voilà ce que tu avais demandé. » with « Je garde » and « Non merci ». Seven days without an answer counts as no. After she keeps a look, the owner has one button for seven days that puts the old look back.

The loop can change only how pages look: never a recipe, a version, the sign-in, the spend cap or the chat's behaviour. A setting, `WISH_TAP_IS_GO`, would let an approval also count as the go for a deploy; it is absent, so off, and a test holds it absent. At most three wishes are taken a day.

A report that something does not work is noted at once and sent to the owner, with her words cut to 200 characters. When the owner marks it solved, a line appears in her chat.

Files: `src/wishes.ts`, `src/wish-card.ts`, `src/mended.ts`, `src/telegram.ts`, `src/him.ts`, `src/look/`.

### Look settings

Five settings: colour theme (cream, grey, sage, brick), site title (40 characters at most), the photo at the top, text size (three), card layout (row or large photo). The agent proposes one as a card; only « Je garde » changes the site. See [look.md](look.md). Files: `src/look/`, `src/dress.ts`.

### Example recipes

A shelf of example recipes, so that a new site is not empty. They are read-only and are not rows of her recipes. From a card she can take one as her own (« En faire ma recette » makes a draft), hide one (« Enlever cet exemple ») or bring it back. A visitor can switch them off for their own phone, with a cookie. By default they are shown until she has 12 recipes on the site; from 12 a phone must ask for them; from 20 they are gone (`src/examples/draw.ts`). The public copy does not hold their pictures. Files: `src/examples/`.

### « Mes souvenirs »

What she keeps of a dish for herself: a person, a day, a place. She tells it to her agent, which keeps her words as they are; if it is not clear for whom, it keeps them for her and asks one question. The page is under « Menu », grouped by dish. She can take a memory out and put it back; nothing is deleted. No page a visitor can open holds it. If she asks, the site copies one into the recipe, and « Publier » stays her touch. When a recipe or a card holds the words of a memory, she is told before they go on her site. It covers her words, not the same memory told in other words. Files: `src/memories.ts`, `src/memory-tool.ts`, `src/memory-held.ts`, `src/memories-page.ts`.

### « Menu »

At the top left of every page of hers. It opens a panel; if the script fails it leads to a page with the same rows. Rows: « À compléter » (first, with its count), her chat, « Voir mon site », « Tari Studio », « Mes souhaits », « Mes souvenirs », « Quoi de neuf ? », « Mes vidéos » (only when there is a film), « Comment marche mon agent ? ». Files: `src/menu.ts`, `src/page/menu.mjs`.

### Films

A page of short how-to films, newest first. The list is in the code and, so that a film needs no release, also in the bucket (`videos/liste.json`, at most 64,000 bytes). Films are MP4 (H.264, AAC), upright, at most 2 minutes and 25 MB, served in byte ranges. Nothing plays by itself. Each has its words written out under « Lire ce que dit la vidéo ». With no film there is no row and no page. Files: `src/videos.ts`, `src/videos-list.ts`, `src/videos-page.ts`, `scripts/video-check.mjs`.

### « Quoi de neuf ? »

At most ten lines saying what is new, better or repaired, in her words. A deploy to the live site is refused if a release adds no line, unless it is marked as having nothing for her. Files: `src/news.ts`, `src/news-page.ts`, `scripts/deploy.sh`.

### « Comment marche mon agent ? »

One page that explains to her what an agent is, what tools hers has, that she decides, who sees what, and ideas of things to ask. Its tool list is keyed by the real tool names. A test goes red when the prompt, the tool descriptions, the model or the context size change, so that the page is read again. It also says where things are stored and that the builder can read her messages and see her photos. Files: `src/agent-words.ts`, `src/agent-page.ts`.

### Search

Hers looks in her recipes and in her messages: `POST /cuisine/api/search`, 2 to 200 characters, 8 words at most, 30 results, accents ignored. There is no index; the Worker folds the text itself. Her search words travel in the body only and are not stored. Readers have a second, simpler search on the home, shown from four recipes; it runs in the browser, sends nothing and suggests close words on a typo. Files: `src/search.ts`, `src/home-find.ts`, `src/page/find.mjs`.

### The cooking page

A published recipe page lets a reader tick ingredients and mark the current step. This is kept in the browser tab for six hours and never sent. « Garder l'écran allumé » holds the screen on, and lets go after an hour without a touch. Signed in, the cook also gets « Corriger cette recette » and « Poser une question », which open her chat on that recipe. Files: `src/page/stove.mjs`, `src/page/awake.mjs`, `src/awake.ts`, `src/readers.ts`.

### « Je l'ai faite »

A reader can say they cooked a dish, two dishes a day at most. It counts once per dish per day, six dishes a day for the whole site. The reader is not asked who they are; a print that nobody can read back is kept until the next night, to hold that limit. She gets at most one line per Paris day in her chat, and it says « on me dit que quelqu'un a fait ta recette ». The variable `COOKED` set to `"non"` turns it off. Files: `src/cooked.ts`, `src/cooked-line.ts`.

### Printing

A recipe prints on A4: title, one photo, servings and time, ingredients, steps, tip, story (`src/site-print.css`).

### Photo help

« Tari Studio » copies a ready-made French request that she can paste into an outside image tool to improve a dish photo. The app sends, reads and stores nothing there. Two sample pictures show before and after. Files: `src/studio.ts`, `src/page/photo.mjs`.

### Small things

Link previews for shared recipes (`src/link-preview.ts`), an icon for the home screen (`src/install.ts`), a legal line (`src/legal.ts`), a page for a lost address (`src/lost.ts`). To send a recipe, the reader uses « Partager » at the bottom of its page.

### The demo copy

On the test copy only, two settings together turn on a demo: a « Démo » name, a band, credits and hints, added to the finished page. Without them the output is byte for byte the normal one (`test/demo.test.ts`). The live site is never a demo. Files: `src/demo/`.

## What is stored, and what she is told

The app stores her messages, photos, memories, recipes and every version, her taps, wishes, and errors. A nightly job writes an export of the tables and recipes to the bucket (`src/export.ts`), and the owner keeps a private copy. The page about her agent says that her data is stored with Cloudflare, that messages and photos are sent to Claude (Anthropic) to be answered, and that the builder can read them. The owner is alerted to failures with fixed texts that carry nothing of hers; a report of a problem carries her words, cut short, unless they hold one of her memories.

## Left out on purpose

| Left out | Why, or what stands instead |
|---|---|
| Forms and a settings screen | The chat is the editor. |
| A publish tool for the agent | A tap is the only way to the site. |
| Accounts or login for readers | Reading needs nothing. |
| Ratings, comments, a chat for readers | Readers read; « Je l'ai faite » is the one signal, and does not say who. |
| A « new chat » button | One conversation; the last 30 messages are what the agent sees. |
| Sending recipes by itself | The page has « Partager ». |
| Advice on illness, diet or medicine | The agent says it is a question for a doctor and answers the cooking part. |
| Sources, links, prices, shops | The agent never names them. |
| A search tool for the agent over old messages | Not built. Search is hers, on screen. |
| Streaming the reply word by word | Not built; waiting lines are shown. |
| Reading aloud, scaling servings, timers | Not built. |
| Dark mode | One light look ([look.md](look.md)). |
| « Menu » for readers | Their pages hold the recipes and little else. |

Looks were opened in stages: first five fixed settings, then stylesheet variants through the wish loop. Free-form design by the agent in chat was not given.

## What must never happen

- Something she said or sent is lost.
- A reader sees half a change.
- A change of look breaks the chat.
- She is left with no answer and no way to try again.
- A stranger spends the model budget.

# The look

The visual design: what was compared, what was chosen and why, the rules every look keeps, and how a look is changed safely by asking. As of release 7.

See also [product.md](product.md), [conversation.md](conversation.md). The code is in [`app/`](../app/).

## 1. The candidates

Looks were compared as built pages, not descriptions: static HTML in [`app/looks/`](../app/looks/), drawn with the same made-up recipes (Blanquette de veau, Clafoutis aux cerises, Soupe de potiron, Gratin dauphinois) and photographed. Screenshots are in [`design/look/`](look/), named `<candidate>-<screen>.png`, for six screens: `home`, `recette`, `elle`, `elle-liste`, `gratin`, `vide`.

### Round 1, not chosen

| Candidate | Idea | Its risk |
|---|---|---|
| « Le livre » ([home](look/livre-home.png)) | A printed cookbook, serif | Small and precious |
| « La fiche » ([home](look/fiche-home.png)) | Index cards with coloured tabs | Looks like a tool |
| « Le magazine » ([home](look/magazine-home.png)) | A food magazine, photo first, serif | Weak without good photos |

A handwritten-notebook style was rejected before being drawn: hard to read, and it imitates a handwriting that is not hers.

### Round 2, modern and plain

| Candidate | Idea | Its risk |
|---|---|---|
| « Clair » ([home](look/clair-home.png)) | Calm tiles, 19 px type | Cold |
| « Vitrine » ([home](look/vitrine-home.png)) | A photo feed, one tomato red `#c8372d` on the strong buttons (5.2 to 1). A pale clay was tried and rejected at 3.1 to 1 | Leans on good photos |
| **« Grand »** ([home](look/grand-home.png)) | Large type, grouped lists as in a phone's settings | Looks like settings |

The page builder `app/looks/shoot.mjs` checked each candidate the same way: the fixed words present character for character, nothing under 16 px, buttons at least 48 px, no heading over an empty part, one input, no sideways scroll, zoom not forbidden.

## 2. « Grand », and why

It was chosen. In design terms:

| Reason | How it shows |
|---|---|
| Legibility first | A type scale of 18, 21, 24 and 34 px in the first version; near-black ink `#17181a`, muted text `#45484e` at 9.2 to 1 |
| Familiar structure | Grouped white lists, hairlines `#d4d5d8` on ground `#f0f0ee`: nothing new to learn |
| Clear action | Links in one blue `#1d4ed8`; her own messages on near-black `#1b1c1f`; buttons 56 px |
| Holds without photos | A list of names still looks complete |

It was later taken **one step smaller** (`src/site-wide.css`): 19 px to read, 17 px secondary, 18 px on bars and buttons, headings 22 and 30 px. Nothing under 17 px, nothing touched under 48 px.

### What the choice ruled in

The candidates were compared on the same three moments, because a look that suits one page may fail another: finding a recipe (the home, full and empty), cooking from it (a short recipe and a long one, `gratin`), and writing it (the chat and its card, `elle`, and the same with the list of what is missing, `elle-liste`). A candidate had to hold all of them with the same tokens, at the largest text, with and without photos.

The five settings of section 14 were drawn on the chosen base, so each theme and size is a change of values on one structure, not a second design. One rule follows: a new idea that needs its own structure is code, with tests and the owner's approval, not a setting.

## 3. The layers

| Layer | Files | What it dresses |
|---|---|---|
| Her pages and the sign-in | `src/page/cuisine.css`, the `comptoir*` sheets | Chat, cards, lists. Its own sheet, so a change to the site's look cannot break the chat |
| Readers' pages: base | `src/look/`, `src/site-wide.css` | The « Grand » base and the three widths |
| The notebook dress | `src/site-carnet.css` | A serif (`Georgia`, as `--book`), grounds of its own, no white groups, categories in plain words; from a designer's stylesheet |
| The living dress | `src/living.ts`, `src/living.css`, `src/page/living.mjs` | The home and recipe pages described in section 4 |
| Her settings | `src/dress.ts` | Theme, title, cover, text size, card layout |
| A variant | `src/look/variants/`, last in the page | A wish's stylesheet. It must select with `body:is(#v, …)` to win over what is under it |
| Print | `src/site-print.css` | Paper |

System fonts and `Georgia` only: nothing is fetched.

## 4. The living dress

A later, warmer layer on the home: plates that a finger turns, category headings as coloured tiles and blocks, and each recipe page under its own colour. The named colours are yellow `#f5c653`, orange `#e27d4a`, red `#b5331f`, pink `#f0aaa0` and plum `#74203f`, each with a text colour at 4.5 to 1 or more (`test/living.test.ts`).

- The setting `SITE_HOME` chooses it (`"vivante"`); `"classique"` is the way back.
- If it fails to draw, the classic page is served, and one event an hour records it.
- Its styles and script weigh 32 KB at most together as served. No library.

Her pages wear the same dress: cream ground, black serif headings, one lit button, coloured cards. It is one constant (`CHAT_LIVING`, `src/wearable.ts`); set to false, the previous pages come back byte for byte (`test/comptoir.test.ts`).

## 5. Type and text sizes

| Rule | Value |
|---|---|
| Base factor on all type | 0.95 (`TYPE_BASE`, `src/dress.ts`) |
| Sizes she can choose | normal ×1, grand ×1.15, très grand ×1.3; as served 0.95, 1.09, 1.24 |
| What scales | Font sizes and line heights only (`scaled()` rewrites them). Touch targets never shrink |
| Title | Follows the size. Over 20 characters it is set smaller and wraps; it is never cut. 40 characters at most |
| Floor | In her pages no type under 17 px (`test/comptoir.test.ts`) |

Figures and their units are tied so that a line does not break between them (`src/tie.ts`).

## 6. Colour

| Theme | Ground | Accent | Her bubble |
|---|---|---|---|
| cream (as built) | `#f5efe2` | `#8a4b08` | `#e9e1d0` |
| grey | `#f0f0ee` | `#1d4ed8` | `#e4e4e0` |
| sage | `#e9efe6` | `#1f6b3d` | `#dbe4d6` |
| brick | `#f3e9e4` | `#9b2c1f` | `#ebdfd9` |

The notebook dress uses slightly lighter grounds of its own. `test-node/dress.test.ts` holds the accent at 4.5 to 1 or more on white and on the ground, and ink and muted text at 7 to 1 or more.

**Light only.** There is no dark mode; the sheets declare `color-scheme: light`. Colours are named tokens.

## 7. The screens

### The sign-in

A sign-in with a six-digit code, on a page that reads like a phone's own code screen: centred, grey ground, large keys drawn by the page, no text field, no keyboard, no « Valider » button. A wrong code gives a line of text, never red alone, and a short shake that reduced motion removes.

### The chat

| Part | How it is drawn |
|---|---|
| Bar | « Menu » at the top left, the name « Tari Agent », « À compléter » when something waits |
| Thread | One, endless. Her messages at the right on a dark or tinted ground, the agent's at the left. A card sits under the reply that made it |
| Card | A white sheet with the whole recipe, then « Publier » (the one strong button) and « Corriger » (plain) |
| Box | The field alone on its row, 21 px text, growing to four lines; under it « Photo », the microphone and the arrow |
| Photo tray | Inside the box, only when a photo is chosen: tiles with a turning ring while they upload. A message never leaves before its photos arrive |
| Line above the box | One at a time: offline, refused, too many photos, a photo that cannot be read |

While the microphone listens it fills dark and shows a stop square, and no keyboard opens, so the thread stays whole above the box. The thread is padded by the box's real height, tray included, so the last message is never hidden.

### The readers' home and recipe page

The home lists recipes by category, each a row with its photo or drawing, title and facts; on wider screens each row becomes a tile. A recipe page shows title, facts, photos, ingredients, steps, tip and story, with « Partager » at the bottom.

### Several photos

One photo at a time, swiped, each stopping in place. Dots on the lower edge (6 px), white with a dark hair so they read on pale and dark pictures. No arrows, thumbnails or auto-play. The frame takes its height from the first photo, within bounds, so the page does not jump. A photo of a written page is shown whole, never cropped through its words, and opens full screen.

### The photos a page loads

A photo is stored re-encoded, 2,048 px on its longest side. A recipe page offers the browser a 1,200 px and the 2,048 px file and lets it choose by width, and a smaller 720 px file stands behind the first photo while the larger one arrives, so the frame is never blank. On the home a row uses the small file. Width and height are set on every image, so nothing jumps when it lands.

### What the screens never have

| Not there | Why |
|---|---|
| A « Valider » or « Envoyer » form button, a settings screen | The chat is the editor |
| A spinner over the whole page | The waiting line sits where the reply will come |
| A counter, a badge for praise, a pop-up that opens by itself | Nothing competes with the recipe |
| An error shown in colour alone | Every state has words |

A recipe with no photo and no drawing shows a letter; a recipe with few facts shows few lines, never an empty heading or a « ? ».

## 8. Space and touch

| Thing | Size |
|---|---|
| Any button | 48 px tall at least |
| The microphone, round | 64 px |
| The send arrow | 56 px |
| A chosen photo's tile; its « × » | 60 px; 44 px of touch |

- **Every touch is seen at once**: the ground under the finger darkens and stays until the new page or the answer arrives (`src/touch.css`).
- **One scroll a page.** Nothing appears only under a pointer.
- **Every action is a visible word.** Three signs stand alone, each with a spoken label: the send arrow, the « × » and the microphone.
- The box is one field, and under it « Photo » at the left, the microphone and the arrow. The microphone is not drawn where it would not work.
- While a reply is awaited, a small bubble with three dots sits under her message. The thread then lands on the first line of the reply.
- Motion stops when the device asks for reduced motion.

## 9. One site, three widths

The same site, laid out for the width it is given; never a second design. Rules for wider screens sit inside width conditions, so the phone layout is untouched by them.

| | Under 700 px | 700 to 1,099 px | 1,100 px and more |
|---|---|---|---|
| Chat | one column | one column, 720 px at most, centred | the same |
| Home | one column | two columns | three, 1,200 px at most |
| Recipe | one column | one column, 720 px, centred | two: photos and ingredients at the left, steps, tip and story at the right |

A wide screen gives room, never smaller print. A wide recipe page has one scroll; the left half stays in place only when it fits the window. With a real keyboard, Return sends and Shift with Return makes a new line; on a touch keyboard Return makes a new line. The focus ring is 2 px of ink, 2 px away, and everything is reachable with Tab.

## 10. Drawings for recipes without a photo

On the home, a recipe with no picture shows a drawing where a letter stood (`src/drawing.ts`).

- 14 drawings: tart, savoury tart, cake, pancakes, clafoutis, cream, biscuits, jam, gratin, salad, pasta, soup, drinks, casserole. WebP, 12 KB each at most, no metadata (`test-node/drawing.test.ts`).
- Chosen from the **published** title and category each time; nothing is stored. The same title always gives the same drawing.
- **A plain drawing beats a wrong one.** Every dish word must be known to the list, else the letter stays. The casserole is used only for main dishes and sides with no excluded word.
- A missing file keeps the letter. Her own photo always takes the drawing's place; she cannot pick a drawing.
- The public copy may hold stand-in pictures instead of the site's artwork.

## 11. Size budgets

Pages are meant to be light on a phone connection. Tests hold these:

| Asset | Limit, as served |
|---|---|
| Living dress: styles and script together | 32 KB |
| Her dressed sheets | 20 KB |
| Examples stylesheet | 2 KB |
| Photo-help sample pictures | 40 KB |
| One drawing | 12 KB |
| A film's still picture | 100 KB |

Versioned sheets carry a hash in their name and are cached for good.

## 12. Seen on built pages, and fixed

Looking at pictures of the real pages found what the design did not.

| Seen | Fix |
|---|---|
| On a wide home, one white band per category was mostly empty when it held one or two recipes | Each recipe is its own tile |
| On a wide recipe page, a full-width photo pushed the ingredients out of sight, so the left column never held | Title and facts first, then photos in a lower frame, then ingredients |
| The left column with its own scroll was a second thing to scroll | One scroll for the page |
| A highlight ring around the microphone in the welcome picture crossed its neighbours | The ring became the button's own outline |

The method: each change is photographed at phone, tablet and computer widths and looked at before it ships. Where nothing on the phone is meant to move, the phone pictures are compared with the previous ones. A browser test also holds that the home is the same page for a reader and for the signed-in cook, with « Menu » added and nothing else changed (`e2e/same-home.spec.ts`).

## 13. Rules no look may break

| Rule | On the screen |
|---|---|
| One text box | The box and « Photo »; nothing else to type into in her chat. The sign-in has no field: keys drawn by the page |
| The box stays above the keyboard | The last message is never under it |
| Text stays readable | The floor holds at every width and size |
| Pinch zoom stays on | The page never forbids it |
| Contrast | 4.5 to 1 at least, text over a photo included |
| Thumb reach | Buttons 48 px tall at least |
| Safe areas | Nothing under a notch or the home bar |
| The photo is the hero | A recipe with a photo opens on it; a photo of a written page is shown whole |
| Empty looks finished | A site with no recipe, or a recipe with no photo, does not look broken |
| One site | Her pages share the look of the readers' pages, from a sheet of their own |
| Readers see the recipes only | No chat, no draft, no empty heading, no version |

## 14. Changing a look by asking

The risk is that a change asked in chat breaks the site, or the chat itself. It is contained in three steps.

| Step | What can change | What protects the site |
|---|---|---|
| **A setting** | Theme, title, cover, text size, card layout | Settings change tokens, never structure. `propose_look` only draws a card; **only « Je garde » changes the site**. « Pour revenir en arrière, dis-le-moi. » |
| **A wish** | A stylesheet variant | CSS only, one file of 150 lines at most, no import, address or script; one registry line. The diff is checked outside the agent that wrote it, then the test gate runs, the owner approves pictures, and she keeps or declines it |
| **Code** | Anything else | The ordinary path: tests, the gate, the deploy script |

A look kept from a wish can be put back by the owner with one button for seven days. Test-only variants never reach the live site. Her chat does not load variants, so no wish can break it.

Checks that hold this: `test-node/dress.test.ts`, `test-node/wish-site.test.ts`, `test-node/print.test.ts`, and browser tests including `e2e/size.spec.ts` and `e2e/print.spec.ts`. The browser tests run in Chromium; a CSS change is also looked at in WebKit by a separate check, since Apple's phones draw with it.

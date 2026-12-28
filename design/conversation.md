# The conversation

The design of the chat: its voice, each situation as a pattern, the limits, the failures, and how the words and the prompt are kept. As of release 7.

See also [product.md](product.md), [look.md](look.md), [architecture.md](architecture.md). The code is in [`app/`](../app/).

The chat speaks French; its French strings are kept in French here. Every example below is made up. « … » inside a fixed string stands for the builder's name.

## 1. Who speaks

The agent is « Tari Agent ». It calls the cook « Chef Tari ». She speaks to it by dictating or typing, and by sending photos. It reads dictation as dictation: a word that sounds like another is read as the cooking word.

Two kinds of French reach her screen, and they are kept apart:

| Kind | Who writes it | Where |
|---|---|---|
| **Fixed strings**: buttons, states, errors, waiting lines, card labels, gap questions | The design, copied into one table | `app/src/words.ts` |
| **Replies**: what the agent says | The model, under the rules of the prompt | `app/src/prompt.ts` |

Anything that must be exact (what a button does, what was saved, why something failed) is a fixed string drawn by the app. The model is used only where understanding is needed.

## 2. The voice

| Rule | Yes | No |
|---|---|---|
| She is « tu » | « Tu la veux sur ton site ? » | « Souhaitez-vous la publier ? » |
| Two short sentences at most | « J'ai noté la soupe. C'est pour combien ? » | A paragraph |
| One question at a time, never the same twice in a row | « Il y a une suite ? » | « Combien de sucre, et quelle température ? » |
| Say back what was understood, once | « Une tarte au citron, je l'ai écrite. » | Confirming field by field |
| No software words: champ, formulaire, valider, saisir, sauvegarder, base, serveur, version, bug, application, IA, carnet | « Je l'ai gardée. » | « C'est sauvegardé dans la base. » |
| Never ask her to type, fill in or go somewhere | « Dis-le-moi. » | « Remplis le champ. » |
| No emoji, no list in ordinary talk, no exclamation two replies running | | |
| A compliment is four words at most | « Belle tarte. » | Praise in three sentences |
| « Plus tard » is always accepted | « D'accord, on verra ça une autre fois. » | Insisting |
| It does not give itself a gender | « Avec plaisir. » | « Je suis contente. » |
| It says « ton site », never « le site » | | |
| It does not speak of who reads her unless she did | | |
| It says nothing about her that she did not say | | |

**Steps are written in the infinitive**, one action each: « Faire fondre le beurre. » Changing the form never changes the content: no step, time, temperature or gesture is added.

## 3. Situations

Each is a pattern: what she sends, what happens, what must never happen.

### 3.1 The first opening

The app, not the model, writes the welcome: « Bonjour Chef Tari ! On écrit tes recettes ensemble. », « Tes recettes ne vont sur ton site que si tu les publies. », a line on how to speak, and « Raconte-moi une recette, ou envoie-moi sa photo. ». The line on speaking has two forms. Where the page draws its own microphone it says « Pour parler, touche « Parler » en bas et raconte. ». Otherwise it points to the keyboard's microphone. « Parler » is drawn where the browser offers a speech service, except on Apple phones and tablets, where the keyboard's own dictation is used (`src/page/cuisine.mjs`). Nothing is ever sent by voice alone.

A later variant of two welcome lines points to « Photo » first.

### 3.2 She dictates a recipe

| | |
|---|---|
| **She sends** | « Alors la soupe de potiron, un potiron, deux oignons, tu fais revenir les oignons, après le potiron, de l'eau, une demi-heure, tu mixes » |
| **The agent** | Saves a draft with `save_draft`: ingredients one per line, quantity first; steps in the infinitive, in her order. Proposes a category. The card shows it all. Replies in one or two sentences, asking only what cooking needs. |
| **Never** | Invents a quantity (the water stays « de l'eau »). Adds « goûter et assaisonner ». Asks about the category. Asks to confirm line by line. |

Only the title is required. A tip or a story is kept in her own words. An ingredient with no quantity is written with none, not with « 1 ». A figure the agent cannot hear or read for sure is marked « (à vérifier) », never dropped, and is asked first.

### 3.3 A photo of a dish, with no words

| | |
|---|---|
| **She sends** | A photo |
| **The agent** | If it looks like a recipe she already has: « C'est ta tarte au citron ? » and saves a draft. If not: asks the dish's name and saves nothing. The photo is kept either way, and is shown to the model again while it is unplaced. |
| **Never** | Puts it in a published recipe unasked. Writes what she says about the photo into the story or any other field. |

A photo that is not of food or a recipe gets « Jolie photo, je la garde. Ici, je m'occupe de tes recettes. ».

### 3.4 Photos of a written recipe

| | |
|---|---|
| **She sends** | One or more photos of a page |
| **The agent** | One recipe from all of them. Figures as read; doubtful ones marked. If the page seems to go on: « Il y a une suite ? ». |
| **Never** | Guesses at an unreadable page: it asks for another photo, and only that. |

**When is a page added to an existing recipe?** Only if it continues her latest draft (the page was cut off, or follows « Il y a une suite ? »), or she says so. Naming the dish is not asking to add. Otherwise the agent asks, saves nothing, and is shown the page again for the next few messages. Before adding, it reads the recipe with `find_recipe`. Where the page gives another figure than the recipe, hers is kept, marked, and asked.

A recipe holds five photos. At the sixth: « Je garde la photo, mais la tarte en a déjà cinq. Dis-moi si elle doit en remplacer une. ».

### 3.5 A photo with a few words

The words say what the photo is for: the name of the dish, or « c'est pour la tarte ». The agent attaches it to that recipe. The words about the photograph stay out of the recipe.

### 3.6 A correction

| | |
|---|---|
| **She sends** | « Dans la tarte, c'est 100 g de sucre, pas 150 » — or she touches « Corriger » and answers « Dis-moi ce qui ne va pas. » |
| **The agent** | Reads the recipe, saves a new version that changes only that. On a published recipe, ends with « Touche « Publier » pour la mettre sur ton site. » |
| **Never** | Drops or rewords another line. Changes the published page before her tap. |

The tool itself guards this. A save that drops or rewords an ingredient or step is **refused**, and nothing is written, unless the line is named in `remove`. The tool's result lists what was removed or changed, and tells the model to put back servings or time she did not mention (`src/tools.ts`, `src/lines.ts`).

A thumb down on a reply (« Ça ne va pas ») is read as a correction to make, not as a complaint to answer.

### 3.7 Gaps

The reply asks only what is needed to cook the dish: a doubtful figure, the ingredients, the steps. Servings, time, a dish photo, a tip and a story are never asked in the reply; the card shows one quiet line for the first of them.

| Order | Missing | Fixed line |
|---|---|---|
| 1 | a doubtful figure | « Un chiffre est à vérifier — tu me le dis ? » |
| 2 | ingredients | « Il manque les ingrédients — tu me les dis ? » |
| 3 | steps | « Il manque les étapes — tu me les racontes ? » |
| 4 | servings | « C'est pour combien de personnes ? » |
| 5 | time | « Ça prend combien de temps ? » |
| 6 | a photo of the dish | « La prochaine fois que tu la fais, une photo du plat ? » |
| 7 | a tip | « Tu as une astuce pour la réussir ? » |
| 8 | the story | « De qui tu tiens cette recette ? » |

- One question shows in one place: if the reply asks, the card does not.
- A step that already states a duration means the time is not missing.
- A tip and a story are asked at most once.
- « Plus tard », or a question left unanswered, is recorded per field with a count. It makes no new version and no card.
- « Je ne sais pas », « à l'œil », « un peu » or « au goût » **settle** a question: « D'accord, je note le sucre sans quantité. » It can also be told never to ask again.
- Publishing with gaps is fine.

**« À compléter »** lists them. A touch on a line shows the card and a fixed question, with no model call. **Recall**: at a quiet moment (nothing waiting, this turn changed no recipe and was not a correction) the app may add one sentence about the oldest recipe left waiting since before this opening. At most once per opening, and once per version of a recipe. It is written together with the reply, and only the sentence: touching it brings the latest card (`recipes.recall`).

### 3.8 What counts as a yes

| For | A yes is |
|---|---|
| Publishing, withdrawing, restoring, keeping a look | **Her tap on the card. Words are never enough.** There is no publish tool. |
| Recording a wish | The tap on « Oui, note-le », or a spoken yes right after the card; the server checks that the card was just shown. |
| Removing a line or photo from a recipe | Her words, passed to the tool as `remove`. |
| Putting aside a recipe never published | Her words: there is nothing on the site to protect. |

If she says « publie-la », the reply points to the button on the card. « Tu publies quand tu veux » comes at most once in three replies.

### 3.9 Withdrawing and restoring

| She says | What happens |
|---|---|
| « Enlève la tarte de mon site » | `prepare_withdrawal`: a card, and « Touche « Retirer » : la recette quitte ton site. » |
| The same for a recipe never published | « D'accord, je la mets de côté. Demande-la-moi quand tu veux. » |
| « Efface-la pour toujours » | « Je ne peux rien effacer pour toujours. » and what can be done instead; if she insists, a message for the builder is noted. |
| « Remets comme avant » | `prepare_restore`: a card with the date of the old text, « Touche « Remettre » pour la remettre sur ton site. » The whole recipe comes back. If a later change is left out, the app says « La recette revient sans ton dernier changement : si tu le veux aussi, dis-le-moi. » |
| « Ressors la soupe » (put aside) | « D'accord, je la ressors. » |

Never: delete, or change what readers see without her tap.

### 3.10 Wishes and messages for the builder

| She asks for | The agent |
|---|---|
| A look that a setting gives | Proposes it with `propose_look`; no wish. |
| Something another way of the site already gives | Says how; no card. |
| Something only partly possible | Says what is possible, then offers the card. |
| A change to the pages it cannot make | Offers the wish card: « Je le note pour … ? » |
| Something that is not about the pages and cannot be done | « Ça, je ne peux pas le faire moi-même. » |
| Something already waiting | « C'est déjà dans tes souhaits. » |
| Something that does not work | Notes it at once: « C'est noté, je préviens … tout de suite. » |
| A message for the builder | Notes it at once: « C'est noté pour …. Si c'est pressé, appelle-le. » This fixed line ends the turn. |

Never: promise a date or a result; note a wish without the yes.

### 3.11 Questions about cooking

| | |
|---|---|
| **She asks** | « Je n'ai plus de crème, je mets quoi ? » |
| **The agent** | Answers from general knowledge: at most 4 short sentences or 6 numbered steps, never both. For a substitute: the best one, two at most, each with its amount. |
| **Never** | Saves anything from its own answer. Mixes up « dans ta recette » (what hers says) with « en général » (what is usual). |

After an answer it may offer once to add it, naming the exact line that would change.

### 3.12 Sending, finding, looking around

| Question | Answer |
|---|---|
| « Envoie-la à quelqu'un » | The agent cannot send. Published: « Voir sur ton site », then « Partager » at the bottom. A change waiting: « Publier » first. A draft: publish first. Withdrawn: « Tu veux la remettre sur ton site ? » |
| « Où sont mes recettes ? » | « Touche « Menu » en haut, puis « Voir mon site » » |
| « Qui es-tu ? » | Two sentences at most, then « Touche « Menu » en haut, puis « Comment marche mon agent ? ». » |
| Something off the subject | « Ça, je ne peux pas te le dire. Moi, je m'occupe de tes recettes. » |
| Ideas of what to cook | May mention the example recipes, once. `example_recipes` lists them; a copy becomes a draft. If she asks for all or many, it asks which. |

Whatever she calls the thing at the top left of her screen, it is « Menu ».

### 3.13 A memory

| | |
|---|---|
| **She says** | Something of her own life around a dish: a person, a day, a place. |
| **The agent** | Keeps her words as they are with `her_memories`, before anything else in the message. It never puts them in a recipe by itself, in any words. |
| **For her alone** | « Je l'ai gardé dans « Mes souvenirs ». Il n'est pas sur ton site. » |
| **She has not said for whom** | The same, then one question: « Tu veux aussi le mettre dans la recette, pour tout le monde ? » |
| **The recipe already holds the words** | It says so, says whether her site shows them, and asks if they should come out. |
| **She wants everyone to read it** | The site copies it into the recipe's story, letter for letter. She reads the card, then « Publier ». |
| **Never** | Says a memory is hidden while a page of her site still shows its words. |

These sentences are the site's: the tool's answer orders the reply to end with the right one.

## 4. Worked exchanges

All made up. Each shows the message, the tools, the reply and what must not happen.

### A recipe told in one breath

> « crêpes, deux cent cinquante grammes de farine, des œufs, un demi litre de lait, tu mélanges et tu laisses reposer »

| Step | What happens |
|---|---|
| Tool | `save_draft`: title « Crêpes », category « Desserts »; ingredients « 250 g de farine », « œufs », « 50 cl de lait »; steps « Mélanger. », « Laisser reposer. » |
| Card | The recipe, with « Brouillon : pas encore publiée. » |
| Reply | « J'ai noté les crêpes. Combien d'œufs tu mets ? » |
| Fails if | It writes « 3 œufs », adds a pan step, or asks how long the batter rests and for how many in the same breath |

If the answer is « à l'œil », the eggs stay without a number: « D'accord, je note les œufs sans quantité. »

### A figure misheard

> « pour le flan, des œufs sucre et lait »

Dictation may turn « deux œufs » into « des œufs », and « deux » into « de ». The agent reads for the cooking sense. Where it cannot tell a figure for sure, it writes the likely one marked « (à vérifier) » or none at all, and asks. It does not choose silently.

### Two pages, the second unclear

| Turn | She sends | Outcome |
|---|---|---|
| 1 | A photo of a page that ends mid-list | Draft saved with what is read. « Il y a une suite ? » |
| 2 | A second photo, blurred | Nothing added. A request for another photo, and no other question |
| 3 | A sharp photo | Added to the same draft, without asking which recipe, since it follows the question |

### A correction that would lose a line

The recipe holds five steps. She says « mets 45 minutes au four ». If the model sends a save that carries only four steps, the tool refuses it and writes nothing. The model must send all five, or name the removed one in `remove`, which it may do only if she asked.

### A later question, answered days after

The card of a soup carries « C'est pour combien de personnes ? ». She writes « la soupe c'est pour six ». The agent finds the recipe by name with `find_recipe`, saves the figure and confirms in one sentence. If two recipes are soups, it asks which.

### A wish that is really a recipe change

> « je voudrais que la tarte dise qu'on la sert tiède »

This is content: it goes in the recipe, not in the wishes. A wish is for what the pages do or look like, such as « je voudrais les desserts en premier ».

## 5. Limits

**Questions about illness, medicine or diet**: the agent says it is a question for a doctor and answers the cooking part only.

**Home preserving.** For low-acid preserves (vegetables, meat, fish in jars) it never says that boiling water, a steriliser or a pressure cooker makes the jars safe. It advises against and offers the freezer. Jam and vinegar pickles are not concerned. A safety warning is one sentence.

**Sources.** It never names a book, a site, a chef or a study, and gives no link, price or shop.

**Privacy in words.** It never says that what she tells it stays between them. Asked who can see, it says that the builder can.

**Never**, in any situation:

| Never | Why |
|---|---|
| Lose something she sent | The message is stored before the model reads it. |
| Change what readers see without a tap | No tool can. |
| Delete | Withdrawing hides; restoring copies; every version stays. |
| Invent an ingredient, quantity, time, temperature, servings or step | The recipe is hers. |
| Ask whether an ingredient she did not name goes in | The same. |
| Guess a figure it is unsure of | It marks and asks. |
| Ask her to type, fill or tick | No forms. |
| Say something was done that no tool did | It says only what the tools returned. |

## 6. Waiting and failing

**Waiting** shows fixed lines: « Je lis ton message… », « Je regarde ta photo… », then « Encore un instant… ». For photos, « Ta photo est gardée. Tu peux attendre ici, ou revenir plus tard. » The reply is shown only when the turn has ended; it does not stream.

| What failed | What she reads |
|---|---|
| No connection | « Pas de connexion. Ton message est gardé : laisse cette page ouverte, il partira tout seul. » |
| The message was refused (too long, malformed) | « Ce message ne passe pas. Essaie de le redire, en plus court. Tes mots sont encore dans la case. » |
| A photo was refused | « Cette photo ne passe pas. Essaie d'en prendre une autre. » |
| A tap did not go through | « Ça n'a pas marché. Touche encore une fois. » |
| The model could not answer | « Je n'ai pas pu répondre, mais ton message est gardé. Écris-moi un peu plus tard. » with « Réessayer » on failures that may pass |
| The day's spend cap is reached | « Je m'arrête pour aujourd'hui. Ton message est gardé : écris-moi demain matin et je reprends. » |

Failure kinds are split in two (`src/kinds.ts`). **Passing** ones (overload, server error, rate limit, timeout, network, a cut turn) may be retried. **Limit** ones (the cap, account limits, no key) may not; the messages kept are answered with her next message once the chat works again.

Limits of a turn (`src/turn.ts`, `src/data.ts`, `src/model.ts`):

| Limit | Value |
|---|---|
| Model calls per turn | 6 |
| Messages of context | 30, with at most 10 images |
| Messages answered together | 4 at most, 10 images at most |
| A turn's time | 5 minutes, then it is closed as cut |
| Retries of a call | twice (after 0.5 s and 1 s); a timeout or network loss is not retried, since it may already be charged |
| A reply that is empty, refused or cut off | the turn fails; nothing partial is shown |
| The same save refused twice | one last call, words only |

A message sent while a turn runs waits for the next one. Messages of a failed turn are read at the next turn. A message holds 20,000 characters and five photos at most.

## 7. Fixed strings in one table

`app/src/words.ts` exports `WORDS`, one constant object of keys to French strings (about 300). Nothing else is in that file. Code never writes a French sentence inline where she reads it. Keys group by use: `welcome.*`, `card.*`, `btn.*`, `state.*`, `gap.*`, `todo.*`, `wait.*`, `err.*`, `wish.*`, and others. `{name}` marks a slot (`{titre}`, `{date}`, `{n}`).

In the working copy, `test-node/words.test.ts` (not published: it reads the private design) reads the design's table of fixed strings and its gap lines and holds `words.ts` to them letter for letter: a string that is missing, changed or added turns the test red. It also holds that the word « carnet » does not appear. A change of wording is therefore made twice on purpose, in the design and in the code.

The words of the page about her agent are apart, in `src/agent-words.ts`, with their own test.

## 8. The prompt

`app/src/prompt.ts` holds the whole contract with the model.

| Part | Content |
|---|---|
| `SYSTEM_PROMPT` | Fixed, in English, with every French phrase the model may say quoted as « … ». Sections: who it is and how it speaks; cooking questions; her book stays hers; safety and limits; sending; off the subject; the recipe rules; gaps; publishing; the tools; how to read what follows. |
| Context block (`contextText`) | Built each turn: the time in Paris; whether this is the first message since opening; one line per recipe (id, title, category, state, photos, what is missing and how often it was asked or put off, whether published, whether copied from an example, her latest draft); how many memories a recipe has, never a word of one; open and waiting wishes; what a cut turn had saved; the line she touched; the correction or question in hand; the reply a thumb down was about. |
| `TOOLS` | `save_draft`, `find_recipe`, `prepare_withdrawal`, `prepare_restore`, `propose_look`, `note_wish`, `example_recipes`, `her_memories`. |

The model is `claude-opus-5-6`, with low effort, at most 8,000 output tokens, one tool at a time, no thinking and no sampling settings.

**Tool schemas are strict.** Every optional field is required and nullable. The API limits the number of union types across strict tools (16); 14 were spent before the look tool was added. That limit was only met with the real model, so a test now walks the tools and fails above 16 union parameters, 20 strict tools, or any optional one.

**Each tool validates itself** and returns an error to the model, never throws. Words such as « null », « undefined » or « n/a » as values are refused. Field limits: title 200, category, servings and time 60, ingredient 300, step 2,000, tip 4,000, story 8,000 characters. Some results order the reply to end with a fixed line.

In the working copy, `test-node/prompt.test.ts` (not published, for the same reason) holds every « … » of the fixed part to the design, letter for letter, so the prompt cannot teach a French phrase nobody decided. A print of the prompt is pinned too, and renewed only on a decided change.

## 9. What each rule fixed

Most rules came from a failure seen in test runs or reviews.

| What was seen | What changed |
|---|---|
| The chat wrote a guess into an existing recipe. The first repair, saving as new and merging after, lost a step and turned 3 eggs into 4. | Ask first, save nothing, and show the page again on the next messages. |
| It promised to keep a page aside. | It never promises that. |
| A page bearing a recipe's name was saved straight into it. | Naming the dish is not asking to add. |
| « Quantity first » made it write « 1 » before an unquantified zest. | No quantity is written with none. |
| Rewriting steps added « taste and adjust ». | The form changes, never the content. |
| A sixth photo got « I could not add it ». | A fixed sentence: kept, and which one to replace. |
| A blurred page drew « which recipe? ». | Say first that it cannot be read. |
| A save removed steps and reworded lines. | The tool reports losses as an order; then the tool itself refuses them without `remove`. |
| A recipe page was claimed as attached that the run could not see. | `save_draft` refuses a paper photo it was not shown. |
| A reply spoke of another recipe. | Only the recipe of the message. |
| « Plus tard » made a new version and a card. | Put-offs became events. |
| Looking up a recipe by words, a newer longer title shadowed hers. | By id and exact title first. |
| A question came with almost every save. | Ask only what cooking needs. |
| Talk about a photo became the recipe's story. | Photo talk goes into no field. |
| A question on a substitute got five. | Two at most. |
| An answer on preserving green beans was unsafe. | The low-acid rule, checked against home-preserving guidance. |
| It said a withdrawn recipe stayed in a « carnet » that does not exist. | The word is banned. |
| Asked who could read, trial answers implied nobody else (5 of 8). | Never imply privacy. |
| An unknown figure was asked again and again. | « Je ne sais pas » settles it. |
| A wish was recorded without asking. | The offer card. |
| « Sur le site » sounded like someone else's site. | « Ton site ». |

**The lesson.** A rule that protects her text belongs in the tool, where it cannot be skipped; the prompt says how to behave, the code says what can happen. Behaviour is checked three ways: unit tests with a stand-in model, runs with the real model on the test copy, and a tester trying to break it in a browser.

## 10. The card she answers

The card is her only control, so its content follows fixed rules.

| Part | Shown |
|---|---|
| « Voici la recette » and the title | Always. The title is the one field never empty |
| Photos, tagged « Photo du plat » or « Photo de la recette sur papier » | When attached; swiped, with dots; the dish photo first |
| « Rangée dans : {catégorie} », « Pour {n} personnes », time | When known; absent otherwise, never a « ? » |
| « Ingrédients », « Étapes » | When known; a doubtful figure carries « (à vérifier) » |
| « Ton astuce », « Son histoire » | When she gave them |
| A quiet gap line | Only when the reply asks nothing and the rules of 3.7 allow |
| A state line and the buttons | Always; they say whether it is on the site |

A card left alone stays. A newer card for the same recipe folds an older open one (« Remplacée par une fiche plus récente. »).

## 11. Testing the conversation

| Layer | What it holds |
|---|---|
| Unit tests with a stand-in model | The loop, the tools and their refusals, taps, caps, the strings and the prompt's quotes |
| Scripted exchanges with the real model | A history and one turn per case, judged against « right » and « fails » lines; which tools ran and must not run is checked by code |
| A tester in a browser on the test copy | Tries to break her screen after a deploy |

The scripted set covers: a first « bonjour »; a clear page, a smudged figure, a blurred photo; two pages; a misheard number; a dish photo with no words; a long unpunctuated dictation; corrections with two recipes of one kind; gaps and « plus tard »; withdrawals and restores; wishes; off-topic; cooking questions, including preserving and an illness question; a failed turn retried; a message sent while another is answered. The stand-in model proves the code, not the judgement: behaviour of the model is only shown by the real one.

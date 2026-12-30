// Every word of her page about her agent, and what of it the code can check (design/product.md; v2.137).
// THE HABIT: a tool of the agent's gained, lost or renamed changes AGENT_TOOLS here; a release she can notice adds its
// lines to NEWS, « Quoi de neuf ? » (news-page.ts). The page about her agent (agent-page.ts) types no word of its own. The tools and the mark are held by test-node/agent-words.test.ts. Pure: no import.

/** The page's address, after /cuisine/, and its title, which is also its row's in « Menu »: each written here and nowhere else. */
export const AGENT_PATH = "mon-agent";
export const AGENT_TITLE = "Comment marche mon agent ?";
/** Who else reads her messages: one string, alone in its place, for his own words. */
export const HE_READS = "Guillaume, qui a construit le site, peut lire tes messages et tes souvenirs, et voir tes photos.";

/** The page's sentences, by part, in the page's order. `**` marks the words that stand out. */
export const AGENT_TEXT = {
  /** « {head.title} » is her section's name, read from words.ts, never typed. */
  lead: "Ton agent s'appelle {head.title}. Un agent, c'est une intelligence artificielle qui a plusieurs outils et **choisit lequel utiliser** selon ce que tu lui demandes.",
  /** (§5, v2.203) « Pour les curieux », first on the page: drawn only where the setting `PUBLIC_SOURCE` is « oui ». */
  curious: {
    title: "Pour les curieux",
    lines: [
      "Guillaume montre comment ton site est construit, sur une page que tout le monde peut lire.",
      "On y parle de ton site, et de toi sous le nom de Chef Tari. Tes recettes, tes messages, tes photos et tes souvenirs n'y sont pas.",
      "La page est en anglais, pour ceux qui fabriquent des sites. Elle s'ouvre en dehors du tien.",
    ],
    link: "Voir comment mon site est construit",
  },
  chatgpt: {
    title: "Tu connais déjà ChatGPT", ask: "« Corrige ma tarte : 100 g de sucre, pas 150. »",
    there: { title: "Dans une conversation avec ChatGPT", line: "ChatGPT a aussi des outils, mais il n'a pas tes recettes : tu lui en donnes une, il te rend le texte corrigé, et c'est à toi de le recopier." },
    here: { title: "Ici, avec ton agent", line: "Il ouvre ta recette, remplace 150 g par 100 g et te la montre. Tu touches « Publier », et ton site est à jour." },
  },
  example: {
    title: "Le clafoutis aux cerises",
    steps: [
      { title: "Tu envoies une photo", line: "Tu as retrouvé une vieille recette de clafoutis. Tu la prends en photo et tu l'envoies à ton agent." },
      { title: "Ce que reçoit ton agent", line: "Ta photo, les derniers messages entre toi et lui, et la liste de tes recettes." },
      { title: "Il choisit un outil", line: "Pour garder ton clafoutis, il utilise « Noter une recette »." },
      { title: "Un chiffre est difficile à lire", line: "Ton agent n'est pas sûr de la quantité de sucre. Il la note « à vérifier » dans ta recette." },
      { title: "Il te demande", line: "« 100 ou 150 g de sucre ? »", answer: "« 100 g. »", after: "Il corrige la recette et te la montre.", recipe: { title: "Clafoutis aux cerises", line: "**100 g** de sucre" } },
      { title: "Tu touches « Publier »", line: "C'est ce geste qui met ton clafoutis sur ton site. Maintenant, tout le monde peut le lire." },
    ] as { title: string; line: string; answer?: string; after?: string; recipe?: { title: string; line: string } }[],
  },
  /** « {n} » is counted from the tools, never typed. */
  tools: "Ses {n} outils",
  decides: {
    title: "C'est toi qui décides",
    lines: [
      "Ton agent ne peut ni publier une recette, ni la retirer de ton site, ni en changer l'apparence. Il prépare, et c'est toi qui touches le bouton.",
      "Il peut se tromper. Avant de publier, relis surtout les quantités et les temps de cuisson.",
      "Quand une recette change, l'ancienne est gardée.",
    ],
  },
  sees: {
    title: "Qui peut voir quoi ?",
    lines: [
      "Sur ton site, tout le monde peut lire les recettes que tu publies, avec leurs photos, ton astuce et l'histoire du plat. La photo d'une page de ton cahier y est aussi, si elle est dans la recette. Tes messages n'y sont pas, tes souvenirs non plus, sauf celui que tu as voulu y mettre.",
      `**${HE_READS}**`,
      "Pour que ton agent te réponde, tes messages, tes photos, tes recettes et tes souvenirs sont envoyés à Claude, l'intelligence artificielle de la société Anthropic.",
      "Tes recettes, tes messages, tes photos et tes souvenirs sont gardés en Europe, chez Cloudflare, la société qui fait marcher ton site. Guillaume en garde aussi une copie privée.",
    ],
  },
  try: {
    title: "Quatre idées à essayer",
    lines: ["« Je vais te raconter mon plat de dimanche. On commence par la sauce ? »", "« Pour ma tarte aux pommes, note mon astuce : je laisse les pommes dix minutes dans le caramel. »", "« Ma mayonnaise a tourné. Je fais quoi ? »", "« Montre-moi mon site en vert. »"],
  },
};

/** Her words for each of the agent's tools — a title and a line — under the tool's real name (src/prompt.ts, TOOLS), in the page's order. */
export const AGENT_TOOLS: Record<string, { title: string; line: string }> = {
  save_draft: { title: "Noter une recette", line: "L'écrire et la garder, ou corriger celle que tu as déjà." },
  find_recipe: { title: "Ouvrir une recette", line: "Retrouver ta recette et la lire en entier, pour te répondre ou la corriger." },
  prepare_withdrawal: { title: "Retirer une recette", line: "Si elle est sur ton site, c'est toi qui touches « Retirer ». Sinon, il la met de côté pour toi." },
  prepare_restore: { title: "Remettre une recette comme avant", line: "Retrouver ta recette comme elle était avant, ou une recette retirée. Si ton site doit changer, c'est toi qui touches « Remettre »." },
  propose_look: { title: "Essayer une autre présentation", line: "Te montrer ton site avec d'autres couleurs, ou un texte plus grand. C'est toi qui touches « Je garde »." },
  note_wish: { title: "Noter un souhait", line: "Te proposer de garder une idée dans « Mes souhaits ». Il note aussi un mot pour Guillaume, le prévient quand quelque chose ne marche pas, et te dit quand c'est arrangé." },
  example_recipes: { title: "Partir d'un exemple", line: "Copier un exemple dans tes recettes, pour en faire ta version. C'est toi qui touches « Publier ». Il peut aussi enlever des exemples de ton site, ou les remettre." },
  // The same file's.
  her_memories: { title: "Garder un souvenir", line: "Garder dans « Mes souvenirs » ce que tu lui racontes autour d'un plat. Ceux qui visitent ton site ne le voient pas." },
};

/** A line of « Quoi de neuf ? »: its day, its kind, its words, and what « Voir » opens where there is a thing to open. */
export type News = { day: string; kind: "nouveau" | "mieux" | "réparé"; words: string; see?: "videos" };

/**
 * « Quoi de neuf ? » (design/decisions.md, v2.195): newest first, one short sentence a line, ten at most with the films'
 * own lines (news.ts); the oldest are taken out of this list. Only what she can notice — something new to touch, to ask
 * or to see, or the end of something in her way (« réparé ») — never a repair she did not feel, never a technical word.
 * A line she has been shown is not rewritten: one that has become false is taken off.
 */
// The days are set to the release's own day before the gate.
export const NEWS: News[] = [
  { day: "2026-12-30", kind: "mieux", words: "Ton agent écrit moins d'étapes dans tes recettes. Pour une recette que tu as déjà, dis-lui « Regroupe les étapes de… » et le nom de la recette." },
  { day: "2026-12-28", kind: "nouveau", words: "Raconte à ton agent un souvenir autour d'un plat : il le garde dans « Mes souvenirs », et pas sur ton site." },
  { day: "2026-12-28", kind: "nouveau", words: "Tu as envoyé une photo par erreur ? Si elle n'est dans aucune recette, ouvre-la en grand, puis touche « Retirer cette photo »." },
  { day: "2026-12-28", kind: "mieux", words: "Quand tu corriges une recette, touche son nom au-dessus de la case pour la revoir." },
  { day: "2026-12-28", kind: "nouveau", words: "Une recette sans photo peut maintenant montrer un petit dessin." },
  { day: "2026-12-28", kind: "nouveau", words: "Ceux qui lisent tes recettes peuvent maintenant te dire qu'ils en ont fait une. Quand ça arrive, ton agent te l'annonce." },
  { day: "2026-12-28", kind: "nouveau", words: "Quand ton agent ne sait pas faire quelque chose, il te propose de le noter pour Guillaume. C'est toi qui dis oui ou non." },
  { day: "2026-12-27", kind: "nouveau", words: "En bas de chaque recette de ton site, touche « Poser une question » : ton agent te répond sur cette recette." },
  { day: "2026-12-27", kind: "nouveau", words: "De petites vidéos te montrent comment faire, une chose à la fois.", see: "videos" },
  { day: "2026-12-27", kind: "mieux", words: "Quand tu ne connais pas une quantité, réponds « je ne sais pas » : ton agent ne te la redemande plus." },
];

/**
 * The print of what the page describes and no test can read: the prompt, each tool's description, the model, how many
 * messages it is given. When one of them changes the test is red and gives the new print: READ THE PAGE AGAIN, correct
 * it if needed, and only then renew this.
 */
export const MARK = "62fb9bf8c4d4b87b";

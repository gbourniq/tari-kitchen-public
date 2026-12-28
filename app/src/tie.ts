// French spaces tied when the SERVER draws one of the site's own strings (design/decisions.md):
// the space after « , before » and before : ; ! ? is a no-break space (U+00A0). Drawn only: words.ts and A.2 keep
// their plain spaces. Her page has the same function in page/voice.mjs, which reaches this side as text and cannot be
// imported here; test-node/voice.test.ts holds the two equal over every string of the site.

export const tie = (words: string): string =>
  words.replace(/« /g, "« ").replace(/ »/g, " »").replace(/ ([:;!?])/g, " $1");

/** « 1er janvier », never « 1 janvier »: the browser's French writes the first of a month as a plain figure. Her page's own is page/voice.mjs's; test-node/voice.test.ts holds the two equal. */
export const firstDay = (written: string): string => written.replace(/^1(?=\s)/, "1er");

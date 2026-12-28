// The characters that show nothing (design/decisions.md, n1): ONE list, the server's — it is the
// server that decides what is stored. Spaces and line ends; Unicode's format characters (zero-width ones, marks of
// direction, the soft hyphen, the byte-order mark); the blank fillers; the variation selectors, both ranges. Written
// as the source of a character class, every character as its escape — never as itself, which an editor could change
// unseen. Her page is given this very string (her-page.ts) and uses it; the copy in page/voice.mjs is for that file's
// own tests, and test-node holds the two equal.

export const INVISIBLE = String.raw`[\s\p{Cf}\u115F\u1160\u2800\u3164\uFFA0\uFE00-\uFE0F\u{E0100}-\u{E01EF}]`;

/** A text with nothing one can read. */
export const blank = (text: string): boolean => text.replace(new RegExp(INVISIBLE, "gu"), "") === "";

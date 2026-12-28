// A film to try the player with, on the demo alone,
// until the real one is made. Which copy is the demo, ./setting.ts says: live never is, whatever its settings say
// (test/videos.test.ts). Asked by ../videos.ts, for her signed-in side alone. Its file is in the demo's bucket and in no
// other; it is a trial, and its folded words say so — words of this file, not of the site (design/conversation.md §7
// holds none of them). To take it off the demo: `STAND_IN` null, and its picture's line out.

import type { Film } from "../videos";
import essai from "./pictures/essai.jpg";
import { isDemo } from "./setting";

export const STAND_IN: Film | null = {
  title: "Découvrir ton site et ton agent",
  sha256: "0000000000000000000000000000000000000000000000000000000000000000",
  bytes: 1_918_336, seconds: 45, width: 720, height: 1280,
  day: "2026-12-26", picture: essai,
  words: ["Cette vidéo est un essai. La vraie arrive bientôt."],
};
export const standInOf = (env: object, film: Film | null): Film[] => (film && isDemo(env) ? [film] : []);

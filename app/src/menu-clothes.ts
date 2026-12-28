// « Menu » opened from the site, on her signed-in phone, is the panel of her chat (design/decisions.md).
// Not a copy of its rules: these are comptoir.css's own, those of the panel and no others, read out of the sheet, so that
// a rule changed there changes here. `.comptoir` becomes `:root`, which weighs the same: the site's page has no such
// class, which would dress the bar's « Menu » too.

import SHEET from "./comptoir.css";
import { scaled } from "./dress";

/** The sheet's first block, for every screen: what follows it is for narrow ones and for motion, none of it the panel's. */
const RULES = [...SHEET.replace(/\/\*[\s\S]*?\*\//g, "").split("@media screen and")[0]!.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
/** The selectors of a list, with its `:is(…)` written out: a comma inside brackets parts nothing. */
function each(list: string): string[] {
  const parts: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i <= list.length; i++) {
    if (list[i] === "(") depth++;
    else if (list[i] === ")") depth--;
    else if (i === list.length || (list[i] === "," && !depth)) { parts.push(list.slice(from, i).trim()); from = i + 1; }
  }
  return parts.flatMap((part) => {
    const many = /^(.*?):is\(((?:[^()]|\([^()]*\))*)\)(.*)$/.exec(part);
    return many ? each(many[2]!).map((one) => `${many[1]}${one}${many[3]}`) : [part];
  });
}
/** `kept`: she has kept one of the four looks, whose colours the panel then takes (comptoir.css, `a-elle`). */
function panel(kept: boolean): string {
  const colours = [".comptoir", kept ? ".comptoir.a-elle" : ".comptoir:not(.a-elle)"];
  const rules = RULES.flatMap(([, list, body]) => {
    const wanted = colours.includes(list!.trim()) ? [":root .panel"]
      : each(list!.trim()).filter((s) => /\.(panel|rows-menu)(?![\w])|^\.comptoir \.wait-n$/.test(s))
        .map((s) => `:root ${s.replace(/^\.comptoir /, "").replace(/^\.wait-n$/, ".panel .wait-n")}`);
    return wanted.length ? [`${wanted.join(", ")} {${body}}`] : [];
  });
  return `<style id="menu-dress">${scaled(rules.join("\n"))}</style>`;
}
const BUILT = panel(false), KEPT = panel(true);
export const panelDress = (kept: boolean): string => (kept ? KEPT : BUILT);

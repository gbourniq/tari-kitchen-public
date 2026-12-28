<!-- public edition: written by rule from the working copy; never edit by hand -->
# A photo that opens into the next page — view transitions on an iPhone

*Public edition — rewritten by rule from the private working copy: the owner's own words, people, money, machines, accounts and private paths are taken out; « $N » stands for an amount left out. See `AGENTS.md` at the root, « How to read the generated documents ».*

*Can an iPhone's browser crossfade a touched photo into the next page's photo, with no script holding the navigation? **By the official pages, yes, from Safari 18.2, with styles alone and one name per recipe written in the page.** Not yet seen on any iPhone, and no page read says whether it works in a site opened from its Home Screen icon. Read on 2026-12-24; checked by the verifier. The note it comes from keeps the leads and what it means for our own pages.*

How far each source reaches: Apple's release notes say what Safari does. MDN's data says from which version. The two W3C drafts say what a browser should do, not what a given iPhone does; Level 2, the one that covers two pages, is an editors' draft that « may change at any moment ».

## Facts

| Fact | Source | Read on | Verified |
|---|---|---|---|
| (V1) Safari 18.2, released December 11, 2024, "is available for iOS 18.2": "Added support for cross-document View Transitions." (133994557), and "Added support for View Transition Classes." (129849286) | https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes.md | 2026-12-24 | yes (2026-12-24) |
| (V1) MDN's compatibility data for `@view-transition`: Safari "18.2", Safari on iOS "mirror" (the same), Chrome "126", Firefox "162" | https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/at-rules/view-transition.json | 2026-12-24 | yes (2026-12-24) |
| (V2) No script is needed. MDN: "No JavaScript is required, as the view update is triggered by a cross-document, same-origin navigation rather than a JavaScript-initiated DOM change." Both pages opt in with `@view-transition { navigation: auto; }` | https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using | 2026-12-24 | yes (2026-12-24) |
| (V2) What ties the two photos together is one name, the same on both pages. Draft, Level 2 §3.1: an element with a name in the old state and another with that name in the new state "will be paired in the view transition tree" | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V2) Draft, Level 2 §8.1.1, the conditions: the same origin, a page visible "throughout the entire course of the navigation", no cross-origin redirects, both pages opted in, and a navigation begun from the page (a link, a form) or by back/forward | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V2) Draft, Level 2 §8.3.2: not counted are "navigating via the URL address bar or clicking a bookmark, as well as any form of user or script initiated reload" | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V3) Draft, Level 2 §8.1.4: the old page is captured only once the new one is "ready to be activated", so nothing is added before the new page's answer; the navigation then waits for that capture (§12.5.1.2, §12.5.1.5), for which the draft gives no figure | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | corrected (2026-12-24) |
| (V3) Draft, Level 2 §8.1.2: until what blocks the new page's first drawing is there, the old page's last frame stays on screen; "overusing the render-blocking mechanism could make it so that the old state remains frozen for a long time" | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V3) Draft, Level 2 §12.5.1.2: a browser "may" skip the transition after "an implementation-defined duration"; the draft gives no figure | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V4) A swipe, back or forward (the note names no direction), Safari 18.4: "Fixed View Transitions to stop running when the user navigates with a swipe." (142844150) | https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md | 2026-12-24 | corrected (2026-12-24) |
| (V4) Draft, Level 2 §12.5.1.1: with "a gesture-based transition for a back navigation, the user agent may ignore the author-defined view transition" | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V5) Two elements of one page with the same name, Level 1 §2.1: "the view transition will abort" | https://drafts.csswg.org/css-view-transitions-1/ | 2026-12-24 | yes (2026-12-24) |
| (V5) **The newer draft is changing and not yet consistent.** Level 2's change list says "Skip only duplicate-named elements instead of the entire transition (#13438)." and §12.4.1 does so for the page being left; for the page arriving, §12.4.2 still says "return failure" (the whole effect skipped), and §3.1 still says "will abort". No Safari release note read says which an iPhone does: a name is kept unique on each page | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | corrected (2026-12-24) |
| (V5) `view-transition-name: match-element` (Safari 18.4, 138932551) does not serve between two pages, Level 2 §11.2: "match-element only matches based on element identity" | https://drafts.csswg.org/css-view-transitions-2/ and https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes.md | 2026-12-24 | corrected (2026-12-24) |
| (V5) `attr` able to give a name read from the markup (`type(<custom-ident>)`) comes only with Safari 27.3, released December 14, 2026: "Added support for the `attr` function." (173992627). Before it, the name is written in the page itself | https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes.md and https://raw.githubusercontent.com/mdn/browser-compat-data/main/css/types/attr.json | 2026-12-24 | corrected (2026-12-24) |
| (V6) Draft, Level 1 §1.1: the effect uses "a static visual capture of the old state, and a live capture of the new state" | https://drafts.csswg.org/css-view-transitions-1/ | 2026-12-24 | yes (2026-12-24) |
| (V6) Draft, Level 1 §5: the default length is `animation-duration: 0.25s`; each picture takes `inline-size: 100%; block-size: auto`, so a square that becomes a 4:3 photo keeps its own proportions in a box that changes shape, unless our styles crop it | https://drafts.csswg.org/css-view-transitions-1/ | 2026-12-24 | yes (2026-12-24) |
| (V7) Reduced motion, draft, Level 2 §8.3.1: "the @view-transition rule can be nested inside a conditional group rule such as @media or @supports", so a page can opt in only when motion is not reduced | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V7) A browser that does not know the rule, draft, Level 2 §8.3.2: "conformant parsers that don’t understand these rules will ignore them without error" | https://drafts.csswg.org/css-view-transitions-2/ | 2026-12-24 | yes (2026-12-24) |
| (V8) Touches during the effect, draft, Level 1 §4.2 (the same in Level 2 §6.2): captured elements "do not respond to hit-testing (as if they had pointer-events: none)" | https://drafts.csswg.org/css-view-transitions-1/ | 2026-12-24 | corrected (2026-12-24) |
| (V8) **MDN says otherwise**: the new view "is an interactive DOM region, so that the user can start to interact with the new content as it animates" in | https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API/Using | 2026-12-24 | yes (2026-12-24) |
| (V9) Mended in Safari 26.2: "Fixed flickering of elements with slow-painting content during view transitions." (160886647) and "Fixed incorrect clipping of `position: fixed` and `position: sticky` content during view transitions." (154886047) | https://developer.apple.com/documentation/safari-release-notes/safari-26_2-release-notes.md | 2026-12-24 | yes (2026-12-24) |
| (V9) Mended in Safari 27: a page left before its first drawing "incorrectly firing `pagereveal` and starting an outbound cross-document view transition" (181191512); pictures of the page "incorrectly stored in sRGB, causing rendering issues with non-sRGB colors" (167634138) | https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes.md | 2026-12-24 | yes (2026-12-24) |

## Not established

- **From the Home Screen icon.** No page read says whether a site opened from its icon does this as Safari does.
- **Which rule for a duplicated name an iPhone follows** (V5), and whether touches are lost during the effect (V8).
- **How long Safari waits before it gives the effect up** (V3).
- **Whether Safari honours the opt-in inside `@media`** (V7): the draft allows it, no Safari page read confirms it.
- **What some forty-five named photos cost an iPhone at the touch**: no measure found.

Six tries on a real iPhone, in Safari and then from the icon; the design must not depend on any of them before its row exists below:

| Test | What to do | What to look at |
|---|---|---|
| VT1 | touch a row of the list | the photo grows cleanly: no flash, no darkening, no neighbour showing through |
| VT2 | the page's own way back, then a swipe back | one movement each time, never two |
| VT3 | touch a row while a long list is still scrolling | any delay at the touch |
| VT4 | a first visit on mobile data | an empty box growing |
| VT5 | touch a link the moment the page arrives | the touch is lost, or not |
| VT6 | « Réduire les animations » on | nothing moves |

## Seen on the device

*Left out of the public edition: private working material; what it settled is stated where it applies.*
